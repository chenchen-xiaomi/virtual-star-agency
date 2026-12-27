// 玻璃造型抽屉：点人物热区打开对应分类（桌面右侧滑入 / 移动端底部上滑），
// 点选参考条目组装配方，配方条可单件移除；抽屉打开时舞台人物避让。
import { $, $$, escapeHtml, unique } from "./utils.js";
import { refCardHtml, bindRefCards, refCategory } from "./library.js";

/** 人物部位 -> 参考资产库分类（中文标签，与 Space 参考库 categoryLabel 一致）。 */
export const PART_CATEGORY = { 脸: "妆容", 发型: "发型", 服装: "服装", 鞋包: "配饰" };

export function initDrawer({ state, toast }) {
  function renderRecipe() {
    const count = $("#recipeCount");
    if (count) count.textContent = state.recipe.length;
    const chips = $("#recipeChips");
    if (chips) {
      chips.innerHTML = state.recipe.map((item) =>
        `<span class="recipe-chip"><small>${escapeHtml(refCategory(item))}</small>${escapeHtml(item.name)}
           <button data-remove="${escapeHtml(item.id)}" aria-label="移除 ${escapeHtml(item.name)}">×</button></span>`
      ).join("");
      $$("#recipeChips [data-remove]").forEach((button) => {
        button.addEventListener("click", () => {
          state.recipe = state.recipe.filter(
            (item) => String(item.id) !== button.dataset.remove);
          $$(`.ref-card[data-id="${CSS.escape(button.dataset.remove)}"]`)
            .forEach((el) => el.classList.remove("picked"));
          const lookRecipe = $("#lookRecipe");
          if (lookRecipe) {
            lookRecipe.textContent = state.recipe.length
              ? state.recipe.map((item) => item.name).join(" + ")
              : "未组装配方";
          }
          renderRecipe();
        });
      });
    }
    const empty = $("#recipeEmpty");
    if (empty) empty.style.display = state.recipe.length ? "none" : "";
    const current = $("#drawerCurrent");
    if (current) {
      current.innerHTML = state.recipe.length
        ? `已选 <b>${state.recipe.length} 件</b> · ${escapeHtml(state.recipe.map((i) => i.name).join(" + "))}`
        : "尚未组装配方";
    }
  }

  function renderDrawer() {
    const categories = unique(state.refs.map(refCategory));
    if (categories.length && !categories.includes(state.drawerCat)) {
      state.drawerCat = categories.includes("服装") ? "服装" : categories[0];
    }
    $("#drawerTabs").innerHTML = categories
      .map((category) =>
        `<button class="${category === state.drawerCat ? "on" : ""}" data-c="${escapeHtml(category)}">${escapeHtml(category)}</button>`)
      .join("");
    $$("#drawerTabs button").forEach((button) => {
      button.addEventListener("click", () => {
        state.drawerCat = button.dataset.c;
        renderDrawer();
      });
    });
    const title = $("#drawerTitle");
    if (title) title.textContent = `${state.drawerCat} · 造型抽屉`;
    const picked = new Set(state.recipe.map((item) => String(item.id)));
    const list = state.refs.filter((ref) => refCategory(ref) === state.drawerCat);
    $("#drawerGrid").innerHTML = list.length
      ? list.map((ref) => refCardHtml(ref, picked.has(String(ref.id)))).join("")
      : `<div class="empty-state"><b>该分类暂无条目</b>参考资产补充后会出现在这里。</div>`;
    bindRefCards("#drawerGrid", { state, toast });
    renderRecipe();
  }

  function setOpen(open) {
    $("#drawer").classList.toggle("open", open);
    $("#stage")?.classList.toggle("drawer-open", open);
  }

  function openForPart(part) {
    state.drawerCat = PART_CATEGORY[part] || state.drawerCat;
    renderDrawer();
    setOpen(true);
  }

  $("#closeDrawer").addEventListener("click", () => setOpen(false));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setOpen(false);
  });
  document.addEventListener("recipe-change", renderRecipe);
  document.addEventListener("refs-upgraded", renderDrawer);
  return { renderDrawer, openForPart };
}
