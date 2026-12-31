// 明星护照（旗舰舞台右侧悬浮玻璃卡组）：只展示真实档案字段。
// 一致性未体检（consistency=null）就明确写「待体检」，绝不编分数；
// 资产完整度按 8 项真实字段齐备度计算，缺什么列什么。
import { escapeHtml } from "./utils.js";

const nonEmpty = (value) => {
  if (Array.isArray(value)) return value.some((item) => nonEmpty(item));
  if (value && typeof value === "object") return Object.keys(value).length > 0;
  return String(value ?? "").trim().length > 0;
};

/** 完整度检查项：[中文缺项名, 取值函数]，共 8 项。 */
const CHECKS = [
  ["定妆照", (star) => star.portrait],
  ["标志特征", (star) => star.dna?.signature],
  ["主色", (star) => star.dna?.palette],
  ["音色", (star) => star.voice?.timbre],
  ["人设性格", (star) => star.persona?.personality],
  ["赛道", (star) => star.tracks],
  ["授权状态", (star) => star.licenseStatus],
  ["权利说明", (star) => star.rights],
];

/**
 * 资产完整度（纯函数）：按 8 项真实字段是否齐备计算。
 * @returns {{percent:number, missing:string[]}} percent 为 0–100 整数，
 *          missing 为缺失项的中文名（齐备时为空数组）。
 */
export function assetCompleteness(star) {
  const missing = CHECKS
    .filter(([, pick]) => !nonEmpty(pick(star || {})))
    .map(([label]) => label);
  const percent = Math.round(((CHECKS.length - missing.length) / CHECKS.length) * 100);
  return { percent, missing };
}

function starCode(star) {
  const id = star?.id;
  return typeof id === "number" || /^\d+$/.test(String(id ?? ""))
    ? `VS-${String(id).padStart(3, "0")}`
    : `VS-${id ?? "—"}`;
}

/**
 * 渲染明星护照进 #passportPanel（容器由 index.html 提供）。
 * star 为空时显示诚实的空状态；state 可缺省。
 */
export function renderPassport(star, state) {
  const panel = document.querySelector("#passportPanel");
  if (!panel) return;
  if (!star) {
    panel.innerHTML = `
      <div class="pp-card pp-empty">
        <p class="pp-eyebrow">STAR PASSPORT</p>
        <p class="pp-value">尚未选择明星</p>
        <p class="pp-note">从艺人部选一位登台，这里会显示其资产护照。</p>
      </div>`;
    return;
  }

  const { percent, missing } = assetCompleteness(star);
  const tracks = Array.isArray(star.tracks) ? star.tracks.filter(Boolean).join(" / ") : star.tracks;
  const consistency = typeof star.consistency === "number" ? star.consistency : null;
  const look = state?.activeLooks?.[star.id];
  const version = look ? (look.name || "已保存造型") : "V1.0 初始档案";

  panel.innerHTML = `
    <div class="pp-card pp-head-card">
      <p class="pp-eyebrow">STAR PASSPORT <span>明星护照</span></p>
      <h2 class="pp-name">${escapeHtml(star.name || "未命名明星")}</h2>
      <p class="pp-id">${escapeHtml(starCode(star))}</p>
      <dl class="pp-rows">
        <div><dt>赛道</dt><dd>${escapeHtml(tracks || "未填写")}</dd></div>
        <div><dt>角色</dt><dd>${escapeHtml(star.role || "未填写")}</dd></div>
        ${star.ageFeel ? `<div><dt>年龄感</dt><dd>${escapeHtml(star.ageFeel)}</dd></div>` : ""}
      </dl>
    </div>

    <div class="pp-card">
      <p class="pp-label">资产完整度 <span>ASSET COMPLETENESS</span></p>
      <div class="pp-meter-row">
        <div class="pp-meter" role="img" aria-label="资产完整度 ${percent}%">
          <span class="pp-meter-fill" style="width:${percent}%"></span>
        </div>
        <b class="pp-percent">${percent}%</b>
      </div>
      <p class="pp-note">${missing.length
        ? `还缺：${escapeHtml(missing.join("、"))}`
        : "8 项档案字段齐备"}</p>
    </div>

    <div class="pp-card">
      <p class="pp-label">一致性 <span>CONSISTENCY</span></p>
      ${consistency != null
        ? `<p class="pp-score">${escapeHtml(consistency)}<small> / 100 · 已体检</small></p>`
        : `<p class="pp-pending">待体检</p>
           <p class="pp-note">尚未做一致性体检，不预估分数。</p>
           <button type="button" class="pp-btn" data-action="goto-qc">去品控部体检</button>`}
      <dl class="pp-rows pp-rows-gap">
        <div><dt>身份锁定</dt><dd>${star.portrait
          ? "定妆照已锁定锚点"
          : "待定妆 · 尚无锚点图"}</dd></div>
        ${star.dna?.signature
          ? `<div><dt>标志特征</dt><dd>${escapeHtml(star.dna.signature)}</dd></div>` : ""}
        ${star.dna?.palette
          ? `<div><dt>主色</dt><dd>${escapeHtml(star.dna.palette)}</dd></div>` : ""}
      </dl>
    </div>

    <div class="pp-card">
      <p class="pp-label">授权与权利 <span>RIGHTS &amp; LICENSE</span></p>
      <dl class="pp-rows">
        <div><dt>授权状态</dt><dd>${escapeHtml(star.licenseStatus || "未填写")}</dd></div>
        <div><dt>权利</dt><dd>${escapeHtml(star.rights || "未填写")}</dd></div>
        <div><dt>版本</dt><dd>${escapeHtml(version)}</dd></div>
      </dl>
    </div>`;
}

/**
 * 绑定护照内交互：data-action="goto-qc" 点击切到品控部（复用导航按钮）。
 * 重复调用不重复绑定。
 */
export function initPassport({ state } = {}) {
  void state; // 预留：当前交互只需导航，state 由 renderPassport 消费
  const panel = document.querySelector("#passportPanel");
  if (!panel || panel.dataset.passportBound) return;
  panel.dataset.passportBound = "1";
  panel.addEventListener("click", (event) => {
    const trigger = event.target.closest('[data-action="goto-qc"]');
    if (!trigger || !panel.contains(trigger)) return;
    document.querySelector('#nav [data-view="qc"]')?.click();
  });
}
