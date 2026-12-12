import * as T from "three";
import type { Frame } from "../sim/bench";
import type { Machine } from "../sim/catalog";
import { vec, type Parent } from "./parts";

// Integrate illustrative emissive fog along view rays in a unit box.
// The halo is a visual aid. No combustion, colour or jet shape is inferred
// from the user's independently selected laboratory gas.
export function spacePlume(
  m: Machine,
  parent: Parent,
  x: number,
  width: number,
) {
  const beam = m.kind === "hall" || m.kind === "ion";
  const steam = m.kind === "resistojet";
  const uniforms = {
    eye: { value: vec() },
    clock: { value: 0 },
    strength: { value: 1 },
    center: {
      value: new T.Color(beam ? 0x8affff : steam ? 0xe8feff : 0xfff0b3),
    },
    glow: { value: new T.Color(beam ? 0x3260ff : steam ? 0x6bb3dd : 0xff4625) },
    hollow: { value: m.kind === "hall" ? 0.59 : 0 },
    chaos: { value: beam ? 0.12 : steam ? 0.68 : 1 },
  };
  const shader = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 pos;
      void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
    `,
    fragmentShader: `
      varying vec3 pos;
      uniform vec3 eye,center,glow;
      uniform float clock,strength,hollow,chaos;
      float hash(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yzx+31.32);
        return fract((p.x+p.z)*p.y);
      }
      float noise(vec3 p){
        vec3 v=floor(p),t=fract(p);
        t=t*t*(3.-2.*t);
        const vec2 k=vec2(0.,1.);
        return mix(mix(mix(hash(v),hash(v+k.yxx),t.x),mix(hash(v+k.xyx),hash(v+k.yyx),t.x),t.y),
                   mix(mix(hash(v+k.xxy),hash(v+k.yxy),t.x),mix(hash(v+k.xyy),hash(v+k.yyy),t.x),t.y),t.z);
      }
      void main(){
        vec3 dir=normalize(pos-eye);
        vec3 span=(.5-sign(dir)*pos)/max(abs(dir),vec3(.00001));
        float len=min(span.x,min(span.y,span.z));
        vec3 ds=dir*len/16.;
        float tau=0.,light=0.;
        for(int i=0;i<16;i++){
          vec3 pt=pos+(float(i)+.5)*ds;
          float t=pt.x+.5;
          float r=length(pt.yz)*2.;
          float radius=.52+.44*t;
          vec3 uvw=pt*vec3(5.,13.,13.)-vec3(clock*3.,0.,0.);
          float v=noise(uvw)+.43*noise(uvw*2.9)-.71;
          float q=r/radius;
          float ring=hollow*(1.-t);
          float a=(q-ring)/(.59-ring*.61+.14*t);
          float falloff=(1.-smoothstep(.76,1.,r))*(1.-smoothstep(.025,1.,t));
          float density=exp(-a*a*1.47+chaos*v*1.53)*falloff;
          float amount=density*len*.745*strength;
          light+=amount*(.62+.54*v*chaos)*exp(-t*3.35-a*a*.94);
          tau+=amount;
        }
        float alpha=1.-exp(-tau);
        vec3 rgb=glow*.88+center*light*2.3;
        gl_FragColor=vec4(rgb,alpha);
      }
    `,
  });
  const cloud = new T.Mesh(new T.BoxGeometry(), shader);
  const length = beam ? 2.58 : 2.14;
  cloud.scale.set(length, width * 2.45, width * 2.45);
  cloud.position.x = x + length / 2 - 0.08;
  cloud.raycast = () => {};
  cloud.userData.flame = true;
  cloud.renderOrder = 4;
  cloud.onBeforeRender = (_r, _s, camera) => {
    cloud.worldToLocal(camera.getWorldPosition(uniforms.eye.value));
  };
  parent.add(cloud);
  return (f: Frame) => {
    uniforms.clock.value = f.flow * 64;
    const s = f.r.space!;
    uniforms.strength.value =
      s.type === "beam"
        ? Math.min(0.44, 0.29 * Math.sqrt(s.output / 600))
        : steam
          ? 0.26
          : 0.86;
  };
}
