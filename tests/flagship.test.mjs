import { test } from "node:test";
import assert from "node:assert/strict";
import { assetCompleteness } from "../web/js/modules/passport.js";
import { scoreCandidate, pickCandidates } from "../web/js/modules/audition.js";

const full = {
  id: 2, name: "沈听澜", tracks: ["短剧", "广告代言"], role: "短剧女主",
  dna: { signature: "左眼下小泪痣", palette: "雾霾蓝", temperament: "清冷疏离" },
  voice: { timbre: "清冷御姐音" },
  persona: { personality: "清冷疏离、沉稳大气" },
  licenseStatus: "可授权", rights: "纯虚构·平台原创档案",
  portrait: "assets/portraits/star-2.webp", consistency: null,
};

test("资产完整度按真实字段计算，齐备为 100", () => {
  const result = assetCompleteness(full);
  assert.equal(result.percent, 100);
  assert.deepEqual(result.missing, []);
});

test("缺定妆照与权利时完整度下降并列出缺项", () => {
  const result = assetCompleteness({ ...full, portrait: "", rights: "" });
  assert.equal(result.percent, 75);
  assert.equal(result.missing.length, 2);
});

test("试镜适配分：赛道+关键词+定妆+授权真实计分", () => {
  const { score, reasons } = scoreCandidate(full, { scene: "广告代言", keywords: ["清冷"] });
  assert.equal(score, 38 + 12 + 18 + 10 + 10);
  assert.ok(reasons.length >= 3);
});

test("不匹配明星分数低且不超过 100", () => {
  const other = { ...full, tracks: ["年代剧"], role: "年代剧配角", portrait: "", licenseStatus: "待确认" };
  const { score } = scoreCandidate(other, { scene: "广告代言", keywords: ["清冷", "高级", "大气", "甜美"] });
  assert.ok(score <= 35);
});

test("pickCandidates 返回 3 位且按分数降序", () => {
  const roster = [full,
    { ...full, id: 3, name: "甲", tracks: ["音乐"], portrait: "" },
    { ...full, id: 4, name: "乙", tracks: ["广告代言"] },
    { ...full, id: 5, name: "丙", tracks: ["古装"], portrait: "" }];
  const picked = pickCandidates(roster, { scene: "广告代言", keywords: ["清冷"] });
  assert.equal(picked.length, 3);
  assert.ok(picked[0].score >= picked[1].score && picked[1].score >= picked[2].score);
});
