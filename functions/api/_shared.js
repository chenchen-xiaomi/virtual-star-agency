// BYOK 转发共享逻辑：Key 只经请求头传入，服务端不存储、不记录。
// 接口地址由用户自填，强制 https；错误统一为 { error, code } JSON，
// code 供前端分级提示（未配置 / 参数错误 / 上游鉴权 / 限流 / 超时 / 上游错误）。

export class ApiError extends Error {
  constructor(message, status = 400, code = "bad_request") {
    super(message);
    this.status = status;
    this.code = code;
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
  const body = { error: error?.message || "服务器错误" };
  if (error instanceof ApiError && error.code) body.code = error.code;
  return json(body, status);
}

/** 解析并校验 BYOK 上游配置（请求头 x-model-base / x-model-key）。 */
export function upstream(request) {
  const base = (request.headers.get("x-model-base") || "").replace(/\/$/, "");
  const key = request.headers.get("x-model-key") || "";
  if (!base || !key) {
    throw new ApiError(
      "未配置模型：请在设置中填写你自己的接口地址与 API Key",
      400,
      "not_configured",
    );
  }
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new ApiError("接口地址不合法", 400, "invalid_base");
  }
  if (url.protocol !== "https:") {
    throw new ApiError("接口地址必须为 https", 400, "insecure_base");
  }
  return { base, key };
}

export async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError("请求体不是合法 JSON", 400, "invalid_json");
  }
}

export function requireFields(body, fields) {
  for (const field of fields) {
    if (body?.[field] === undefined || body[field] === "") {
      throw new ApiError(`缺少必填字段：${field}`, 400, "missing_field");
    }
  }
}

/** 上游 HTTP 状态 → 错误分级（统一以 502 返回本站，不透传上游状态码语义）。 */
export function upstreamStatusError(status, upstreamMessage) {
  const suffix = upstreamMessage ? `；上游信息：${upstreamMessage}` : "";
  if (status === 401 || status === 403) {
    return new ApiError(
      `上游鉴权失败（HTTP ${status}）：请检查 API Key 是否正确、是否有该模型权限${suffix}`,
      502,
      "upstream_auth",
    );
  }
  if (status === 429) {
    return new ApiError(`上游限流（HTTP 429）：请稍后重试${suffix}`, 502, "upstream_rate_limited");
  }
  if (status === 404) {
    return new ApiError(
      `上游接口或模型不存在（HTTP 404）：请检查接口地址与模型名${suffix}`,
      502,
      "upstream_not_found",
    );
  }
  return new ApiError(upstreamMessage || `上游 HTTP ${status}`, 502, "upstream_error");
}

export async function callModel(request, path, body, { timeoutMs = 60_000 } = {}) {
  const { base, key } = upstream(request);
  let response;
  try {
    response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error?.name === "TimeoutError" || error?.name === "AbortError") {
      throw new ApiError(
        `上游请求超时（${Math.round(timeoutMs / 1000)} 秒）：模型可能仍在生成，请稍后重试`,
        504,
        "upstream_timeout",
      );
    }
    throw new ApiError(`上游请求失败：${error.message}`, 502, "upstream_unreachable");
  }
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    throw upstreamStatusError(response.status, data?.error?.message);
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
