import * as T from "three";

const turbulence = /* glsl */ `
 varying vec3 local;
 uniform vec3 mixColor;
 uniform float fraction, heat, phase;
 float rand(vec3 p) {
   p = fract(p*.1031);
   p += dot(p,p.zyx+33.33);
   return fract((p.x+p.y)*p.z);
 }
 float noise(vec3 p) {
   vec3 u=floor(p), q=fract(p);
   q=q*q*(3.-2.*q);
   vec2 k=vec2(0.,1.);
   return mix(
     mix(mix(rand(u),rand(u+k.yxx),q.x),mix(rand(u+k.xyx),rand(u+k.yyx),q.x),q.y),
     mix(mix(rand(u+k.xxy),rand(u+k.yxy),q.x),mix(rand(u+k.xyy),rand(u+k.yyy),q.x),q.y),
     q.z);
 }
 float plume(vec3 p) {
   return .57*noise(p)+.28*noise(p*2.41)+.15*noise(p*5.8);
 }
`;

// Wankel gas is drawn on the changing chamber contour.
const face = /* glsl */ `
 void main() {
   float n=plume(local*vec3(3.3,2.4,3.3)+vec3(phase*.21,phase,0.));
   float intensity=smoothstep(.15,1.18,n+.24);
   float flame=smoothstep(0.,.04,fraction)*smoothstep(.16,.6,1.25*pow(fraction,.42)+.55*n-.2675);
   vec3 fire=mix(vec3(1.,.065,.003),vec3(1.42,.62,.055),intensity);
   fire+=vec3(.71,.72,.42)*smoothstep(.55,.86,n)*.75;
   vec3 charge=mixColor*(.45+n)*.95;
   gl_FragColor=vec4(mix(charge,fire*(.23+1.72*intensity)*heat,flame),.55+flame*.43);
 }
`;

// Intersect a viewing ray with the piston, head and far bore wall.
// Integrate emission and extinction along this chord in front-to-back
// order. Radiance and flame extent use mean gas temperature and Wiebe
// fraction. The sub-chamber turbulence is illustrative.
const volume = /* glsl */ `
 varying vec3 eye;
 varying float aspect;
 uniform bool diesel;
 float chord(vec3 p, vec3 d) {
   float a=dot(d.xz,d.xz), b=dot(p.xz,d.xz);
   float wall=(-b+sqrt(max(0.,b*b+a*(1.-dot(p.xz,p.xz)))))/max(a,1.e-7);
   float cap=(.5-sign(d.y)*p.y)/max(abs(d.y),1.e-7);
   return max(0.,min(a<1.e-7?100.:wall,cap));
 }
 void main() {
   vec3 dir=normalize(local-eye);
   float span=chord(local,dir);
   vec3 stepRay=dir*span/9.;
   float ds=length(stepRay*vec3(1.,aspect,1.));
   if (fraction<=.00001) {
     float n=plume((local+4.5*stepRay)*vec3(2.5,1.9,2.5)+vec3(phase*.15,phase*.5,0.));
     float extinction=1.-exp(-ds*(2.1+2.3*n));
     gl_FragColor=vec4(mixColor*(.45+n),extinction);
     return;
   }
   float radius=pow(fraction,1./3.);
   vec3 sum=vec3(0.);
   float transmit=1.;
   for(int i=0;i<9;i++) {
     vec3 pt=local+(float(i)+.5)*stepRay;
     vec3 q=vec3(pt.x,(pt.y-.48)*aspect,pt.z);
     float n=plume(q*vec3(4.2,3.15,4.2)+vec3(phase*.32,phase,-phase*.18));
     float distanceToPlug=length(q)/sqrt(1.+aspect*aspect);
     float kernel=radius*1.25-distanceToPlug+.69*(n-.5);
     if(diesel) {
       float jet=.5+.5*cos(7.*atan(q.x,q.z+.00001)+phase*.16);
       kernel+=(jet-.5)*.73*(1.-fraction);
     }
     float burnt=smoothstep(-.1,.11,kernel);
     float front=exp(-56.*kernel*kernel);
     float intensity=smoothstep(.27,.85,n+.15*front+.08*pt.y);
     vec3 flame=mix(vec3(1.45,.065,.004),vec3(2.63,1.07,.075),intensity);
     flame+=vec3(1.13,1.,.64)*(smoothstep(.6,.8,n)+.88*front);
     float depth=ds*(.53+burnt*(.84+3.8*intensity));
     float absorbed=1.-exp(-depth);
     sum+=transmit*absorbed*mix(mixColor*.85,flame*heat,burnt);
     transmit*=1.-absorbed;
   }
   gl_FragColor=vec4(sum/max(.001,1.-transmit),1.-transmit);
 }
`;

export function gasShader(rotary = false, diesel = false) {
  return new T.ShaderMaterial({
    uniforms: {
      phase: { value: 0 },
      heat: { value: 0 },
      fraction: { value: 0 },
      diesel: { value: diesel },
      mixColor: { value: new T.Color() },
    },
    transparent: true,
    depthWrite: false,
    side: rotary ? T.DoubleSide : T.FrontSide,
    vertexShader: `
      varying vec3 local;
      varying vec3 eye;
      varying float aspect;
      void main(){
        local=position;
        eye=inverse(modelViewMatrix)[3].xyz;
        aspect=length(modelMatrix[1].xyz)/length(modelMatrix[0].xyz);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: turbulence + (rotary ? face : volume),
  });
}
