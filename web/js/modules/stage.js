// 造型台：红毯影棚登场——半圆 5 关键帧 + 镜像补全拖动旋转、热区、登场控制台。
// 舞台真图优先级：用户生成帧（state.currentFrames / activeLooks 持久化帧）
//   > 示例明星转台帧（example-star.json）> 定妆照 portrait > 档案袋封面待定妆。
// 未生成/未配置一律明确标注，不用占位图冒充。
import { $, $$, escapeHtml, frameInfo, isFaceVisible } from "./utils.js";
import { imageSrc } from "./library.js";
import { starView } from "./roster.js";
import { loadConfig, isImageConfigured } from "./state.js";
import { createApiClient } from "./api.js";
import { createGenerator, NOT_CONFIGURED_MESSAGE } from "./generation.js";
import { openStorage, imageRecordToDataUrl } from "./storage.js";
import { renderPassport } from "./passport.js";

const POSE_ANGLES = { 入场: 0, 定点: 0, 挥手: 45, 转身: 180, 收尾: 315 };
const FACING = { 0: "正面", 45: "侧前", 90: "侧面", 135: "侧背", 180: "背面", 225: "侧背", 270: "侧面", 315: "侧前" };

export function initStage({ state, toast, onHotspot, onApplyLook }) {
  let autoTimer = null;
  let exampleStar = null;      // example-star.json 示例明星（默认登台）
  let exampleApplied = false;  // 示例明星已登台，入口的默认 renderStar 不再覆盖
  let userPicked = false;      // 用户亲自从名册选了明星
  let framesStarId = null;     // state.currentFrames 属于哪位明星
  let lookFrames = [];         // 当前明星生效造型的帧 [{angle, src}]
  let storagePromise = null;

  const getStorage = () => (storagePromise ??= openStorage().catch(() => null));

  /* ---------- 全息轨道刻度：每 30° 一刻度，90° 长刻度，当前帧金色亮起 ---------- */
  const orbit = $("#orbit");
  const ticks = [];
  if (orbit) {
    for (let deg = 0; deg < 360; deg += 30) {
      const rad = (deg * Math.PI) / 180;
      const tick = document.createElement("span");
      tick.className = `tick${deg % 90 === 0 ? " major" : ""}`;
      tick.dataset.deg = deg;
      tick.style.left = `${50 + 50 * Math.sin(rad)}%`;
      tick.style.top = `${50 - 50 * Math.cos(rad)}%`;
      tick.style.transform = `translate(-50%,-50%) rotate(${deg}deg)`;
      orbit.appendChild(tick);
      ticks.push(tick);
    }
    [0, 90, 180, 270].forEach((deg) => {
      const rad = (deg * Math.PI) / 180;
      const label = document.createElement("span");
      label.className = "orbit-label";
      label.textContent = `${deg}°`;
      label.style.left = `${50 + 54 * Math.sin(rad)}%`;
      label.style.top = `${50 - 58 * Math.cos(rad)}%`;
      orbit.appendChild(label);
    });
  }

  /* ---------- 当前明星的真图帧来源 ---------- */
  function generatedFrames() {
    // 本次会话刚生成的帧（带 dataUrl），且属于当前明星。
    if (state.currentFrames?.length && String(framesStarId) === String(state.current?.id)) {
      return state.currentFrames
        .map((frame) => ({ angle: frame.angle, src: frame.dataUrl || imageSrc(frame.image) }))
        .filter((frame) => frame.src);
    }
    return lookFrames;
  }

  function turntableFrames(star) {
    const look = star?.turntable?.[0];
    if (!look?.frames?.length) return [];
    return look.frames
      .map((frame) => ({ angle: frame.angle, src: imageSrc(frame.image) }))
      .filter((frame) => frame.src);
  }

  /** 角度 -> 舞台图：生成帧/转台帧按源帧取图，镜像角度水平翻转；无帧退定妆照。 */
  function stageImage(star, source) {
    const frames = generatedFrames().length ? generatedFrames() : turntableFrames(star);
    const frame = frames.find((item) => item.angle === source);
    if (frame) return { src: frame.src, kind: generatedFrames().length ? "生成定妆帧" : "转台关键帧" };
    const portrait = imageSrc(star?.portrait);
    if (portrait) return { src: portrait, kind: "定妆照" };
    return { src: "", kind: "" };
  }

  function renderAngle() {
    const { angle, frame, mirror, source } = frameInfo(state.angle);
    const star = state.current;
    const { src, kind } = stageImage(star, source);
    const figure = $("#figure");
    const photo = $("#figurePhoto");
    if (src) {
      if (photo.getAttribute("src") !== src) photo.src = src;
      photo.alt = `${star?.name || ""} ${frame}° ${FACING[frame] || ""}`;
      photo.hidden = false;
      figure.classList.add("has-photo");
      // 真帧本身已是该角度姿态，只做镜像翻转，不再假 rotateY 变形。
      figure.style.transform = mirror ? "scaleX(-1)" : "";
      $("#figureState").textContent =
        `${kind} · ${frame}° ${FACING[frame] || ""}${mirror ? " · 镜像补全" : ""}`;
    } else {
      photo.hidden = true;
      photo.removeAttribute("src");
      figure.classList.remove("has-photo");
      figure.style.transform =
        `rotateY(${(source - 90) * 0.55}deg) scaleX(${mirror ? -1 : 1})`;
      $("#figureState").textContent = "待定妆 · 档案袋封面";
    }
    $("#angle").textContent = `${Math.round(angle)}°`;
    $("#frameNote").textContent = mirror
      ? `${frame}° ${FACING[frame] || ""} · 镜像补全（源帧 ${source}°）`
      : `${frame}° ${FACING[frame] || ""} · 关键帧`;
    $("#angleRange").value = angle;
    const activeTick = Math.round(frame / 30) * 30 % 360;
    ticks.forEach((tick) => tick.classList.toggle("on", +tick.dataset.deg === activeTick));
    $$(".hotspot").forEach((hotspot) => {
      const hideFace = hotspot.dataset.part === "脸" && !isFaceVisible(frame);
      hotspot.style.display = hideFace ? "none" : "";
    });
  }

  function setAngle(angle) {
    state.angle = angle;
    renderAngle();
  }

  /* ---------- 登台渲染：衬线艺名 + 数据行 + 资产状态 + 入场仪式 ---------- */
  function renderStar(star) {
    if (!star) return;
    // 示例明星已默认登台且用户未亲自选人时，入口的默认首位明星不覆盖舞台。
    // 按对象身份判断：旧名册首位与示例明星同为 id=1，只比 id 会误放行。
    if (exampleApplied && !userPicked && star !== exampleStar) return;
    state.current = star;
    const view = starView(star);
    const frames = turntableFrames(star);
    const hasLook = !!state.activeLooks?.[star.id];
    const dressed = frames.length > 0 || !!view.portrait || hasLook;

    $("#starName").textContent = view.name;
    const giant = $("#giantName");
    if (giant) giant.textContent = view.name.replace(/[（(].*$/, "");
    renderPassport(star, state);
    $("#starSeal").textContent = dressed ? "已定妆" : "待定妆";
    $("#figureInitial").textContent = view.name[0] || "星";
    $("#figNameV").textContent = view.name;
    $("#figNo").textContent = `No.${String(view.id).padStart(3, "0")} · ${view.licenseStatus || "纯虚构档案"}`;
    $("#starMeta").innerHTML =
      `<span class="color-dot"></span>${escapeHtml([view.role, view.ageFeel, view.tracks.join(" / ")].filter(Boolean).join(" · "))}`;
    $("#starData").innerHTML = [
      ["一致性", view.consistency != null ? view.consistency : "待体检"],
      ["授权状态", view.licenseStatus || "—"],
      ["定妆状态", frames.length ? "转台 5 帧" : view.portrait ? "定妆照" : "待定妆"],
    ].map(([label, value]) => `<span>${label}<b>${escapeHtml(value)}</b></span>`).join("");
    $("#starPersona").textContent =
      [view.temperament, view.tagline || view.personality, view.catchphrase]
        .filter(Boolean).join("。");
    $("#assetState").textContent = dressed ? "已定妆" : "待定妆";
    $("#assetNote").textContent = view.consistency != null
      ? `一致性 ${view.consistency} · ${view.licenseStatus}`
      : `一致性：未体检 · ${view.licenseStatus || "纯虚构档案"}`;
    if (frames.length) {
      $("#lookName").textContent = "定妆造型";
      $("#lookRecipe").textContent = "转台 5 关键帧 + 镜像补全";
    } else if (hasLook) {
      const look = state.activeLooks[star.id];
      $("#lookName").textContent = look.name || "组装造型";
      $("#lookRecipe").textContent = (look.recipe || []).map((i) => i.name || i).join(" + ") || "已保存造型";
    } else {
      $("#lookName").textContent = "默认造型";
      $("#lookRecipe").textContent = state.recipe.length
        ? state.recipe.map((item) => item.name).join(" + ")
        : "未组装配方";
    }
    $$(".gen-portrait").forEach((button) => {
      button.textContent = view.portrait || frames.length ? "重新生成定妆照" : "生成定妆照";
    });

    // 预加载转台帧，拖动旋转不闪图。
    frames.forEach((frame) => { const img = new Image(); img.src = frame.src; });
    lookFrames = [];
    renderAngle();
    loadActiveLookFrames(star);

    const stage = $("#stage");
    stage.classList.remove("enter");
    void stage.offsetWidth; // 重触发入场仪式动画
    stage.classList.add("enter");
  }

  /** 消费 activeLooks：把持久化造型帧读回舞台真图（刷新后仍登台）。 */
  async function loadActiveLookFrames(star) {
    const look = state.activeLooks?.[star.id];
    if (!look?.frames?.length) return;
    try {
      const storage = await getStorage();
      if (!storage?.getImage) return;
      const frames = [];
      for (const frame of look.frames) {
        const record = frame.imageId ? await storage.getImage(frame.imageId) : null;
        const src = frame.dataUrl || (record ? await imageRecordToDataUrl(record) : "");
        if (src) frames.push({ angle: frame.angle, src });
      }
      if (frames.length && String(state.current?.id) === String(star.id)) {
        lookFrames = frames;
        $("#assetState").textContent = "已定妆";
        renderAngle();
      }
    } catch { /* 帧图读不回时保持定妆照/档案袋，不冒充 */ }
  }

  /* ---------- 示例明星默认登台（真转台帧） ---------- */
  (async () => {
    try {
      const data = await fetch("data/example-star.json").then((r) => (r.ok ? r.json() : null));
      if (!data?.name || userPicked) return;
      exampleStar = data;
      exampleApplied = true;
      renderStar(data);
    } catch { /* 无示例数据时保持入口默认明星 */ }
  })();
  document.addEventListener("click", (event) => {
    if (event.target.closest(".artist-card")) userPicked = true;
  }, true);

  /* ---------- 拖动旋转（惯性衰减）；点热区不触发拖动 ---------- */
  const wrap = $("#figureWrap");
  let dragging = false;
  let lastX = 0;
  let velocity = 0;
  wrap.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".hotspot")) return;
    dragging = true;
    lastX = event.clientX;
    velocity = 0;
    wrap.setPointerCapture(event.pointerId);
  });
  wrap.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    lastX = event.clientX;
    velocity = dx;
    setAngle(state.angle + dx * 0.6);
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    const decay = () => {
      if (Math.abs(velocity) < 0.2) return;
      setAngle(state.angle + velocity * 0.6);
      velocity *= 0.92;
      requestAnimationFrame(decay);
    };
    decay();
  };
  wrap.addEventListener("pointerup", endDrag);
  wrap.addEventListener("pointercancel", endDrag);

  $("#angleRange").addEventListener("input", (event) => setAngle(+event.target.value));

  $("#autoRotate").addEventListener("click", (event) => {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
      event.currentTarget.textContent = "自动旋转";
      event.currentTarget.classList.remove("on");
    } else {
      autoTimer = setInterval(() => setAngle(state.angle + 2), 40);
      event.currentTarget.textContent = "暂停旋转";
      event.currentTarget.classList.add("on");
    }
  });

  $$(".console [data-pose]").forEach((button) => {
    button.addEventListener("click", () => {
      $$(".console [data-pose]").forEach((b) => b.classList.toggle("on", b === button));
      setAngle(POSE_ANGLES[button.dataset.pose] ?? 0);
      toast(`登场模式：${button.dataset.pose}`);
    });
  });

  $("#snapshot").addEventListener("click", () => {
    const flash = $("#flash");
    flash.classList.remove("go");
    void flash.offsetWidth;
    flash.classList.add("go");
    toast(`快照已记录当前角度 ${$("#angle").textContent}（静态版不生成图片文件）`);
  });

  /* ---------- 应用造型：真实生成 5 关键帧，成功才换帧上台 ---------- */
  $("#applyLook").addEventListener("click", async (event) => {
    if (!state.recipe.length) return toast("先在造型抽屉点选配方");
    if (onApplyLook) {
      event.currentTarget.disabled = true;
      try {
        const look = await onApplyLook();
        if (!look) return;
        framesStarId = state.current?.id;
        lookFrames = [];
        renderAngle();
      } finally {
        event.currentTarget.disabled = false;
      }
    } else {
      toast("造型已应用到舞台预览；生成定妆帧需配置模型后调用生成接口");
    }
    $("#lookName").textContent = "组装造型";
    $("#lookRecipe").textContent = state.recipe.map((item) => item.name).join(" + ");
    $("#assetState").textContent = "已定妆";
  });

  /* ---------- 定妆照生成入口：未配置图片模型明确提示去设置，不冒充 ---------- */
  $$(".gen-portrait").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!state.current) return toast("先选一位明星");
      if (!isImageConfigured(loadConfig())) {
        toast(NOT_CONFIGURED_MESSAGE || "请先在「模型设置」填写图片模型名与 Key");
        $("#settings")?.showModal();
        return;
      }
      const buttons = $$(".gen-portrait");
      buttons.forEach((b) => { b.disabled = true; b.textContent = "定妆生成中…"; });
      try {
        const generator = createGenerator({
          client: createApiClient({ getConfig: () => loadConfig() }),
          getConfig: () => loadConfig(),
          storage: await getStorage(),
        });
        const result = await generator.generatePortrait(state.current, {
          recipe: state.recipe,
          onProgress: ({ message }) => toast(message),
        });
        if (result?.dataUrl) {
          state.current.portrait = result.dataUrl;
          state.current.portraitStatus = "已生成";
          document.dispatchEvent(new CustomEvent("portrait-generated"));
          renderStar(state.current);
          toast("定妆照已生成并登台");
        }
      } catch (error) {
        toast(`定妆照生成失败，旧档案保持不变：${error.message}`);
      } finally {
        buttons.forEach((b) => { b.disabled = false; });
        if (state.current) renderStar(state.current);
      }
    });
  });

  /* ---------- 控制台静止淡出，动静唤回 ---------- */
  const consoleEl = $("#console");
  let idleTimer = null;
  const wake = () => {
    consoleEl.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => consoleEl.classList.add("idle"), 3000);
  };
  $("#stage").addEventListener("pointermove", wake);
  $("#stage").addEventListener("pointerdown", wake);
  wake();

  $$(".hotspot").forEach((hotspot) => {
    hotspot.addEventListener("click", () => onHotspot(hotspot.dataset.part));
  });

  /* ---------- 3D 空间视差：鼠标位置驱动图层纵深（--mx/--my -1..1，平滑插值） ---------- */
  const stageEl = $("#stage");
  let targetX = 0, targetY = 0, curX = 0, curY = 0, parallaxRaf = null;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  function parallaxStep() {
    curX += (targetX - curX) * 0.06;
    curY += (targetY - curY) * 0.06;
    stageEl.style.setProperty("--mx", curX.toFixed(3));
    stageEl.style.setProperty("--my", curY.toFixed(3));
    if (Math.abs(targetX - curX) > 0.001 || Math.abs(targetY - curY) > 0.001) {
      parallaxRaf = requestAnimationFrame(parallaxStep);
    } else {
      parallaxRaf = null;
    }
  }
  if (!reducedMotion) {
    stageEl.addEventListener("pointermove", (event) => {
      const rect = stageEl.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      parallaxRaf ??= requestAnimationFrame(parallaxStep);
    });
    stageEl.addEventListener("pointerleave", () => {
      targetX = 0; targetY = 0;
      parallaxRaf ??= requestAnimationFrame(parallaxStep);
    });
  }

  return { renderAngle, setAngle, renderStar };
}
