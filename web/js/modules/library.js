// 参考资产库：统一分类、跨类搜索、点选入配方。
// 数据以 Space 版为准（space-reference.json + cards.json 角色卡）；
// 若入口仍加载旧 reference.json，这里自升级为新数据（入口改读新文件后自动跳过）。
import { $, $$, escapeHtml, unique } from "./utils.js";

/** 图片字段兼容读取：字符串路径，或 {src|url|image} 对象；无图返回空串。 */
export function imageSrc(value) {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value.src || value.url || value.image || "";
}

/** 参考条目分类名：新数据 categoryLabel（中文），旧数据 category 即中文。 */
export const refCategory = (item) => item.categoryLabel || item.category || "";

/**
 * 参考卡：杂志封面式全出血。有真图显示真图；未生成显示档案袋封面
 * （深灰底 + 衬线首字 + 待生成标注），不用占位图冒充。
 */
export function refCardHtml(item, picked = false) {
  const src = imageSrc(item.image);
  const category = refCategory(item);
  const status = item.status || (src ? "已生成参考图" : "待生成参考图");
  const cover = src
    ? `<div class="ref-cover"><img src="${escapeHtml(src)}" alt="${escapeHtml(item.name)}" loading="lazy"></div>`
    : `<div class="ref-cover dossier"><span class="ref-initial">${escapeHtml(item.name[0])}</span></div>`;
  return `<article class="ref-card${picked ? " picked" : ""}" data-id="${escapeHtml(item.id)}" tabindex="0" title="${escapeHtml(item.desc || item.name)}">
    ${cover}
    <span class="seal picked-seal">已选</span>
    <div class="shade"></div>
    <div class="ref-body">
      <small>${escapeHtml(category)}</small>
      <b>${escapeHtml(item.name)}</b>
      <span class="status">${escapeHtml(status)}</span>
    </div>
  </article>`;
}

/** 给作用域内的参考卡绑定点选入配方（抽屉与资产库共用），同步已选金框与配方条。 */
export function bindRefCards(scope, { state, toast }) {
  $$(`${scope} .ref-card`).forEach((card) => {
    const pick = () => {
      const item = state.refs.find((ref) => String(ref.id) === card.dataset.id);
      if (!item) return;
      if (!state.recipe.some((picked) => String(picked.id) === String(item.id))) {
        state.recipe.push(item);
      }
      $$(`.ref-card[data-id="${CSS.escape(card.dataset.id)}"]`)
        .forEach((el) => el.classList.add("picked"));
      const lookRecipe = $("#lookRecipe");
      if (lookRecipe) lookRecipe.textContent = state.recipe.map((picked) => picked.name).join(" + ");
      document.dispatchEvent(new CustomEvent("recipe-change"));
      toast(`已加入配方：${item.name}`);
    };
    card.addEventListener("click", pick);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(); }
    });
  });
}

/** cards.json 角色卡 -> 参考条目（分类「角色卡」，与抽屉/资产库同一套库存）。 */
function cardToRef(card) {
  return {
    id: `card-${card.id}`,
    category: "character-card",
    categoryLabel: "角色卡",
    name: card.title,
    tags: [card.category, ...(card.outfitTags || [])],
    desc: [card.category, card.gender, card.ageFeel, ...(card.temperament || [])].filter(Boolean).join(" · "),
    image: card.image || null,
    status: card.status === "已生成" ? "已生成参考图" : (card.status || "待生成参考图"),
    rights: card.rights || "",
  };
}

export function initLibrary({ state, toast }) {
  const pickedIds = () => new Set(state.recipe.map((item) => String(item.id)));

  function renderRefs() {
    const categories = ["全部", ...unique(state.refs.map(refCategory))];
    if (!categories.includes(state.refCat)) state.refCat = "全部";
    $("#refCats").innerHTML = categories.map((category) => {
      const count = category === "全部"
        ? state.refs.length
        : state.refs.filter((ref) => refCategory(ref) === category).length;
      return `<button class="${category === state.refCat ? "on" : ""}" data-c="${escapeHtml(category)}">${escapeHtml(category)}<small>${count}</small></button>`;
    }).join("");
    $$("#refCats button").forEach((button) => {
      button.addEventListener("click", () => {
        state.refCat = button.dataset.c;
        renderRefs();
      });
    });

    const query = $("#refSearch").value.trim();
    const picked = pickedIds();
    const list = state.refs.filter((ref) =>
      (state.refCat === "全部" || refCategory(ref) === state.refCat) &&
      (!query || JSON.stringify(ref).includes(query)));
    const withImage = state.refs.filter((ref) => imageSrc(ref.image)).length;
    const countEl = $("#refCount");
    if (countEl) {
      countEl.textContent = `共 ${state.refs.length} 条 · 参考图已生成 ${withImage} 条 · 当前显示 ${list.length} 条`;
    }
    $("#refGrid").innerHTML = list.length
      ? list.map((ref) => refCardHtml(ref, picked.has(String(ref.id)))).join("")
      : `<div class="empty-state"><b>档案袋为空</b>没有符合条件的参考条目，换个分类或关键词。</div>`;
    bindRefCards("#refGrid", { state, toast });
  }

  // 数据自升级：旧 schema（无 categoryLabel）-> Space 参考库 + 角色卡；
  // 已是新 schema 但缺角色卡时只补 cards。失败则保留现有数据，不冒充。
  async function upgradeData() {
    const isSpaceSchema = state.refs.some((ref) => ref.categoryLabel);
    const hasCards = state.refs.some((ref) => refCategory(ref) === "角色卡");
    if (isSpaceSchema && hasCards) return;
    try {
      const [spaceRefs, cards] = await Promise.all([
        isSpaceSchema
          ? Promise.resolve(null)
          : fetch("data/space-reference.json").then((r) => (r.ok ? r.json() : null)),
        // 旧库自带「角色卡」类也不能跳过：换成 Space 库后该类会消失，需 cards 补齐。
        hasCards && isSpaceSchema
          ? Promise.resolve(null)
          : fetch("data/cards.json").then((r) => (r.ok ? r.json() : null)),
      ]);
      let changed = false;
      if (Array.isArray(spaceRefs) && spaceRefs.length) {
        state.refs = spaceRefs;
        changed = true;
      }
      if (Array.isArray(cards) && cards.length &&
          !state.refs.some((ref) => refCategory(ref) === "角色卡")) {
        state.refs = [...cards.map(cardToRef), ...state.refs];
        changed = true;
      }
      if (changed) {
        renderRefs();
        document.dispatchEvent(new CustomEvent("refs-upgraded"));
      }
    } catch { /* 静态环境无新数据时保持旧库存，界面照常 */ }
  }

  $("#refSearch").addEventListener("input", renderRefs);
  // 入口 loadData 完成前 state.refs 为空，等数据就绪后再做升级判断。
  (function waitAndUpgrade(tries = 0) {
    if (state.refs.length || tries > 25) return upgradeData();
    setTimeout(() => waitAndUpgrade(tries + 1), 200);
  })();
  return { renderRefs, upgradeData };
}
