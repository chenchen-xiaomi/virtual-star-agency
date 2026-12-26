// 艺人部：100 位 AI 明星名册搜索/赛道筛选，点选上舞台。
import { $, $$, escapeHtml, unique } from "./utils.js";

export function artistCardHtml(star) {
  return `<article class="artist-card" data-id="${star.id}">
    <div class="cover"><span>${escapeHtml(star.name[0])}</span><small>待定妆 · 档案袋</small></div>
    <div class="body"><h3>${escapeHtml(star.name)}</h3>
    <p>${escapeHtml(star.track)} · ${escapeHtml(star.gender)} · ${escapeHtml(star.age)}<br>
    ${escapeHtml(star.temperament)} · ${escapeHtml(star.mark)}<br>${escapeHtml(star.persona)}</p></div>
  </article>`;
}

export function initRoster({ state, onSelect }) {
  function renderArtists() {
    const query = $("#artistSearch").value.trim();
    const track = $("#trackFilter").value;
    $("#artistGrid").innerHTML = state.roster
      .filter((star) =>
        (!track || star.track === track) &&
        (!query || JSON.stringify(star).includes(query)))
      .map(artistCardHtml)
      .join("");
    $$(".artist-card").forEach((card) => {
      card.addEventListener("click", () => {
        const star = state.roster.find((item) => item.id === +card.dataset.id);
        if (star) onSelect(star);
      });
    });
  }

  function initTrackOptions() {
    const tracks = unique(state.roster.map((star) => star.track));
    $("#trackFilter").innerHTML =
      '<option value="">全部赛道</option>' +
      tracks.map((track) => `<option>${escapeHtml(track)}</option>`).join("");
    $("#scoutTrack").innerHTML =
      tracks.map((track) => `<option>${escapeHtml(track)}</option>`).join("");
  }

  $("#artistSearch").addEventListener("input", renderArtists);
  $("#trackFilter").addEventListener("change", renderArtists);
  return { renderArtists, initTrackOptions };
}
