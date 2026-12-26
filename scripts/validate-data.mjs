#!/usr/bin/env node
// 数据完整性校验：100 明星 / 参考资产库十二类条目字段与唯一性。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));

export const EXPECTED_CATEGORIES = [
  "角色卡", "姿势", "服装", "发型", "人像氛围", "妆容",
  "配饰", "美甲", "标志特征", "场景", "道具", "音色",
];

export function validateRoster(roster) {
  const errors = [];
  if (!Array.isArray(roster) || roster.length !== 100) {
    errors.push(`roster 应为 100 位，实际 ${roster?.length}`);
  }
  const ids = new Set();
  const names = new Set();
  for (const star of roster || []) {
    for (const field of ["id", "name", "gender", "age", "track", "temperament",
      "mark", "color", "voice", "persona", "gigs", "rights"]) {
      if (star[field] === undefined || star[field] === "") {
        errors.push(`明星 ${star.id ?? "?"} 缺字段 ${field}`);
      }
    }
    if (ids.has(star.id)) errors.push(`明星 id 重复：${star.id}`);
    if (names.has(star.name)) errors.push(`艺名重复：${star.name}`);
    ids.add(star.id);
    names.add(star.name);
  }
  return errors;
}

export function validateReference(refs) {
  const errors = [];
  if (!Array.isArray(refs) || refs.length !== 92) {
    errors.push(`reference 应为 92 条，实际 ${refs?.length}`);
  }
  const ids = new Set();
  const categories = new Set();
  for (const item of refs || []) {
    for (const field of ["id", "category", "name", "tags", "status", "rights"]) {
      if (item[field] === undefined || item[field] === "") {
        errors.push(`参考条目 ${item.id ?? "?"} 缺字段 ${field}`);
      }
    }
    if (ids.has(item.id)) errors.push(`参考条目 id 重复：${item.id}`);
    ids.add(item.id);
    categories.add(item.category);
  }
  for (const category of EXPECTED_CATEGORIES) {
    if (!categories.has(category)) errors.push(`参考资产库缺分类：${category}`);
  }
  if (categories.size !== EXPECTED_CATEGORIES.length) {
    errors.push(`参考资产库分类应为 ${EXPECTED_CATEGORIES.length} 类，实际 ${categories.size} 类`);
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = [
    ...validateRoster(readJson("web/data/roster.json")),
    ...validateReference(readJson("web/data/reference.json")),
  ];
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.log("数据校验通过：100 位明星、92 条参考资产（十二类）");
}
