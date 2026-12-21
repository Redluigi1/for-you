import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createWorld, islandHeight } from './world.js';
import { buildTree, createTreeMesh, leafSlots } from './tree.js';
import { createWords } from './words.js';
import { Sound } from './audio.js';

const gsap = window.gsap;
const C = window.CONFIG;
const $ = (s) => document.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sm = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const params = new URLSearchParams(location.search);
const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- words data ---------- */
const LOVE = (Array.isArray(window.LOVE) ? window.LOVE : []).filter((r) => r && r[0] && r[1]).slice(0, 512);
if (!LOVE.length) LOVE.push(['English', 'I love you', '']);
const N = LOVE.length;
const fill = (s) => String(s ?? '').replaceAll('{her}', C.her).replaceAll('{me}', C.me).replaceAll('{n}', N);
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- renderer ---------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 1200);

const rt = new THREE.WebGLRenderTarget(innerWidth * DPR, innerHeight * DPR, { type: THREE.HalfFloatType, samples: mobile ? 2 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(DPR);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.62, 0.45, 0.32);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grain = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 1.15 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime, uVig; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float g = rnd(vUv * 1000.0 + fract(uTime * 7.0) * 100.0) - 0.5;
      c.rgb += g * 0.05;
      vec2 d = vUv - 0.5; c.rgb *= 1.0 - dot(d, d) * uVig;
      gl_FragColor = c;
    }`,
});
composer.addPass(grain);

const controls = new OrbitControls(camera, canvas);
controls.enabled = false;
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 2.2;
controls.maxDistance = 22;
controls.minPolarAngle = 0.25;
controls.maxPolarAngle = 1.5;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.7;
controls.autoRotateSpeed = 0.35;
controls.addEventListener('start', () => { controls.autoRotate = false; });

/* ---------- world ---------- */
const world = createWorld(scene, { mobile });
const env = world.env;
const sound = new Sound();

const base = new THREE.Vector3(0, islandHeight(0, 0) - 0.06, 0);
const branches = buildTree(Number(C.seed) || 7, base);
const tree = createTreeMesh(branches);
scene.add(tree.group);
const slots = leafSlots(branches, N, 11);

const memories = (C.memories || []).filter((m) => m && String(m).trim());
const goldMap = new Map();
memories.forEach((m, k) => {
  const i = Math.min(N - 1, Math.floor(40 + (N - 60) * ((k + 0.5) / memories.length)));
  goldMap.set(i, m);
});

await Promise.race([Promise.all([document.fonts.load('40px "Zodiak"'), document.fonts.load('20px "Kalam"')]), sleep(3000)]);
const words = createWords(LOVE, slots, { font: '"Zodiak", "Noto Serif", "Nirmala UI", "Segoe UI", "Noto Sans", serif', goldIdx: new Set(goldMap.keys()) });
scene.add(words.mesh);

// blossoms: the tree flowers once the words have left it
const BN = mobile ? 420 : 750;
const blossom = new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(0.07, 0),
  new THREE.MeshStandardMaterial({ color: '#ffd3dc', emissive: '#ff7f9c', emissiveIntensity: 0.55, roughness: 0.7, flatShading: true }),
  BN
);
blossom.frustumCulled = false;
const blossomData = [];
for (let i = 0; i < BN; i++) {
  const s = slots[(i * 7) % slots.length];
  const p = s.p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7));
  blossomData.push({ p, d: Math.random(), r: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3), s: 0.6 + Math.random() * 0.8 });
}
scene.add(blossom);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
let lastBloom = -1;
function updateBlossom() {
  const b = env.bloomFlowers;
  if (Math.abs(b - lastBloom) < 1e-4) return;
  lastBloom = b;
  blossom.visible = b > 0;
  blossomData.forEach((o, i) => {
    const k = Math.min(1, Math.max(0, b * 1.7 - o.d * 0.7));
    const e = k <= 0 ? 0 : 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
    _q.setFromEuler(o.r);
    _m.compose(o.p, _q, _s.setScalar(e * o.s));
    blossom.setMatrixAt(i, _m);
  });
  blossom.instanceMatrix.needsUpdate = true;
}
updateBlossom();

/* ---------- camera rig ---------- */
const rig = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
let lift = 0;
const distK = () => (camera.aspect >= 1 ? 1 : 1 + (1 - camera.aspect) * 0.8);
function framed(pos, tgt) { return pos.clone().sub(tgt).multiplyScalar(distK()).add(tgt); }
function shot(pos, tgt, dur = 3, ease = 'power2.inOut') {
  const p = framed(pos, tgt);
  if (reduced) dur = Math.min(dur, 1.2);
  gsap.to(rig.pos, { x: p.x, y: p.y, z: p.z, duration: dur, ease, overwrite: true });
  gsap.to(rig.tgt, { x: tgt.x, y: tgt.y, z: tgt.z, duration: dur, ease, overwrite: true });
  return p;
}
function enableControls() {
  rig.tgt.y += lift; lift = 0;
  controls.target.copy(rig.tgt);
  controls.enabled = true;
  controls.update();
}
function disableControls() {
  if (!controls.enabled) return;
  controls.enabled = false;
  controls.autoRotate = false;
  rig.pos.copy(camera.position);
  rig.tgt.copy(controls.target);
}
rig.pos.copy(framed(new THREE.Vector3(0, 2.4, 18), new THREE.Vector3(0, 1.2, 0)));
rig.tgt.set(0, 1.2, 0);

/* ---------- sizing ---------- */
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.8 ? 52 : 45;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  world.resize((h * DPR) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
}
addEventListener('resize', resize);
resize();

/* ---------- ui helpers ---------- */
let state = 'loading';
function caption(text, delay = 0) {
  const el = $('#caption');
  gsap.killTweensOf(el);
  gsap.to(el, {
    autoAlpha: 0, duration: 0.45, delay,
    onComplete: () => { el.textContent = fill(text); if (text) gsap.to(el, { autoAlpha: 1, duration: 1.1, ease: 'sine.out' }); },
  });
}
function showLayer(sel, dur = 0.9) { const el = $(sel); el.classList.add('on'); return gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: dur, ease: 'sine.out' }); }
function hideLayer(sel, dur = 0.7) { const el = $(sel); return gsap.to(el, { autoAlpha: 0, duration: dur, ease: 'sine.in', onComplete: () => el.classList.remove('on') }); }

let soundPref = true;
function setSoundLabel() {
  $('#snd').textContent = soundPref ? 'sound on' : 'sound off';
  $('#snd-intro').innerHTML = soundPref ? "sound on <small>(it's just rain)</small>" : 'sound off';
  $('#snd-intro').setAttribute('aria-pressed', soundPref);
}
$('#snd-intro').addEventListener('click', () => { soundPref = !soundPref; setSoundLabel(); });
$('#snd').addEventListener('click', () => { soundPref = !soundPref; setSoundLabel(); sound.setOn(soundPref); });
setSoundLabel();

/* ---------- count ---------- */
let born = 0, shownBorn = -1;
$('#count span').textContent = `of ${N}`;
function updateCount() {
  if (born === shownBorn) return;
  shownBorn = born;
  $('#count b').textContent = born;
}

/* ---------- picking ---------- */
const _v = new THREE.Vector3();
function toScreen(v) { _v.copy(v).project(camera); return [(_v.x * 0.5 + 0.5) * innerWidth, (-_v.y * 0.5 + 0.5) * innerHeight, _v.z]; }
function pickWord(x, y, radius) {
  let best = -1, bs = Infinity;
  const cp = camera.position;
  for (let i = 0; i < born; i++) {
    _v.fromArray(words.offsets, i * 3);
    const dist = _v.distanceTo(cp);
    _v.project(camera);
    if (_v.z > 1 || _v.z < -1) continue;
    const sx = (_v.x * 0.5 + 0.5) * innerWidth, sy = (-_v.y * 0.5 + 0.5) * innerHeight;
    const d = Math.hypot((sx - x) * 0.55, sy - y);
    if (d > radius) continue;
    const score = d + dist * 2.5;
    if (score < bs) { bs = score; best = i; }
  }
  return best;
}

/* ---------- reveal a word ---------- */
let revealIdx = -1, reveals = 0;
function reveal(i) {
  revealIdx = i;
  words.uniforms.uSel.value = i;
  gsap.to(words.uniforms.uDim, { value: 1, duration: 0.6 });
  const [lang, phrase, rom] = LOVE[i];
  const mem = goldMap.get(i);
  const ph = $('.r-phrase');
  ph.textContent = phrase;
  ph.dir = 'auto';
  $('.r-lang').textContent = lang.toLowerCase();
  $('.r-rom').textContent = rom ? rom : '';
  $('.r-memory').textContent = mem ? fill(mem) : '';
  $('#reveal').classList.toggle('gold', !!mem);
  $('#reveal').style.pointerEvents = '';
  showLayer('#reveal', 0.5);
  gsap.fromTo('#reveal .r-inner > *', { y: 14, opacity: 0, filter: 'blur(6px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', duration: 0.9, stagger: 0.12, ease: 'power2.out' });
  sound.note(587.33 * Math.pow(2, [0, 2, 4, 7, 9][i % 5] / 12), 0, 0.05, 2.2);
  reveals++;
  if (reveals >= 3) showNext();
}
function closeReveal() {
  if (revealIdx < 0) return;
  revealIdx = -1;
  words.uniforms.uSel.value = -10;
  gsap.to(words.uniforms.uDim, { value: 0, duration: 0.6 });
  $('#reveal').style.pointerEvents = 'none';
  hideLayer('#reveal', 0.45);
}
$('#reveal').addEventListener('click', closeReveal);

function focusLeaf(i) {
  closeReveal();
  controls.autoRotate = false;
  const p = new THREE.Vector3().fromArray(words.offsets, i * 3);
  const dir = camera.position.clone().sub(controls.target).normalize();
  const to = p.clone().addScaledVector(dir, 3.2);
  to.y = Math.max(to.y, 0.8);
  gsap.to(controls.target, { x: p.x, y: p.y, z: p.z, duration: 1.6, ease: 'power2.inOut' });
  gsap.to(camera.position, { x: to.x, y: to.y, z: to.z, duration: 1.6, ease: 'power2.inOut', onComplete: () => reveal(i) });
}

/* ---------- search ---------- */
const dl = $('#langs');
[...LOVE.map((r, i) => [r[0], i])].sort((a, b) => a[0].localeCompare(b[0])).forEach(([name]) => {
  const o = document.createElement('option'); o.value = name; dl.appendChild(o);
});
function findLang(q) {
  q = q.trim().toLowerCase();
  if (!q) return -1;
  let i = LOVE.findIndex((r) => r[0].toLowerCase() === q);
  if (i < 0) i = LOVE.findIndex((r) => r[0].toLowerCase().startsWith(q));
  if (i < 0) i = LOVE.findIndex((r) => r[0].toLowerCase().includes(q));
  return i;
}
$('#find').addEventListener('submit', (e) => {
  e.preventDefault();
  const i = findLang($('#find-in').value);
  $('#find-in').blur();
  if (i >= 0 && state === 'explore') focusLeaf(i);
  else if (i < 0) { gsap.fromTo('#find-in', { x: -6 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' }); }
});
$('#find-in').addEventListener('change', () => {
  const i = LOVE.findIndex((r) => r[0].toLowerCase() === $('#find-in').value.trim().toLowerCase());
  if (i >= 0 && state === 'explore') { $('#find-in').blur(); focusLeaf(i); }
});

/* ---------- pointer ---------- */
let holding = false, hold = 0, grow = 0.045, released = false;
const HOLD_SECONDS = 12;
const finger = $('#finger');
let down = null;

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (state === 'grow') {
    holding = true;
    gsap.set(finger, { x: e.clientX, y: e.clientY });
    gsap.to(finger, { autoAlpha: 1, scale: 1, duration: 0.35 });
  }
});
addEventListener('pointermove', (e) => {
  if (holding) gsap.set(finger, { x: e.clientX, y: e.clientY });
  if (state === 'explore' && !mobile && e.target === canvas && !e.buttons && revealIdx < 0) {
    const i = pickWord(e.clientX, e.clientY, 22);
    words.uniforms.uHover.value = i;
    const tip = $('#tip');
    canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
    if (i >= 0) { tip.textContent = LOVE[i][0].toLowerCase(); gsap.set(tip, { x: e.clientX + 16, y: e.clientY + 14, autoAlpha: 1 }); }
    else gsap.set(tip, { autoAlpha: 0 });
  }
});
function endHold() {
  if (!holding) return;
  holding = false;
  gsap.to(finger, { autoAlpha: 0, scale: 0.6, duration: 0.4 });
  if (state === 'grow' && hold < 1 && !released) { released = true; caption(C.captions.growKeep); }
}
addEventListener('pointerup', (e) => {
  endHold();
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
  const wasCanvas = e.target === canvas;
  down = null;
  if (moved < 9 && dt < 600 && wasCanvas) onTap(e.clientX, e.clientY);
});
addEventListener('pointercancel', endHold);
addEventListener('contextmenu', (e) => e.preventDefault());

function onTap(x, y) {
  if (state === 'bottle') {
    const b = world.bottle.position.clone(); b.y += 0.2;
    const [sx, sy] = toScreen(b);
    if (Math.hypot(sx - x, sy - y) < (mobile ? 120 : 95)) openLetter();
    else gsap.fromTo(world.bottle.userData, { beacon: 1.6 }, { beacon: 1, duration: 0.8 });
  } else if (state === 'explore') {
    const i = pickWord(x, y, mobile ? 34 : 24);
    if (i >= 0) reveal(i);
  }
}

/* ---------- story ---------- */
async function intro() {
  state = 'intro';
  gsap.set('#intro', { autoAlpha: 1 });
  const box = $('.intro-lines');
  box.innerHTML = '';
  const lines = (C.intro || []).map(fill);
  lines.forEach((l) => { const p = document.createElement('p'); p.className = 'l'; p.textContent = l; box.appendChild(p); });
  await sleep(500);
  for (const el of box.children) {
    gsap.fromTo(el, { autoAlpha: 0, y: 10, filter: 'blur(8px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 1.6, ease: 'power2.out' });
    await sleep(1300 + el.textContent.length * 28);
  }
  gsap.fromTo('.intro-actions', { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.2 });
}

async function enter() {
  if (state !== 'intro') return;
  state = 'rain';
  sound.setOn(soundPref);
  sound.setRain(1);
  gsap.to('#intro', { autoAlpha: 0, duration: 2.4, ease: 'sine.inOut', onComplete: () => $('#intro').classList.remove('on') });
  gsap.to('#hud', { autoAlpha: 1, duration: 1, delay: 2 });
  gsap.set('#count', { autoAlpha: 0 });
  shot(new THREE.Vector3(0, 1.9, 13), new THREE.Vector3(0, 1.3, 0), 9, 'sine.inOut');
  caption(C.captions.rain, 1.8);
  await sleep(6500);
  // the bottle
  const b = world.bottle;
  b.visible = true;
  gsap.to(b.userData, { drift: 1, duration: 8, ease: 'none' });
  gsap.to(b.userData, { beacon: 1, duration: 1.5, delay: 3 });
  shot(new THREE.Vector3(2.4, 1.7, 10.5), new THREE.Vector3(2.6, 0.4, 3.8), 5);
  await sleep(2600);
  state = 'bottle';
  caption(C.captions.bottle);
}
$('#enter').addEventListener('click', enter);

/* ---------- the letter ---------- */
function tallySVG(n, zero = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const j = () => (Math.random() - 0.5) * 2.2;
  const paths = [];
  if (zero) {
    svg.setAttribute('viewBox', '0 0 40 40'); svg.style.width = '40px';
    paths.push(`M 22 6 C 10 5, 7 16, 8 23 C 9 33, 20 37, 27 31 C 34 25, 33 10, 23 6.5 C 21 6, 19 7, 18.5 8.5`);
  } else {
    const groups = Math.ceil(n / 5);
    const W = groups * 46;
    svg.setAttribute('viewBox', `0 0 ${W} 40`); svg.style.width = `${W}px`;
    for (let k = 0; k < n; k++) {
      const g = Math.floor(k / 5), m = k % 5, gx = g * 46 + 4;
      if (m < 4) {
        const x = gx + m * 8;
        paths.push(`M ${x + j()} ${6 + j()} Q ${x + 1.5 + j()} 20 ${x + j() * 0.6} ${34 + j()}`);
      } else {
        paths.push(`M ${gx - 4 + j()} ${26 + j()} Q ${gx + 14} ${21 + j()} ${gx + 32 + j()} ${12 + j()}`);
      }
    }
  }
  paths.forEach((d) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  });
  svg.classList.add('marks');
  return svg;
}

function wrapWords(node) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 3) {
      const frag = document.createDocumentFragment();
      child.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
        const s = document.createElement('span'); s.className = 'w'; s.textContent = part; frag.appendChild(s);
      });
      child.replaceWith(frag);
    } else if (child.nodeType === 1) wrapWords(child);
  }
}

function buildLetter() {
  const body = $('.sheet-body');
  body.innerHTML = '';
  for (const raw of C.letter || []) {
    if (raw === '[[tally]]') {
      const t = document.createElement('div');
      t.className = 'tally blk';
      const n = Math.max(1, Math.min(40, Number(C.breakups) || 1));
      [[fill(C.tally?.[0] ?? 'times we broke up'), tallySVG(n)], [fill(C.tally?.[1] ?? 'times we came back'), tallySVG(n)], [fill(C.tally?.[2] ?? 'times i stopped loving you'), tallySVG(0, true)]].forEach(([label, svg]) => {
        const row = document.createElement('div'); row.className = 'row';
        const l = document.createElement('span'); l.className = 'lab'; l.textContent = label;
        row.append(l, svg); t.appendChild(row);
      });
      body.appendChild(t);
      continue;
    }
    const p = document.createElement('p');
    p.className = 'blk';
    p.innerHTML = esc(fill(raw)).replace(/~~(.+?)~~/g, '<span class="x">$1</span>');
    wrapWords(p);
    body.appendChild(p);
  }
  const sig = document.createElement('p');
  sig.className = 'sig blk';
  sig.textContent = fill(C.signoff || '{me}');
  body.appendChild(sig);
}

let letterTl = null;
function playLetter() {
  const tl = gsap.timeline();
  const sheet = $('.sheet');
  const follow = (blk) => tl.add(() => {
    const bottom = blk.offsetTop + blk.offsetHeight + 60;
    if (bottom > sheet.scrollTop + sheet.clientHeight) sheet.scrollTo({ top: bottom - sheet.clientHeight * 0.75, behavior: 'smooth' });
  });
  for (const blk of $('.sheet-body').children) {
    follow(blk);
    if (blk.classList.contains('tally')) {
      tl.set(blk, { autoAlpha: 1 });
      blk.querySelectorAll('.row').forEach((row) => {
        tl.fromTo(row.querySelector('.lab'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 });
        row.querySelectorAll('path').forEach((p) => {
          const L = p.getTotalLength();
          gsap.set(p, { strokeDasharray: L, strokeDashoffset: L });
          tl.to(p, { strokeDashoffset: 0, duration: 0.16 + L / 400, ease: 'power1.in' });
        });
        tl.to({}, { duration: 0.25 });
      });
      continue;
    }
    tl.set(blk, { autoAlpha: 1 });
    // write word by word; when a crossed-out phrase is finished, cross it out before carrying on
    let seg = [];
    const flush = () => {
      if (!seg.length) return;
      tl.fromTo(seg, { opacity: 0, filter: 'blur(3px)' }, { opacity: 1, filter: 'blur(0px)', duration: 0.45, stagger: 0.06, ease: 'sine.out' });
      seg = [];
    };
    for (const w of blk.querySelectorAll('.w')) {
      seg.push(w);
      const x = w.parentElement.classList.contains('x') ? w.parentElement : null;
      if (x && w === x.lastElementChild) {
        flush();
        tl.to({}, { duration: 0.35 });
        tl.add(() => x.classList.add('on'));
        tl.to({}, { duration: 0.6 });
      }
    }
    flush();
    tl.to({}, { duration: blk.classList.contains('sig') ? 0.2 : 0.55 });
  }
  tl.add(() => sheet.scrollTo({ top: sheet.scrollHeight, behavior: 'smooth' }));
  tl.fromTo('#plant', { autoAlpha: 0, y: 6 }, { autoAlpha: 1, y: 0, duration: 0.8 });
  letterTl = tl;
}

async function openLetter() {
  if (state !== 'bottle') return;
  state = 'letter';
  sound.chime();
  caption('');
  const b = world.bottle;
  gsap.to(b.userData, { beacon: 0, duration: 0.6 });
  shot(new THREE.Vector3(3.3, 1.1, 6.8), new THREE.Vector3(3.6, 0.2, 3.9), 2.2);
  gsap.to(b.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.9, delay: 0.9, ease: 'back.in(2)', onComplete: () => { b.visible = false; } });
  await sleep(1100);
  buildLetter();
  gsap.set('.sheet-body .blk, #plant', { autoAlpha: 0 });
  $('#letter').classList.add('on');
  gsap.fromTo('#letter', { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6 });
  gsap.fromTo('.sheet', { y: '30vh', rotate: 6, scale: 0.92 }, { y: 0, rotate: -0.8, scale: 1, duration: 1.4, ease: 'power3.out' });
  await sleep(900);
  playLetter();
}
// tap the paper to hurry it up
$('.sheet').addEventListener('click', (e) => {
  if (e.target.id === 'plant') return;
  if (letterTl && letterTl.progress() < 1) letterTl.timeScale(4);
});
$('#plant').addEventListener('click', startGrow);

/* ---------- growing ---------- */
function startGrow() {
  if (state === 'grow') return;
  state = 'grow';
  hideLayer('#letter', 0.9);
  gsap.to('.sheet', { y: '-20vh', rotate: -4, duration: 0.9, ease: 'power2.in' });
  shot(new THREE.Vector3(0, 2.1, 10.8), new THREE.Vector3(0, 1.8, 0), 3);
  gsap.to('#count', { autoAlpha: 1, duration: 1, delay: 1 });
  caption(C.captions.grow, 0.8);
}

function growEnv() {
  env.rain = 1 - sm(0.05, 0.5, hold);
  env.cloud = 1 - 0.9 * sm(0.12, 0.8, hold);
  env.glow = sm(0.55, 1, grow);
  env.fire = sm(0.72, 1, grow);
  lift = grow * 1.7;
}

function finishGrow() {
  if (state !== 'grow') return;
  state = 'explore';
  holding = false;
  gsap.to(finger, { autoAlpha: 0, duration: 0.4 });
  sound.chime();
  caption(C.captions.grown);
  setTimeout(() => {
    enableControls();
    controls.autoRotate = true;
    caption(C.captions.explore);
    gsap.to('#find', { autoAlpha: 1, duration: 1 });
    if (goldMap.size) caption(C.captions.gold, 9);
  }, 3800);
  setTimeout(showNext, 40000);
}

let nextShown = false;
function showNext() {
  if (nextShown || state !== 'explore') return;
  nextShown = true;
  gsap.fromTo('#next', { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 1, delay: 1.2 });
}
$('#next').addEventListener('click', ask);
$('#ready').addEventListener('click', () => { gsap.to('#ready', { autoAlpha: 0, duration: 0.4 }); ask(); });

/* ---------- the question ---------- */
const ring = $('#hold .prog');
const RING_LEN = 2 * Math.PI * 46;
ring.style.strokeDasharray = RING_LEN;
const hp = { v: 0 };
let holdTween = null, beat = null;
const drawRing = () => { ring.style.strokeDashoffset = RING_LEN * (1 - hp.v); };
drawRing();

function ask() {
  if (state !== 'explore') return;
  state = 'ask';
  closeReveal();
  disableControls();
  gsap.to(['#next', '#find', '#caption'], { autoAlpha: 0, duration: 0.5, overwrite: true });
  shot(new THREE.Vector3(0, 2.4, 13.5), new THREE.Vector3(0, 3.3, 0), 2.6);
  $('.ask-reply').textContent = '';
  $('#ask').classList.add('on');
  gsap.set('#ask', { autoAlpha: 1 });
  gsap.fromTo('#ask > *:not(.ask-reply)', { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 1.1, stagger: 0.35, delay: 1.2, ease: 'power2.out' });
}

function holdStart(e) {
  if (state !== 'ask') return;
  e?.preventDefault?.();
  holdTween?.kill();
  holdTween = gsap.to(hp, { v: 1, duration: 2.4 * (1 - hp.v), ease: 'none', onUpdate: drawRing, onComplete: yes });
  const thump = () => {
    gsap.fromTo('#hold', { scale: 1.07 }, { scale: 1, duration: 0.5, ease: 'power2.out' });
    navigator.vibrate?.([16, 120, 26]);
    sound.note(146.83, 0, 0.06, 0.5);
    sound.note(146.83, 0.16, 0.04, 0.5);
  };
  thump();
  clearInterval(beat);
  beat = setInterval(thump, 760);
}
function holdEnd() {
  clearInterval(beat);
  if (hp.v >= 1 || state !== 'ask') return;
  holdTween?.kill();
  holdTween = gsap.to(hp, { v: 0, duration: 0.6, ease: 'power2.out', onUpdate: drawRing });
}
const hb = $('#hold');
hb.addEventListener('pointerdown', (e) => { hb.setPointerCapture?.(e.pointerId); holdStart(e); });
hb.addEventListener('pointerup', holdEnd);
hb.addEventListener('pointercancel', holdEnd);
hb.addEventListener('lostpointercapture', holdEnd);
hb.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) holdStart(e); });
hb.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') holdEnd(); });

$('#notyet').addEventListener('click', async () => {
  if (state !== 'ask') return;
  state = 'explore';
  const r = $('.ask-reply');
  r.textContent = fill(C.notYetReply);
  gsap.to('#ask > *:not(.ask-reply)', { autoAlpha: 0, duration: 0.6 });
  gsap.fromTo(r, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 1, delay: 0.5 });
  await sleep(5200);
  gsap.to('#ask', { autoAlpha: 0, duration: 0.8, onComplete: () => $('#ask').classList.remove('on') });
  enableControls();
  controls.autoRotate = true;
  gsap.to('#find', { autoAlpha: 1, duration: 1 });
  gsap.to('#ready', { autoAlpha: 1, duration: 1.2, delay: 8 });
});

/* ---------- yes ---------- */
const PLANE_Z = -1.5;
function nameTargets(camPos, tgt) {
  const text = fill(C.skyText || '{her}');
  const W = 1600, H = 460;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  let fs = 320;
  ctx.font = `500 ${fs}px "Zodiak", serif`;
  let w = ctx.measureText(text).width;
  if (w > W * 0.94) { fs *= (W * 0.94) / w; ctx.font = `500 ${fs}px "Zodiak", serif`; }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(text, W / 2, H / 2);
  const img = ctx.getImageData(0, 0, W, H).data;
  const pts = [];
  let minX = W, maxX = 0, minY = H, maxY = 0;
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) {
    if (img[(y * W + x) * 4 + 3] > 150) { pts.push([x, y]); if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (!pts.length) pts.push([W / 2, H / 2]);
  for (let i = pts.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [pts[i], pts[k]] = [pts[k], pts[i]]; }
  const D = camPos.z - PLANE_Z;
  const visH = 2 * D * Math.tan((camera.fov * Math.PI) / 360), visW = visH * camera.aspect;
  const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
  const s = Math.min((visW * 0.86) / bw, (visH * 0.24) / bh);
  const cx = (minX + maxX) / 2, cyPx = (minY + maxY) / 2;
  const cy = tgt.y + visH * 0.22;
  const chosen = [];
  for (let i = 0; i < N; i++) {
    const p = pts[i % pts.length];
    const jitter = i >= pts.length ? 1.6 : 0;
    chosen.push([(p[0] - cx + (Math.random() - 0.5) * jitter) * s, cy - (p[1] - cyPx + (Math.random() - 0.5) * jitter) * s, PLANE_Z + (Math.random() - 0.5) * 0.5]);
  }
  chosen.sort((a, b) => a[0] - b[0]);
  const order = [...Array(N).keys()].sort((a, b) => words.offsets[a * 3] - words.offsets[b * 3]);
  const out = new Float32Array(N * 3);
  order.forEach((wi, k) => out.set(chosen[k], wi * 3));
  return out;
}

async function yes() {
  if (state !== 'ask') return;
  state = 'end';
  clearInterval(beat);
  navigator.vibrate?.([30, 60, 30, 60, 80]);
  gsap.to('#ask', { autoAlpha: 0, duration: 0.9, onComplete: () => $('#ask').classList.remove('on') });
  sound.dawn();
  words.uniforms.uSel.value = -10;
  words.uniforms.uDim.value = 0;
  const tgt = new THREE.Vector3(0, 6.0, 0);
  const camPos = shot(new THREE.Vector3(0, 3.6, 17.5), tgt, 4.5, 'power2.inOut');
  words.setTargets(nameTargets(camPos, tgt));
  gsap.to(env, { dawn: 1, duration: 8, ease: 'sine.inOut' });
  gsap.to(env, { cloud: 0, rain: 0, duration: 4 });
  gsap.to(env, { bloomFlowers: 1, duration: 6, delay: 2.5 });
  gsap.to(env, { glow: 0.5, fire: 0.6, duration: 5 });
  gsap.to(words.uniforms.uMorph, { value: 1, duration: 6.5, delay: 1.4, ease: 'sine.inOut' });
  gsap.to(bloom, { strength: 0.8, duration: 6 });
  gsap.to('#count', { autoAlpha: 0, duration: 1.5 });
  await sleep(7800);
  const wa = $('#wa');
  const digits = String(C.phone || '').replace(/\D/g, '');
  if (digits) { wa.href = `https://wa.me/${digits}?text=${encodeURIComponent(fill(C.replyText))}`; wa.textContent = fill(C.end?.button || 'text him'); }
  else wa.remove();
  $('.end-1').textContent = fill(C.end?.line1 ?? 'hi.');
  $('.end-2').textContent = fill(C.end?.line2 ?? 'i missed you.');
  $('.end-foot').textContent = fill(C.end?.foot ?? 'made by {me}, for {her}');
  $('#end').classList.add('on');
  gsap.set('#end', { autoAlpha: 1 });
  gsap.fromTo('#end > *', { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 1.4, stagger: 0.6, ease: 'power2.out' });
}
$('#again').addEventListener('click', () => location.reload());

/* ---------- loop ---------- */
const clock = new THREE.Clock();
let t = 0, lastRain = -1;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  t += dt;
  if (state === 'grow' && holding && hold < 1) {
    hold = Math.min(1, hold + dt / HOLD_SECONDS);
    grow = 0.045 + 0.955 * Math.pow(hold, 0.62);
    growEnv();
    if (hold >= 1) finishGrow();
  }
  tree.update(grow);
  words.uniforms.uTime.value = t;
  words.uniforms.uGrow.value = grow;
  while (born < N && words.births[born] <= grow) { born++; if (born % 2 === 0) sound.pluck(born); }
  updateCount();
  world.update(t, dt);
  updateBlossom();
  if (Math.abs(env.rain - lastRain) > 0.01) { lastRain = env.rain; sound.setRain(env.rain); }

  if (controls.enabled) controls.update();
  else {
    camera.position.copy(rig.pos);
    if (!reduced) { camera.position.x += Math.sin(t * 0.21) * 0.14; camera.position.y += Math.sin(t * 0.17) * 0.07; }
    camera.position.y += lift * 0.55;
    _v.copy(rig.tgt); _v.y += lift;
    camera.lookAt(_v);
  }
  grain.uniforms.uTime.value = t;
  composer.render();
  requestAnimationFrame(frame);
}

/* ---------- go ---------- */
$('#loading').remove();
frame();

const jump = params.get('jump');
if (jump) {
  $('#intro').classList.remove('on');
  gsap.set('#intro', { autoAlpha: 0 });
  gsap.set('#hud', { autoAlpha: 1 });
  if (jump === 'letter') { state = 'bottle'; world.bottle.visible = true; world.bottle.userData.drift = 1; openLetter(); }
  else if (jump === 'grow') { startGrow(); }
  else {
    state = 'grow'; hold = 1; grow = 1; growEnv();
    gsap.set('#count', { autoAlpha: 1 });
    rig.pos.copy(framed(new THREE.Vector3(0, 2.1, 10.8), new THREE.Vector3(0, 1.8, 0))); rig.tgt.set(0, 1.8, 0);
    finishGrow();
    if (jump === 'ask' || jump === 'end') setTimeout(() => { ask(); if (jump === 'end') setTimeout(yes, 1500); }, 4200);
  }
} else {
  $('#intro').classList.add('on');
  intro();
}
