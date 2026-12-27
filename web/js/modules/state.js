// 全局状态与 BYOK 配置存取。配置只存浏览器 localStorage，服务端不存储。

export const CONFIG_KEY = "vsa-cfg";

export const state = {
  roster: [],        // 100 位 AI 明星档案
  refs: [],          // 参考资产库条目
  current: null,     // 当前登台明星
  angle: 0,          // 舞台旋转角度
  recipe: [],        // 已选造型配方条目
  refCat: "全部",    // 参考资产库当前分类
  drawerCat: "服装", // 造型抽屉当前分类
  userStars: [],     // 用户自建明星（storage.js 持久化，启动时恢复）
  activeLooks: {},   // starId -> 当前生效造型版本（storage.js 持久化）
  currentFrames: [], // 当前明星当前造型的 5 关键帧 [{ angle, imageId, dataUrl }]
};

export function loadConfig(storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage?.getItem(CONFIG_KEY) || "{}");
  } catch {
    return {};
  }
}

export function saveConfig(config, storage = globalThis.localStorage) {
  // imageModel 未传时保留已存值：设置弹窗暂无图片模型输入框，
  // 保存文本配置不应把已填的图片模型冲掉（传空字符串则明确清空）。
  const previous = config.imageModel === undefined ? loadConfig(storage) : {};
  const clean = {
    base: (config.base || "").trim(),
    key: (config.key || "").trim(),
    model: (config.model || "").trim(),
    imageModel: (config.imageModel ?? previous.imageModel ?? "").trim(),
    confirmed: !!config.confirmed,
  };
  storage?.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

/** BYOK 是否已完整配置且用户已确认 Key 的发送目的地。 */
export function isConfigured(config) {
  return !!(config?.base && config?.key && config?.model && config?.confirmed);
}

/** 图片生成是否已配置：接口地址 + Key + 图片模型名 + 已确认目的地。 */
export function isImageConfigured(config) {
  return !!(config?.base && config?.key && config?.imageModel && config?.confirmed);
}
