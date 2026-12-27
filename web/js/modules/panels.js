// 导航、星探台、品控部、通告大厅（票根卡）与 BYOK 设置（含图片模型名）。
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
    timer = setTimeout(() => el.classList.remove("show"), 3200);
  };
}

export function initNav() {
  $$("#nav button").forEach((button) => {
    button.addEventListener("click", () => {
      $$("#nav button").forEach((item) => item.classList.toggle("on", item === button));
      $$(".view").forEach((view) =>
        view.classList.toggle("on", view.id === `view-${button.dataset.view}`));
      window.scrollTo({ top: 0 });
    });
  });
  return {
    go(view) {
      $(`#nav [data-view="${view}"]`)?.click();
    },
  };
}

/** 示例通告（票根上明确标注示例；通告不受场景限制：短剧/广告/音乐/直播/IP）。 */
export const SAMPLE_GIGS = [
  ["都市逆袭短剧女主", "短剧 · 30集", "都市逆袭题材女主，竖屏短剧全季出镜"],
  ["雾蓝高定红毯代言", "广告 · TVC", "高定品牌红毯造型代言，平面 + TVC"],
  ["虚拟歌手单曲MV", "音乐 · MV", "单曲主唱形象出演，含舞台造型组"],
  ["直播间美妆专场", "直播带货", "美妆专场主播形象，整场直播出镜"],
  ["古装仙侠女二", "古装短剧", "仙侠题材女二，古装造型全套"],
  ["游戏NPC联名皮肤", "游戏IP", "游戏 NPC 联名皮肤与宣传图"],
];

export function initGigs({ toast }) {
  $("#gigGrid").innerHTML = SAMPLE_GIGS.map(([title, meta, desc], index) =>
    `<article class="gig">
       <div class="stub"><span class="stub-en">CASTING CALL</span>
         <span class="stub-no">No.${String(index + 1).padStart(2, "0")}</span></div>
       <div class="gig-body">
         <span class="seal on-paper">示例</span>
         <p class="gig-meta">${escapeHtml(meta)}</p>
         <b>${escapeHtml(title)}</b>
         <p class="gig-desc">${escapeHtml(desc)}</p>
         <button class="gold">接单意向</button>
       </div>
     </article>`).join("");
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
    const imageModelInput = $("#cfgImageModel");
    if (imageModelInput) imageModelInput.value = config.imageModel || "";
    $("#cfgConfirm").checked = !!config.confirmed;
    $("#settings").showModal();
  });

  $("#saveCfg").addEventListener("click", () => {
    saveConfig({
      base: $("#cfgBase").value,
      key: $("#cfgKey").value,
      model: $("#cfgModel").value,
      imageModel: $("#cfgImageModel")?.value ?? "",
      confirmed: $("#cfgConfirm").checked,
    });
    $("#cfgMsg").textContent = "已保存到本浏览器（Key 不上传服务端存储）。";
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
    $("#scoutOut").textContent = "星探工作中 · 候选人筛选中…";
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
    $("#qcOut").textContent = "品控部工作中 · 六维一致性体检中…";
    try {
      const data = await client.generate(qcPrompt(state.current));
      $("#qcOut").textContent = data.text || JSON.stringify(data);
    } catch (error) {
      $("#qcOut").textContent = `调用失败：${error.message}`;
    }
  });
}
