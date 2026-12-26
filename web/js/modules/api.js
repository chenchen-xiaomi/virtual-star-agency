// BYOK 客户端：经同源 /api/* 转发，Key 只经请求头传递。
// 纯构造函数与客户端分离，便于 node:test 测请求构造。

export function buildHeaders(config) {
  return {
    "content-type": "application/json",
    "x-model-base": config?.base || "",
    "x-model-key": config?.key || "",
  };
}

export function buildRequest(config, path, body) {
  return {
    url: path,
    init: {
      method: body ? "POST" : "GET",
      headers: buildHeaders(config),
      body: body ? JSON.stringify(body) : undefined,
    },
  };
}

export function scoutMessages(track, brief) {
  return [
    {
      role: "system",
      content:
        "你是虚拟明星经纪公司的星探。生成3位纯虚构候选人，含艺名、气质、标志特征、声音、人格、适合通告。不与真人明星重名神似。",
    },
    { role: "user", content: `赛道：${track}\n小传：${brief}` },
  ];
}

export function qcPrompt(star) {
  return `对虚拟明星档案做六维一致性体检并给修复建议，不要编造已测分数，标注为档案评估：${JSON.stringify(star)}`;
}

export function createApiClient({ getConfig, fetchImpl = globalThis.fetch }) {
  async function api(path, body) {
    const { url, init } = buildRequest(getConfig(), path, body);
    const response = await fetchImpl(url, init);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    return data;
  }
  return {
    api,
    models: () => api("/api/models"),
    chat: (messages) => api("/api/chat", { model: getConfig().model, messages }),
    generate: (prompt) => api("/api/generate", { model: getConfig().model, prompt }),
  };
}
