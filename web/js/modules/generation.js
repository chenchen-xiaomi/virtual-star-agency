// 图片生成编排：定妆照 + 换装半圆 5 关键帧（225/270/315 镜像补全，不生成）。
// 真实调用 BYOK 图片模型；未配置明确报错去设置，不冒充 AI、不拿占位图凑数。
// 换装失败保留旧造型：全部帧成功后才保存新版本并切换 active 指针；
// 中途失败抛错并携带已完成帧，调用方可带 resumeFrom 只补缺帧重试。
import { isImageConfigured } from "./state.js";
import { KEY_FRAMES } from "./utils.js";
import { b64ToBlob, imageRecordToDataUrl } from "./storage.js";

export { KEY_FRAMES };

export class GenerationError extends Error {
  constructor(message, code = "generation_failed", extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

export const NOT_CONFIGURED_MESSAGE =
  "未配置图片模型：请在「模型设置」填写接口地址、API Key 与图片模型名，并确认发送目的地";

/** 未配置时抛明确提示（区分缺目的地确认 / 缺图片模型名）。 */
export function assertImageConfigured(config) {
  if (isImageConfigured(config)) return;
  if (!config?.base || !config?.key || !config?.confirmed) {
    throw new GenerationError(NOT_CONFIGURED_MESSAGE, "not_configured");
  }
  throw new GenerationError(
    "未填写图片模型名：请在「模型设置」补充图片模型名（与文本模型分开填）",
    "missing_image_model",
  );
}

// ---- 提示词构造（纯函数） ----

/** 身份锚点：每帧复用同一段，保证同一人、同一造型的一致性约束。 */
export function starIdentityPrompt(star = {}) {
  const parts = [
    star.gender && `${star.gender}性`,
    star.age && `${star.age}岁`,
    star.temperament,
    star.mark && `标志特征：${star.mark}`,
    star.color && `主色调：${star.color}`,
    star.persona,
  ].filter(Boolean);
  return (
    `纯虚构虚拟明星（不与任何真人明星重名或神似）：${parts.join("，") || "气质出众的虚拟艺人"}。` +
    "同一人物身份锚点：脸型、五官、发型发色在所有画面中保持完全一致。"
  );
}

export function recipeText(recipe = []) {
  if (!recipe.length) return "简约日常造型";
  return recipe
    .map((item) => (item.category ? `${item.category}「${item.name}」` : `「${item.name}」`))
    .join("、");
}

const STUDIO =
  "专业影棚纯色背景，柔和均匀的棚拍灯光，写实摄影质感，高清细节，画面无文字、无水印、无多余人物。";

/** 定妆照提示词：正面全身（shot:"half" 为半身特写版）。 */
export function portraitPrompt(star, { recipe = [], shot = "full" } = {}) {
  const framing = shot === "half"
    ? "正面半身定妆照，面部清晰、直视镜头"
    : "正面全身定妆照，头顶到鞋完整入镜、直视镜头、自然站姿";
  return `${starIdentityPrompt(star)}${framing}，造型：${recipeText(recipe)}。${STUDIO}`;
}

/** 半圆关键帧角度描述：0 正面 → 180 背面。 */
export const FRAME_ANGLE_PROMPTS = {
  0: "正面全身，正对镜头、自然站姿",
  45: "右前方45度四分之三侧面全身，身体与面部转向镜头右侧",
  90: "右侧面全身，标准侧面轮廓、面部朝向画面右侧",
  135: "右后方135度全身，背部大半朝向镜头、头部微微回望",
  180: "背面全身，背对镜头、不露脸，完整展示发型与服装背面",
};

export function framePrompt(star, recipe, angle) {
  const view = FRAME_ANGLE_PROMPTS[angle];
  if (!view) throw new GenerationError(`不支持的关键帧角度：${angle}`, "invalid_angle");
  return (
    `${starIdentityPrompt(star)}${view}，头顶到鞋完整入镜。` +
    `造型与定妆照完全一致：${recipeText(recipe)}，服装、鞋包、配饰、发型不得增减或变形。${STUDIO}`
  );
}

// ---- 生成编排 ----

/**
 * @param client createApiClient 的返回值（需含 image 方法）
 * @param getConfig () => BYOK 配置
 * @param storage createStorage/openStorage 的返回值；可空（则不落盘，persisted:false）
 * @param fetchImpl 下载上游 url 图片落盘时使用
 */
export function createGenerator({ client, getConfig, storage = null, fetchImpl = globalThis.fetch }) {
  async function persistImage(image, meta) {
    // 返回 { imageId, dataUrl, persisted, remoteOnly }
    if (image.b64_json) {
      const blob = b64ToBlob(image.b64_json);
      if (!storage) {
        return { imageId: null, dataUrl: `data:image/png;base64,${image.b64_json}`, persisted: false };
      }
      const record = await storage.saveImage({ blob, meta });
      return { imageId: record.id, dataUrl: await imageRecordToDataUrl(record), persisted: true };
    }
    if (image.url) {
      // url 多为临时链接：尽量下载落盘，失败则只存链接并标注可能过期。
      try {
        const response = await fetchImpl(image.url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        if (!storage) return { imageId: null, dataUrl: image.url, persisted: false };
        const record = await storage.saveImage({ blob, meta });
        return { imageId: record.id, dataUrl: await imageRecordToDataUrl(record), persisted: true };
      } catch {
        if (!storage) return { imageId: null, dataUrl: image.url, persisted: false, remoteOnly: true };
        const record = await storage.saveImage({ remoteUrl: image.url, meta });
        return { imageId: record.id, dataUrl: image.url, persisted: true, remoteOnly: true };
      }
    }
    throw new GenerationError("上游未返回可用图片", "upstream_empty_image");
  }

  async function generateOne(prompt, meta, options = {}) {
    const data = await client.image({ prompt, size: options.size || "1024x1536", ...options.image });
    const image = data?.images?.[0];
    if (!image) throw new GenerationError("上游未返回可用图片", "upstream_empty_image");
    return { ...(await persistImage(image, meta)), revisedPrompt: image.revised_prompt || null };
  }

  /** 定妆照生成：成功后把 imageId 写回用户明星档案（若该明星已持久化）。 */
  async function generatePortrait(star, { recipe = [], shot, onProgress, ...options } = {}) {
    assertImageConfigured(getConfig());
    if (!star) throw new GenerationError("先选一位明星", "missing_star");
    onProgress?.({ phase: "portrait", current: 0, total: 1, message: "正在生成定妆照…" });
    const result = await generateOne(
      portraitPrompt(star, { recipe, shot }),
      { kind: "portrait", starId: star.id },
      options,
    );
    if (storage && result.imageId && star.userCreated) {
      const saved = await storage.getUserStar(star.id);
      if (saved) await storage.saveUserStar({ ...saved, portrait: result.imageId });
    }
    onProgress?.({ phase: "portrait", current: 1, total: 1, message: "定妆照已生成" });
    return result;
  }

  /**
   * 换装 5 帧生成（顺序生成，逐帧进度回调）。
   * resumeFrom：上次失败时已完成的帧 [{ angle, imageId, dataUrl }]，只补缺帧。
   * 中途失败抛 GenerationError(code:"partial_failure")，携带 completed /
   * failedAngle / recipe / starId，可直接带 resumeFrom=completed 重试。
   */
  async function generateLookFrames(star, recipe = [], { onProgress, resumeFrom = [], ...options } = {}) {
    assertImageConfigured(getConfig());
    if (!star) throw new GenerationError("先选一位明星", "missing_star");
    const done = new Map(resumeFrom.map((frame) => [frame.angle, frame]));
    const frames = [];
    for (const [index, angle] of KEY_FRAMES.entries()) {
      if (done.has(angle)) {
        frames.push(done.get(angle));
        onProgress?.({ phase: "frame", angle, current: index + 1, total: KEY_FRAMES.length, reused: true, message: `${angle}° 帧已完成，跳过` });
        continue;
      }
      onProgress?.({ phase: "frame", angle, current: index, total: KEY_FRAMES.length, message: `正在生成 ${angle}° 关键帧（${index + 1}/${KEY_FRAMES.length}）…` });
      try {
        const result = await generateOne(
          framePrompt(star, recipe, angle),
          { kind: "look-frame", starId: star.id, angle },
          options,
        );
        frames.push({ angle, imageId: result.imageId, dataUrl: result.dataUrl, remoteOnly: !!result.remoteOnly });
      } catch (error) {
        throw new GenerationError(
          `${angle}° 关键帧生成失败：${error.message}。已完成 ${frames.length}/${KEY_FRAMES.length} 帧，旧造型保持不变，可重试补齐`,
          "partial_failure",
          { completed: frames, failedAngle: angle, recipe, starId: star.id, cause: error },
        );
      }
      onProgress?.({ phase: "frame", angle, current: index + 1, total: KEY_FRAMES.length, message: `${angle}° 关键帧已生成（${index + 1}/${KEY_FRAMES.length}）` });
    }
    return frames;
  }

  /**
   * 应用新造型：全部帧成功后才保存版本并切换 active 指针；
   * 失败时旧造型（previousLook）原样保留，错误携带重试所需信息。
   */
  async function applyLook(star, recipe = [], options = {}) {
    assertImageConfigured(getConfig());
    const previousLook = storage ? await storage.getActiveLook(star.id) : null;
    let frames;
    try {
      frames = await generateLookFrames(star, recipe, options);
    } catch (error) {
      error.previousLook = previousLook;
      throw error;
    }
    let look = null;
    if (storage) {
      look = await storage.saveLook({
        starId: star.id,
        name: options.name,
        recipe,
        frames: frames.map(({ angle, imageId }) => ({ angle, imageId })),
      });
      await storage.setActiveLook(star.id, look.id);
    }
    return { look, frames, previousLook, persisted: !!storage };
  }

  return { generatePortrait, generateLookFrames, applyLook };
}

/** 启动恢复：把持久化的用户明星与当前生效造型读回 state。 */
export async function restorePersistedState({ state, storage }) {
  if (!storage) return { userStars: [], activeLooks: {} };
  const userStars = await storage.listUserStars();
  state.userStars = userStars;
  const activeLooks = {};
  for (const star of [...(state.roster || []), ...userStars]) {
    const look = await storage.getActiveLook(star.id);
    if (look) activeLooks[star.id] = look;
  }
  state.activeLooks = activeLooks;
  return { userStars, activeLooks };
}

/**
 * 「应用造型」按钮处理器（stage.js 最小接线点）：
 * 未配置 → 明确提示并打开设置；生成中逐帧 toast 进度；
 * 成功返回 look（stage 据此更新造型名/配方文案），失败返回 null 且旧造型不变。
 * 失败信息存 handler.lastFailure，带 completed 帧可供重试按钮复用。
 */
export function createApplyLookHandler({ state, toast, getConfig, client, storage, onNeedSettings }) {
  const generator = createGenerator({ client, getConfig, storage });
  async function handler() {
    if (!state.current) { toast("先选一位明星"); return null; }
    if (!state.recipe.length) { toast("先在造型抽屉点选配方"); return null; }
    try {
      assertImageConfigured(getConfig());
    } catch (error) {
      toast(error.message);
      onNeedSettings?.();
      return null;
    }
    const resumeFrom = handler.lastFailure?.starId === state.current.id
      ? handler.lastFailure.completed
      : [];
    try {
      const { look, frames } = await generator.applyLook(state.current, state.recipe, {
        resumeFrom,
        onProgress: ({ message }) => toast(message),
      });
      handler.lastFailure = null;
      if (look) state.activeLooks[state.current.id] = look;
      state.currentFrames = frames;
      toast(storage
        ? "新造型 5 关键帧已生成并保存到本浏览器（225°/270°/315° 镜像补全）"
        : "新造型 5 关键帧已生成（本地持久化不可用，刷新后不保留）");
      return look || { frames };
    } catch (error) {
      handler.lastFailure = error.code === "partial_failure" ? error : null;
      toast(`换装失败，旧造型保持不变：${error.message}`);
      return null;
    }
  }
  handler.lastFailure = null;
  handler.generator = generator;
  return handler;
}
