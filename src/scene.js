// Background scene: a slowly rotating network of nodes with data "pulses"
// travelling along its edges. Bundled to assets/scene.js with esbuild.
import {
  WebGLRenderer, Scene, PerspectiveCamera, BufferGeometry, Float32BufferAttribute,
  Points, ShaderMaterial, LineSegments, LineBasicMaterial, Group, Color,
  AdditiveBlending, NormalBlending, MathUtils,
} from 'three';

const canvas = document.getElementById('scene');
if (canvas) start(canvas);

function start(canvas) {
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const intensity = parseFloat(canvas.dataset.intensity || '1');
  const density = parseFloat(canvas.dataset.density || '1');

  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch (err) {
    document.documentElement.classList.add('no-webgl');
    return;
  }
  renderer.setClearColor(0x000000, 0);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pixelRatio);

  const scene = new Scene();
  const camera = new PerspectiveCamera(55, 1, 0.1, 100);
  camera.position.set(0, 0, 13);
  const group = new Group();
  scene.add(group);

  // Seeded random so the layout is the same on every visit.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const nodeCount = Math.round(240 * density);
  const radius = 7;
  const pos = new Float32Array(nodeCount * 3);
  const size = new Float32Array(nodeCount);
  const phase = new Float32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const r = radius * Math.cbrt(rand());
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta) * 1.5;
    pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    pos[i * 3 + 2] = r * Math.cos(phi);
    size[i] = 0.6 + rand() * 1.4;
    phase[i] = rand() * Math.PI * 2;
  }

  // Connect each node to its nearest neighbours that are close enough.
  const edges = [];
  const maxDist = 2.6;
  for (let i = 0; i < nodeCount; i++) {
    const near = [];
    for (let j = 0; j < nodeCount; j++) {
      if (i === j) continue;
      const dx = pos[i * 3] - pos[j * 3];
      const dy = pos[i * 3 + 1] - pos[j * 3 + 1];
      const dz = pos[i * 3 + 2] - pos[j * 3 + 2];
      const d = Math.hypot(dx, dy, dz);
      if (d < maxDist) near.push([d, j]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (const [, j] of near.slice(0, 3)) {
      if (i < j || !edges.some(([a, b]) => a === j && b === i)) edges.push([i, j]);
    }
  }
  const linePos = new Float32Array(edges.length * 6);
  edges.forEach(([a, b], k) => {
    linePos.set(pos.subarray(a * 3, a * 3 + 3), k * 6);
    linePos.set(pos.subarray(b * 3, b * 3 + 3), k * 6 + 3);
  });

  const pointVertex = `
    attribute float aSize; attribute float aPhase;
    uniform float uTime; uniform float uPixelRatio; uniform float uScale;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float twinkle = 0.8 + 0.2 * sin(uTime * 1.4 + aPhase);
      gl_PointSize = aSize * uScale * uPixelRatio * twinkle * (70.0 / -mv.z);
      gl_Position = projectionMatrix * mv;
    }`;
  const pointFragment = `
    uniform vec3 uColor; uniform float uOpacity;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.05, d);
      gl_FragColor = vec4(uColor, a * uOpacity);
    }`;
  const makePoints = (positions, sizes, phases, uniforms) => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));
    const mat = new ShaderMaterial({
      vertexShader: pointVertex, fragmentShader: pointFragment, transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: pixelRatio }, uScale: { value: 1 }, ...uniforms },
    });
    return new Points(geo, mat);
  };

  const nodes = makePoints(pos, size, phase, { uColor: { value: new Color() }, uOpacity: { value: 1 } });
  group.add(nodes);

  const lineGeo = new BufferGeometry();
  lineGeo.setAttribute('position', new Float32BufferAttribute(linePos, 3));
  const lineMat = new LineBasicMaterial({ transparent: true, depthWrite: false });
  group.add(new LineSegments(lineGeo, lineMat));

  // Pulses: bright points that move along random edges.
  const pulseCount = Math.round(26 * density);
  const pulsePos = new Float32Array(pulseCount * 3);
  const pulses = Array.from({ length: pulseCount }, () => ({
    edge: Math.floor(rand() * edges.length), t: rand(), speed: 0.25 + rand() * 0.5,
  }));
  const pulsePoints = makePoints(
    pulsePos, new Float32Array(pulseCount).fill(3.0), new Float32Array(pulseCount),
    { uColor: { value: new Color() }, uOpacity: { value: 1 } },
  );
  group.add(pulsePoints);

  // Float32BufferAttribute copies its input, so write into the attribute's own array.
  const pulseArray = pulsePoints.geometry.attributes.position.array;
  function updatePulses(dt) {
    for (let i = 0; i < pulseCount; i++) {
      const p = pulses[i];
      p.t += dt * p.speed;
      if (p.t >= 1) { p.t = 0; p.edge = Math.floor(rand() * edges.length); }
      const o = p.edge * 6;
      for (let k = 0; k < 3; k++) {
        pulseArray[i * 3 + k] = linePos[o + k] + (linePos[o + 3 + k] - linePos[o + k]) * p.t;
      }
    }
    pulsePoints.geometry.attributes.position.needsUpdate = true;
  }

  function applyTheme() {
    const css = getComputedStyle(document.documentElement);
    const nodeColor = css.getPropertyValue('--scene-node').trim() || '#34c774';
    const lineColor = css.getPropertyValue('--scene-line').trim() || '#2a6b45';
    const pulseColor = css.getPropertyValue('--scene-pulse').trim() || '#b6ffd0';
    const isDark = dark.matches;
    const blending = isDark ? AdditiveBlending : NormalBlending;
    nodes.material.uniforms.uColor.value.set(nodeColor);
    pulsePoints.material.uniforms.uColor.value.set(pulseColor);
    lineMat.color.set(lineColor);
    lineMat.opacity = (isDark ? 0.35 : 0.3) * intensity;
    nodes.material.uniforms.uOpacity.value = (isDark ? 0.9 : 0.75) * intensity;
    pulsePoints.material.uniforms.uOpacity.value = 1.0 * intensity;
    [nodes.material, pulsePoints.material, lineMat].forEach((m) => { m.blending = blending; m.needsUpdate = true; });
  }

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Pull the camera back on narrow screens so the network still fits.
    camera.position.z = w < 700 ? 17 : 13;
    camera.updateProjectionMatrix();
    nodes.material.uniforms.uScale.value = w < 700 ? 0.8 : 1;
    pulsePoints.material.uniforms.uScale.value = w < 700 ? 0.8 : 1;
  }

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  let scrollProgress = 0;
  const readScroll = () => {
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    scrollProgress = MathUtils.clamp(window.scrollY / max, 0, 1);
  };
  window.addEventListener('scroll', readScroll, { passive: true });

  let elapsed = 0;
  let last = performance.now();
  let raf = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 2.5);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 2.5);
    group.rotation.y = elapsed * 0.045 + pointer.x * 0.35 + scrollProgress * 1.4;
    group.rotation.x = pointer.y * 0.18 + scrollProgress * 0.25;
    group.position.y = scrollProgress * 2.2;
    nodes.material.uniforms.uTime.value = elapsed;
    updatePulses(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function renderOnce() {
    readScroll();
    group.rotation.set(0.1, 0.5 + scrollProgress * 1.4, 0);
    group.position.y = scrollProgress * 2.2;
    updatePulses(0);
    renderer.render(scene, camera);
  }

  function run() {
    cancelAnimationFrame(raf);
    if (reduceMotion.matches || document.hidden) { if (reduceMotion.matches) renderOnce(); return; }
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  applyTheme();
  resize();
  readScroll();
  window.addEventListener('resize', () => { resize(); if (reduceMotion.matches) renderOnce(); });
  document.addEventListener('visibilitychange', run);
  reduceMotion.addEventListener('change', run);
  dark.addEventListener('change', () => { applyTheme(); if (reduceMotion.matches) renderOnce(); });
  if (reduceMotion.matches) window.addEventListener('scroll', renderOnce, { passive: true });
  run();
  document.documentElement.classList.add('webgl-ready');
}
