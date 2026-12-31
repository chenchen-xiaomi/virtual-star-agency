// 造型台真 3D 前景层（Three.js，vendored 本地副本，无外部资源）。
// 背景影棚底板与人物是 DOM 层；本层只负责真 3D 元素：
// 天体轨道环、地面金环组、金色尘埃、体积光锥，叠在人物前方。
// canvas 由本模块创建并插入 stageEl（absolute inset:0 / pointer-events:none / z-index:4），
// 不拦截拖拽旋转与热区点击。
//
// 坐标映射：相机 fov 45、z=10，看向 z=0 平面。
// 该平面可见高度 H = 2 * tan(fov/2) * 10，可见宽度 W = H * aspect。
// 屏幕百分比 (px, py) -> 世界坐标：x = (px - 0.5) * W，y = (0.5 - py) * H。
// 所有元素中心都放在 z=0 平面（环体本身向 z 方向倾斜伸展），
// 因此 resize 时只需按新 aspect 重算 W 并重新落位，环心始终对准人物轴线（x=62%）。
import * as THREE from "../../vendor/three.module.js";

const GOLD = 0xc6a15b;
const WARM_WHITE = 0xf5f2ec;
const AXIS_X = 0.52; // 人物轴线（屏幕宽度百分比）
const WAIST_Y = 0.45; // 腰部（屏幕高度百分比）
const FEET_Y = 0.72; // 脚下（屏幕高度百分比）
const CAMERA_Z = 10;
const FOV = 45;

const registry = new WeakMap(); // stageEl -> handle，防止重复初始化叠两层 canvas

function goldMaterial(opacity) {
  return new THREE.MeshBasicMaterial({
    color: GOLD,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

/** 一道天体轨道环：全环 + 辉光外管 + 亮弧段 + 环上卫星光点（让旋转可见）。 */
function makeOrbitRing(radius, tube, tiltX, tiltZ, opacity) {
  const outer = new THREE.Group(); // 屏幕平面内旋转（卫星绕行）
  const inner = new THREE.Group(); // 倾斜成椭圆轨道
  inner.rotation.x = tiltX;
  inner.rotation.z = tiltZ;
  outer.add(inner);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 160), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: opacity * 0.75, depthWrite: false }));
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube * 3.2, 10, 160),
    goldMaterial(opacity * 0.07),
  );
  const arc = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube * 1.7, 10, 80, Math.PI * 0.55),
    goldMaterial(opacity * 0.5),
  );
  const satellite = new THREE.Mesh(
    new THREE.SphereGeometry(tube * 2.6, 16, 16),
    new THREE.MeshBasicMaterial({
      color: WARM_WHITE, transparent: true, opacity: 0.65,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  satellite.position.set(radius, 0, 0);
  const satelliteGlow = new THREE.Mesh(
    new THREE.SphereGeometry(tube * 5, 16, 16),
    goldMaterial(0.10),
  );
  satelliteGlow.position.copy(satellite.position);
  inner.add(ring, glow, arc, satellite, satelliteGlow);
  return outer;
}

/** 地面金环：压扁倾斜的 torus + 一段亮弧（旋转时有虚线流转感）。 */
function makeGroundRing(radius, tube, opacity) {
  const group = new THREE.Group();
  const flat = new THREE.Group();
  flat.rotation.x = Math.PI / 2 - 0.32; // 近平放但保留椭圆开口，与底板金环透视一致
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 160), new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: opacity * 0.75, depthWrite: false }));
  const arc = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube * 1.8, 10, 90, Math.PI * 0.7),
    goldMaterial(Math.min(1, opacity + 0.3)),
  );
  flat.add(ring, arc);
  group.add(flat);
  group.userData.arc = arc;
  return group;
}

/** 体积光锥：顶点在上、底面罩住人物，shader 做纵向 + 边缘渐隐。 */
function makeLightCone(height, radius) {
  const geometry = new THREE.ConeGeometry(radius, height, 48, 1, true);
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(GOLD) },
      uHeight: { value: height },
      uOpacity: { value: 0.16 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uHeight;
      uniform float uOpacity;
      varying vec3 vPos;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float t = clamp(vPos.y / uHeight + 0.5, 0.0, 1.0); // 0 底 -> 1 顶
        float vertical = pow(t, 1.6);                        // 顶部最亮，向下消散
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        float edge = pow(1.0 - facing, 1.4);                 // 轮廓边缘柔光，中心不抢人物
        float alpha = uOpacity * vertical * (0.25 + edge);
        gl_FragColor = vec4(uColor, alpha);
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

/** 金色尘埃：单位盒内分布，靠 points.scale 映射到可见宽高，resize 不重建。 */
function makeDust(count = 600) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const gold = new THREE.Color(GOLD);
  const warm = new THREE.Color(WARM_WHITE);
  const tmp = new THREE.Color();
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = Math.random() - 0.5;
    positions[i * 3 + 1] = Math.random() - 0.5;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 3;
    tmp.copy(Math.random() < 0.72 ? gold : warm).multiplyScalar(0.55 + Math.random() * 0.45);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
    speeds[i] = 0.004 + Math.random() * 0.012; // 单位盒/秒，缓慢上漂
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.045,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.userData = { positions, speeds, count };
  return points;
}

/**
 * 初始化真 3D 前景层。
 * @param {{ stageEl?: HTMLElement }} options 舞台容器（默认 #stage）
 * @returns {{ destroy: () => void, canvas: HTMLCanvasElement } | false}
 *          WebGL 不可用或无容器时静默返回 false，不影响 DOM 舞台。
 */
export function initSceneWebGL({ stageEl } = {}) {
  const stage = stageEl || document.querySelector("#stage");
  if (!stage || typeof window === "undefined") return false;
  if (registry.has(stage)) return registry.get(stage);
  if (!window.WebGLRenderingContext) return false;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    return false; // WebGL 不可用：静默降级，CSS 舞台照常
  }
  if (!renderer.getContext()) return false;

  const canvas = renderer.domElement;
  canvas.className = "scene-webgl";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "4",
  });
  stage.appendChild(canvas);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.set(0, 0, CAMERA_Z);

  // 尺寸以可见高度 H 为基准（H 与 aspect 无关），环大小在任何窗口都与人物比例一致。
  const H = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAMERA_Z;
  let W = H;

  const waist = new THREE.Group();
  const orbitA = makeOrbitRing(H * 0.235, 0.012, 0.94, -0.10, 0.62);
  const orbitB = makeOrbitRing(H * 0.285, 0.009, 1.06, 0.14, 0.42);
  waist.add(orbitA, orbitB);
  scene.add(waist);

  const ground = new THREE.Group();
  const groundRings = [
    makeGroundRing(H * 0.255, 0.016, 0.85),
    makeGroundRing(H * 0.205, 0.012, 0.65),
    makeGroundRing(H * 0.155, 0.010, 0.5),
  ];
  ground.add(...groundRings);
  scene.add(ground);

  const coneHeight = H * 0.92;
  const cone = makeLightCone(coneHeight, H * 0.21);
  scene.add(cone);

  const dust = makeDust(600);
  scene.add(dust);

  const pctToWorld = (px, py) => ({ x: (px - 0.5) * W, y: (0.5 - py) * H });

  function layout() {
    const width = stage.clientWidth || window.innerWidth;
    const height = stage.clientHeight || window.innerHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    W = H * camera.aspect;

    const waistPos = pctToWorld(AXIS_X, WAIST_Y);
    waist.position.set(waistPos.x, waistPos.y, 0);
    const feetPos = pctToWorld(AXIS_X, FEET_Y);
    ground.position.set(feetPos.x, feetPos.y, 0);
    // 光锥：锥尖在画面上方外，锥底罩到脚下金环
    cone.position.set(feetPos.x, feetPos.y + coneHeight / 2 - H * 0.04, -0.4);
    dust.scale.set(W, H, 1);
  }

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let raf = null;
  let running = false;
  let visible = true;
  let intersecting = true;
  let destroyed = false;
  let last = performance.now();
  const start = last;
  const target = { x: 0, y: 0 };
  const current = { x: 0, y: 0 };

  function renderFrame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const t = (now - start) / 1000;

    // 轨道环：卫星绕行 + 整体缓慢进动
    orbitA.rotation.z = t * 0.14;
    orbitB.rotation.z = -t * 0.09 + 1.2;
    waist.rotation.y = Math.sin(t * 0.22) * 0.08;

    // 地面金环：亮弧流转 + 呼吸缩放（相位错开）
    groundRings.forEach((ring, i) => {
      ring.userData.arc.rotation.z = t * (0.25 - i * 0.06) * (i % 2 ? -1 : 1);
      const breathe = 1 + Math.sin(t * 0.9 + i * 1.1) * 0.016;
      ring.scale.set(breathe, breathe, 1);
    });

    // 尘埃上漂 + 闪烁
    const { positions, speeds, count } = dust.userData;
    for (let i = 0; i < count; i += 1) {
      positions[i * 3 + 1] += speeds[i] * dt;
      positions[i * 3] += Math.sin(t * 0.4 + i) * 0.00012;
      if (positions[i * 3 + 1] > 0.52) positions[i * 3 + 1] = -0.52;
    }
    dust.geometry.attributes.position.needsUpdate = true;
    dust.material.opacity = 0.34 + Math.sin(t * 1.7) * 0.10;

    // 鼠标视差：相机平移（不 lookAt 原点，保持视线平行，前景层随鼠标同向漂移，
    // 与 CSS 前景层 --mx/--my 正向位移一致）
    current.x += (target.x - current.x) * 0.055;
    current.y += (target.y - current.y) * 0.055;
    camera.position.x = -current.x * 0.34;
    camera.position.y = current.y * 0.24;
    camera.lookAt(camera.position.x, camera.position.y, 0);

    renderer.render(scene, camera);
  }

  function loop(now) {
    if (!running || destroyed) return;
    renderFrame(now);
    raf = requestAnimationFrame(loop);
  }

  function updateRunning() {
    const shouldRun = !reducedMotion && visible && intersecting && !destroyed;
    if (shouldRun && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    } else if (!shouldRun && running) {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }
  }

  function onPointerMove(event) {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    target.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    target.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
  }
  function onPointerLeave() {
    target.x = 0;
    target.y = 0;
  }
  function onVisibility() {
    visible = document.visibilityState !== "hidden";
    updateRunning();
  }
  function onResize() {
    layout();
    if (reducedMotion) renderFrame(performance.now()); // 静态模式：resize 后重绘一帧
  }

  const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
  resizeObserver?.observe(stage);
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibility);
  if (!reducedMotion) {
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);
  }
  const intersectionObserver = typeof IntersectionObserver !== "undefined"
    ? new IntersectionObserver((entries) => {
      intersecting = entries.some((entry) => entry.isIntersecting);
      updateRunning();
    }, { threshold: 0.01 })
    : null;
  intersectionObserver?.observe(stage);

  layout();
  if (reducedMotion) {
    renderFrame(performance.now()); // 静态渲染一帧
  } else {
    updateRunning();
  }

  const handle = {
    canvas,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      scene.traverse((obj) => {
        obj.geometry?.dispose?.();
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        materials.forEach((material) => material?.dispose?.());
      });
      renderer.dispose();
      canvas.remove();
      registry.delete(stage);
    },
  };
  registry.set(stage, handle);
  return handle;
}
