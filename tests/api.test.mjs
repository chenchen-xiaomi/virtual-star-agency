import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHeaders, buildRequest, createApiClient, scoutMessages } from "../web/js/modules/api.js";
import { loadConfig, saveConfig, isConfigured } from "../web/js/modules/state.js";

const config = { base: "https://provider.example/v1", key: "test-key", model: "m1", confirmed: true };

test("BYOK 请求头携带用户自填地址与 Key", () => {
  assert.deepEqual(buildHeaders(config), {
    "content-type": "application/json",
    "x-model-base": "https://provider.example/v1",
    "x-model-key": "test-key",
  });
  assert.equal(buildHeaders({})["x-model-key"], "");
});

test("请求构造：GET 无 body，POST 序列化 JSON", () => {
  const get = buildRequest(config, "/api/models");
  assert.equal(get.init.method, "GET");
  assert.equal(get.init.body, undefined);
  const post = buildRequest(config, "/api/chat", { model: "m1", messages: [] });
  assert.equal(post.init.method, "POST");
  assert.deepEqual(JSON.parse(post.init.body), { model: "m1", messages: [] });
});

test("客户端 chat 带当前模型名，错误透传服务端 error", async () => {
  const calls = [];
  const okClient = createApiClient({
    getConfig: () => config,
    fetchImpl: async (url, init) => {
      calls.push([url, init]);
      return { ok: true, json: async () => ({ text: "候选人" }) };
    },
  });
  const data = await okClient.chat(scoutMessages("短剧女主", "小传"));
  assert.equal(data.text, "候选人");
  assert.equal(JSON.parse(calls[0][1].body).model, "m1");

  const failClient = createApiClient({
    getConfig: () => config,
    fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: "未配置模型" }) }),
  });
  await assert.rejects(() => failClient.models(), /未配置模型/);
});

test("配置存取与完整性判定", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  };
  assert.equal(isConfigured(loadConfig(storage)), false);
  const saved = saveConfig({ ...config, base: " https://provider.example/v1 " }, storage);
  assert.equal(saved.base, "https://provider.example/v1");
  assert.equal(isConfigured(loadConfig(storage)), true);
  assert.equal(isConfigured({ ...config, confirmed: false }), false);
});
