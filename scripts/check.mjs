#!/usr/bin/env node
// 语法检查：对 web/js、functions、scripts、tests 下全部 JS/MJS 跑 node --check。
import { readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirs = ["web/js", "functions", "scripts", "tests"];

function collect(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...collect(path));
    else if (/\.(js|mjs)$/.test(entry)) files.push(path);
  }
  return files;
}

let failed = 0;
const files = dirs.flatMap((dir) => collect(join(root, dir)));
for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed += 1;
    console.error(`语法错误 ${relative(root, file)}\n${result.stderr}`);
  }
}
if (failed) process.exit(1);
console.log(`语法检查通过：${files.length} 个文件`);
