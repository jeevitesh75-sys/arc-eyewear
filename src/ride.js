import * as THREE from 'three';
import { NOISE, SKY, ENV } from './env.js';
import { makeSurface, shared } from './glasses.js';
import { ASSET } from './config.js';

export const RIDE_LEN = 640;
const FOG = 'vec3(.55,.22,.3)';
const camXAt = (p) => Math.sin(p * 9.0) * 2.4 + Math.sin(p * 23.0) * 0.5;
export { camXAt };

const BASIC_V = /* glsl */ `varying vec3 vN,vW,vO;varying vec2 vUv;varying float vSeed;varying vec3 vCol;
void main(){
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
   M=modelMatrix*instanceMatrix; vSeed=instanceMatrix[3].x*.013+instanceMatrix[3].z*.007;
  #else
   vSeed=0.;
  #endif
  vCol=vec3(1.);
  #ifdef USE_INSTANCING_COLOR
   vCol=instanceColor;
  #endif
  vec4 w=M*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(M)*normal);vO=position;vUv=uv;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;

export function createRide() {
  const scene = new THREE.Scene();
  const U = { uTime: shared.uTime, uCamZ: { value: 0 }, uSpeed: { value: 0 }, uStudio: { value: 0 } };

  /* sky */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: BASIC_V,
    fragmentShader: `varying vec3 vO;${NOISE}${SKY}
    void main(){vec3 d=normalize(vO);
      vec3 c=skyGrad(d.y<0.?0.:d.y);
      vec2 sp=d.xy-vec2(.03,.04);float sun=exp(-dot(sp,sp)*26.);c+=vec3(1.,.42,.1)*sun*.9+vec3(1.,.65,.3)*exp(-dot(sp,sp)*220.)*.7;
      float cl=fbm(vec2(d.x/(abs(d.y)+.22)*1.4,d.y*14.)+3.);float band=smoothstep(.02,.2,d.y)*smoothstep(.55,.15,d.y);
      c=mix(c,c*vec3(1.5,.8,.9)+vec3(.15,.04,.08),smoothstep(.45,.75,cl)*band*.8);
      c+=vec3(.9)*step(.9987,h21(floor(d.xz/(abs(d.y)+.3)*260.)))*smoothstep(.4,.9,d.y)*.8;
      gl_FragColor=vec4(c,1.);}`,
  }));
  scene.add(sky);

  /* water */
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShaderMaterial({
    vertexShader: BASIC_V, uniforms: { uTime: U.uTime },
    fragmentShader: `varying vec3 vW;uniform float uTime;${NOISE}${SKY}
    void main(){vec3 V=normalize(vW-cameraPosition);
      vec2 q=vW.xz*.05+vec2(0.,uTime*.05);float rp=fbm(q*3.)*.5+fbm(q*9.+4.)*.3;
      vec3 R=vec3(V.x,abs(V.y)+rp*.05,V.z);
      vec3 c=mix(vec3(.10,.09,.2),vec3(.3,.15,.28),pow(1.-clamp(abs(V.y)*6.,0.,1.),2.));
      float glit=smoothstep(.72,1.,vn(vW.xz*vec2(.7,.05)+uTime*.1))*exp(-abs(V.x*3.+0.))*.15;
      c+=vec3(1.,.55,.25)*glit*.5; c*=1.-.25*rp;
      float d=length(vW-cameraPosition);c=mix(c,vec3(.62,.2,.3),smoothstep(300.,1900.,d)*.5);
      gl_FragColor=vec4(c,1.);}`,
  }));
  water.rotation.x = -Math.PI / 2; water.position.y = -9; scene.add(water);

  /* skyline backdrop: curved billboard using skyline.webp, always centred on the rider */
  const m4 = new THREE.Matrix4(), rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const skyTex = new THREE.TextureLoader();
  let readyRes; const ready = new Promise((r) => { readyRes = r; setTimeout(r, 5000); });
  const bbTex = skyTex.load(ASSET('skyline.webp'), readyRes);
  bbTex.colorSpace = THREE.SRGBColorSpace; bbTex.anisotropy = 8;
  const BR = 1500, ARC = 1.9, CROP = 0.565, HOR = 0.53, BW = BR * ARC, BH = BW / (16 / 9) * CROP;
  const bbGeo = new THREE.CylinderGeometry(BR, BR, BH, 64, 1, true, Math.PI - ARC / 2, ARC); // open cylinder, faces inward
  const bb = new THREE.Mesh(bbGeo, new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uTex: { value: bbTex } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 vUv;uniform sampler2D uTex;void main(){
      vec2 uv=vec2(1.-vUv.x,vUv.y);vec4 t=texture2D(uTex,uv);
      float a=smoothstep(0.,.14,vUv.y)*smoothstep(1.,.86,vUv.y);
      vec3 c=t.rgb*vec3(1.04,1.0,1.06);
      gl_FragColor=vec4(c,a);}`,
  }));
  bb.renderOrder = -1; bb.frustumCulled = false;
  // horizon row (HOR of full image) sits at camera eye height
  const bbOffset = 1.3 - (CROP - HOR) / CROP * BH + BH / 2;
  scene.add(bb);

  /* road */
  const road = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 2600), new THREE.ShaderMaterial({
    vertexShader: BASIC_V, uniforms: { uTime: U.uTime },
    fragmentShader: `varying vec3 vW;${ENV}
    void main(){
      vec3 V=normalize(cameraPosition-vW);
      vec2 p=vW.xz;
      float gr=fbm(p*vec2(5.,1.5))*.6+vn(p*28.)*.4;
      vec3 base=vec3(.03,.03,.045)*(.7+gr*.8);
      vec3 R=vec3(-V.x,V.y,-V.z);R.y=abs(R.y);
      float fr=pow(1.-clamp(V.y,0.,1.),3.5);
      vec3 col=base+envColor(R,.4+(1.-gr)*.3)*(.08+fr*.9)*(.5+gr*.6);
      float dash=step(fract(p.y/14.),.45);
      float x=p.x;
      float m=0.;
      m+=smoothstep(.09,.05,abs(abs(x)-5.3))*1.0; // edge lines
      m+=smoothstep(.08,.04,abs(abs(x)-1.75))*dash;   // lane dashes
      vec3 lc=mix(vec3(.9,.9,.85),vec3(1.,.8,.2),step(7.0,abs(x)));
      col=mix(col,lc*(.6+gr*.4)*vec3(.9,.78,.7),clamp(m,0.,1.)*.85);
      float d=length(vW-cameraPosition);col=mix(col,vec3(.5,.18,.3),smoothstep(120.,1700.,d)*.75);
      gl_FragColor=vec4(col,1.);}`,
  }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0, -1100); scene.add(road);
  // side barriers
  const barMat = makeSurface({ color: '#3a3a44', metal: 0.2, rough: 0.7 });
  for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 2600), barMat); b.position.set(s * 7.9, 0.45, -1100); scene.add(b); }

  /* street lamps */
  const lampN = 70, poleM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 9, 6), makeSurface({ color: '#202026', metal: 0.6, rough: 0.5 }), lampN * 2);
  const lampPts = [];
  for (let i = 0; i < lampN; i++) for (const s of [-1, 1]) {
    const z = 40 - i * 38, k = i * 2 + (s > 0 ? 1 : 0);
    m4.compose(new THREE.Vector3(s * 8.3, 4.5, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); poleM.setMatrixAt(k, m4);
    lampPts.push(s * 7.0, 9.0, z);
  }
  poleM.frustumCulled = false; scene.add(poleM);
  const glowMat = (size, add = 1) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec3 aCol;attribute float aSize;varying vec3 vC;uniform float uScale;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vC=aCol;gl_PointSize=clamp(aSize*uScale/(-mv.z),1.5,70.);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `varying vec3 vC;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;float a=exp(-r*r*5.5)*(1.-smoothstep(.9,1.,r));gl_FragColor=vec4(vC*a*${add.toFixed(2)},a);}`,
    uniforms: { uScale: { value: 900 } },
  });
  const lampGeo = new THREE.BufferGeometry();
  lampGeo.setAttribute('position', new THREE.Float32BufferAttribute(lampPts, 3));
  lampGeo.setAttribute('aCol', new THREE.Float32BufferAttribute(lampPts.map((_, i) => [1.0, 0.62, 0.3][i % 3] * 1.4), 3));
  lampGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(new Array(lampPts.length / 3).fill(26), 1));
  const lamps = new THREE.Points(lampGeo, glowMat()); lamps.frustumCulled = false; scene.add(lamps);

  /* traffic */
  const carGeo = (() => {
    const parts = [], col = [], em = [];
    const box = (w, h, l, x, y, z, e = 0) => { const g = new THREE.BoxGeometry(w, h, l); g.translate(x, y, z); parts.push(g); const n = g.attributes.position.count; for (let i = 0; i < n; i++) em.push(e); };
    box(1.9, 0.55, 4.5, 0, 0.55, 0); box(1.55, 0.5, 2.2, 0, 1.05, 0.35); box(1.7, 0.1, 0.08, 0, 0.78, 2.26, 1); box(0.5, 0.08, 0.06, 0.65, 0.62, 2.26, 1);
    let np = 0; for (const g of parts) np += g.attributes.position.count;
    const out = new THREE.BufferGeometry(); const P = new Float32Array(np * 3), N = new Float32Array(np * 3), E = new Float32Array(np), I = [];
    let o = 0, io = 0, ei = 0;
    for (const g of parts) {
      P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3);
      for (const i of g.index.array) I.push(i + o); o += g.attributes.position.count;
    }
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    out.setAttribute('aEm', new THREE.BufferAttribute(new Float32Array(em), 1)); out.setIndex(I); return out;
  })();
  const NC = 34;
  const cars = new THREE.InstancedMesh(carGeo, new THREE.ShaderMaterial({
    vertexShader: BASIC_V.replace('varying float vSeed;', 'varying float vSeed;varying float vEm;attribute float aEm;').replace('vCol=vec3(1.);', 'vCol=vec3(1.);vEm=aEm;'),
    fragmentShader: `varying vec3 vN,vW,vO,vCol;varying float vEm;${SKY}
    void main(){
      vec3 N=normalize(vN),V=normalize(cameraPosition-vW);vec3 R=reflect(-V,N);
      float fr=pow(1.-max(dot(N,V),0.),3.);
      vec3 c=vCol*(.05+max(dot(N,normalize(vec3(.2,.4,-1.))),0.)*vec3(1.,.5,.35)*.35+max(N.y,0.)*vec3(.12,.1,.3)*.5);
      c+=skyGrad(max(R.y,0.))*(.18+fr*.8)*vec3(1.);
      c=mix(c,vec3(4.,.12,.06),vEm);
      float d=length(vW-cameraPosition);c=mix(c,vec3(.5,.18,.3),smoothstep(150.,1600.,d)*.7);
      gl_FragColor=vec4(c,1.);}`,
  }), NC);
  cars.frustumCulled = false; scene.add(cars);
  const carData = [];
  const palette = ['#1b1c22', '#7a1717', '#c9ccd2', '#1d2a55', '#e8e2d4', '#2a2d33', '#a45a1a'];
  for (let i = 0; i < NC; i++) {
    const v = 0.55 + rnd() * 0.75, z0 = -40 - rnd() * (RIDE_LEN * 0.95);
    const pass = z0 / -(1 - v) / RIDE_LEN; // p when relative z crosses 0 (cam z=-pL ; car z=z0 - v pL*... )
    carData.push({ v, z0, i });
    cars.setColorAt(i, new THREE.Color(palette[i % palette.length]));
  }
  const tl = new THREE.BufferGeometry();
  tl.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(NC * 6), 3));
  tl.setAttribute('aCol', new THREE.Float32BufferAttribute(new Array(NC * 6).fill(0).map((_, i) => [3, 0.18, 0.1][i % 3]), 3));
  tl.setAttribute('aSize', new THREE.Float32BufferAttribute(new Array(NC * 2).fill(30), 1));
  const tailPts = new THREE.Points(tl, glowMat()); tailPts.frustumCulled = false; scene.add(tailPts);

  /* wind streaks */
  const NS = 260, sp = [], so = [];
  for (let i = 0; i < NS; i++) { const r = [Math.random(), Math.random(), Math.random()]; for (let e = 0; e < 2; e++) { sp.push(0, 0, 0); so.push(...r, e); } }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('aO', new THREE.Float32BufferAttribute(so, 4));
  const streaks = new THREE.LineSegments(sg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: U,
    vertexShader: `attribute vec4 aO;uniform float uCamZ,uSpeed;varying float vA;
      void main(){float zr=-mod(aO.z*70.+uCamZ,70.);vec3 c=cameraPosition;
      vec3 p=vec3(c.x+(aO.x-.5)*16.,c.y+(aO.y-.35)*6.,c.z+zr+aO.w*(.4+uSpeed*7.));
      vA=smoothstep(-70.,-8.,zr)*(1.-smoothstep(-3.,0.,zr))*(.05+uSpeed*.6)*(.4+aO.w*.6);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying float vA;void main(){gl_FragColor=vec4(vec3(.8,.85,1.)*vA,vA);}`,
  }));
  streaks.frustumCulled = false; scene.add(streaks);

  /* cockpit: screen-space PNG overlay attached to the ride camera */
  const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 4000);
  scene.add(camera);
  const cockTex = new THREE.TextureLoader().load(ASSET('cockpit.webp'));
  cockTex.colorSpace = THREE.SRGBColorSpace; cockTex.anisotropy = 8;
  const cockMat = new THREE.MeshBasicMaterial({ map: cockTex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const cockpit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), cockMat);
  cockpit.renderOrder = 999; cockpit.frustumCulled = false; camera.add(cockpit);
  const CK = { aspect: 16 / 9, rect: { x0: 0.445, x1: 0.565, y0: 0.435, y1: 0.53 } };
  const ckState = { qw: 1, qh: 1, cx: 0, cy: 0, swayX: 0, swayY: 0, portrait: false };
  function layoutCockpit() {
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), halfW = halfH * camera.aspect;
    const qw = ckState.portrait ? 2 * halfH * 1.35 : Math.max(2 * halfW, 2 * halfH * 0.9 * CK.aspect * 0.0 + 2 * halfW);
    const qh = qw / CK.aspect;
    ckState.qw = qw; ckState.qh = qh; ckState.cy = -halfH + qh / 2 - qh * 0.01; ckState.halfW = halfW; ckState.halfH = halfH;
    cockpit.scale.set(qw * 1.03, qh * 1.03, 1);
  }
  // screen rect (px fractions of the canvas) of the dash display, for the HTML #metrics overlay
  function dashRect() {
    const { qw, qh, cy, halfW, halfH } = ckState;
    const toX = (f) => ((f - 0.5) * qw * 1.03 + ckState.swayX) / (2 * halfW) + 0.5;
    const toY = (f) => 0.5 - (cy + ckState.swayY + (0.5 - f) * qh * 1.03) / (2 * halfH);
    return { x0: toX(CK.rect.x0), x1: toX(CK.rect.x1), y0: toY(CK.rect.y0), y1: toY(CK.rect.y1) };
  }

  /* update */
  const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  const tpos = tl.attributes.position;
  let density = 1;
  function update(p, speed, lean, pointer, dt, reduced) {
    const camZ = -p * RIDE_LEN;
    const x = camXAt(p), dx_ = (camXAt(p + 0.002) - x) / (0.002 * RIDE_LEN);
    camera.position.set(x, 1.28 + Math.sin(p * 90) * 0.004, camZ);
    camera.rotation.set(-0.035 + Math.sin(p * 60) * 0.0015, -dx_ * 0.9, -dx_ * 1.4 + lean * 0.3 - pointer * 0.06, 'YXZ');
    ckState.swayX = (Math.sin(p * 410) * 0.0016 * (0.3 + speed) - lean * 0.012) * ckState.qw;
    ckState.swayY = (Math.sin(p * 530) * 0.0018 * (0.3 + speed)) * ckState.qh;
    cockpit.position.set(ckState.swayX, ckState.cy + ckState.swayY, -1);
    cockpit.rotation.z = -lean * 0.035;
    layoutCockpit(); cockpit.position.set(ckState.swayX, ckState.cy + ckState.swayY, -1);
    sky.position.copy(camera.position); sky.position.y = 0;
    bb.position.set(camera.position.x, bbOffset, camera.position.z);
    U.uCamZ.value = camZ; U.uSpeed.value = reduced ? speed * 0.3 : speed;
    const n = Math.max(6, Math.floor(NC * density)); cars.count = n;
    for (let i = 0; i < NC; i++) {
      const c = carData[i];
      const z = c.z0 - c.v * p * RIDE_LEN * 0.0 + (-c.v * p * RIDE_LEN) * 1.0 + 0;
      // car moves along -z at fraction v of camera speed; start z0 is ahead (negative) of origin
      const cz = c.z0 - c.v * p * RIDE_LEN;
      const rel = camZ - cz; // camera z minus car z: >0 means car is behind? (more negative z = ahead)
      const lane = [-3.5, 0, 3.5];
      // choose lane away from the camera path at pass time
      const pPass = c.z0 / (c.v * RIDE_LEN - RIDE_LEN) * -1 * -1;
      const pp = Math.min(1.2, Math.max(0, (c.z0) / ((c.v - 1) * RIDE_LEN)));
      const cx = camXAt(pp);
      let lx = lane[c.i % 3]; if (Math.abs(lx - cx) < 3.2) lx = cx > 0 ? -3.5 : 3.5; if (Math.abs(lx) < 0.1 && Math.abs(cx) < 3.2) lx = cx > 0 ? -3.5 : 3.5;
      if (Math.abs(lx - cx) < 2.9) lx = cx >= 0 ? cx - 4 : cx + 4;
      lx = Math.max(-5.6, Math.min(5.6, lx));
      pos.set(lx, 0.05, cz); tmp.compose(pos, q.identity(), sc); cars.setMatrixAt(i, tmp);
      tpos.setXYZ(i * 2, lx - 0.7, 0.85, cz + 2.3); tpos.setXYZ(i * 2 + 1, lx + 0.7, 0.85, cz + 2.3);
    }
    cars.instanceMatrix.needsUpdate = true; tpos.needsUpdate = true;
  }
  function resize(w, h, portrait) {
    camera.aspect = w / h; camera.fov = portrait ? 84 : 64; camera.updateProjectionMatrix(); ckState.portrait = portrait; layoutCockpit();
    const sc_ = h * 0.95; for (const o of [lamps, tailPts]) o.material.uniforms.uScale.value = sc_;
  }
  return { scene, camera, update, resize, ready, dashRect, setDensity(d) { density = d; }, U, baseFov: () => camera.fov };
}
