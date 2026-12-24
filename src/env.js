// Shared GLSL: noise + procedural twilight environment (sky, skyline, studio softboxes).
export const NOISE = /* glsl */ `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}
`;

export const SKY = /* glsl */ `
vec3 skyGrad(float y){
  float t=clamp(y,0.,1.);
  vec3 hor=vec3(1.0,.34,.07), mag=vec3(.66,.13,.42), ind=vec3(.06,.07,.27), top=vec3(.012,.014,.06);
  vec3 c=mix(hor,mag,smoothstep(0.,.16,t));
  c=mix(c,ind,smoothstep(.1,.5,t));
  c=mix(c,top,smoothstep(.42,1.,t));
  return c;
}
`;

export const ENV = /* glsl */ NOISE + SKY + `
uniform float uStudio;
vec3 envColor(vec3 d,float rough){
  d=normalize(d);
  float az=atan(d.x,d.z);
  vec3 col;
  if(d.y>=0.) col=skyGrad(d.y);
  else col=vec3(.012,.016,.045)+skyGrad(-d.y*1.6)*.22;
  // far skyline silhouette with lit windows
  float bins=38.;
  float bin=floor(az*bins);
  float hh=.014+.06*h11(bin)*h11(bin+7.);
  if(h11(bin+3.)>.84) hh+=.13*h11(bin+9.);
  float edge=.004+rough*.05;
  float bld=smoothstep(hh,hh-edge,d.y)*smoothstep(-.03,-.0,d.y+.01);
  vec2 wp=vec2(az*bins*7.,d.y*150.);
  float win=step(.7,h21(floor(wp)))*step(.22,fract(wp.x))*step(.22,fract(wp.y));
  vec3 bc=vec3(.012,.014,.035)+vec3(1.,.72,.38)*win*(1.-rough)*1.1;
  col=mix(col,bc,bld);
  col+=vec3(1.,.4,.1)*exp(-abs(d.y)*16.)*.55;
  // studio softboxes
  vec3 k1=normalize(vec3(-.65,.55,.5)), k2=normalize(vec3(.8,.25,-.55)), k3=normalize(vec3(.1,.95,.2));
  vec3 sb=vec3(.9,.95,1.)*pow(max(dot(d,k1),0.),36.)*3.2;
  sb+=vec3(1.,.55,.28)*pow(max(dot(d,k2),0.),26.)*3.4;
  sb+=vec3(.7,.8,1.)*smoothstep(.82,.97,d.y)*.9;
  sb+=vec3(.5,.6,.9)*pow(max(dot(d,normalize(vec3(.3,.1,.95))),0.),18.)*.6;
  col+=sb*uStudio;
  col=mix(col,vec3(.18,.1,.12)+col*.25,rough*.55);
  return col;
}
`;
