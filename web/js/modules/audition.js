// 通告试镜间：品牌 brief → 三位明星同场试镜 → 可解释适配分 → 确认选角单。
// 评分只用真实档案字段（赛道/气质/人设/tagline/定妆照/授权状态），
// 绝不编造粉丝数、报价或一致性分数；报价一律「待经纪确认」。

import { $, escapeHtml } from "./utils.js";
import { assetCompleteness } from "./passport.js";

export const CASTINGS_KEY = "vsa-castings";

// 场景词 → 档案里可能出现的等价说法（tracks / role 两处都查）。
const SCENE_ALIASES = {
  短剧: ["短剧"],
  广告代言: ["广告代言", "代言"],
  音乐: ["音乐", "歌手"],
  直播带货: ["直播带货", "直播"],
  游戏IP: ["游戏IP", "游戏NPC", "IP衍生", "游戏", "IP"],
  古装: ["古装", "仙侠"],
  年代剧: ["年代剧", "年代"],
};

const DEFAULT_BRIEF = {
  scene: "广告代言",
  text: "示例 brief：高端美妆品牌年度代言，需要清冷大气、有记忆点的面孔，拍平面大片与 15 秒短片。（可直接改成你的真实需求）",
  keywords: ["清冷", "大气"],
};

/**
 * 真实可解释评分（纯函数）。
 * 赛道匹配 +38；气质/人设/tagline 命中关键词每个 +12（上限 24）；
 * 有定妆照 +18；licenseStatus=可授权 +10；资产完整度按比例最高 +10。满分 100。
 */
export function scoreCandidate(star, brief = {}) {
  const scene = String(brief.scene || "").trim();
  const keywords = [...new Set((brief.keywords || []).map((k) => String(k).trim()).filter(Boolean))];
  const reasons = [];
  let score = 0;

  if (scene) {
    const aliases = SCENE_ALIASES[scene] || [scene];
    const tracks = Array.isArray(star?.tracks) ? star.tracks : [];
    const role = String(star?.role || "");
    const trackIdx = tracks.findIndex((t) => aliases.some((a) => String(t).includes(a) || a.includes(String(t))));
    const roleHit = aliases.find((a) => role.includes(a));
    if (trackIdx >= 0 || roleHit) {
      // 主赛道满分，副赛道略低，拉开真实区分度。
      const trackScore = trackIdx === 0 ? 38 : trackIdx > 0 ? 32 : 30;
      score += trackScore;
      reasons.push(trackIdx >= 0
        ? `赛道匹配：${trackIdx === 0 ? "主赛道" : "副赛道"}含「${tracks[trackIdx]}」（+${trackScore}）`
        : `角色匹配：定位含「${scene}」（+${trackScore}）`);
    } else {
      reasons.push(`赛道未直接匹配「${scene}」（+0）`);
    }
  }

  // 关键词命中位置权重不同：气质字段最贴合，其次人设，再次 tagline。
  const fields = [
    ["气质", String(star?.dna?.temperament || ""), 12],
    ["人设", String(star?.persona?.personality || ""), 8],
    ["tagline", String(star?.tagline || ""), 5],
  ];
  let keywordScore = 0;
  for (const keyword of keywords) {
    const hit = fields.find(([, text]) => text.includes(keyword));
    if (!hit) continue;
    const [fieldName, , weight] = hit;
    if (keywordScore < 24) {
      const gained = Math.min(weight, 24 - keywordScore);
      keywordScore += gained;
      reasons.push(`${fieldName}命中关键词「${keyword}」（+${gained}）`);
    } else {
      reasons.push(`${fieldName}命中关键词「${keyword}」（关键词分已达上限 24）`);
    }
  }
  score += Math.min(keywordScore, 24);
  if (keywords.length && keywordScore === 0) {
    reasons.push("气质/人设/tagline 未命中 brief 关键词（+0）");
  }

  if (star?.portrait) {
    score += 18;
    reasons.push("已有定妆照，可直接上镜比对（+18）");
  } else {
    reasons.push("尚无定妆照，待定妆（+0）");
  }

  if (star?.licenseStatus === "可授权") {
    score += 10;
    reasons.push("授权状态：可授权（+10）");
  } else {
    reasons.push(`授权状态：${star?.licenseStatus || "未标注"}（+0）`);
  }

  const completeness = assetCompleteness(star).percent;
  const completenessScore = Math.round(completeness / 10);
  score += completenessScore;
  reasons.push(`资产完整度 ${completeness}%（+${completenessScore}）`);

  return { score: Math.max(0, Math.min(100, score)), reasons };
}

function roleGroup(star) {
  return String(star?.role || "").split("·")[0].trim() || (star?.tracks || [])[0] || "";
}

function genderHint(star) {
  const text = `${star?.role || ""} ${star?.tagline || ""}`;
  if (/女主|女总裁|女医生|千金|她/.test(text)) return "f";
  if (/男主|男模|他/.test(text)) return "m";
  return "";
}

/**
 * 按适配分选候选人，并尽量让角色组别/性别不重复：
 * 贪心挑选时对与已选同组别扣 8 分、同性别提示扣 4 分做排序惩罚，
 * 最终展示仍按真实分数降序。返回 [{ star, score, reasons }]。
 */
export function pickCandidates(roster, brief = {}, n = 3) {
  const scored = (Array.isArray(roster) ? roster : [])
    .map((star) => ({ star, ...scoreCandidate(star, brief) }))
    .sort((a, b) => b.score - a.score || String(a.star.name).localeCompare(String(b.star.name), "zh"));
  const picked = [];
  const rest = [...scored];
  while (picked.length < n && rest.length) {
    let bestIdx = 0;
    let bestValue = -Infinity;
    rest.forEach((cand, idx) => {
      let value = cand.score;
      if (picked.some((p) => roleGroup(p.star) === roleGroup(cand.star))) value -= 8;
      const hint = genderHint(cand.star);
      if (hint && picked.some((p) => genderHint(p.star) === hint)) value -= 4;
      if (value > bestValue) { bestValue = value; bestIdx = idx; }
    });
    picked.push(rest.splice(bestIdx, 1)[0]);
  }
  return picked.sort((a, b) => b.score - a.score);
}

function loadCastings() {
  try {
    const list = JSON.parse(globalThis.localStorage?.getItem(CASTINGS_KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function castingText(record) {
  return [
    "虚拟明星经纪平台 · 选角确认单",
    "——————————————",
    `明星：${record.name}（ID ${record.starId}）`,
    `通告场景：${record.scene}`,
    `Brief：${record.brief || "（未填写）"}`,
    `关键词：${(record.keywords || []).join("、") || "（无）"}`,
    `适配分：${record.score} / 100（按赛道/气质/定妆照/授权状态真实计算）`,
    `授权范围：${record.licenseScope}`,
    `授权期限：${record.months} 个月`,
    "报价：待经纪确认",
    `确认时间：${record.at}`,
    "",
    "注：纯虚构 AI 明星资产；成片须标注 AI 生成。",
  ].join("\n");
}

/**
 * 接线试镜间。state.roster 可能在 init 时为空，render() 时才读取，
 * 数据加载完成后由 main.js 调用返回的 render()。
 */
export function initAudition({ state, toast, onSelectStar } = {}) {
  const view = $("#view-audition");
  if (!view) return { render() {} };

  const els = {
    scene: $("#briefScene", view),
    text: $("#briefText", view),
    keywords: $("#briefKeywords", view),
    run: $("#auditionRun", view),
    stage: $("#auditionStage", view),
    result: $("#auditionResult", view),
    scope: $("#licenseScope", view),
    months: $("#licenseMonths", view),
    confirm: $("#confirmCasting", view),
    exportBtn: $("#exportCasting", view),
  };

  let candidates = [];
  let lastCasting = loadCastings().at(-1) || null;

  // 默认示例 brief：只在表单为空时填，并明确标注可改。
  if (els.scene && !els.scene.value) els.scene.value = DEFAULT_BRIEF.scene;
  if (els.text && !els.text.value.trim()) els.text.value = DEFAULT_BRIEF.text;
  if (els.keywords && !els.keywords.value.trim()) els.keywords.value = DEFAULT_BRIEF.keywords.join("，");
  if (els.text && !$(".audition-example-note", view)) {
    const note = document.createElement("p");
    note.className = "audition-example-note";
    note.textContent = "当前为示例 brief，可直接修改场景、需求与关键词后重新试镜。";
    els.text.insertAdjacentElement("beforebegin", note);
  }

  const readBrief = () => ({
    scene: els.scene?.value || DEFAULT_BRIEF.scene,
    text: els.text?.value.trim() || "",
    keywords: (els.keywords?.value || "").split(/[,，、\s]+/).map((k) => k.trim()).filter(Boolean),
  });

  function capsuleHtml(cand, index, recommendedIdx, roster, slot = index) {
    const { star, score, reasons } = cand;
    const recommended = index === recommendedIdx;
    const portrait = star.portrait
      ? `<img class="capsule-img" src="${escapeHtml(star.portrait)}" alt="${escapeHtml(star.name)}定妆照" loading="lazy">`
      : `<div class="capsule-archive"><span class="capsule-archive-name">${escapeHtml(star.name)}</span><span>档案袋 · 待定妆</span></div>`;
    const options = roster.map((s) =>
      `<option value="${escapeHtml(s.id)}"${String(s.id) === String(star.id) ? " selected" : ""}>${escapeHtml(s.name)} · ${escapeHtml((s.tracks || []).join("/"))}</option>`,
    ).join("");
    return `
    <article class="capsule${recommended ? " recommended" : ""}" data-index="${index}">
      ${recommended ? `<div class="capsule-seal" aria-label="推荐">推荐<span>RECOMMENDED</span></div>` : ""}
      <div class="capsule-glass">
        ${portrait}
        <div class="capsule-shine" aria-hidden="true"></div>
      </div>
      <div class="capsule-base" aria-hidden="true"></div>
      <div class="capsule-card">
        <p class="capsule-eyebrow">CANDIDATE ${"ABC"[slot] || slot + 1}${recommended ? " · 推荐" : ""}</p>
        <h3 class="capsule-name">${escapeHtml(star.name)}</h3>
        <p class="capsule-role">${escapeHtml(star.role || (star.tracks || []).join(" / "))}</p>
        <div class="capsule-score">
          <span class="capsule-score-num">${score}</span>
          <span class="capsule-score-label">适配分 / 100</span>
          <span class="capsule-score-bar"><i style="width:${score}%"></i></span>
        </div>
        <ul class="capsule-reasons">${reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
        <p class="capsule-license">授权状态：${escapeHtml(star.licenseStatus || "未标注")} · ${escapeHtml(star.rights || "纯虚构形象")}</p>
        <label class="capsule-swap">换一位候选人
          <select class="capsule-swap-select" data-index="${index}">${options}</select>
        </label>
        <button type="button" class="capsule-stage-btn" data-index="${index}">上舞台看造型</button>
      </div>
    </article>`;
  }

  function renderCapsules(roster) {
    if (!els.stage) return;
    if (!candidates.length) {
      els.stage.innerHTML = `<p class="audition-empty">名册数据加载中，加载完成后自动开镜。</p>`;
      return;
    }
    const recommendedIdx = candidates.reduce((best, c, i) => (c.score > candidates[best].score ? i : best), 0);
    // 推荐者站 C 位（中间舱升起），其余按分数分列两侧。
    const slots = candidates.length === 3
      ? (() => { const rest = candidates.map((_, i) => i).filter((i) => i !== recommendedIdx); return [rest[0], recommendedIdx, rest[1]]; })()
      : candidates.map((_, i) => i);
    els.stage.innerHTML = slots.map((candIdx, slot) =>
      capsuleHtml(candidates[candIdx], candIdx, recommendedIdx, roster, slot)).join("");
  }

  function render() {
    const roster = Array.isArray(state?.roster) ? state.roster : [];
    if (!roster.length) {
      candidates = [];
      renderCapsules(roster);
      return;
    }
    candidates = pickCandidates(roster, readBrief(), 3);
    renderCapsules(roster);
  }

  els.run?.addEventListener("click", () => {
    render();
    if (candidates.length) toast?.(`试镜完成：已按「${readBrief().scene}」选出 ${candidates.length} 位候选人`);
  });

  els.stage?.addEventListener("change", (event) => {
    const select = event.target.closest(".capsule-swap-select");
    if (!select) return;
    const roster = Array.isArray(state?.roster) ? state.roster : [];
    const index = Number(select.dataset.index);
    const star = roster.find((s) => String(s.id) === select.value);
    if (!star || !candidates[index]) return;
    const brief = readBrief();
    const duplicateIdx = candidates.findIndex((c, i) => i !== index && String(c.star.id) === String(star.id));
    if (duplicateIdx >= 0) {
      // 换到已在场的人时两舱互换，避免同一个人占两舱。
      const other = candidates[index].star;
      candidates[duplicateIdx] = { star: other, ...scoreCandidate(other, brief) };
    }
    candidates[index] = { star, ...scoreCandidate(star, brief) };
    candidates.sort((a, b) => b.score - a.score);
    renderCapsules(roster);
  });

  els.stage?.addEventListener("click", (event) => {
    const btn = event.target.closest(".capsule-stage-btn");
    if (!btn) return;
    const cand = candidates[Number(btn.dataset.index)];
    if (cand) onSelectStar?.(cand.star);
  });

  els.confirm?.addEventListener("click", () => {
    if (!candidates.length) {
      toast?.("还没有候选人，先开始试镜");
      return;
    }
    const brief = readBrief();
    const winner = candidates.reduce((best, c) => (c.score > best.score ? c : best), candidates[0]);
    const record = {
      starId: winner.star.id,
      name: winner.star.name,
      scene: brief.scene,
      brief: brief.text,
      keywords: brief.keywords,
      licenseScope: els.scope?.value || "未指定",
      months: Number(els.months?.value || 12),
      score: winner.score,
      at: new Date().toISOString(),
    };
    const list = loadCastings();
    list.push(record);
    try {
      globalThis.localStorage?.setItem(CASTINGS_KEY, JSON.stringify(list));
    } catch {
      toast?.("本地存储不可用，确认单未能保存");
    }
    lastCasting = record;
    if (els.result) {
      els.result.innerHTML = `
      <div class="casting-sheet">
        <p class="casting-eyebrow">CASTING CONFIRMED · 选角确认单</p>
        <h3>${escapeHtml(record.name)}</h3>
        <dl>
          <div><dt>通告场景</dt><dd>${escapeHtml(record.scene)}</dd></div>
          <div><dt>Brief</dt><dd>${escapeHtml(record.brief || "（未填写）")}</dd></div>
          <div><dt>关键词</dt><dd>${escapeHtml(record.keywords.join("、") || "（无）")}</dd></div>
          <div><dt>适配分</dt><dd>${record.score} / 100</dd></div>
          <div><dt>授权范围</dt><dd>${escapeHtml(record.licenseScope)} · ${record.months} 个月</dd></div>
          <div><dt>报价</dt><dd>待经纪确认</dd></div>
          <div><dt>确认时间</dt><dd>${escapeHtml(new Date(record.at).toLocaleString("zh-CN"))}</dd></div>
        </dl>
      </div>`;
    }
    toast?.(`已确认选角：${record.name}（报价待经纪确认）`);
  });

  els.exportBtn?.addEventListener("click", () => {
    const record = lastCasting || loadCastings().at(-1);
    if (!record) {
      toast?.("还没有确认单，先确认选角再导出");
      return;
    }
    const blob = new Blob([castingText(record)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `选角单-${record.name}.txt`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  render();
  return { render };
}
