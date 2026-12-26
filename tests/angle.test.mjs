import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeAngle, frameFor, frameInfo, isFaceVisible, KEY_FRAMES,
} from "../web/js/modules/utils.js";

test("角度归一化到 [0,360)", () => {
  assert.equal(normalizeAngle(0), 0);
  assert.equal(normalizeAngle(360), 0);
  assert.equal(normalizeAngle(-45), 315);
  assert.equal(normalizeAngle(725), 5);
});

test("关键帧角度精确命中", () => {
  for (const frame of KEY_FRAMES) assert.equal(frameFor(frame), frame);
});

test("最近帧选择含环形距离（359° 回到正面）", () => {
  assert.equal(frameFor(20), 0);
  assert.equal(frameFor(30), 45);
  assert.equal(frameFor(359), 0);
  assert.equal(frameFor(-10), 0);
  assert.equal(frameFor(180), 180);
});

test("镜像补全：225/270/315 源帧为 135/90/45", () => {
  assert.deepEqual(frameInfo(225), { angle: 225, frame: 225, mirror: true, source: 135 });
  assert.deepEqual(frameInfo(270), { angle: 270, frame: 270, mirror: true, source: 90 });
  assert.deepEqual(frameInfo(315), { angle: 315, frame: 315, mirror: true, source: 45 });
  assert.equal(frameInfo(90).mirror, false);
  assert.equal(frameInfo(180).mirror, false);
});

test("背面区间隐藏脸部热区", () => {
  assert.equal(isFaceVisible(0), true);
  assert.equal(isFaceVisible(135), true);
  assert.equal(isFaceVisible(180), false);
  assert.equal(isFaceVisible(225), true);
});
