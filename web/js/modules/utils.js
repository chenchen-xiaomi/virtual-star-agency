// 通用工具与舞台角度纯逻辑（无 DOM 副作用的部分可被 node:test 直接测试）。

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

export const unique = (items) => [...new Set(items)];

/** 半圆 5 个真实生成关键帧；225/270/315 由 135/90/45 镜像补全（低成本方案）。 */
export const KEY_FRAMES = [0, 45, 90, 135, 180];
export const MIRROR_FRAMES = [225, 270, 315];
export const ALL_FRAMES = [...KEY_FRAMES, ...MIRROR_FRAMES];

export function normalizeAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

/** 返回离目标角度最近的展示帧（关键帧或镜像帧）。 */
export function frameFor(angle) {
  const target = normalizeAngle(angle);
  let best = ALL_FRAMES[0];
  for (const frame of ALL_FRAMES) {
    // 用环形距离，避免 359° 被判到 315° 而非 0°。
    const dist = Math.min(Math.abs(frame - target), 360 - Math.abs(frame - target));
    const bestDist = Math.min(Math.abs(best - target), 360 - Math.abs(best - target));
    if (dist < bestDist) best = frame;
  }
  return best;
}

/**
 * 角度展示信息：frame 为展示帧，mirror 表示镜像补全，
 * source 为实际生成的源关键帧角度（镜像时为 360-frame）。
 */
export function frameInfo(angle) {
  const normalized = normalizeAngle(angle);
  const frame = frameFor(normalized);
  const mirror = frame > 180;
  return { angle: normalized, frame, mirror, source: mirror ? 360 - frame : frame };
}

/** 背面区间隐藏脸部热区（看不到脸时不提供脸部入口）。 */
export function isFaceVisible(frame) {
  return !(frame > 135 && frame < 225);
}
