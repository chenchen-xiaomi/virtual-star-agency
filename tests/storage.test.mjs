import { test } from "node:test";
import assert from "node:assert/strict";
import {
  keys,
  makeStarRecord,
  makeLookRecord,
  sanitizeSettings,
  blobToDataUrl,
  dataUrlToBlob,
  b64ToBlob,
  createMemoryBackend,
  createLocalStorageBackend,
  createStorage,
  openStorage,
  imageRecordToDataUrl,
} from "../web/js/modules/storage.js";

function fakeLocalStorage({ quota = false } = {}) {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (quota) {
        const error = new Error("quota");
        error.name = "QuotaExceededError";
        throw error;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };
}

test("键名方案与记录构造（纯函数）", () => {
  assert.equal(keys.star("s1"), "star:s1");
  assert.equal(keys.look("s1", "l1"), "look:s1:l1");
  assert.equal(keys.activeLook("s1"), "active-look:s1");
  const star = makeStarRecord({ name: " 测试星 ", track: "短剧女主" }, { id: "star-1" });
  assert.equal(star.name, "测试星");
  assert.equal(star.portrait, null); // 未生成定妆照不冒充
  assert.equal(star.userCreated, true);
  assert.throws(() => makeStarRecord({ name: " " }), /艺名/);
  const look = makeLookRecord(
    { starId: "star-1", recipe: [{ id: "r1", name: "西装", category: "服装" }], frames: [{ angle: 0, imageId: "img-1" }] },
    { id: "look-1" },
  );
  assert.deepEqual(look.frames, [{ angle: 0, imageId: "img-1" }]);
  assert.throws(() => makeLookRecord({}), /starId/);
  assert.deepEqual(sanitizeSettings({ key: "secret", apiKey: "s", theme: "dark" }), { theme: "dark" });
});

test("Blob / dataURL / b64 互转", async () => {
  const blob = new Blob(["hello"], { type: "image/png" });
  const dataUrl = await blobToDataUrl(blob);
  assert.match(dataUrl, /^data:image\/png;base64,/);
  assert.equal(await dataUrlToBlob(dataUrl).text(), "hello");
  assert.equal(await b64ToBlob(Buffer.from("abc").toString("base64")).text(), "abc");
  assert.throws(() => dataUrlToBlob("not-a-data-url"), /dataURL/);
});

test("内存后端：用户明星 / 造型版本 / active 指针 / 设置 CRUD", async () => {
  const storage = createStorage(createMemoryBackend());
  assert.equal(storage.kind, "memory");
  const star = await storage.saveUserStar({ name: "自建星", track: "广告" });
  assert.equal((await storage.getUserStar(star.id)).name, "自建星");
  assert.equal((await storage.listUserStars()).length, 1);

  const look1 = await storage.saveLook({ starId: star.id, recipe: [], frames: [{ angle: 0, imageId: "i1" }] });
  const look2 = await storage.saveLook({ starId: star.id, recipe: [], frames: [{ angle: 0, imageId: "i2" }] });
  assert.equal((await storage.listLooks(star.id)).length, 2);
  await storage.setActiveLook(star.id, look1.id);
  assert.equal((await storage.getActiveLook(star.id)).id, look1.id);
  await storage.setActiveLook(star.id, look2.id);
  assert.equal((await storage.getActiveLook(star.id)).id, look2.id);
  assert.equal(await storage.getActiveLook("不存在"), null);

  await storage.saveSettings({ key: "不应落盘", lastTrack: "短剧" });
  assert.deepEqual(await storage.getSettings(), { lastTrack: "短剧" });

  await storage.deleteUserStar(star.id);
  assert.equal(await storage.getUserStar(star.id), null);
});

test("图片保存：localStorage 降级转 dataURL，可读回", async () => {
  const storage = createStorage(createLocalStorageBackend(fakeLocalStorage()));
  assert.equal(storage.kind, "localstorage");
  const record = await storage.saveImage({
    blob: new Blob(["png-bytes"], { type: "image/png" }),
    meta: { kind: "portrait", starId: "s1" },
  });
  assert.ok(record.dataUrl.startsWith("data:image/png;base64,"));
  const loaded = await storage.getImage(record.id);
  assert.equal(await imageRecordToDataUrl(loaded), record.dataUrl);
  await storage.deleteImage(record.id);
  assert.equal(await storage.getImage(record.id), null);
  await assert.rejects(() => storage.saveImage({}), /缺少/);
});

test("localStorage 配额满时报 quota_exceeded 并给出可行动提示", async () => {
  const storage = createStorage(createLocalStorageBackend(fakeLocalStorage({ quota: true })));
  await assert.rejects(
    () => storage.saveUserStar({ name: "星" }),
    (e) => e.code === "quota_exceeded" && /清理/.test(e.message),
  );
});

/** 最小 IndexedDB 假实现：覆盖 open/upgrade/put/get/delete/getAllKeys 路径。 */
function fakeIndexedDB() {
  const stores = new Map();
  const reqOf = (result) => {
    const request = { result };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };
  return {
    open() {
      const request = {};
      queueMicrotask(() => {
        request.result = {
          objectStoreNames: { contains: (name) => stores.has(name) },
          createObjectStore: (name) => stores.set(name, new Map()),
          transaction: (storeName) => ({
            objectStore: () => {
              const map = stores.get(storeName);
              return {
                get: (key) => reqOf(map.get(key) ?? null),
                put: (value, key) => { map.set(key, value); return reqOf(key); },
                delete: (key) => { map.delete(key); return reqOf(null); },
                getAllKeys: () => reqOf([...map.keys()]),
              };
            },
          }),
        };
        request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };
}

test("IndexedDB 后端：优先选用，图片以 Blob 原生存储", async () => {
  const storage = await openStorage({ indexedDB: fakeIndexedDB(), localStorage: fakeLocalStorage() });
  assert.equal(storage.kind, "indexeddb");
  const record = await storage.saveImage({ blob: new Blob(["idb-png"], { type: "image/png" }) });
  assert.ok(record.blob instanceof Blob);
  assert.equal(record.dataUrl, undefined);
  const loaded = await storage.getImage(record.id);
  assert.equal(await loaded.blob.text(), "idb-png");
  assert.match(await imageRecordToDataUrl(loaded), /^data:image\/png;base64,/);
  const star = await storage.saveUserStar({ name: "IDB星" });
  assert.equal((await storage.listUserStars())[0].id, star.id);
});

test("openStorage：无 IndexedDB 时降级 localStorage，再降级内存", async () => {
  const withLocal = await openStorage({ indexedDB: undefined, localStorage: fakeLocalStorage() });
  // Node 无全局 indexedDB/localStorage：显式传 undefined 会回落全局（同样不存在）
  assert.ok(["localstorage", "memory"].includes(withLocal.kind));
  const memoryOnly = await openStorage({ indexedDB: null, localStorage: null });
  assert.equal(memoryOnly.kind, "memory");
});
