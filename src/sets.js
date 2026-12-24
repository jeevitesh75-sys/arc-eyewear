import * as THREE from 'three';
import { NOISE, ENV } from './env.js';
import { shared, makeSurface } from './glasses.js';
import { ASSET, HERO_PLANE, HERO_FACE } from './config.js';

const V = /* glsl */ `varying vec3 vN,vW,vO,vON;varying vec2 vUv;
void main(){vON=normal;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vO=position;vUv=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;

/* ---------------- HERO: moody portrait against a sunset halo ---------------- */
const SKIN_FS = /* glsl */ `varying vec3 vN,vW,vO;varying vec2 vUv;uniform vec3 uBase;uniform float uHair;uniform float uTime;
${NOISE}
void main(){
  vec3 N=normalize(vN);
  vec3 V=normalize(cameraPosition-vW);
  if(uHair>.5){ float c=fbm(vO.xy*38.+vO.z*20.); N=normalize(N+(vec3(c-.5,fbm(vO.yz*41.)-.5,fbm(vO.zx*37.)-.5))*.9); }
  vec3 Lk=normalize(vec3(-.55,.35,.8)), Lr=normalize(vec3(.9,.15,-.45)), Lt=normalize(vec3(0.,1.,.2));
  float dk=max(dot(N,Lk),0.), dr=max(dot(N,Lr),0.), dt=max(dot(N,Lt),0.);
  float rim=pow(1.-max(dot(N,V),0.),2.6);
  vec3 col=uBase*(.05+dk*vec3(.5,.62,.95)*.75+dt*vec3(.55,.45,.5)*.18);
  col+=vec3(1.,.36,.1)*(pow(dr,1.4)*.95+rim*.45*dr)*mix(.7,1.,uHair);
  col+=vec3(.35,.5,1.)*pow(max(dot(reflect(-V,N),Lk),0.),uHair>.5?14.:34.)*(uHair>.5?.3:.22);
  gl_FragColor=vec4(col,1.);
}`;
const HALO_FS = /* glsl */ `varying vec2 vUv;uniform float uTime;${NOISE}
void main(){
  vec2 p=vUv-.5;float r=length(p)*2.;
  float disc=smoothstep(.62,.58,r);
  vec3 c=mix(vec3(.62,.07,.015),vec3(.9,.22,.04),smoothstep(.1,.62,r));
  float glow=exp(-pow(max(r-.5,0.)*3.2,1.4))*.75;
  vec3 col=c*disc*.95+vec3(.7,.1,.02)*glow*.55*(1.-disc);
  col+=(h21(gl_FragCoord.xy)-.5)*.02*disc;
  gl_FragColor=vec4(col,max(disc,glow*.9));
}`;
function shapeHead(g) {
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const fz = Math.max(z, 0);
    let rx = 0.7, ry = 0.9, rz = 0.82;
    const low = Math.max(-y, 0);
    x *= 1 - 0.3 * Math.pow(low, 1.4);
    z *= 1 - 0.1 * low;
    let px = x * rx, py = y * ry, pz = z * rz;
    const bump = (cx, cy, sx, sy, a) => a * Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2)) * fz;
    pz += bump(0, -0.1, 0.11, 0.2, 0.14) + bump(0, 0.2, 0.55, 0.09, 0.05) + bump(0, -0.42, 0.16, 0.06, 0.04)
      + bump(0.42, -0.05, 0.16, 0.14, 0.04) + bump(-0.42, -0.05, 0.16, 0.14, 0.04)
      - bump(0.3, 0.14, 0.12, 0.07, 0.04) - bump(-0.3, 0.14, 0.12, 0.07, 0.04);
    P.setXYZ(i, px, py, pz);
  }
  g.computeVertexNormals();
}
function hairGeo() {
  const g = new THREE.SphereGeometry(1, 72, 54);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const hl = 0.28 + 0.08 * Math.cos(x * 3.0) - (z > 0 ? 0.04 * z : 0);
    const k = y > hl - 0.08 || z < -0.2 ? 1 : 0;
    const f = y > hl ? 1.07 : 0.5 + 0.5 * k;
    const lift = 1.06 + 0.04 * Math.sin(x * 12 + y * 9) * Math.sin(z * 11);
    P.setXYZ(i, x * 0.7 * (k ? lift : 0.9), y * 0.9 * (k ? lift : 0.9), z * 0.82 * (k ? lift : 0.9) - (k ? 0 : 0.2));
  }
  g.computeVertexNormals();
  return g;
}
const PORTRAIT_FS = /* glsl */ `varying vec2 vUv;uniform sampler2D uMap;uniform vec2 uPx;uniform float uTime;
void main(){
  vec4 t=texture2D(uMap,vUv);
  float r=3.5;
  float aR=texture2D(uMap,vUv+vec2(uPx.x*r,0.)).a, aL=texture2D(uMap,vUv-vec2(uPx.x*r,0.)).a;
  float aU=texture2D(uMap,vUv+vec2(0.,uPx.y*r)).a, aD=texture2D(uMap,vUv-vec2(0.,uPx.y*r)).a;
  float avg=(aR+aL+aU+aD)*.25;
  float edge=t.a*clamp(1.-avg,0.,1.);
  float gx=aR-aL;
  vec3 col=t.rgb*1.12;
  col+=edge*(vec3(.28,.5,1.)*smoothstep(-.1,.8,-gx)*1.1+vec3(1.,.38,.1)*smoothstep(-.1,.8,gx)*.95);
  // gentle warm kick on the right cheek, cool on the left (matches the halo)
  float fade=smoothstep(0.,.1,vUv.y);
  gl_FragColor=vec4(col,t.a*fade);
}`;
export function createHero() {
  const root = new THREE.Group();
  const head = new THREE.Group(); root.add(head);
  const tex = new THREE.TextureLoader().load(ASSET('portrait.webp'));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
  const ph = HERO_PLANE.h, pw = ph * HERO_PLANE.aspect;
  const mat = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: PORTRAIT_FS, transparent: true, depthWrite: false, uniforms: { uMap: { value: tex }, uPx: { value: new THREE.Vector2(1 / 1152, 1 / 1536) }, uTime: shared.uTime } });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), mat);
  // plane centre so that the eye midpoint sits near y = 0.15 in the head group
  plane.position.set(-HERO_FACE.x, 0.15 - HERO_FACE.y, 0);
  head.add(plane);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: HALO_FS, transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime } }));
  halo.position.set(0.75, 0.55, -2.6); root.add(halo);
  const ready = new Promise((res) => { if (tex.image) res(); else { const t = setInterval(() => { if (tex.image) { clearInterval(t); res(); } }, 30); setTimeout(res, 4000); } });
  return { root, head, halo, plane, ready, faceOffset: new THREE.Vector3(0, 0.15 + (HERO_FACE.dy || 0), HERO_FACE.z) };
}

/* ---------------- STUDIO ---------------- */
export function createStudio() {
  const root = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: V,
    fragmentShader: `varying vec3 vN,vW,vO;varying vec2 vUv;void main(){vec3 d=normalize(vO);float s=pow(max(dot(d,normalize(vec3(-.25,.1,-1.))),0.),3.);
      vec3 c=mix(vec3(.03,.033,.042),vec3(.1,.105,.12),s*.9)+vec3(.12,.05,.02)*pow(max(dot(d,normalize(vec3(.9,.05,-.4))),0.),6.)*.5;
      c+=vec3(.05,.06,.09)*smoothstep(.0,.9,d.y)*.3; gl_FragColor=vec4(c,1.);}`,
  }));
  root.add(dome);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, vertexShader: V,
    fragmentShader: `varying vec2 vUv;varying vec3 vO;void main(){float r=length(vO.xy);vec3 c=mix(vec3(.11,.115,.13),vec3(.043,.046,.056),smoothstep(.0,12.,r));
      gl_FragColor=vec4(c,.86+.14*smoothstep(3.,11.,r));}`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.95; root.add(floor);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, vertexShader: V,
    fragmentShader: `varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float a=exp(-dot(p*vec2(1.,1.5),p*vec2(1.,1.5))*3.2);gl_FragColor=vec4(0.,0.,0.,a*.55);}`,
  }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.94; root.add(shadow);
  return { root, floorY: -0.95, shadow };
}

/* ---------------- CLAMSHELL CASE ---------------- */
const LEATHER_FS = /* glsl */ `varying vec3 vN,vW,vO,vON;varying vec2 vUv;uniform float uSuede;${ENV}
float cell(vec2 p){vec2 i=floor(p),f=fract(p);float m=1.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(float(x),float(y));vec2 o=vec2(h21(i+g),h21(i+g+17.));m=min(m,length(g+o-f));}return m;}
void main(){
  vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;
  vec3 V=normalize(cameraPosition-vW);
  vec3 q=vO*vec3(1.);
  float sc=uSuede>.5?90.:70.;
  vec2 uv=abs(vON.y)>.6?q.xz:abs(vON.x)>.6?q.zy:q.xy;
  float c=uSuede>.5?fbm(uv*sc):cell(uv*sc);
  float e=.02;float c2=uSuede>.5?fbm((uv+vec2(e,0.))*sc):cell((uv+vec2(e,0.))*sc);float c3=uSuede>.5?fbm((uv+vec2(0.,e))*sc):cell((uv+vec2(0.,e))*sc);
  vec3 T1=normalize(cross(N,vec3(0.,1.,.01)));vec3 T2=normalize(cross(N,T1));
  N=normalize(N-(T1*(c2-c)+T2*(c3-c))*(uSuede>.5?.5:.9));
  vec3 base=uSuede>.5?vec3(.055,.058,.07):vec3(.045,.047,.055);
  vec3 R=reflect(-V,N);
  float fr=pow(1.-max(dot(N,V),0.),4.);
  vec3 Lk=normalize(vec3(-.4,.8,.5));
  vec3 col=base*(.4+max(dot(N,Lk),0.)*1.6)+envColor(R,.55)*(.06+fr*.25)*(uSuede>.5?.3:1.);
  col+=vec3(1.,.9,.8)*pow(max(dot(R,Lk),0.),30.)*.28*(uSuede>.5?0.:1.);
  col+=vec3(1.,.45,.15)*pow(max(dot(N,normalize(vec3(.8,.2,-.5))),0.),3.)*.07;
  gl_FragColor=vec4(col,1.);
}`;
function rrect(w, h, r) {
  const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
export function createCase() {
  const root = new THREE.Group();
  const W = 2.5, D = 1.15, R = 0.34, WALL = 0.1;
  const leather = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: LEATHER_FS, side: THREE.DoubleSide, uniforms: { uSuede: { value: 0 }, uStudio: shared.uStudio } });
  const suede = new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: LEATHER_FS, side: THREE.DoubleSide, uniforms: { uSuede: { value: 1 }, uStudio: shared.uStudio } });
  const tray = (h, flip) => {
    const g = new THREE.Group();
    const sh = rrect(W, D, R); sh.holes.push(new THREE.Path(rrect(W - WALL * 2, D - WALL * 2, R - WALL * 0.6).getPoints(24).reverse()));
    const wall = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 18 });
    wall.rotateX(-Math.PI / 2);
    g.add(new THREE.Mesh(wall, leather));
    const floorGeo = new THREE.ExtrudeGeometry(rrect(W - WALL * 2 + 0.02, D - WALL * 2 + 0.02, R - WALL * 0.6), { depth: 0.02, bevelEnabled: false, curveSegments: 18 });
    floorGeo.rotateX(-Math.PI / 2);
    const fl = new THREE.Mesh(floorGeo, suede); fl.position.y = 0.04; g.add(fl);
    const wallIn = new THREE.Mesh(new THREE.ExtrudeGeometry(rrect(W - WALL * 2 + 0.02, D - WALL * 2 + 0.02, R - WALL * 0.6), { depth: 0.001, bevelEnabled: false }), suede);
    return g;
  };
  const base = tray(0.5); root.add(base);
  const cush = new THREE.Mesh(new THREE.BoxGeometry(W - 0.42, 0.18, D - 0.42, 1, 1, 1), suede); cush.position.y = 0.14; cush.geometry.translate(0, 0, 0); base.add(cush);
  // fine rounded cushion
  const hinge = new THREE.Group(); hinge.position.set(0, 0.5, -D / 2 + 0.02); root.add(hinge);
  const lid = tray(0.34); lid.position.set(0, 0, D / 2 - 0.02); hinge.add(lid);
  lid.scale.y = -1; lid.position.y = 0.34; // lid hangs: walls from y=0.34 down to 0
  lid.children.forEach((c) => { c.material = c.material; });
  const catchM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.07, 0.05), makeSurface({ color: '#8d9097', metal: 1, rough: 0.35, brushed: 1 })); catchM.position.set(0, 0.2, D - 0.02); hinge.add(catchM);
  return { root, hinge, cavity: new THREE.Vector3(0, 0.3, 0.02), W, D };
}
