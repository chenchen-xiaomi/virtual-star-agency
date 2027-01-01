// 艺人部：AI 明星名册（杂志封面卡）搜索/赛道文字索引筛选，点选上舞台。
// 数据以 Space 版为准（space-roster.json，portrait/portraitStatus）；
// 若入口仍加载旧 roster.json，这里自升级为新数据（入口改读新文件后自动跳过）。
// 渲染兼容新旧两种 schema，缺定妆照显示档案袋封面待定妆，不用占位图冒充。
import { $, $$, escapeHtml, unique } from "./utils.js";
import { imageSrc } from "./library.js";

/** 明星展示字段归一化（Space 新 schema 与旧 schema 通吃）。 */
export function starView(star) {
  const tracks = Array.isArray(star.tracks) && star.tracks.length
    ? star.tracks
    : [star.track].filter(Boolean);
  return {
    id: star.id,
    name: star.name || "",
    tracks,
    scene: star.scene || tracks[0] || "",
    style: star.style || "",
    role: star.role || star.track || "",
    ageFeel: star.ageFeel || star.age || "",
    gender: star.gender || "",
    temperament: star.dna?.temperament || star.temperament || "",
    signature: star.dna?.signature || star.mark || "",
    palette: star.dna?.palette || star.color || "",
    tagline: star.tagline || (typeof star.persona === "string" ? star.persona : ""),
    personality: star.persona?.personality || (typeof star.persona === "string" ? star.persona : ""),
    catchphrase: star.persona?.catchphrase || "",
    voice: star.voice?.timbre || (typeof star.voice === "string" ? star.voice : ""),
    gigs: star.gigs || tracks.join(" / "),
    licenseStatus: star.licenseStatus || star.rights || "",
    consistency: typeof star.consistency === "number" ? star.consistency : null,
    portrait: imageSrc(star.portrait),
    portraitStatus: star.portraitStatus || (imageSrc(star.portrait) ? "已生成" : "待生成"),
    rights: star.rights || "",
  };
}

/** 一致性星级（有真实分数才显示星，无分数明确标待体检，不编造）。 */
function starsHtml(consistency) {
  if (consistency == null) return `<span>一致性待体检</span>`;
  const filled = Math.max(0, Math.min(5, Math.round(consistency / 20)));
  return `<span class="stars" title="一致性 ${consistency}">${"★".repeat(filled)}${"☆".repeat(5 - filled)}</span>`;
}

/**
 * 明星卡：3:4 杂志封面——定妆照全出血/档案袋封面，艺名衬线压图，
 * hover 浮现「上舞台 / 派通告」，当前登台者金色细框 + 印章。
 */
export function artistCardHtml(star, currentId = null) {
  const view = starView(star);
  const cover = view.portrait
    ? `<div class="cover"><img src="${escapeHtml(view.portrait)}" alt="${escapeHtml(view.name)} 定妆照" loading="lazy"></div>`
    : `<div class="cover dossier">
         <span class="no">No.${String(view.id).padStart(3, "0")}</span>
         <span class="seal">待定妆</span>
         <span class="dossier-eyebrow">ARTIST DOSSIER</span>
         <span class="initial">${escapeHtml(view.name[0] || "星")}</span>
       </div>`;
  const trackLine = [view.scene, view.style, view.ageFeel].filter(Boolean).join(" · ") || view.role;
  return `<article class="artist-card${String(view.id) === String(currentId) ? " current" : ""}" data-id="${escapeHtml(view.id)}" tabindex="0">
    ${cover}
    <div class="shade"></div>
    <div class="body">
      <h3>${escapeHtml(view.name)}</h3>
      <p class="track-line">${escapeHtml(trackLine)}</p>
      <p class="persona-line">${escapeHtml(view.tagline || view.temperament)}</p>
      <div class="card-foot">${starsHtml(view.consistency)}<span>${escapeHtml(view.licenseStatus)}</span></div>
    </div>
    <div class="actions">
      <button class="primary" data-action="stage">上舞台</button>
      <button data-action="gigs">派通告</button>
    </div>
  </article>`;
}

export function initRoster({ state, onSelect }) {
  let styleFilter = "";
  function allTracks() {
    return unique(state.roster.flatMap((star) => starView(star).tracks));
  }

  function renderTrackIndex() {
    const rail = $("#trackIndex");
    if (!rail) return;
    const current = $("#trackFilter").value;
    const items = ["", ...allTracks()];
    rail.innerHTML = items.map((track) => {
      const count = track
        ? state.roster.filter((star) => starView(star).tracks.includes(track)).length
        : state.roster.length;
      return `<button class="${track === current ? "on" : ""}" data-track="${escapeHtml(track)}">${escapeHtml(track || "全部")}<small>${count}</small></button>`;
    }).join("");
    $$("#trackIndex button").forEach((button) => {
      button.addEventListener("click", () => {
        $("#trackFilter").value = button.dataset.track;
        renderArtists();
      });
    });
    const styleRail = $("#styleIndex");
    if (styleRail) {
      const styles = unique(state.roster.map((star) => starView(star).style).filter(Boolean));
      styleRail.innerHTML = ["", ...styles].map((style) => {
        const count = style
          ? state.roster.filter((star) => starView(star).style === style).length
          : state.roster.length;
        return `<button class="${style === styleFilter ? "on" : ""}" data-style="${escapeHtml(style)}">${escapeHtml(style || "全部风格")}<small>${count}</small></button>`;
      }).join("");
      $$("#styleIndex button").forEach((button) => {
        button.addEventListener("click", () => {
          styleFilter = button.dataset.style;
          renderArtists();
        });
      });
    }
  }

  function renderArtists() {
    const query = $("#artistSearch").value.trim();
    const track = $("#trackFilter").value;
    const list = state.roster.filter((star) =>
      (!track || starView(star).tracks.includes(track)) &&
      (!styleFilter || starView(star).style === styleFilter) &&
      (!query || JSON.stringify(star).includes(query)));
    const withPortrait = state.roster.filter((star) => starView(star).portrait).length;
    const countEl = $("#artistCount");
    if (countEl) {
      countEl.textContent =
        `共 ${state.roster.length} 位 · 定妆照已生成 ${withPortrait} 位 · 当前显示 ${list.length} 位`;
    }
    renderTrackIndex();
    $("#artistGrid").innerHTML = list.length
      ? list.map((star) => artistCardHtml(star, state.current?.id)).join("")
      : `<div class="empty-state"><b>名册里没有这一位</b>换个艺名、气质或赛道再找。</div>`;
    $$(".artist-card").forEach((card) => {
      const star = () => state.roster.find((item) => String(item.id) === card.dataset.id);
      card.addEventListener("click", (event) => {
        const action = event.target.closest("[data-action]")?.dataset.action;
        if (action === "gigs") {
          document.querySelector('#nav [data-view="gigs"]')?.click();
          return;
        }
        const picked = star();
        if (picked) onSelect(picked);
      });
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { const picked = star(); if (picked) onSelect(picked); }
      });
    });
  }

  function initTrackOptions() {
    const tracks = allTracks();
    $("#trackFilter").innerHTML =
      '<option value="">全部赛道</option>' +
      tracks.map((track) => `<option>${escapeHtml(track)}</option>`).join("");
    $("#scoutTrack").innerHTML =
      tracks.map((track) => `<option>${escapeHtml(track)}</option>`).join("");
    renderTrackIndex();
  }

  // 数据自升级：旧 schema（无 tracks 数组）-> Space 百星，保留用户自建明星。
  async function upgradeData() {
    const isSpaceSchema = state.roster.some((star) => Array.isArray(star.tracks));
    if (isSpaceSchema) return;
    try {
      const spaceRoster = await fetch("data/space-roster.json")
        .then((r) => (r.ok ? r.json() : null));
      if (!Array.isArray(spaceRoster) || !spaceRoster.length) return;
      const known = new Set(spaceRoster.map((star) => String(star.id)));
      const userStars = (state.userStars || [])
        .filter((star) => !known.has(String(star.id)));
      state.roster = [...spaceRoster, ...userStars];
      initTrackOptions();
      renderArtists();
      document.dispatchEvent(new CustomEvent("roster-upgraded"));
    } catch { /* 无新数据时保持旧名册 */ }
  }

  document.addEventListener("portrait-generated", renderArtists);
  $("#artistSearch").addEventListener("input", renderArtists);
  $("#trackFilter").addEventListener("change", renderArtists);
  (function waitAndUpgrade(tries = 0) {
    if (state.roster.length || tries > 25) return upgradeData();
    setTimeout(() => waitAndUpgrade(tries + 1), 200);
  })();
  return { renderArtists, initTrackOptions };
}
