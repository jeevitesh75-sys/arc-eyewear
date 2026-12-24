import * as THREE from 'three';
import { ENV, NOISE } from './env.js';
import { finishById, tintById, modelById } from './config.js';

const { Vector3 } = THREE;
export const shared = {
  uStudio: { value: 0.4 },
  uPortal: { value: 0 },
  uPortalTex: { value: null },
  uRes: { value: new THREE.Vector2(1, 1) },
  uTime: { value: 0 },
};

const VERT = /* glsl */ `
varying vec3 vN, vW, vO; varying vec2 vUv;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vO=position; vUv=uv;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

const METAL_FS = /* glsl */ `
uniform vec3 uColor; uniform float uMetal,uRough,uBrushed,uEngOn,uLaser;
uniform sampler2D uEng; uniform float uTime;
varying vec3 vN, vW, vO; varying vec2 vUv;
${ENV}
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 V=normalize(cameraPosition-vW);
  float rough=uRough; vec3 col0=uColor; float em=0.;
  if(uBrushed>0.){
    float br=fbm(vec2(vO.x*7.,(vO.y+vO.z)*340.));
    N=normalize(N+(br-.5)*.09*uBrushed*vec3(0.,1.,.6));
    rough+=.08*uBrushed*br; col0*=.93+.14*br;
  }
  if(uEngOn>.5){
    vec2 eu=vec2((vUv.x-.30)/.40,(fract(vUv.y+.5)-.34)/.32);
    if(eu.x>0.&&eu.x<1.&&eu.y>0.&&eu.y<1.){
      float m=texture2D(uEng,eu).r;
      float mx=texture2D(uEng,eu+vec2(.0015,0.)).r-texture2D(uEng,eu-vec2(.0015,0.)).r;
      float my=texture2D(uEng,eu+vec2(0.,.012)).r-texture2D(uEng,eu-vec2(0.,.012)).r;
      vec3 T=normalize(cross(vec3(0.,1.,0.),N)); vec3 B=vec3(0.,1.,0.);
      N=normalize(N-(T*mx*2.2+B*my*2.2));
      col0*=1.-.55*m; rough=mix(rough,.78,m);
      em=m*uLaser;
    }
  }
  vec3 R=reflect(-V,N);
  vec3 env=envColor(R,rough); env=mix(env,vec3(dot(env,vec3(.33))),.4);
  float fr=pow(1.-max(dot(N,V),0.),5.);
  vec3 F0=mix(vec3(.04),col0,uMetal);
  vec3 F=F0+(1.-F0)*fr;
  vec3 Lk=normalize(vec3(-.5,.6,.7));
  float dif=max(dot(N,Lk),0.);
  vec3 diff=col0*(1.-uMetal)*(.1+dif*.9)*vec3(.9,.95,1.)+col0*(1.-uMetal)*.12*vec3(1.,.5,.25)*max(dot(N,normalize(vec3(.8,.1,-.5))),0.);
  vec3 col=diff+env*F;
  col+=vec3(1.,.95,.9)*pow(max(dot(R,Lk),0.),mix(180.,18.,rough))*F*.9*(1.-rough*.5);
  col+=vec3(1.,.45,.15)*em*2.2;
  gl_FragColor=vec4(col,1.);
}`;

const LENS_FS = /* glsl */ `
uniform vec3 uTint; uniform float uOpacity,uRefl,uPortal,uIri,uGlow;
uniform sampler2D uPortalTex; uniform vec2 uRes;
varying vec3 vN, vW, vO; varying vec2 vUv;
${ENV}
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 V=normalize(cameraPosition-vW);
  vec3 R=reflect(-V,N);
  float nv=max(dot(N,V),0.);
  float fr=pow(1.-nv,3.);
  vec3 env=envColor(R,.03);
  vec3 refl=env*mix(vec3(1.),uTint*1.9,.78)*uRefl*(.55+fr*.9);
  vec3 iri=(.5+.5*cos(6.2832*(nv*1.3+vec3(0.,.33,.67))))*fr*.3*uIri;
  vec3 pm=refl+iri+uTint*fr*uGlow*.5+uTint*.03;
  float a=clamp(uOpacity+fr*.25,0.,1.);
  if(uPortal>0.001){
    vec3 pc=texture2D(uPortalTex,gl_FragCoord.xy/uRes).rgb;
    pm=mix(pm,pc,uPortal); a=mix(a,1.,uPortal);
  }
  gl_FragColor=vec4(pm,a);
}`;

export function makeSurface(o = {}) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: METAL_FS, side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(o.color ?? '#222') }, uMetal: { value: o.metal ?? 0 },
      uRough: { value: o.rough ?? 0.5 }, uBrushed: { value: o.brushed ?? 0 },
      uEngOn: { value: 0 }, uLaser: { value: 0 }, uEng: { value: null },
      uStudio: shared.uStudio, uTime: shared.uTime,
    },
  });
  return m;
}

function makeLens() {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: LENS_FS, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uTint: { value: new THREE.Color('#ff6a24') }, uOpacity: { value: 0.8 }, uRefl: { value: 1 },
      uIri: { value: 1 }, uGlow: { value: 1 },
      uPortal: shared.uPortal, uPortalTex: shared.uPortalTex, uRes: shared.uRes, uStudio: shared.uStudio,
    },
  });
}

/* ---------- geometry helpers ---------- */
function outline(p, s = 1, n = 96) {
  const pts = [];
  const ca = Math.cos(p.tilt * s), sa = Math.sin(p.tilt * s);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, c = Math.cos(t), si = Math.sin(t);
    let x = Math.sign(c) * Math.pow(Math.abs(c), 2 / p.n) * p.w / 2;
    const y0 = Math.sign(si) * Math.pow(Math.abs(si), 2 / p.n) * p.h / 2;
    x *= 1 - p.taper * 0.5 * (-y0 / (p.h / 2));
    pts.push([x * ca - y0 * sa, x * sa + y0 * ca]);
  }
  return pts;
}
function bend(g, k, ky = 0) {
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i);
    P.setZ(i, P.getZ(i) - k * x * x - ky * y * y);
  }
  g.computeVertexNormals();
  return g;
}
function ringGeo(pts, rim, depth, cx, cy, w, h) {
  const fx = (w + rim * 2) / w, fy = (h + rim * 2) / h;
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x * fx, y * fy)));
  sh.holes.push(new THREE.Path(pts.map(([x, y]) => new THREE.Vector2(x, y)).reverse()));
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 2, curveSegments: 1 });
  g.translate(cx, cy, -depth / 2);
  return g;
}
function lensGeo(pts, cx, cy, rings = 9, grow = 1.03) {
  const n = pts.length, pos = [], idx = [];
  pos.push(cx, cy, 0);
  for (let r = 1; r <= rings; r++) for (let i = 0; i < n; i++) pos.push(cx + pts[i][0] * grow * r / rings, cy + pts[i][1] * grow * r / rings, 0);
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + ((i + 1) % n));
  for (let r = 1; r < rings; r++) for (let i = 0; i < n; i++) {
    const a = 1 + (r - 1) * n + i, b = 1 + (r - 1) * n + ((i + 1) % n), c = a + n, d = b + n;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  return g;
}
function tube(curve, segs, radial, rwF, rhF, sgn = 1, cap = true) {
  const pos = [], nor = [], uv = [], idx = [];
  const up = new Vector3(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, P = curve.getPointAt(t), T = curve.getTangentAt(t);
    const X = new Vector3().crossVectors(T, up).normalize();
    const Y = new Vector3().crossVectors(X, T).normalize();
    const rw = rwF(t), rh = rhF(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(P.x + X.x * ca * rw * sgn + Y.x * sa * rh, P.y + X.y * ca * rw * sgn + Y.y * sa * rh, P.z + X.z * ca * rw * sgn + Y.z * sa * rh);
      const nx = (ca / rw) * sgn, ny = sa / rh;
      const nn = new Vector3().addScaledVector(X, nx).addScaledVector(Y, ny).normalize();
      nor.push(nn.x, nn.y, nn.z);
      uv.push(t, (a / (Math.PI * 2)) );
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + 1, c = a + radial + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const OFFS = {
  front: [0, 0.1, 0.32], lensL: [-0.16, 0.08, 0.62], lensR: [0.16, 0.08, 0.62],
  padL: [-0.08, -0.2, 0.18], padR: [0.08, -0.2, 0.18],
  hingeL: [-0.3, 0.06, -0.04], hingeR: [0.3, 0.06, -0.04],
  templeL: [-0.5, 0.04, -0.3], templeR: [0.5, 0.04, -0.3],
  tipL: [-0.62, -0.1, -0.62], tipR: [0.62, -0.1, -0.62],
};

export function buildGlasses(modelId, cfg) {
  const M = modelById(modelId), p = M.shape;
  const group = new THREE.Group();
  const parts = {};
  const pivots = {};
  const mk = (name) => { const g = new THREE.Group(); g.name = name; parts[name] = g; group.add(g); return g; };

  const fin = finishById(cfg.finish);
  const frameMat = makeSurface({ color: fin.color, metal: fin.metal, rough: fin.rough, brushed: fin.brushed });
  const frameMatR = makeSurface({ color: fin.color, metal: fin.metal, rough: fin.rough, brushed: fin.brushed });
  const rubber = makeSurface({ color: '#0d0d10', metal: 0, rough: 0.85 });
  const lensMat = makeLens();
  const frameMats = [frameMat, frameMatR];

  const shield = p.mode === 'shield';
  const cx = shield ? 0 : p.w / 2 + p.bridge / 2, cy = 0, depth = 0.07;
  const ky = shield ? 0.12 : 0.05;
  const front = mk('front');
  const add = (part, geo, mat, ro) => { const m = new THREE.Mesh(geo, mat); if (ro) m.renderOrder = ro; part.add(m); return m; };

  const sides = shield ? [1] : [-1, 1];
  for (const s of sides) {
    const pts = outline(p, s);
    const lens = mk(shield ? 'lensL' : s < 0 ? 'lensL' : 'lensR');
    add(lens, bend(lensGeo(pts, s * cx, cy), p.wrap, ky), lensMat, 3);
    if (p.mode === 'full') add(front, bend(ringGeo(pts, p.rim, depth, s * cx, cy, p.w, p.h), p.wrap, ky), frameMat);
    if (p.mode === 'brow') {
      const top = pts.filter(([, y]) => y > -p.h * 0.12).sort((a, b) => a[0] - b[0]);
      const cv = new THREE.CatmullRomCurve3(top.map(([x, y]) => new Vector3(s * cx + x * 1.01, cy + y * 1.01 + 0.012, 0)));
      add(front, bend(tube(cv, 60, 10, () => 0.03, () => 0.024), p.wrap, ky), frameMat);
    }
  }
  if (shield) {
    const cv = new THREE.CatmullRomCurve3([-0.75, -0.4, 0, 0.4, 0.75].map((x) => new Vector3(x, p.h / 2 * Math.pow(1 - Math.pow(Math.abs(x) / 0.78, 6), 0.4) + 0.012, 0)));
    add(front, bend(tube(cv, 60, 10, () => 0.032, () => 0.03), p.wrap, ky), frameMat);
    parts.lensR = new THREE.Group(); group.add(parts.lensR);
  } else {
    // bridge
    const by = p.mode === 'brow' ? p.h * 0.28 : p.h * 0.18;
    const bcv = new THREE.CatmullRomCurve3([new Vector3(-cx + p.w / 2 - 0.02, by, 0), new Vector3(0, by + 0.035, 0.005), new Vector3(cx - p.w / 2 + 0.02, by, 0)]);
    add(front, bend(tube(bcv, 16, 10, () => 0.03, () => 0.024), p.wrap, ky), frameMat);
    if (p.doubleBridge) {
      const b2 = new THREE.CatmullRomCurve3([new Vector3(-cx + p.w / 2 - 0.02, by + 0.13, 0), new Vector3(0, by + 0.16, 0.005), new Vector3(cx - p.w / 2 + 0.02, by + 0.13, 0)]);
      add(front, bend(tube(b2, 16, 8, () => 0.016, () => 0.014), p.wrap, ky), frameMat);
    }
  }
  const xo = shield ? 0.77 : cx + p.w / 2 + p.rim;
  const zo = -p.wrap * xo * xo;
  const padX = shield ? 0.1 : p.bridge / 2 + 0.03;
  for (const s of [-1, 1]) {
    const side = s < 0 ? 'L' : 'R';
    const pad = mk('pad' + side);
    const ps = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), rubber);
    ps.scale.set(0.022, 0.07, 0.018); ps.position.set(s * padX, -0.1, -0.13); ps.rotation.z = s * 0.35; pad.add(ps);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 6), frameMat);
    arm.position.set(s * (padX - 0.02), -0.03, -0.07); arm.rotation.z = s * 0.7; pad.add(arm);
    // hinge
    const hg = mk('hinge' + side);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 18), frameMat);
    cyl.position.set(s * xo, 0.04, zo - 0.02); hg.add(cyl);
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.112, 10), frameMatR);
    screw.position.copy(cyl.position); hg.add(screw);
    // temple
    const L = 1.5;
    const P0 = new Vector3(s * xo, 0.04, zo - 0.03); pivots[side] = P0;
    const cv = new THREE.CatmullRomCurve3([
      P0, P0.clone().add(new Vector3(s * 0.005, 0, -0.5 * L / 1.5)), P0.clone().add(new Vector3(-s * 0.025, -0.01, -1.0)),
      P0.clone().add(new Vector3(-s * 0.06, -0.04, -1.32)), P0.clone().add(new Vector3(-s * 0.1, -0.2, -1.55)),
    ]);
    const th = p.temple;
    const rhF = (t) => (0.034 + 0.012 * th) * (1 - t * 0.35);
    const cut = 0.8;
    const sub = (a, b) => { const pts = []; for (let i = 0; i <= 24; i++) pts.push(cv.getPointAt(a + (b - a) * i / 24)); return new THREE.CatmullRomCurve3(pts); };
    const tm = mk('temple' + side), tp = mk('tip' + side);
    add(tm, tube(sub(0, cut), 40, 14, (t) => 0.014 - 0.003 * t, (t) => rhF(t * cut), s), s > 0 ? frameMatR : frameMat);
    add(tp, tube(sub(cut, 1), 18, 12, () => 0.017, (t) => rhF(cut + t * (1 - cut)) * 0.95, s), rubber);
  }

  /* engraving texture */
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
  const ctx = cv.getContext('2d');
  const engTex = new THREE.CanvasTexture(cv); engTex.anisotropy = 4;
  frameMatR.uniforms.uEng.value = engTex;

  const api = {
    fold: 0, group, parts, model: M, cfg: { ...cfg }, explode: 0, lensMat, frameMats, engTex,
    setFinish(id) {
      const f = finishById(id); api.cfg.finish = id;
      for (const m of frameMats) { m.uniforms.uColor.value.set(f.color); m.uniforms.uMetal.value = f.metal; m.uniforms.uRough.value = f.rough; m.uniforms.uBrushed.value = f.brushed; }
    },
    setTint(id) {
      const t = tintById(id); api.cfg.tint = id; const u = lensMat.uniforms;
      u.uTint.value.set(t.color); u.uOpacity.value = t.op; u.uRefl.value = t.refl; u.uGlow.value = id === 'clear' ? 0.3 : 1;
    },
    setEngrave(text) {
      api.cfg.engrave = text;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1024, 128);
      if (text) {
        ctx.fillStyle = '#fff'; ctx.font = '600 84px "IBM Plex Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if ('letterSpacing' in ctx) ctx.letterSpacing = '14px';
        ctx.fillText(text.toUpperCase(), 512, 68);
      }
      engTex.needsUpdate = true; frameMatR.uniforms.uEngOn.value = text ? 1 : 0;
    },
    laser(v) { frameMatR.uniforms.uLaser.value = v; },
    setExplode(v) { api.explode = v; api.apply(); },
    setFold(v) { api.fold = v; api.apply(); },
    apply() {
      const v = api.explode, f = api.fold || 0;
      for (const k in parts) {
        const o = OFFS[k]; const g = parts[k]; if (!o) continue;
        let x = o[0] * v, y = o[1] * v, z = o[2] * v, ry = 0;
        const m = /^(temple|tip)([LR])$/.exec(k);
        if (m && f > 0) {
          const s = m[2] === 'R' ? 1 : -1, P = pivots[m[2]], th = s * f * (Math.PI / 2 - 0.1), c = Math.cos(th), sn = Math.sin(th);
          x += P.x - (P.x * c + P.z * sn); z += P.z - (-P.x * sn + P.z * c); ry = th;
        }
        g.position.set(x, y, z); g.rotation.y = ry;
      }
    },
    dispose() { group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); },
  };
  api.setFinish(cfg.finish); api.setTint(cfg.tint); api.setEngrave(cfg.engrave || '');
  // lens centres for portal camera (glasses-local)
  api.lensCenter = shield ? new Vector3(0.28, 0, -p.wrap * 0.08) : new Vector3(cx, 0, -p.wrap * cx * cx);
  return api;
}

export { NOISE };
