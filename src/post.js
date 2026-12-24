import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const LensShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSpeed: { value: 0 }, uCA: { value: 0.0015 }, uGrain: { value: 0.035 }, uVig: { value: 0.55 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uTime,uSpeed,uCA,uGrain,uVig;varying vec2 vUv;
  float h(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
  void main(){
    vec2 d=vUv-.5;float r=dot(d,d);vec3 col;
    if(uSpeed>.02){
      col=vec3(0.);
      for(int i=0;i<6;i++){float s=1.-uSpeed*.05*float(i)/5.;
        col.r+=texture2D(tDiffuse,.5+d*s*(1.+uCA*(1.+uSpeed*5.)*r*40.)).r;
        col.g+=texture2D(tDiffuse,.5+d*s).g;
        col.b+=texture2D(tDiffuse,.5+d*s*(1.-uCA*(1.+uSpeed*5.)*r*40.)).b;}
      col/=6.;
    } else {
      col=vec3(texture2D(tDiffuse,.5+d*(1.+uCA*r*40.)).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,.5+d*(1.-uCA*r*40.)).b);
    }
    col+=(h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*uGrain*(.4+col.g);
    col*=1.-uVig*smoothstep(.12,.62,length(d*vec2(1.,.9)));
    gl_FragColor=vec4(col,1.);}`,
};

export function createPost(renderer, scene, camera, w, h, mobile) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: mobile ? 0 : 2 });
  const composer = new EffectComposer(renderer, rt);
  const rp = new RenderPass(scene, camera); composer.addPass(rp);
  const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.5, 0.55, 0.9); composer.addPass(bloom);
  const lens = new ShaderPass(LensShader); composer.addPass(lens);
  composer.addPass(new OutputPass());
  return { composer, rp, bloom, lens, rt };
}
