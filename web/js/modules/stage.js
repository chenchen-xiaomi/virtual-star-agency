// 造型台：半圆 5 关键帧 + 镜像补全的拖动旋转检视、热区、登场控制台。
import { $, $$, frameInfo, isFaceVisible } from "./utils.js";

const POSE_ANGLES = { 入场: 0, 定点: 0, 挥手: 45, 转身: 180, 收尾: 315 };

export function initStage({ state, toast, onHotspot }) {
  let autoTimer = null;

  function renderAngle() {
    const { angle, frame, mirror, source } = frameInfo(state.angle);
    $("#figure").style.transform =
      `rotateY(${(source - 90) * 0.55}deg) scaleX(${mirror ? -1 : 1})`;
    $("#angle").textContent = `${Math.round(angle)}°`;
    $("#frameNote").textContent = mirror
      ? `${frame}° 镜像补全（源帧 ${source}°）`
      : `${frame}° 关键帧`;
    $("#angleRange").value = angle;
    $$(".hotspot").forEach((hotspot) => {
      const hideFace = hotspot.dataset.part === "脸" && !isFaceVisible(frame);
      hotspot.style.display = hideFace ? "none" : "";
    });
  }

  function setAngle(angle) {
    state.angle = angle;
    renderAngle();
  }

  function renderStar(star) {
    if (!star) return;
    state.current = star;
    $("#starName").textContent = star.name;
    $("#figureInitial").textContent = star.name[0];
    $("#starMeta").textContent = `${star.track} · ${star.gender} · ${star.age} · 主色 ${star.color}`;
    $("#starPersona").textContent =
      `${star.temperament} · ${star.mark}。${star.persona}。声音：${star.voice}。适合：${star.gigs}`;
  }

  // 拖动旋转（带惯性衰减）；点热区不触发拖动。
  const wrap = $("#figureWrap");
  let dragging = false;
  let lastX = 0;
  let velocity = 0;
  wrap.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".hotspot")) return;
    dragging = true;
    lastX = event.clientX;
    wrap.setPointerCapture(event.pointerId);
  });
  wrap.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    lastX = event.clientX;
    velocity = dx;
    setAngle(state.angle + dx * 0.6);
  });
  wrap.addEventListener("pointerup", () => {
    dragging = false;
    const decay = () => {
      if (Math.abs(velocity) < 0.2) return;
      setAngle(state.angle + velocity * 0.6);
      velocity *= 0.92;
      requestAnimationFrame(decay);
    };
    decay();
  });

  $("#angleRange").addEventListener("input", (event) => setAngle(+event.target.value));

  $("#autoRotate").addEventListener("click", (event) => {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
      event.currentTarget.textContent = "自动旋转";
    } else {
      autoTimer = setInterval(() => setAngle(state.angle + 2), 40);
      event.currentTarget.textContent = "暂停旋转";
    }
  });

  $$(".console [data-pose]").forEach((button) => {
    button.addEventListener("click", () => {
      setAngle(POSE_ANGLES[button.dataset.pose] ?? 0);
      toast(`登场模式：${button.dataset.pose}`);
    });
  });

  $("#snapshot").addEventListener("click", () => {
    toast(`快照已记录当前角度 ${$("#angle").textContent}（静态版不生成图片文件）`);
  });

  $("#applyLook").addEventListener("click", () => {
    if (!state.recipe.length) return toast("先在造型抽屉点选配方");
    $("#lookName").textContent = "组装造型";
    $("#lookRecipe").textContent = state.recipe.map((item) => item.name).join(" + ");
    toast("造型已应用到舞台预览；生成定妆帧需配置模型后调用生成接口");
  });

  $$(".hotspot").forEach((hotspot) => {
    hotspot.addEventListener("click", () => onHotspot(hotspot.dataset.part));
  });

  return { renderAngle, setAngle, renderStar };
}
