// 导航、星探台、品控部、通告大厅与 BYOK 设置。
// AI 环节真实调用 BYOK；未配置时明确提示，不冒充 AI。
import { $, $$, escapeHtml } from "./utils.js";
import { loadConfig, saveConfig, isConfigured } from "./state.js";
import { scoutMessages, qcPrompt } from "./api.js";

export function createToast() {
  let timer = null;
  return (message) => {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove("show"), 2600);
  };
}

export function initNav() {
  $$("#nav button").forEach((button) => {
    button.addEventListener("click", () => {
      $$("#nav button").forEach((item) => item.classList.toggle("on", item === button));
      $$(".view").forEach((view) =>
        view.classList.toggle("on", view.id === `view-${button.dataset.view}`));
    });
  });
  return {
    go(view) {
      $(`#nav [data-view="${view}"]`)?.click();
    },
  };
}

/** 示例通告（界面明确标注示例）。 */
export const SAMPLE_GIGS = [
  ["都市逆袭短剧女主", "短剧 · 30集"],
  ["雾蓝高定红毯代言", "广告 · TVC"],
  ["虚拟歌手单曲MV", "音乐 · MV"],
  ["直播间美妆专场", "直播带货"],
  ["古装仙侠女二", "古装短剧"],
  ["游戏NPC联名皮肤", "游戏IP"],
];

export function initGigs({ toast }) {
  $("#gigGrid").innerHTML = SAMPLE_GIGS.map(([title, meta]) =>
    `<article class="gig"><small>示例通告</small><br><b>${escapeHtml(title)}</b>
     <p>${escapeHtml(meta)}</p>
     <button class="gold">接单意向</button></article>`).join("");
  $$("#gigGrid .gig button").forEach((button) => {
    button.addEventListener("click", () =>
      toast("示例通告：已记录意向，正式派单需经纪确认"));
  });
}

export function initSettings({ toast, client }) {
  function needConfig() {
    if (isConfigured(loadConfig())) return false;
    toast("请先在「模型设置」填写并确认你自己的模型接口");
    $("#settings").showModal();
    return true;
  }

  $("#openSettings").addEventListener("click", () => {
    const config = loadConfig();
    $("#cfgBase").value = config.base || "";
    $("#cfgKey").value = config.key || "";
    $("#cfgModel").value = config.model || "";
    $("#cfgConfirm").checked = !!config.confirmed;
    $("#settings").showModal();
  });

  $("#saveCfg").addEventListener("click", () => {
    saveConfig({
      base: $("#cfgBase").value,
      key: $("#cfgKey").value,
      model: $("#cfgModel").value,
      confirmed: $("#cfgConfirm").checked,
    });
    $("#cfgMsg").textContent = "已保存到本浏览器。";
    toast("模型设置已保存");
  });

  $("#testConn").addEventListener("click", async () => {
    $("#saveCfg").click();
    if (needConfig()) return;
    $("#cfgMsg").textContent = "测试中…";
    try {
      const data = await client.models();
      $("#cfgMsg").textContent =
        `连接成功，可用模型：${(data.models || []).slice(0, 8).join(", ")}`;
    } catch (error) {
      $("#cfgMsg").textContent = `连接失败：${error.message}`;
    }
  });

  return { needConfig };
}

export function initAiPanels({ state, toast, client, needConfig }) {
  $("#scoutGen").addEventListener("click", async () => {
    if (needConfig()) return;
    $("#scoutOut").textContent = "生成中…";
    try {
      const data = await client.chat(scoutMessages($("#scoutTrack").value, $("#scoutBrief").value));
      $("#scoutOut").textContent = data.text || JSON.stringify(data);
    } catch (error) {
      $("#scoutOut").textContent = `调用失败：${error.message}`;
    }
  });

  $("#qcRun").addEventListener("click", async () => {
    if (needConfig()) return;
    if (!state.current) return toast("先选一位明星");
    $("#qcOut").textContent = "体检中…";
    try {
      const data = await client.generate(qcPrompt(state.current));
      $("#qcOut").textContent = data.text || JSON.stringify(data);
    } catch (error) {
      $("#qcOut").textContent = `调用失败：${error.message}`;
    }
  });
}
