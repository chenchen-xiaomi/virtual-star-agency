// 造型抽屉：点人物热区打开对应分类，点选参考条目组装配方。
import { $, $$, escapeHtml, unique } from "./utils.js";
import { refCardHtml, bindRefCards } from "./library.js";

/** 人物部位 -> 参考资产库分类。 */
export const PART_CATEGORY = { 脸: "妆容", 发型: "发型", 服装: "服装", 鞋包: "配饰" };

export function initDrawer({ state, toast }) {
  function renderDrawer() {
    const categories = unique(state.refs.map((ref) => ref.category));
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
    $("#drawerGrid").innerHTML = state.refs
      .filter((ref) => ref.category === state.drawerCat)
      .map(refCardHtml)
      .join("");
    bindRefCards("#drawerGrid", { state, toast });
  }

  function openForPart(part) {
    state.drawerCat = PART_CATEGORY[part] || state.drawerCat;
    renderDrawer();
    $("#drawer").classList.add("open");
  }

  $("#closeDrawer").addEventListener("click", () => $("#drawer").classList.remove("open"));
  return { renderDrawer, openForPart };
}
