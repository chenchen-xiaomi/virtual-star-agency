import { test } from "node:test";
import assert from "node:assert/strict";
import { upstream, extractText, ApiError } from "../functions/api/_shared.js";
import { onRequestPost as chatPost } from "../functions/api/chat.js";
import { onRequestGet as healthGet } from "../functions/api/health.js";

const requestWith = (headers, body) => new Request("https://site.example/api/chat", {
  method: body ? "POST" : "GET",
  headers,
  body: body ? JSON.stringify(body) : undefined,
});

test("upstream 校验：缺配置/非 https 报错，合法配置去尾斜杠", () => {
  assert.throws(() => upstream(requestWith({})), ApiError);
  assert.throws(
    () => upstream(requestWith({ "x-model-base": "http://x.example/v1", "x-model-key": "k" })),
    /https/,
  );
  assert.deepEqual(
    upstream(requestWith({ "x-model-base": "https://x.example/v1/", "x-model-key": "k" })),
    { base: "https://x.example/v1", key: "k" },
  );
});

test("extractText 兼容两种返回形态", () => {
  assert.equal(extractText({ choices: [{ message: { content: "a" } }] }), "a");
  assert.equal(extractText({ output_text: "b" }), "b");
  assert.equal(extractText({ output: [{ content: [{ text: "c" }, { text: "d" }] }] }), "cd");
  assert.equal(extractText({}), "");
});

test("chat 缺字段返回 400 JSON 错误，不冒充生成", async () => {
  const response = await chatPost({ request: requestWith({}, { model: "m1" }) });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /messages/);
});

test("health 返回 byok 模式", async () => {
  const response = healthGet();
  assert.deepEqual(await response.json(), { live: true, mode: "byok" });
});
