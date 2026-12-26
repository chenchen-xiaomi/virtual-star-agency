// BYOK 转发共享逻辑：Key 只经请求头传入，服务端不存储、不记录。
// 接口地址由用户自填，强制 https；错误统一为 { error } JSON。

export class ApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function errorResponse(error) {
  const status = error instanceof ApiError ? error.status : 500;
  return json({ error: error?.message || "服务器错误" }, status);
}

/** 解析并校验 BYOK 上游配置（请求头 x-model-base / x-model-key）。 */
export function upstream(request) {
  const base = (request.headers.get("x-model-base") || "").replace(/\/$/, "");
  const key = request.headers.get("x-model-key") || "";
  if (!base || !key) {
    throw new ApiError("未配置模型：请在设置中填写你自己的接口地址与 API Key");
  }
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new ApiError("接口地址不合法");
  }
  if (url.protocol !== "https:") throw new ApiError("接口地址必须为 https");
  return { base, key };
}

export async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError("请求体不是合法 JSON");
  }
}

export function requireFields(body, fields) {
  for (const field of fields) {
    if (body?.[field] === undefined || body[field] === "") {
      throw new ApiError(`缺少必填字段：${field}`);
    }
  }
}

export async function callModel(request, path, body) {
  const { base, key } = upstream(request);
  let response;
  try {
    response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    throw new ApiError(`上游请求失败：${error.message}`, 502);
  }
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    throw new ApiError(data?.error?.message || `上游 HTTP ${response.status}`, 502);
  }
  return data;
}

/** 兼容 Chat Completions 与 Responses 两种返回形态提取文本。 */
export function extractText(data) {
  return (
    data?.choices?.[0]?.message?.content ||
    data?.output_text ||
    data?.output?.flatMap((item) => item.content || []).map((part) => part.text || "").join("") ||
    ""
  );
}
