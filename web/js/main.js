// 入口：加载数据并装配各模块（ES modules，无构建，静态托管）。
import { state, loadConfig } from "./modules/state.js";
import { createApiClient } from "./modules/api.js";
import { initStage } from "./modules/stage.js";
import { initDrawer } from "./modules/drawer.js";
import { initLibrary } from "./modules/library.js";
import { initRoster } from "./modules/roster.js";
import { createToast, initNav, initGigs, initSettings, initAiPanels } from "./modules/panels.js";

const toast = createToast();
const client = createApiClient({ getConfig: () => loadConfig() });
const nav = initNav();
const drawer = initDrawer({ state, toast });
const stage = initStage({ state, toast, onHotspot: drawer.openForPart });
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

async function loadData() {
  const [rosterData, referenceData] = await Promise.all([
    fetch("data/roster.json").then((response) => response.json()),
    fetch("data/reference.json").then((response) => response.json()),
  ]);
  state.roster = rosterData;
  state.refs = referenceData;
  roster.initTrackOptions();
  stage.renderStar(state.roster[0]);
  roster.renderArtists();
  library.renderRefs();
  drawer.renderDrawer();
  stage.renderAngle();
}

loadData().catch((error) => toast(`数据加载失败：${error.message}`));
