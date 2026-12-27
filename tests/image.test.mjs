import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateImageBody,
  normalizeImageResponse,
  onRequestPost as imagePost,
} from "../functions/api/image.js";
import { upstreamStatusError } from "../functions/api/_shared.js";

const requestWith = (headers, body) => new Request("https://site.example/api/image", {
  method: "POST",
  headers,
  body: body ? JSON.stringify(body) : undefined,
});
const BYOK = { "x-model-base": "https://provider.example/v1", "x-model-key": "test-key" };

test("validateImageBody：白名单字段归一化，未知字段不透传", () => {
  assert.deepEqual(
    validateImageBody({
      model: " img-1 ",
      prompt: " 定妆照 ",
      size: "1024x1536",
      n: 2,
      quality: "high",
      response_format: "b64_json",
      evil: "drop-me",
    }),
    {
      model: "img-1",
      prompt: "定妆照",
      size: "1024x1536",
      n: 2,
      quality: "high",
      response_format: "b64_json",
    },
  );
  // response_format 不传则不转发（gpt-image 系列不接受该字段）
  assert.deepEqual(validateImageBody({ model: "m", prompt: "p" }), { model: "m", prompt: "p" });
});

test("validateImageBody：非法参数分级报错", () => {
  assert.throws(() => validateImageBody({ prompt: "p" }), /model/);
  assert.throws(() => validateImageBody({ model: "m", prompt: "  " }), /prompt/);
  assert.throws(() => validateImageBody({ model: "m", prompt: "x".repeat(4001) }), /过长/);
  assert.throws(
    () => validateImageBody({ model: "m", prompt: "p", size: "9999x9999" }),
    (e) => e.code === "invalid_size" && e.status === 400,
  );
  assert.throws(
    () => validateImageBody({ model: "m", prompt: "p", n: 9 }),
    (e) => e.code === "invalid_n",
  );
  assert.throws(
    () => validateImageBody({ model: "m", prompt: "p", response_format: "gif" }),
    (e) => e.code === "invalid_response_format",
  );
});

test("normalizeImageResponse：只保留可用图片，空结果不冒充成功", () => {
  assert.deepEqual(
    normalizeImageResponse(
      { data: [{ b64_json: "AAA", revised_prompt: "r", extra: 1 }, { revised_prompt: "无图" }] },
      "img-1",
    ),
    { images: [{ b64_json: "AAA", revised_prompt: "r" }], model: "img-1" },
  );
  assert.throws(
    () => normalizeImageResponse({ data: [] }, "img-1"),
    (e) => e.code === "upstream_empty_image" && e.status === 502,
  );
});

test("upstreamStatusError：鉴权/限流/不存在分级", () => {
  assert.equal(upstreamStatusError(401, "bad key").code, "upstream_auth");
  assert.equal(upstreamStatusError(429).code, "upstream_rate_limited");
  assert.equal(upstreamStatusError(404).code, "upstream_not_found");
  assert.equal(upstreamStatusError(500, "boom").code, "upstream_error");
  assert.match(upstreamStatusError(401, "bad key").message, /bad key/);
});

test("image 未配置返回 400 not_configured，不冒充生成", async () => {
  const response = await imagePost({
    request: requestWith({}, { model: "img-1", prompt: "定妆照" }),
  });
  assert.equal(response.status, 400);
  const data = await response.json();
  assert.equal(data.code, "not_configured");
  assert.match(data.error, /未配置模型/);
});

test("image 非 https 接口地址被拒绝", async () => {
  const response = await imagePost({
    request: requestWith(
      { "x-model-base": "http://provider.example/v1", "x-model-key": "k" },
      { model: "img-1", prompt: "定妆照" },
    ),
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "insecure_base");
});

test("image 成功转发：上游路径/鉴权头/请求体正确，响应归一化", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init]);
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ data: [{ b64_json: "QUJD" }] }),
    };
  };
  try {
    const response = await imagePost({
      request: requestWith(BYOK, {
        model: "img-1",
        prompt: "定妆照",
        size: "1024x1536",
        response_format: "b64_json",
      }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      images: [{ b64_json: "QUJD" }],
      model: "img-1",
    });
    assert.equal(calls[0][0], "https://provider.example/v1/images/generations");
    assert.equal(calls[0][1].headers.authorization, "Bearer test-key");
    assert.deepEqual(JSON.parse(calls[0][1].body), {
      model: "img-1",
      prompt: "定妆照",
      size: "1024x1536",
      response_format: "b64_json",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("image 上游鉴权失败返回 502 upstream_auth", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 401,
    text: async () => JSON.stringify({ error: { message: "invalid api key" } }),
  });
  try {
    const response = await imagePost({
      request: requestWith(BYOK, { model: "img-1", prompt: "定妆照" }),
    });
    assert.equal(response.status, 502);
    const data = await response.json();
    assert.equal(data.code, "upstream_auth");
    assert.match(data.error, /invalid api key/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
