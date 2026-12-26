// 参考资产库：十二类统一分类、跨类搜索、点选入配方。
import { $, $$, escapeHtml, unique } from "./utils.js";

export function refCardHtml(item) {
  return `<article class="ref-card" data-id="${escapeHtml(item.id)}">
    <div class="ref-thumb">${escapeHtml(item.name[0])}</div>
    <b>${escapeHtml(item.name)}</b>
    <small>${escapeHtml(item.category)} · ${escapeHtml(item.status)}</small>
  </article>`;
}

/** 给作用域内的参考卡绑定点选入配方（抽屉与资产库共用）。 */
export function bindRefCards(scope, { state, toast }) {
  $$(`${scope} .ref-card`).forEach((card) => {
    card.addEventListener("click", () => {
      const item = state.refs.find((ref) => ref.id === card.dataset.id);
      if (!item) return;
      if (!state.recipe.some((picked) => picked.id === item.id)) state.recipe.push(item);
      $("#lookRecipe").textContent = state.recipe.map((picked) => picked.name).join(" + ");
      toast(`已加入配方：${item.name}`);
    });
  });
}

export function initLibrary({ state, toast }) {
  function renderRefs() {
    const categories = ["全部", ...unique(state.refs.map((ref) => ref.category))];
    $("#refCats").innerHTML = categories.map((category) => {
      const count = category === "全部"
        ? ""
        : ` ${state.refs.filter((ref) => ref.category === category).length}`;
      return `<button class="${category === state.refCat ? "on" : ""}" data-c="${escapeHtml(category)}">${escapeHtml(category)}${count}</button>`;
    }).join("");
    $$("#refCats button").forEach((button) => {
      button.addEventListener("click", () => {
        state.refCat = button.dataset.c;
        renderRefs();
      });
    });

    const query = $("#refSearch").value.trim();
    $("#refGrid").innerHTML = state.refs
      .filter((ref) =>
        (state.refCat === "全部" || ref.category === state.refCat) &&
        (!query || ref.name.includes(query) || ref.category.includes(query)))
      .map(refCardHtml)
      .join("");
    bindRefCards("#refGrid", { state, toast });
  }

  $("#refSearch").addEventListener("input", renderRefs);
  return { renderRefs };
}
