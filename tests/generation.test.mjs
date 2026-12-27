import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertImageConfigured,
  portraitPrompt,
  framePrompt,
  createGenerator,
  createApplyLookHandler,
  restorePersistedState,
  KEY_FRAMES,
} from "../web/js/modules/generation.js";
import { buildImageBody, createApiClient } from "../web/js/modules/api.js";
import { isImageConfigured, saveConfig, loadConfig } from "../web/js/modules/state.js";
import { createMemoryBackend, createStorage } from "../web/js/modules/storage.js";

const config = {
  base: "https://provider.example/v1",
  key: "test-key",
  model: "text-1",
  imageModel: "img-1",
  confirmed: true,
};
const star = {
  id: "star-1",
  name: "测试星",
  gender: "女",
  age: "24-28",
  temperament: "明艳大气",
  mark: "自然卷长发",
  color: "墨绿",
  persona: "外柔内刚",
  userCreated: true,
};
const recipe = [
  { id: "r1", name: "墨绿西装", category: "服装" },
  { id: "r2", name: "尖头高跟鞋", category: "鞋包" },
];
const B64 = Buffer.from("fake-png").toString("base64");

test("未配置图片模型明确报错，不冒充 AI", () => {
  assert.throws(() => assertImageConfigured({}), (e) => e.code === "not_configured" && /模型设置/.test(e.message));
  assert.throws(
    () => assertImageConfigured({ ...config, confirmed: false }),
    (e) => e.code === "not_configured",
  );
  assert.throws(
    () => assertImageConfigured({ ...config, imageModel: "" }),
    (e) => e.code === "missing_image_model" && /图片模型名/.test(e.message),
  );
  assert.doesNotThrow(() => assertImageConfigured(config));
  assert.equal(isImageConfigured(config), true);
  assert.equal(isImageConfigured({ ...config, model: "" }), true); // 图片不依赖文本模型名
});

test("saveConfig 保存图片模型名且不被文本保存冲掉", () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
  saveConfig(config, storage);
  assert.equal(loadConfig(storage).imageModel, "img-1");
  // 设置弹窗只传文本字段时保留 imageModel
  saveConfig({ base: config.base, key: config.key, model: "text-2", confirmed: true }, storage);
  assert.equal(loadConfig(storage).imageModel, "img-1");
  saveConfig({ ...config, imageModel: "" }, storage);
  assert.equal(loadConfig(storage).imageModel, "");
});

test("提示词：身份锚点 + 配方 + 角度描述齐全", () => {
  const portrait = portraitPrompt(star, { recipe });
  assert.match(portrait, /纯虚构/);
  assert.match(portrait, /自然卷长发/);
  assert.match(portrait, /墨绿西装/);
  assert.match(portrait, /正面全身定妆照/);
  assert.deepEqual(KEY_FRAMES, [0, 45, 90, 135, 180]);
  assert.match(framePrompt(star, recipe, 0), /正面全身/);
  assert.match(framePrompt(star, recipe, 90), /右侧面全身/);
  assert.match(framePrompt(star, recipe, 180), /背面全身/);
  assert.match(framePrompt(star, recipe, 180), /不露脸/);
  assert.throws(() => framePrompt(star, recipe, 225), /角度/); // 镜像帧不生成
});

test("buildImageBody 与 client.image 请求构造", async () => {
  assert.deepEqual(buildImageBody(config, { prompt: "p", size: "1024x1536" }), {
    model: "img-1",
    prompt: "p",
    size: "1024x1536",
    response_format: "b64_json",
  });
  assert.equal(buildImageBody(config, { prompt: "p", responseFormat: null }).response_format, undefined);

  const calls = [];
  const client = createApiClient({
    getConfig: () => config,
    fetchImpl: async (url, init) => {
      calls.push([url, init]);
      return { ok: true, json: async () => ({ images: [{ b64_json: B64 }], model: "img-1" }) };
    },
  });
  await client.image({ prompt: "定妆照" });
  assert.equal(calls[0][0], "/api/image");
  assert.equal(calls[0][1].headers["x-model-key"], "test-key");
  assert.equal(JSON.parse(calls[0][1].body).model, "img-1");

  const failClient = createApiClient({
    getConfig: () => config,
    fetchImpl: async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: "上游限流", code: "upstream_rate_limited" }),
    }),
  });
  await assert.rejects(
    () => failClient.image({ prompt: "p" }),
    (e) => e.code === "upstream_rate_limited" && e.status === 502,
  );
});

test("定妆照生成并落盘，写回用户明星档案", async () => {
  const storage = createStorage(createMemoryBackend());
  await storage.saveUserStar(star);
  const progress = [];
  const generator = createGenerator({
    client: { image: async () => ({ images: [{ b64_json: B64 }] }) },
    getConfig: () => config,
    storage,
  });
  const result = await generator.generatePortrait(star, {
    recipe,
    onProgress: (p) => progress.push(p.message),
  });
  assert.ok(result.imageId);
  assert.equal(result.persisted, true);
  assert.ok(await storage.getImage(result.imageId));
  assert.equal((await storage.getUserStar(star.id)).portrait, result.imageId);
  assert.equal(progress.length, 2);
});

test("换装 5 帧成功：保存版本并切换 active，逐帧进度", async () => {
  const storage = createStorage(createMemoryBackend());
  let calls = 0;
  const progress = [];
  const generator = createGenerator({
    client: { image: async () => { calls += 1; return { images: [{ b64_json: B64 }] }; } },
    getConfig: () => config,
    storage,
  });
  const { look, frames, previousLook } = await generator.applyLook(star, recipe, {
    onProgress: (p) => progress.push(p),
  });
  assert.equal(calls, 5);
  assert.deepEqual(frames.map((f) => f.angle), [0, 45, 90, 135, 180]);
  assert.equal(previousLook, null);
  assert.equal((await storage.getActiveLook(star.id)).id, look.id);
  assert.equal(look.frames.length, 5);
  assert.ok(progress.some((p) => p.angle === 180 && p.current === 5));
});

test("换装中途失败保留旧造型，带 resumeFrom 只补缺帧重试成功", async () => {
  const storage = createStorage(createMemoryBackend());
  const oldLook = await storage.saveLook({ starId: star.id, recipe: [], frames: [{ angle: 0, imageId: "old" }] });
  await storage.setActiveLook(star.id, oldLook.id);

  let calls = 0;
  const flaky = {
    image: async () => {
      calls += 1;
      if (calls === 3) throw new Error("上游限流");
      return { images: [{ b64_json: B64 }] };
    },
  };
  const generator = createGenerator({ client: flaky, getConfig: () => config, storage });
  const failure = await generator.applyLook(star, recipe).catch((e) => e);
  assert.equal(failure.code, "partial_failure");
  assert.equal(failure.failedAngle, 90);
  assert.equal(failure.completed.length, 2);
  assert.equal(failure.previousLook.id, oldLook.id);
  // 旧造型仍生效，未被半成品覆盖
  assert.equal((await storage.getActiveLook(star.id)).id, oldLook.id);

  calls = 0;
  const retry = createGenerator({
    client: { image: async () => { calls += 1; return { images: [{ b64_json: B64 }] }; } },
    getConfig: () => config,
    storage,
  });
  const { look, frames } = await retry.applyLook(star, recipe, { resumeFrom: failure.completed });
  assert.equal(calls, 3); // 只补 90/135/180
  assert.equal(frames.length, 5);
  assert.equal((await storage.getActiveLook(star.id)).id, look.id);
});

test("未配置时生成器直接报错且不调用上游", async () => {
  let calls = 0;
  const generator = createGenerator({
    client: { image: async () => { calls += 1; return { images: [] }; } },
    getConfig: () => ({}),
    storage: createStorage(createMemoryBackend()),
  });
  await assert.rejects(() => generator.generatePortrait(star), /未配置图片模型/);
  await assert.rejects(() => generator.applyLook(star, recipe), /未配置图片模型/);
  assert.equal(calls, 0);
});

test("上游只返回 url 时下载落盘；下载失败存链接并标注 remoteOnly", async () => {
  const storage = createStorage(createMemoryBackend());
  const generator = createGenerator({
    client: { image: async () => ({ images: [{ url: "https://cdn.example/a.png" }] }) },
    getConfig: () => config,
    storage,
    fetchImpl: async () => ({ ok: true, blob: async () => new Blob(["img"], { type: "image/png" }) }),
  });
  const downloaded = await generator.generatePortrait(star);
  assert.equal(downloaded.persisted, true);
  assert.equal(downloaded.remoteOnly, undefined);

  const failing = createGenerator({
    client: { image: async () => ({ images: [{ url: "https://cdn.example/b.png" }] }) },
    getConfig: () => config,
    storage,
    fetchImpl: async () => { throw new Error("CORS"); },
  });
  const remote = await failing.generatePortrait(star);
  assert.equal(remote.remoteOnly, true);
  assert.equal((await storage.getImage(remote.imageId)).remoteUrl, "https://cdn.example/b.png");
});

test("applyLook 处理器：未配置提示去设置；成功更新 state", async () => {
  const toasts = [];
  let settingsOpened = 0;
  const state = { current: star, recipe, activeLooks: {}, currentFrames: [] };
  const storage = createStorage(createMemoryBackend());

  const unconfigured = createApplyLookHandler({
    state,
    toast: (m) => toasts.push(m),
    client: { image: async () => ({ images: [{ b64_json: B64 }] }) },
    storage,
    getConfig: () => ({}),
    onNeedSettings: () => { settingsOpened += 1; },
  });
  assert.equal(await unconfigured(), null);
  assert.match(toasts.at(-1), /未配置图片模型/);
  assert.equal(settingsOpened, 1);

  const configured = createApplyLookHandler({
    state,
    toast: (m) => toasts.push(m),
    client: { image: async () => ({ images: [{ b64_json: B64 }] }) },
    storage,
    getConfig: () => config,
  });
  const look = await configured();
  assert.ok(look.id);
  assert.equal(state.activeLooks[star.id].id, look.id);
  assert.equal(state.currentFrames.length, 5);
});

test("restorePersistedState 恢复用户明星与生效造型", async () => {
  const storage = createStorage(createMemoryBackend());
  const saved = await storage.saveUserStar({ name: "恢复星" });
  const look = await storage.saveLook({ starId: saved.id, recipe: [], frames: [] });
  await storage.setActiveLook(saved.id, look.id);
  const state = { roster: [], userStars: [], activeLooks: {} };
  await restorePersistedState({ state, storage });
  assert.equal(state.userStars[0].name, "恢复星");
  assert.equal(state.activeLooks[saved.id].id, look.id);
});
