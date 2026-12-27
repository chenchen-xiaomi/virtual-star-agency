// 本地持久化：用户明星、造型版本、生成图片、应用设置。
// IndexedDB 优先（图片以 Blob 原生存储），不可用时降级 localStorage
// （图片转 dataURL，容量小），再不可用则内存（刷新即失，明确标注 kind）。
// BYOK Key 不进本模块：配置仍只存 state.js 的 localStorage（vsa-cfg），
// saveSettings 会剔除 key 字段，避免密钥多处落盘。

export const DB_NAME = "virtual-star-agency";
export const DB_VERSION = 1;
export const STORE_NAME = "kv";
export const SCHEMA_VERSION = 1;

export class StorageError extends Error {
  constructor(message, code = "storage_error") {
    super(message);
    this.code = code;
  }
}

/** 键名方案（纯函数）：前缀便于按类列举。 */
export const keys = {
  star: (id) => `star:${id}`,
  look: (starId, lookId) => `look:${starId}:${lookId}`,
  lookPrefix: (starId) => `look:${starId}:`,
  activeLook: (starId) => `active-look:${starId}`,
  image: (id) => `image:${id}`,
  settings: () => "settings",
};

let fallbackCounter = 0;
export function newId(prefix = "id") {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}-${uuid}`;
  fallbackCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackCounter}`;
}

const nowIso = (now) => (now ? new Date(now) : new Date()).toISOString();

/** 用户明星记录（纯函数）：字段与 roster.json 档案同构，可直接进名单渲染。 */
export function makeStarRecord(input = {}, { now, id } = {}) {
  const name = (input.name || "").trim();
  if (!name) throw new StorageError("明星艺名不能为空", "invalid_star");
  const ts = nowIso(now);
  return {
    id: id || input.id || newId("star"),
    name,
    gender: input.gender || "",
    age: input.age || "",
    track: input.track || "",
    temperament: input.temperament || "",
    mark: input.mark || "",
    color: input.color || "",
    voice: input.voice || "",
    persona: input.persona || "",
    gigs: input.gigs || "",
    portrait: input.portrait ?? null, // 定妆照 imageId，未生成为 null，不冒充
    portraitStatus: input.portraitStatus || (input.portrait ? "已生成" : "待生成"),
    consistency: input.consistency ?? null,
    rights: input.rights || "纯虚构·用户自建档案",
    userCreated: true,
    schemaVersion: SCHEMA_VERSION,
    createdAt: input.createdAt || ts,
    updatedAt: ts,
  };
}

/**
 * 造型版本记录（纯函数）：recipe 为配方快照，frames 为
 * [{ angle, imageId }]（半圆 5 关键帧，镜像帧不落盘、展示时补全）。
 */
export function makeLookRecord({ starId, recipe = [], frames = [], name } = {}, { now, id } = {}) {
  if (starId === undefined || starId === null || starId === "") {
    throw new StorageError("造型版本缺少 starId", "invalid_look");
  }
  const ts = nowIso(now);
  return {
    id: id || newId("look"),
    starId,
    name: name || "组装造型",
    recipe: recipe.map((item) => ({ id: item.id, name: item.name, category: item.category || "" })),
    frames: frames.map((frame) => ({ angle: frame.angle, imageId: frame.imageId ?? null })),
    schemaVersion: SCHEMA_VERSION,
    createdAt: ts,
    updatedAt: ts,
  };
}

/** 设置清洗（纯函数）：剔除密钥类字段，设置持久化不落 Key。 */
export function sanitizeSettings(settings = {}) {
  const { key, apiKey, ...rest } = settings;
  return rest;
}

// ---- Blob <-> dataURL（Node 与浏览器均可用，不依赖 FileReader） ----

export async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

export function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(dataUrl || "");
  if (!match) throw new StorageError("不是合法 dataURL", "invalid_data_url");
  const [, mime, isBase64, payload] = match;
  if (!isBase64) return new Blob([decodeURIComponent(payload)], { type: mime || "text/plain" });
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || "application/octet-stream" });
}

export function b64ToBlob(b64, mime = "image/png") {
  return dataUrlToBlob(`data:${mime};base64,${b64}`);
}

// ---- 后端：统一异步 KV 接口 { kind, get, set, delete, keys(prefix) } ----

export function createMemoryBackend() {
  const map = new Map();
  return {
    kind: "memory",
    async get(key) { return map.get(key) ?? null; },
    async set(key, value) { map.set(key, value); },
    async delete(key) { map.delete(key); },
    async keys(prefix = "") { return [...map.keys()].filter((k) => k.startsWith(prefix)); },
  };
}

export function createLocalStorageBackend(storage = globalThis.localStorage) {
  if (!storage) throw new StorageError("localStorage 不可用", "backend_unavailable");
  const prefix = "vsa-store:";
  return {
    kind: "localstorage",
    async get(key) {
      const raw = storage.getItem(prefix + key);
      return raw === null ? null : JSON.parse(raw);
    },
    async set(key, value) {
      try {
        storage.setItem(prefix + key, JSON.stringify(value));
      } catch (error) {
        if (error?.name === "QuotaExceededError" || error?.code === 22) {
          throw new StorageError(
            "浏览器本地存储已满（localStorage 容量有限）：请清理旧造型图片后重试",
            "quota_exceeded",
          );
        }
        throw error;
      }
    },
    async delete(key) { storage.removeItem(prefix + key); },
    async keys(want = "") {
      const found = [];
      for (let i = 0; i < storage.length; i += 1) {
        const full = storage.key(i);
        if (full?.startsWith(prefix + want)) found.push(full.slice(prefix.length));
      }
      return found;
    },
  };
}

export function createIndexedDbBackend({ indexedDB = globalThis.indexedDB, dbName = DB_NAME } = {}) {
  if (!indexedDB) throw new StorageError("IndexedDB 不可用", "backend_unavailable");
  let dbPromise = null;
  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName, DB_VERSION);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE_NAME)) {
            request.result.createObjectStore(STORE_NAME);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return dbPromise;
  }
  async function run(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = operation(tx.objectStore(STORE_NAME));
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => reject(request.error);
      tx.onerror = () => reject(tx.error);
    });
  }
  return {
    kind: "indexeddb",
    get: (key) => run("readonly", (store) => store.get(key)),
    set: async (key, value) => {
      try {
        await run("readwrite", (store) => store.put(value, key));
      } catch (error) {
        if (error?.name === "QuotaExceededError") {
          throw new StorageError("浏览器本地存储已满：请清理旧造型图片后重试", "quota_exceeded");
        }
        throw error;
      }
    },
    delete: (key) => run("readwrite", (store) => store.delete(key)),
    keys: async (prefix = "") => {
      const all = await run("readonly", (store) => store.getAllKeys());
      return (all || []).filter((k) => typeof k === "string" && k.startsWith(prefix));
    },
  };
}

// ---- 高层 API ----

export function createStorage(backend) {
  if (!backend) throw new StorageError("缺少存储后端", "backend_unavailable");

  async function listByPrefix(prefix) {
    const found = await backend.keys(prefix);
    const records = await Promise.all(found.map((key) => backend.get(key)));
    return records.filter(Boolean);
  }

  return {
    kind: backend.kind,
    backend,

    async saveUserStar(input, options) {
      const record = makeStarRecord(input, options);
      await backend.set(keys.star(record.id), record);
      return record;
    },
    getUserStar: (id) => backend.get(keys.star(id)),
    listUserStars: async () =>
      (await listByPrefix("star:")).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    deleteUserStar: (id) => backend.delete(keys.star(id)),

    async saveLook(input, options) {
      const record = makeLookRecord(input, options);
      await backend.set(keys.look(record.starId, record.id), record);
      return record;
    },
    getLook: (starId, lookId) => backend.get(keys.look(starId, lookId)),
    listLooks: async (starId) =>
      (await listByPrefix(keys.lookPrefix(starId)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    deleteLook: (starId, lookId) => backend.delete(keys.look(starId, lookId)),

    /** 当前生效造型指针：生成成功后才切换，失败时旧造型保持生效。 */
    async setActiveLook(starId, lookId) {
      await backend.set(keys.activeLook(starId), { starId, lookId, updatedAt: nowIso() });
    },
    async getActiveLook(starId) {
      const pointer = await backend.get(keys.activeLook(starId));
      if (!pointer?.lookId) return null;
      return backend.get(keys.look(starId, pointer.lookId));
    },

    /**
     * 保存生成图片：传 blob / dataUrl / remoteUrl 三选一。
     * IndexedDB 原生存 Blob；localStorage 降级转 dataURL；
     * remoteUrl 为上游临时链接（可能过期），仅在无法下载落盘时使用并标注。
     */
    async saveImage({ id, blob, dataUrl, remoteUrl, mime, meta = {} } = {}, { now } = {}) {
      if (!blob && !dataUrl && !remoteUrl) {
        throw new StorageError("保存图片缺少 blob / dataUrl / remoteUrl", "invalid_image");
      }
      const record = {
        id: id || newId("img"),
        mime: mime || blob?.type || "image/png",
        meta,
        schemaVersion: SCHEMA_VERSION,
        createdAt: nowIso(now),
      };
      if (blob && backend.kind === "indexeddb") record.blob = blob;
      else if (blob) record.dataUrl = await blobToDataUrl(blob);
      else if (dataUrl) record.dataUrl = dataUrl;
      else record.remoteUrl = remoteUrl;
      await backend.set(keys.image(record.id), record);
      return record;
    },
    getImage: (id) => backend.get(keys.image(id)),
    deleteImage: (id) => backend.delete(keys.image(id)),

    async saveSettings(settings) {
      const clean = sanitizeSettings(settings);
      await backend.set(keys.settings(), clean);
      return clean;
    },
    getSettings: async () => (await backend.get(keys.settings())) || {},
  };
}

/** 图片记录 → 可直接用于 <img src> 的 dataURL（remoteUrl 原样返回）。 */
export async function imageRecordToDataUrl(record) {
  if (!record) return null;
  if (record.dataUrl) return record.dataUrl;
  if (record.blob) return blobToDataUrl(record.blob);
  return record.remoteUrl || null;
}

/**
 * 打开持久化：IndexedDB 优先，失败/不可用降级 localStorage，再降级内存。
 * 返回 createStorage 的 API，kind 标明实际后端，调用方可据此提示用户。
 */
export async function openStorage({ indexedDB, localStorage } = {}) {
  try {
    const backend = createIndexedDbBackend({ indexedDB: indexedDB ?? globalThis.indexedDB });
    await backend.keys(""); // 探活：部分隐私模式下 open 会失败
    return createStorage(backend);
  } catch { /* 降级 */ }
  try {
    return createStorage(createLocalStorageBackend(localStorage ?? globalThis.localStorage));
  } catch { /* 降级 */ }
  return createStorage(createMemoryBackend());
}
