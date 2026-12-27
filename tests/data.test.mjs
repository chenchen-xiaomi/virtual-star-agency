import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateRoster, validateReference, EXPECTED_CATEGORIES } from "../scripts/validate-data.mjs";
import { parseRoster } from "../scripts/build-roster.mjs";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const roster = readJson("../web/data/roster.json");
const refs = readJson("../web/data/reference.json");

test("名册恰好 100 位且字段完整、id/艺名唯一", () => {
  assert.deepEqual(validateRoster(roster), []);
  assert.equal(roster.length, 100);
});

test("参考资产库 92 条、十二类齐全", () => {
  assert.deepEqual(validateReference(refs), []);
  assert.equal(refs.length, 92);
  assert.deepEqual([...new Set(refs.map((item) => item.category))].sort(),
    [...EXPECTED_CATEGORIES].sort());
});

test("roster.json 与名册文档解析结果一致", () => {
  const markdown = readFileSync(new URL("../docs/STAR_ROSTER_100.md", import.meta.url), "utf8");
  const strip = (list) => list.map(({ portrait, portraitStatus, ...rest }) => rest);
  assert.deepEqual(strip(parseRoster(markdown)), strip(roster));
});
