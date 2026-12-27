#!/usr/bin/env node
// 从 docs/STAR_ROSTER_100.md 解析 100 位明星名册生成 web/data/roster.json。
// 用法：node scripts/build-roster.mjs [--check]（--check 只校验与现有 JSON 一致，不写文件）
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const docPath = join(root, "docs/STAR_ROSTER_100.md");
const outPath = join(root, "web/data/roster.json");

export function parseRoster(markdown) {
  const stars = [];
  let track = null;
  for (const line of markdown.split("\n")) {
    const heading = line.match(/^###\s+(.+?)（\d+位）/);
    if (heading) {
      track = heading[1].trim();
      continue;
    }
    const row = line.match(/^\|\s*(\d+)\s*\|(.+)\|\s*$/);
    if (!row || !track) continue;
    const cells = row[2].split("|").map((cell) => cell.trim());
    if (cells.length !== 9) {
      throw new Error(`名册行字段数异常（期望 9，实际 ${cells.length}）：${line}`);
    }
    const [name, gender, age, temperament, mark, color, voice, persona, gigs] = cells;
    stars.push({
      id: Number(row[1]),
      name, gender, age, track, temperament, mark, color, voice, persona, gigs,
      portrait: null,
      portraitStatus: "待生成",
      consistency: null,
      rights: "纯虚构·平台原创档案",
    });
  }
  return stars;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stars = parseRoster(readFileSync(docPath, "utf8"));
  if (stars.length !== 100) throw new Error(`名册应为 100 位，解析到 ${stars.length} 位`);
  const json = `${JSON.stringify(stars, null, 1)}\n`;
  if (process.argv.includes("--check")) {
    const current = readFileSync(outPath, "utf8");
    // portrait/portraitStatus 由资产迁移维护，文档一致性校验忽略这两字段
    const strip = (list) => list.map(({ portrait, portraitStatus, ...rest }) => rest);
    if (JSON.stringify(strip(JSON.parse(current))) !== JSON.stringify(strip(stars))) {
      console.error("roster.json 与 docs/STAR_ROSTER_100.md 不一致，请运行 npm run build:data");
      process.exit(1);
    }
    console.log("roster.json 与名册文档一致（100 位）");
  } else {
    writeFileSync(outPath, json);
    console.log(`已生成 web/data/roster.json（${stars.length} 位）`);
  }
}
