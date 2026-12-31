// 入口：加载数据并装配各模块（ES modules，无构建，静态托管）。
import { state, loadConfig } from "./modules/state.js";
import { createApiClient } from "./modules/api.js";
import { openStorage } from "./modules/storage.js";
import { createApplyLookHandler, restorePersistedState } from "./modules/generation.js";
import { $ } from "./modules/utils.js";
import { initStage } from "./modules/stage.js";
import { initDrawer } from "./modules/drawer.js";
import { initLibrary } from "./modules/library.js";
import { initRoster } from "./modules/roster.js";
import { createToast, initNav, initGigs, initSettings, initAiPanels } from "./modules/panels.js";
import { initAudition } from "./modules/audition.js";
import { initPassport } from "./modules/passport.js";
import { initSceneWebGL } from "./modules/scene-webgl.js";

const toast = createToast();
const client = createApiClient({ getConfig: () => loadConfig() });
const nav = initNav();
const drawer = initDrawer({ state, toast });

// 本地持久化（IndexedDB 优先）+ 换装生成接线：未配置图片模型时明确提示去设置。
const storageReady = openStorage().catch(() => null);
let applyLookHandler = null;
async function onApplyLook() {
  const storage = await storageReady;
  applyLookHandler ??= createApplyLookHandler({
    state,
    toast,
    client,
    storage,
    getConfig: () => loadConfig(),
    onNeedSettings: () => $("#settings")?.showModal(),
  });
  return applyLookHandler();
}

const stage = initStage({ state, toast, onHotspot: drawer.openForPart, onApplyLook });
const library = initLibrary({ state, toast });
const roster = initRoster({
  state,
  onSelect: (star) => {
    stage.renderStar(star);
    nav.go("stage");
  },
});
const { needConfig } = initSettings({ toast, client });
initAiPanels({ state, toast, client, needConfig });
initGigs({ toast });
initPassport({ state });
initSceneWebGL({ stageEl: $("#stage") });
const audition = initAudition({
  state,
  toast,
  onSelectStar: (star) => {
    stage.renderStar(star);
    nav.go("stage");
  },
});

async function loadData() {
  const [rosterData, referenceData] = await Promise.all([
    fetch("data/space-roster.json").then((response) => response.json()),
    fetch("data/space-reference.json").then((response) => response.json()),
  ]);
  state.roster = rosterData;
  state.refs = referenceData;
  // 恢复用户自建明星与当前生效造型（生成图片帧的舞台展示待视觉模块消费）。
  try {
    const storage = await storageReady;
    if (storage) {
      const { userStars } = await restorePersistedState({ state, storage });
      const known = new Set(state.roster.map((star) => star.id));
      state.roster = [...state.roster, ...userStars.filter((star) => !known.has(star.id))];
    }
  } catch (error) {
    toast(`本地数据（用户明星/造型）恢复失败：${error.message}`);
  }
  roster.initTrackOptions();
  stage.renderStar(state.roster[0]);
  roster.renderArtists();
  audition.render();
  library.renderRefs();
  drawer.renderDrawer();
  stage.renderAngle();
}

loadData().catch((error) => toast(`数据加载失败：${error.message}`));
