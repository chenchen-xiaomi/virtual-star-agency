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
};

export function loadConfig(storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage?.getItem(CONFIG_KEY) || "{}");
  } catch {
    return {};
  }
}

export function saveConfig(config, storage = globalThis.localStorage) {
  const clean = {
    base: (config.base || "").trim(),
    key: (config.key || "").trim(),
    model: (config.model || "").trim(),
    confirmed: !!config.confirmed,
  };
  storage?.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

/** BYOK 是否已完整配置且用户已确认 Key 的发送目的地。 */
export function isConfigured(config) {
  return !!(config?.base && config?.key && config?.model && config?.confirmed);
}
