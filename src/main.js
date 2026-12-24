import './style.css';
import * as THREE from 'three';
import Lenis from 'lenis';
import gsap from 'gsap';
import { MODELS, FINISHES, TINTS, HERO_MODELS, HERO_FACE, T, modelById, finishById, tintById } from './config.js';
import { buildGlasses, shared } from './glasses.js';
import { createHero, createStudio, createCase } from './sets.js';
import { createRide } from './ride.js';
import { createPost } from './post.js';
import { unlock, setMuted, rideSound, sfx, audio } from './audio.js';

const _qc = {};
const $ = (s) => { let e = _qc[s]; if (!e || !e.isConnected) { e = document.querySelector(s); if (e) _qc[s] = e; } return e; };
// write a style/prop only when it changed (avoids needless style recalcs every frame)
const wr = (el, k, v) => { const c = el.__w || (el.__w = {}); if (c[k] !== v) { c[k] = v; el.style[k] = v; } };
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer:coarse)').matches;
const mobile = coarse || innerWidth < 760;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
history.scrollRestoration = 'manual';
if (params.has('nolag')) gsap.ticker.lagSmoothing(0);

/* ---------- renderer ---------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
let dprCap = mobile ? 1.25 : 1.5;
let W = innerWidth, H = innerHeight, portrait = false;
renderer.setPixelRatio(Math.min(devicePixelRatio, dprCap)); renderer.setSize(W, H, false);

const scene = new THREE.Scene(); scene.background = new THREE.Color(0x060608);
const camera = new THREE.PerspectiveCamera(34, W / H, 0.02, 200);
const hero = createHero(); scene.add(hero.root);
const studio = createStudio(); studio.root.position.y = -40; scene.add(studio.root);
const caseSet = createCase(); caseSet.root.position.set(0, -40.6, 0); caseSet.root.visible = false; scene.add(caseSet.root);
const ride = createRide();
const portalRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: mobile ? 0 : 2 });
shared.uPortalTex.value = portalRT.texture;
const post = createPost(renderer, scene, camera, W, H, mobile);
post.composer.setPixelRatio(renderer.getPixelRatio());

/* ---------- state ---------- */
const S = { c: 0, model: params.get('model') || 'viper', caseOn: false, caseW: 0, macro: 0, lidTarget: 0, explode: 0, fold: 0, modal: null };
if (!MODELS.find((m) => m.id === S.model)) S.model = 'viper';
const builds = store.get('arc.builds', {});
for (const m of MODELS) builds[m.id] = { finish: m.finish, tint: m.tint, engrave: '', ...(builds[m.id] || {}) };
let bag = store.get('arc.bag', []);
const saveBuilds = () => store.set('arc.builds', builds);
const saveBag = () => store.set('arc.bag', bag.map(({ thumb, ...r }) => ({ ...r, thumb })));

let gl = null, refl = null;
function mountGlasses(id) {
  if (gl) { scene.remove(gl.group); gl.dispose(); }
  if (refl) { scene.remove(refl); refl = null; }
  S.model = id;
  gl = buildGlasses(id, builds[id]);
  scene.add(gl.group);
  refl = gl.group.clone(); scene.add(refl); refl.traverse((o) => { if (o.isMesh) o.renderOrder = o.renderOrder; });
  gl.setExplode(S.explode); gl.setFold(S.fold);
}
mountGlasses(S.model);
if (params.get('engrave')) { builds[S.model].engrave = params.get('engrave').slice(0, 5); gl.setEngrave(builds[S.model].engrave); }

/* ---------- thumbnails (rendered with the real 3D model) ---------- */
const thumbRT = new THREE.WebGLRenderTarget(520, 325, { type: THREE.HalfFloatType, samples: 4 });
const thumbScene = new THREE.Scene(); thumbScene.background = new THREE.Color(0.012, 0.013, 0.02);
const thumbCam = new THREE.PerspectiveCamera(28, 520 / 325, 0.1, 50);
const thumbBack = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.ShaderMaterial({ depthWrite: false, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vUv;void main(){float r=length(vUv-vec2(.5,.45));gl_FragColor=vec4(vec3(.055,.058,.075)*(1.-r*1.3)+vec3(.05,.018,.004)*exp(-r*5.),1.);}' }));
thumbBack.position.z = -4; thumbScene.add(thumbBack);
const px = new Uint16Array(520 * 325 * 4), pf = new Float32Array(520 * 325 * 4);
function renderThumb(id, cfg, scale = 1) {
  const g = buildGlasses(id, cfg); g.group.rotation.set(0.1, 0.62, 0); thumbScene.add(g.group);
  g.group.position.y = 0; thumbCam.position.set(0, 0.12, 4.3); thumbCam.lookAt(0, -0.02, 0);
  const sp = [shared.uPortal.value, shared.uStudio.value]; shared.uPortal.value = 0; shared.uStudio.value = 1;
  const prevTM = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(thumbRT); renderer.render(thumbScene, thumbCam); renderer.setRenderTarget(null);
  renderer.toneMapping = prevTM; shared.uPortal.value = sp[0]; shared.uStudio.value = sp[1];
  const buf = new Uint16Array(520 * 325 * 4); renderer.readRenderTargetPixels(thumbRT, 0, 0, 520, 325, buf);
  const c = document.createElement('canvas'); c.width = Math.round(520 * scale); c.height = Math.round(325 * scale);
  const full = document.createElement('canvas'); full.width = 520; full.height = 325;
  const x = full.getContext('2d'), im = x.createImageData(520, 325);
  for (let yy = 0; yy < 325; yy++) for (let xx = 0; xx < 520; xx++) {
    const si = ((324 - yy) * 520 + xx) * 4, di = (yy * 520 + xx) * 4;
    for (let k = 0; k < 3; k++) { const v = THREE.DataUtils.fromHalfFloat(buf[si + k]); const m = 1 - Math.exp(-Math.max(v, 0) * 1.5); im.data[di + k] = Math.pow(m, 1 / 2.2) * 255; }
    im.data[di + 3] = 255;
  }
  x.putImageData(im, 0, 0); c.getContext('2d').drawImage(full, 0, 0, c.width, c.height);
  thumbScene.remove(g.group); g.dispose();
  return c.toDataURL('image/jpeg', 0.86);
}
const thumbs = {};
const refreshThumb = (id) => { thumbs[id] = renderThumb(id, builds[id]); };

const orbit = { yaw: 0.55, pitch: 0.13, dist: 4.4, vy: 0, vp: 0, drag: false, lx: 0, ly: 0 };
const orbitBase = () => (innerWidth / innerHeight < 0.95 ? 6.6 : 4.4);
/* ---------- layout ---------- */
const heroLay = { hx: 2.4, hy: 0, camY: -0.8, dist: 11.8, fov: 34 };
function layout() {
  W = innerWidth; H = innerHeight; portrait = W / H < 0.95;
  renderer.setPixelRatio(Math.min(devicePixelRatio, dprCap));
  renderer.setSize(W, H, false);
  post.composer.setPixelRatio(renderer.getPixelRatio()); post.composer.setSize(W, H);
  post.bloom.resolution.set(W / 2, H / 2);
  const bs = renderer.getDrawingBufferSize(new THREE.Vector2());
  portalRT.setSize(bs.x, bs.y); shared.uRes.value.copy(bs);
  camera.aspect = W / H;
  if (portrait) Object.assign(heroLay, { fov: 44, dist: 10.5, hx: 0, hy: 0.7, camY: -0.5 });
  else Object.assign(heroLay, { fov: 34, dist: 8.6, hx: 0.22 * 2 * 8.6 * Math.tan(0.2967) * Math.min(W / H, 1.9), hy: 0, camY: -0.55 });
  ride.resize(W, H, portrait);
  if (!S.exploded && !orbit.drag) orbit.dist = orbitBase() + (S.exploded ? 1.1 : 0);
}
let trackH = 300, lastSp = '', lastDs = '';
let _rz = 0; addEventListener('resize', () => { clearTimeout(_rz); _rz = setTimeout(() => { layout(); trackH = $('#track').clientHeight; }, 120); }); layout(); trackH = $('#track').clientHeight;

/* ---------- scroll ---------- */
const lenis = new Lenis({ lerp: reduced ? 1 : 0.085, smoothWheel: true, wheelMultiplier: 0.9 });
let prevC = 0;
const scrollTo = (c, o = {}) => lenis.scrollTo(c * lenis.limit, { duration: 3.2, ...o });

/* ---------- input ---------- */
const pointer = { x: 0, y: 0, vx: 0 };
let lean = 0, leanT = 0, touchLean = 0;
addEventListener('pointermove', (e) => {
  const nx = (e.clientX / W) * 2 - 1; pointer.vx = nx - pointer.x; pointer.x = nx; pointer.y = (e.clientY / H) * 2 - 1;
  cursor.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  if (e.pointerType === 'touch' && S.c > 0.3 && S.c < 0.78) touchLean = clamp(touchLean + e.movementX / W * 4, -1, 1);
});
const cursor = $('#cursor');
addEventListener('pointerover', (e) => { const t = e.target; cursor.classList.toggle('sm', !!t.closest?.('button,a,input,#stageDrag,.card')); cursor.classList.toggle('big', !!t.closest?.('#stageDrag')); });
addEventListener('deviceorientation', (e) => { if (e.gamma != null && coarse) touchLean = clamp(e.gamma / 35, -1, 1) * 0.7; });
document.addEventListener('pointerdown', () => unlock(), { once: false, passive: true });
try { if (coarse && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) addEventListener('click', () => DeviceOrientationEvent.requestPermission().catch(() => {}), { once: true }); } catch {}

/* orbit */
const dragEl = $('#stageDrag');
dragEl.addEventListener('pointerdown', (e) => { orbit.drag = true; orbit.lx = e.clientX; orbit.ly = e.clientY; dragEl.setPointerCapture(e.pointerId); });
dragEl.addEventListener('pointermove', (e) => { if (!orbit.drag) return; const dx = e.clientX - orbit.lx, dy = e.clientY - orbit.ly; orbit.lx = e.clientX; orbit.ly = e.clientY; orbit.yaw -= dx * 0.008; orbit.pitch = clamp(orbit.pitch + dy * 0.005, -0.45, 0.8); orbit.vy = -dx * 0.008; orbit.vp = dy * 0.002; });
dragEl.addEventListener('pointerup', () => { orbit.drag = false; });
dragEl.addEventListener('pointercancel', () => { orbit.drag = false; });
dragEl.addEventListener('wheel', (e) => { if (S.c > 0.99 && e.deltaY < 0 === false) orbit.dist = clamp(orbit.dist + e.deltaY * 0.002, 3.2, 6); }, { passive: true });

/* ---------- poses ---------- */
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const heroPos = v3(), faceW = v3(), studioPos = v3(0, -40, 0);
const Gq = new THREE.Quaternion();
const out = { pos: v3(), look: v3(), fov: 34 };
const heroCam = v3(), heroLook = v3(), lensCamW = v3(), lensLookW = v3();
const lensPose = () => {
  gl.group.updateMatrixWorld(true);
  const lc = gl.lensCenter;
  lensCamW.copy(lc).add(v3(0, 0, 0.14)); gl.group.localToWorld(lensCamW);
  lensLookW.copy(lc).add(v3(0, 0, -1)); gl.group.localToWorld(lensLookW);
};
const orbitPos = (target, yawOff = 0) => {
  const y = orbit.yaw + yawOff, p = orbit.pitch;
  return v3(target.x + orbit.dist * Math.sin(y) * Math.cos(p), target.y + orbit.dist * Math.sin(p), target.z + orbit.dist * Math.cos(y) * Math.cos(p));
};
const casePos = v3(), caseLook = v3();
const macroPos = v3(), macroLook = v3();

/* ---------- case sequencing ---------- */
let lidAngle = 0, lidVel = 0;
function enterCase() {
  if (S.caseOn) return;
  if (S.c < 0.95) { lenis.scrollTo(lenis.limit, { immediate: true }); S.c = 1; }
  S.caseOn = true; ui.closeChoosers();
  gsap.killTweensOf(S); gsap.killTweensOf(gl.group.position);
  gsap.to(S, { explode: 0, duration: 0.5 });
  gsap.to(S, { fold: 1, duration: 0.9, delay: 0.2, ease: 'power2.inOut' });
  gsap.to(S, { caseW: 1, duration: 1.8, ease: 'power3.inOut' });
  gsap.delayedCall(0.7, () => { S.lidTarget = 1; sfx.latch(); });
  gsap.delayedCall(1.5, () => sfx.thud());
  ui.openCheckout();
}
function leaveCase() {
  if (!S.caseOn) return;
  S.lidTarget = 0; sfx.latch();
  gsap.to(S, { fold: 0, duration: 0.8, ease: 'power2.inOut' });
  gsap.to(S, { caseW: 0, duration: 1.4, ease: 'power3.inOut', onComplete: () => { S.caseOn = false; } });
  ui.closeCheckout();
}

/* ---------- UI ---------- */
const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2200); };
const short = (b) => `${finishById(b.finish).name.split(' ').pop()} · ${tintById(b.tint).name.split(' ')[0]}${b.engrave ? ' · ' + b.engrave : ''}`;
const ui = {
  closeChoosers() { colClose(); },
  openCheckout() { renderBag(); $('#checkout').classList.add('on'); $('#checkout').setAttribute('aria-hidden', 'false'); },
  closeCheckout() { $('#checkout').classList.remove('on'); $('#checkout').setAttribute('aria-hidden', 'true'); },
};
function buildThumbsStrip() {
  const box = $('#thumbs'); box.innerHTML = '';
  HERO_MODELS.forEach((id) => {
    const m = modelById(id), b = document.createElement('button'); b.className = 'th' + (id === S.model ? ' on' : ''); b.setAttribute('role', 'tab'); b.setAttribute('aria-label', m.name); b.dataset.id = id;
    b.innerHTML = `<img alt="" src="${thumbs[id]}"><span>${m.name}</span>`;
    b.onclick = () => { sfx.click(); setModel(id); };
    box.appendChild(b);
  });
}
function setModel(id) {
  if (id === S.model && gl) { syncUI(); return; }
  const wasEx = S.explode;
  mountGlasses(id); syncUI();
  gsap.fromTo(gl.group.scale, { x: 0.9, y: 0.9, z: 0.9 }, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(2)', overwrite: true });
}
function syncUI() {
  const m = modelById(S.model), b = builds[S.model];
  $$('#thumbs .th').forEach((t) => t.classList.toggle('on', t.dataset.id === S.model));
  $('#heroLink').textContent = `${m.name} €${m.price} ↗`;
  $('#pName').textContent = m.name; $('#pPrice').textContent = `€${m.price}`; $('#pSub').textContent = m.sub;
  $$('#fSw button').forEach((x) => x.classList.toggle('on', x.dataset.id === b.finish)); $('#fLabel').textContent = finishById(b.finish).name;
  $$('#lSw button').forEach((x) => x.classList.toggle('on', x.dataset.id === b.tint)); $('#lLabel').textContent = tintById(b.tint).name;
  $('#engIn').value = b.engrave || '';
}
function buildSwatches() {
  const mk = (box, list, key, bg) => list.forEach((f) => {
    const b = document.createElement('button'); b.dataset.id = f.id; b.setAttribute('aria-label', `${key === 'finish' ? 'Frame' : 'Lens'}: ${f.name}`); b.style.background = bg(f);
    b.onclick = () => {
      const bd = builds[S.model]; bd[key] = f.id; saveBuilds(); sfx.swatch();
      if (key === 'finish') gl.setFinish(f.id); else gl.setTint(f.id);
      syncUI(); thumbs[S.model] = null;
    };
    box.appendChild(b);
  });
  mk($('#fSw'), FINISHES, 'finish', (f) => `radial-gradient(circle at 30% 28%, #fff9 0, transparent 38%), ${f.color}`);
  mk($('#lSw'), TINTS, 'tint', (t) => `radial-gradient(circle at 30% 28%, #fff7 0, transparent 40%), linear-gradient(135deg, ${t.color}, #05060a 140%)`);
}
function macro(on) {
  if (!!S.macroOn === on) return; S.macroOn = on;
  gsap.to(S, { macro: on ? 1 : 0, duration: 1.1, ease: 'power3.inOut' });
}
const engIn = $('#engIn');
engIn.addEventListener('focus', () => macro(true));
engIn.addEventListener('input', () => {
  const v = engIn.value.replace(/[^\w.\- ]/g, '').toUpperCase().slice(0, 5); engIn.value = v;
  builds[S.model].engrave = v; saveBuilds(); gl.setEngrave(v); macro(true); sfx.laser();
  gsap.fromTo(S, { laser: 1 }, { laser: 0, duration: 1.1, ease: 'power2.out', onUpdate: () => gl.laser(S.laser) });
});
$('#engDone').onclick = () => { macro(false); engIn.blur(); sfx.click(); };
engIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { macro(false); engIn.blur(); } });
$('#explodeBtn').onclick = () => {
  const on = !S.exploded; S.exploded = on; sfx.explode(on);
  $('#explodeTxt').textContent = on ? 'Assemble' : 'Take apart';
  gsap.to(S, { explode: on ? 1 : 0, duration: 1.3, ease: 'power3.inOut' });
  gsap.to(orbit, { dist: orbitBase() + (on ? 1.1 : 0), duration: 1.3, ease: 'power3.inOut' });
};
$('#addBtn').onclick = () => {
  const m = modelById(S.model), b = { ...builds[S.model] };
  const key = `${m.id}|${b.finish}|${b.tint}|${b.engrave}`;
  const ex = bag.find((i) => i.key === key);
  if (ex) ex.qty = Math.min(9, ex.qty + 1); else bag.push({ key, id: m.id, ...b, price: m.price, qty: 1, thumb: renderThumb(m.id, b, 0.46) });
  saveBag(); updateBagCount(); sfx.latch(); setTimeout(() => sfx.chime(), 160);
  enterCase();
};
function updateBagCount() { $('#bagCount').textContent = bag.reduce((a, i) => a + i.qty, 0); }
function renderBag() {
  const box = $('#items'); box.innerHTML = '';
  bag.forEach((it, idx) => {
    const m = modelById(it.id), d = document.createElement('div'); d.className = 'item';
    d.innerHTML = `<img alt="" src="${it.thumb}"><div><b>${m.name}</b><small>${finishById(it.finish).name.split(' ').pop()} · ${tintById(it.tint).name.split(' ')[0]}${it.engrave ? ' · Engraved: ' + it.engrave : ''}<br>${it.qty} × €${it.price}</small>
      <div class="qty"><button aria-label="Decrease quantity">−</button>${it.qty}<button aria-label="Increase quantity">+</button></div><button class="rm">Remove</button></div><b class="mono">€${it.qty * it.price}</b>`;
    const [dec, inc] = d.querySelectorAll('.qty button');
    dec.onclick = () => { it.qty = Math.max(1, it.qty - 1); saveBag(); updateBagCount(); renderBag(); sfx.click(); };
    inc.onclick = () => { it.qty = Math.min(9, it.qty + 1); saveBag(); updateBagCount(); renderBag(); sfx.click(); };
    d.querySelector('.rm').onclick = () => { bag.splice(idx, 1); saveBag(); updateBagCount(); sfx.click(); if (!bag.length) leaveCase(); else renderBag(); };
    box.appendChild(d);
  });
  $('#total').textContent = '€' + bag.reduce((a, i) => a + i.qty * i.price, 0);
}
$('#coClose').onclick = () => leaveCase();
$('#placeBtn').onclick = () => {
  const b = $('#placeBtn'); b.textContent = 'Order placed ✓'; sfx.chime(); setTimeout(() => sfx.chime(), 380);
  setTimeout(() => { bag = []; saveBag(); updateBagCount(); b.textContent = 'Place demo order'; leaveCase(); toast('Demo order placed — nothing was charged'); }, 1800);
};
$('#bagBtn').onclick = () => {
  unlock(); sfx.click();
  if (!bag.length) return toast('Your bag is empty');
  if (!S.caseOn) { const last = bag[bag.length - 1]; builds[last.id] = { finish: last.finish, tint: last.tint, engrave: last.engrave }; if (S.model !== last.id) mountGlasses(last.id); else { gl.setFinish(last.finish); gl.setTint(last.tint); gl.setEngrave(last.engrave); } syncUI(); enterCase(); }
  else $('#checkout').classList.add('on');
};

/* collection */
let colFilter = 'all';
function renderGrid() {
  const g = $('#grid'); g.innerHTML = '';
  MODELS.filter((m) => colFilter === 'all' || m.cat === colFilter).forEach((m) => {
    const c = document.createElement('div'); c.className = 'card'; c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-label', `Open ${m.name} in the studio`);
    c.innerHTML = `<img alt="${m.name}" src="${thumbs[m.id] || ''}"><button class="plus" aria-label="Quick add ${m.name} to bag">+</button><div class="meta"><div><h3>${m.name}</h3><p>${short(builds[m.id])}</p></div><span class="pr">€${m.price}</span></div>`;
    const open = () => { sfx.click(); colClose(); setModel(m.id); scrollTo(1, { duration: 1.2 }); };
    c.onclick = (e) => { if (e.target.closest('.plus')) return; open(); }; c.onkeydown = (e) => { if (e.key === 'Enter') open(); };
    c.querySelector('.plus').onclick = () => {
      const b = { ...builds[m.id] }, key = `${m.id}|${b.finish}|${b.tint}|${b.engrave}`, ex = bag.find((i) => i.key === key);
      if (ex) ex.qty = Math.min(9, ex.qty + 1); else bag.push({ key, id: m.id, ...b, price: m.price, qty: 1, thumb: thumbs[m.id] });
      saveBag(); updateBagCount(); sfx.latch(); toast(`${m.name} added to bag`);
    };
    g.appendChild(c);
  });
}
function colOpen() {
  unlock(); sfx.click(); refreshThumb(S.model); renderGrid();
  $('#collection').classList.add('on'); $('#collection').setAttribute('aria-hidden', 'false'); S.modal = 'collection';
}
function colClose() { $('#collection').classList.remove('on'); $('#collection').setAttribute('aria-hidden', 'true'); if (S.modal === 'collection') S.modal = null; }
$('#colClose').onclick = colClose;
$$('.filters button').forEach((b) => b.onclick = () => { colFilter = b.dataset.f; $$('.filters button').forEach((x) => x.classList.toggle('on', x === b)); renderGrid(); sfx.click(); });
$('#allBtn').onclick = colOpen;

/* nav */
$$('[data-go]').forEach((b) => b.onclick = () => {
  unlock(); sfx.click(); const g = b.dataset.go; if (S.caseOn) leaveCase();
  if (g === 'ride') scrollTo(0.5, { duration: 2.4 }); else if (g === 'studio') scrollTo(1, { duration: 3.4 }); else colOpen();
});
$('#logo').onclick = (e) => { e.preventDefault(); if (S.caseOn) leaveCase(); colClose(); scrollTo(0, { duration: 2.6 }); };
$('#heroLink').onclick = () => { sfx.click(); scrollTo(1, { duration: 3.6 }); };
$('#soundBtn').onclick = () => {
  unlock(); const m = !audio.muted; setMuted(m); $('#soundBtn').setAttribute('aria-pressed', String(!m));
  $('#snd0').style.display = m ? '' : 'none'; $('#snd1').style.display = m ? 'none' : '';
  if (!m) sfx.chime();
};
$('#soundBtn').setAttribute('aria-pressed', 'true');
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (S.macroOn) { macro(false); engIn.blur(); } else if ($('#collection').classList.contains('on')) colClose(); else if (S.caseOn) leaveCase(); }
  if (S.c < 0.1 && !S.modal && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const i = HERO_MODELS.indexOf(S.model), n = HERO_MODELS[(i + (e.key === 'ArrowRight' ? 1 : -1) + 4) % 4]; sfx.click(); setModel(n);
  }
});
buildSwatches();

/* ---------- loader ---------- */
let appReady = false;
async function boot() {
  const bar = $('#loadbar'), num = $('#loadnum'); const set = (v) => { num.textContent = String(Math.round(v)).padStart(3, '0'); bar.style.setProperty('--p', v + '%'); };
  set(8); await new Promise((r) => setTimeout(r, 30));
  try { await document.fonts.load('600 20px "IBM Plex Mono"'); await document.fonts.load('600 20px "Space Grotesk Variable"'); } catch {}
  set(25); await new Promise((r) => setTimeout(r, 20));
  for (let i = 0; i < MODELS.length; i++) { thumbs[MODELS[i].id] = renderThumb(MODELS[i].id, builds[MODELS[i].id]); set(25 + ((i + 1) / MODELS.length) * 45); await new Promise((r) => setTimeout(r, 10)); }
  buildThumbsStrip(); syncUI(); updateBagCount();
  await Promise.all([hero.ready, ride.ready]); set(80); ride.update(0.5, 0.2, 0, 0, 0.016, false); frame(0, true); set(100);
  await new Promise((r) => setTimeout(r, reduced ? 100 : 700));
  $('#loader').style.opacity = 0; setTimeout(() => $('#loader').remove(), 950);
  appReady = true; window.__ready = true;
  gsap.from(['h1', '.cue', '#thumbs', '.modelLink', '.allLink'], { y: 24, opacity: 0, duration: 1.1, stagger: 0.08, ease: 'power3.out', delay: 0.2, clearProps: 'transform' });
}

/* dev params */
function applyStageParam() {
  const st = params.get('stage'); if (!st) return;
  const jump = (c) => { lenis.scrollTo(c * lenis.limit, { immediate: true, force: true }); S.c = c; };
  if (st === 'ride') jump(T.rideIn + 0.04 + (parseFloat(params.get('p') || '0.5')) * 0.36);
  else if (st === 'studio') { jump(1); if (params.get('exploded') === '1') { S.exploded = true; S.explode = 1; $('#explodeTxt').textContent = 'Assemble'; } if (params.get('engrave')) { S.macro = params.get('macro') === '1' ? 1 : 0; S.macroOn = S.macro === 1; } }
  else if (st === 'portal') jump(parseFloat(params.get('c') || '0.28'));
  else if (st === 'exit') jump(parseFloat(params.get('c') || '0.8'));
  else if (st === 'collection') setTimeout(colOpen, 400);
  else if (st === 'case') { jump(1); setTimeout(() => { bag = [{ key: 'x', id: S.model, ...builds[S.model], price: modelById(S.model).price, qty: 1, thumb: thumbs[S.model] }]; updateBagCount(); enterCase(); }, 500); }
}

/* ---------- frame ---------- */
let lastT = performance.now(); let tAcc = 0, speed = 0, fpsAcc = 0, fpsN = 0, lowCount = 0, quality = 2;
const camTarget = v3(), camFrom = v3();
function frame(now, once) {
  const nowMs = performance.now(); const dt = Math.min((nowMs - lastT) / 1000, 0.05); lastT = nowMs; tAcc += dt; shared.uTime.value = tAcc;
  if (!once) lenis.raf(now);
  const c = clamp(lenis.limit ? lenis.scroll / lenis.limit : 0); S.c = c;
  const vel = Math.abs(lenis.velocity || 0);
  const tgtSpeed = c > T.rideIn - 0.03 && c < T.rideOut + 0.04 ? clamp(vel / 34) : 0;
  speed = lerp(speed, tgtSpeed, 1 - Math.pow(0.001, dt));
  const inCase = S.caseOn;

  /* hero + glasses placement */
  const hx = heroLay.hx + pointer.x * 0.05, hy = heroLay.hy;
  hero.root.position.set(heroLay.hx, hy, 0);
  const pr = reduced ? 0 : 1;
  const hk = 1 - Math.pow(0.0005, dt);
  hero.head.rotation.y = lerp(hero.head.rotation.y, -0.05 + pointer.x * 0.32 * pr, hk); hero.head.rotation.x = lerp(hero.head.rotation.x, 0.02 + pointer.y * 0.14 * pr, hk);
  hero.head.position.x = lerp(hero.head.position.x, pointer.x * 0.16 * pr, hk);
  hero.head.position.y = lerp(hero.head.position.y, -pointer.y * 0.07 * pr, hk) + Math.sin(tAcc * 0.8) * 0.012 * pr;
  hero.halo.position.x = 0.75 - pointer.x * 0.12 * pr; hero.halo.position.y = 0.55 + pointer.y * 0.05 * pr;
  hero.halo.scale.setScalar(1 + Math.sin(tAcc * 0.9) * 0.012);
  const heroActive = c < T.rideIn && !inCase;
  const t = sstep(0, 1, clamp((c - T.entry0) / (T.rideIn - T.entry0)));
  const lt = clamp((c - T.entry0) / (T.rideIn - T.entry0));
  faceW.copy(hero.faceOffset).applyEuler(hero.head.rotation).add(hero.root.position).add(hero.head.position);
  const G = gl.group;
  if (!inCase || S.caseW < 0.001) {
    if (c < T.rideIn && !inCase) {
      const lift = sstep(0, 0.55, lt);
      G.position.copy(faceW).add(v3(0, 0.04 * lift, 2.1 * lift));
      G.rotation.set(hero.head.rotation.x * (1 - lift), hero.head.rotation.y * (1 - lift), 0);
      const s0 = lerp(HERO_FACE.scale, 1.18, lift); if (!gsap.isTweening(G.scale)) G.scale.setScalar(s0);
    } else {
      const sw = reduced ? 0 : sstep(0.9, 1, c);
      G.position.copy(studioPos).add(v3(0, Math.sin(tAcc * 0.9) * 0.03 * sw, 0));
      G.rotation.set(Math.sin(tAcc * 0.6) * 0.02 * sw, 0, Math.sin(tAcc * 0.5) * 0.015 * sw);
      if (!gsap.isTweening(G.scale)) G.scale.setScalar(1);
    }
  }
  // case blend for the glasses
  const cw = S.caseW, cwe = cw * cw * (3 - 2 * cw);
  if (inCase) {
    const cav = caseSet.root.position.clone().add(v3(0, 0.46, 0.04));
    const base = studioPos.clone();
    G.position.lerpVectors(base, cav, cwe).add(v3(0, Math.sin(cwe * Math.PI) * 0.7, 0));
    G.rotation.set(-Math.PI / 2 * cwe, 0, 0); G.scale.setScalar(1);
  }
  gl.setExplode(S.explode); gl.setFold(S.fold);

  /* case spring */
  const target = S.lidTarget * 1.95; lidVel += ((target - lidAngle) * 70 - lidVel * 8.5) * dt; lidAngle += lidVel * dt;
  caseSet.hinge.rotation.x = -lidAngle;

  /* visibility */
  const rideDirect = c >= T.rideIn && c <= T.rideOut && !inCase;
  const needRT = !inCase && ((c > 0.2 && c < T.rideIn + 0.001) || (c > T.rideOut - 0.001 && c < 0.9));
  hero.root.visible = c < T.rideIn + 0.001 && !inCase;
  studio.root.visible = inCase || c > 0.6;
  caseSet.root.visible = inCase;
  studio.root.children.forEach((o) => { if (o !== studio.root.children[0]) o.visible = !inCase || cw < 0.01; });
  refl.visible = studio.root.visible && (!inCase) && c > T.rideOut - 0.001;
  shared.uStudio.value = lerp(0.35, 1, sstep(0.76, 0.9, c)) * (inCase ? 1 : 1);
  shared.uPortal.value = inCase ? 0 : c < 0.5 ? sstep(0.235, 0.3, c) : 1 - sstep(0.77, 0.87, c);

  /* ride */
  const p = clamp((c - T.rideP0) / (T.rideP1 - T.rideP0));
  touchLean *= 0.985;
  const leanT_ = coarse ? touchLean : pointer.x; lean = lerp(lean, leanT_, 0.06);
  if (rideDirect || needRT) {
    ride.update(p, speed, lean, pointer.x, dt, reduced);
    const baseFov = portrait ? 84 : 64; ride.camera.fov = baseFov + (reduced ? 0 : speed * 9); ride.camera.updateProjectionMatrix();
  }

  /* camera */
  heroCam.set(0, heroLay.camY, heroLay.dist); heroLook.set(0, heroLay.camY, 0);
  const sfov = heroLay.fov;
  // studio orbit
  if (!orbit.drag) { orbit.yaw += orbit.vy; orbit.pitch = clamp(orbit.pitch + orbit.vp, -0.45, 0.8); orbit.vy *= 0.93; orbit.vp *= 0.9; if (Math.abs(orbit.vy) < 0.0004 && !reduced && c > 0.95 && !S.macroOn && !inCase) orbit.yaw += 0.0007; }
  let pos, look, fov = sfov;
  if (c < T.rideIn) {
    lensPose();
    const f = (Math.exp(-5 * lt) - Math.exp(-5)) / (1 - Math.exp(-5));
    pos = lensCamW.clone().lerp(heroCam, f); look = lensLookW.clone().lerp(heroLook, f); fov = sfov;
  } else {
    G.updateMatrixWorld(true);
    const tgt = studioPos.clone().add(v3(0, 0.0, -0.1));
    const orb = orbitPos(tgt);
    const mp = studioPos.clone().add(v3(1.75, 0.2, -0.72)), ml = studioPos.clone().add(v3(0.75, 0.03, -0.72));
    const m = S.macro * S.macro * (3 - 2 * S.macro);
    let o = orb.clone().lerp(mp, m), ol = tgt.clone().lerp(ml, m);
    // exit pull-back from the lens
    const u = clamp((c - T.rideOut) / (0.9 - T.rideOut));
    if (c < 0.9 && !inCase) {
      lensPose();
      const f = (Math.exp(-5 * u) - Math.exp(-5)) / (1 - Math.exp(-5));
      const e = orbitPos(tgt);
      o = e.lerp(lensCamW, f); ol = tgt.clone().lerp(lensLookW, f);
    }
    pos = o; look = ol; fov = 30;
    if (inCase) {
      const cp = caseSet.root.position;
      const cpos = v3(cp.x + 0.0, cp.y + 3.3, cp.z + 3.9), clk = v3(cp.x, cp.y + 0.35, cp.z - 0.15);
      pos = pos.clone().lerp(cpos, cwe); look = look.clone().lerp(clk, cwe); fov = lerp(30, 34, cwe);
    }
  }
  camera.fov = fov;
  camera.position.copy(pos); camera.lookAt(look);
  if (!reduced && c > 0.3) { camera.position.y += Math.sin(tAcc * 0.7) * 0.008; }
  // layout shift for the panel
  const panelW = clamp((c - 0.86) / 0.09); const shift = (portrait ? 0 : 0.13) * Math.max(panelW, cwe * 0.9); const shiftY = portrait ? 0.2 * Math.max(panelW, 0) * (1 - cwe) : 0;
  camera.aspect = W / H;
  camera.setViewOffset(W, H, shift * W, shiftY * H, W, H);
  camera.updateProjectionMatrix();

  /* reflections sync */
  if (refl.visible) {
    refl.position.set(G.position.x, 2 * (studioPos.y + studio.floorY) - G.position.y, G.position.z);
    refl.rotation.copy(G.rotation); refl.scale.set(G.scale.x, -G.scale.y, G.scale.z);
    for (const k in gl.parts) { const r = refl.getObjectByName(k); if (r) { r.position.copy(gl.parts[k].position); r.rotation.copy(gl.parts[k].rotation); } }
  }
  studio.shadow.material.opacity = 1;

  /* post uniforms */
  post.lens.uniforms.uTime.value = tAcc;
  post.lens.uniforms.uSpeed.value = rideDirect ? speed * (reduced ? 0.3 : 1) : 0;
  post.lens.uniforms.uCA.value = 0.0012 + (rideDirect ? speed * 0.003 : 0);
  post.bloom.strength = (rideDirect ? 0.42 : 0.4);

  /* UI sync */
  const heroO = (1 - sstep(0.02, 0.1, c)) * (inCase ? 0 : 1);
  const hl = $('#hero'); wr(hl, 'opacity', heroO.toFixed(3)); wr(hl, 'visibility', heroO < 0.01 ? 'hidden' : 'visible');
  const rh = $('#ridehud'); const ro = sstep(0.34, 0.4, c) * (1 - sstep(0.72, 0.77, c)) * (inCase ? 0 : 1); wr(rh, 'opacity', ro.toFixed(3));
  wr($('#ridePill'), 'opacity', (1 - sstep(0.4, 0.5, c)).toFixed(3));
  if (ro > 0.01) wr($('#track i'), 'transform', `translateY(${(p * (trackH - 28)).toFixed(1)}px)`);
  if (ro > 0.01) { const r = ride.dashRect(), el = $('#metrics'); const px = (v, d) => v * d;
    wr(el, 'left', px(r.x0, W).toFixed(1) + 'px'); wr(el, 'top', px(r.y0, H).toFixed(1) + 'px'); wr(el, 'width', px(r.x1 - r.x0, W).toFixed(1) + 'px'); wr(el, 'height', px(r.y1 - r.y0, H).toFixed(1) + 'px'); wr(el, 'bottom', 'auto'); wr(el, 'fontSize', Math.max(7, px(r.y1 - r.y0, H) * 0.125).toFixed(1) + 'px');
  const sp = String(Math.round(speed * 260 + 40)).padStart(3, '0'); if (sp !== lastSp) { lastSp = sp; $('#mSpeed').textContent = sp; } const ds = (p * 4.2).toFixed(1); if (ds !== lastDs) { lastDs = ds; $('#mDist').textContent = ds; } }
  const po = Math.max(0, panelW) * (inCase ? 0 : 1);
  const pn = $('#panel'); wr(pn, 'opacity', po.toFixed(3)); pn.classList.toggle('on', po > 0.8);
  const sb = $('#studioBar'); wr(sb, 'opacity', po.toFixed(3)); sb.classList.toggle('on', po > 0.8);
  dragEl.classList.toggle('on', c > 0.93 && !inCase && !S.modal && !S.macroOn);

  /* audio */
  rideSound(speed, rideDirect ? 1 : 0);
  if ((prevC < 0.26 && c >= 0.26) || (prevC > 0.78 && c <= 0.78 && prevC < 0.95)) sfx.portal(true);
  if ((prevC < 0.78 && c >= 0.78 && prevC > 0.5) ) sfx.portal(false);
  prevC = c;

  /* governor */
  fpsAcc += dt; fpsN++;
  if (fpsN >= 40) { const avg = fpsAcc / fpsN; fpsAcc = 0; fpsN = 0; if (avg > 0.025 && quality > 0 && !once) { lowCount++; if (lowCount >= 1) { lowCount = 0; quality--; applyQuality(); } } else lowCount = 0; }

  /* render */
  if (S.modal === 'collection' && !once) return;
  if (needRT) {
    renderer.setRenderTarget(portalRT); renderer.render(ride.scene, ride.camera); renderer.setRenderTarget(null);
  }
  post.rp.scene = rideDirect ? ride.scene : scene; post.rp.camera = rideDirect ? ride.camera : camera;
  post.composer.render();
}
function applyQuality() {
  if (quality === 1) { dprCap = Math.min(dprCap, 1.5); ride.setDensity(0.6); post.bloom.enabled = true; }
  if (quality === 0) { dprCap = 1; ride.setDensity(0.35); post.bloom.enabled = false; }
  layout();
}
function loop(now) { frame(now / 1000 * 1000); requestAnimationFrame(loop); }
boot().then(() => { applyStageParam(); requestAnimationFrame(loop); });
window.__arc = { S, lenis, orbit, setModel, enterCase, colOpen };
