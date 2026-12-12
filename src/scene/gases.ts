import * as T from "three";
// A moving emissive density field, with a spatial burn front and several
// octaves of advected noise. Gas temperature and conversion drive radiance.
export function gasShader(rotary = false) {
  return new T.ShaderMaterial({
    uniforms: {
      phase: { value: 0 },
      heat: { value: 0 },
      fraction: { value: 0 },
      mixColor: { value: new T.Color() },
    },
    transparent: true,
    depthWrite: false,
    side: rotary ? T.DoubleSide : T.FrontSide,
    blending: rotary ? T.NormalBlending : T.AdditiveBlending,
    vertexShader: `varying vec3 local;void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
 varying vec3 local;uniform vec3 mixColor;uniform float fraction,heat,phase;
 float rand(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+33.33);return fract((p.x+p.y)*p.z);}
 float noise(vec3 p){
 vec3 u=floor(p),q=fract(p);q=q*q*(3.-2.*q);
 vec2 k=vec2(0.,1.);
 return mix(mix(mix(rand(u),rand(u+k.yxx),q.x),mix(rand(u+k.xyx),rand(u+k.yyx),q.x),q.y),
 mix(mix(rand(u+k.xxy),rand(u+k.yxy),q.x),mix(rand(u+k.xyy),rand(u+k.yyy),q.x),q.y),q.z);}
 void main(){
 vec3 p=local*vec3(3.3,2.4,3.3)+vec3(phase*.21,phase,0.);
 float plume=.57*noise(p)+.28*noise(p*2.41)+.15*noise(p*5.8);
 float height=${rotary ? ".75" : "local.y+.5"};
 float intensity=smoothstep(.15,1.18,plume+.32*height);
 float flame=smoothstep(0.,.04,fraction)*smoothstep(.16,.6,1.25*pow(fraction,.42)+.51*height+.55*plume-.65);
 vec3 fire=mix(vec3(1.,.065,.003),vec3(1.42,.62,.055),intensity);
 fire+=vec3(.71,.72,.42)*smoothstep(.55,.86,plume)*height;
 vec3 charge=mixColor*(.45+plume)*(.5+.6*height);
 vec3 c=mix(charge,fire*(.23+1.72*intensity)*heat,flame);
 gl_FragColor=vec4(c,.55+flame*.43);
 }`,
  });
}
