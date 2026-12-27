import {
  json,
  errorResponse,
  readJsonBody,
  requireFields,
  callModel,
  ApiError,
} from "./_shared.js";

// POST /api/image { model, prompt, size?, n?, quality?, response_format? }
//   -> { images: [{ url?, b64_json?, revised_prompt? }], model }
// BYOK 转发到上游 OpenAI 兼容 /images/generations；Key 只经请求头传递，
// 服务端不存储、不记录。未配置时 400 not_configured，不冒充生成。

export const IMAGE_TIMEOUT_MS = 120_000; // 图片生成慢于文本，单独放宽超时
export const MAX_PROMPT_LENGTH = 4000;
export const MAX_N = 4;

// 兼容 dall-e-2/3 与 gpt-image 系列的常用尺寸；auto 仅部分模型支持，由上游裁决。
export const ALLOWED_SIZES = new Set([
  "auto",
  "256x256",
  "512x512",
  "1024x1024",
  "1024x1536",
  "1536x1024",
  "1024x1792",
  "1792x1024",
]);
export const ALLOWED_QUALITIES = new Set(["auto", "low", "medium", "high", "standard", "hd"]);
export const ALLOWED_RESPONSE_FORMATS = new Set(["url", "b64_json"]);

/**
 * 校验并归一化请求体为上游 body（纯函数，可单测）。
 * 只转发白名单字段，未知字段不透传，避免把任意参数塞给上游。
 * response_format 不传则不转发：gpt-image 系列不接受该字段且恒返回 b64_json，
 * dall-e 系列默认返回 url；需要落盘持久化的前端应显式传 b64_json。
 */
export function validateImageBody(body) {
  requireFields(body, ["model", "prompt"]);
  if (typeof body.model !== "string" || !body.model.trim()) {
    throw new ApiError("model 必须是非空字符串（图片模型名）", 400, "invalid_model");
  }
  if (typeof body.prompt !== "string" || !body.prompt.trim()) {
    throw new ApiError("prompt 必须是非空字符串", 400, "invalid_prompt");
  }
  if (body.prompt.length > MAX_PROMPT_LENGTH) {
    throw new ApiError(`prompt 过长（上限 ${MAX_PROMPT_LENGTH} 字）`, 400, "prompt_too_long");
  }
  const upstreamBody = { model: body.model.trim(), prompt: body.prompt.trim() };

  if (body.size !== undefined) {
    if (!ALLOWED_SIZES.has(body.size)) {
      throw new ApiError(
        `size 不支持：${body.size}（可选 ${[...ALLOWED_SIZES].join(" / ")}）`,
        400,
        "invalid_size",
      );
    }
    upstreamBody.size = body.size;
  }
  if (body.n !== undefined) {
    if (!Number.isInteger(body.n) || body.n < 1 || body.n > MAX_N) {
      throw new ApiError(`n 必须是 1-${MAX_N} 的整数`, 400, "invalid_n");
    }
    upstreamBody.n = body.n;
  }
  if (body.quality !== undefined) {
    if (!ALLOWED_QUALITIES.has(body.quality)) {
      throw new ApiError(`quality 不支持：${body.quality}`, 400, "invalid_quality");
    }
    upstreamBody.quality = body.quality;
  }
  if (body.response_format !== undefined) {
    if (!ALLOWED_RESPONSE_FORMATS.has(body.response_format)) {
      throw new ApiError(
        `response_format 不支持：${body.response_format}（可选 url / b64_json）`,
        400,
        "invalid_response_format",
      );
    }
    upstreamBody.response_format = body.response_format;
  }
  return upstreamBody;
}

/**
 * 归一化上游返回（纯函数，可单测）：只保留 url / b64_json / revised_prompt。
 * 上游 200 但无可用图片视为上游异常，不返回空成功冒充生成。
 */
export function normalizeImageResponse(data, model) {
  const items = Array.isArray(data?.data) ? data.data : [];
  const images = items
    .map((item) => {
      const image = {};
      if (item?.url) image.url = item.url;
      if (item?.b64_json) image.b64_json = item.b64_json;
      if (item?.revised_prompt) image.revised_prompt = item.revised_prompt;
      return image;
    })
    .filter((image) => image.url || image.b64_json);
  if (!images.length) {
    throw new ApiError(
      "上游未返回可用图片（无 url / b64_json）：请确认所填模型是图片生成模型",
      502,
      "upstream_empty_image",
    );
  }
  return { images, model };
}

export async function onRequestPost({ request }) {
  try {
    const body = await readJsonBody(request);
    const upstreamBody = validateImageBody(body);
    const data = await callModel(request, "/images/generations", upstreamBody, {
      timeoutMs: IMAGE_TIMEOUT_MS,
    });
    return json(normalizeImageResponse(data, upstreamBody.model));
  } catch (error) {
    return errorResponse(error);
  }
}
