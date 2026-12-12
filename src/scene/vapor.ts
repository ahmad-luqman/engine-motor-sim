import * as T from "three";
import { mod } from "../sim/common";
import type { Frame } from "../sim/bench";
import type { Parent } from "./parts";

// The visible cloud represents droplets formed as escaping steam cools
// outside the chimney. Two pulses per revolution of the displayed cylinder.
export function mist(chimney: Parent) {
  const geometry = new T.PlaneGeometry(1, 1);
  const droplets = Array.from({ length: 13 }, (_, i) => {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        opacity: { value: 0 },
        seed: { value: i * 7.39 },
        phase: { value: 0 },
      },
      vertexShader: `
        varying vec2 coord;
        void main(){
          coord=uv*2.-1.;
          vec4 centre=modelViewMatrix*vec4(0.,0.,0.,1.);
          centre.xy+=position.xy*length(modelMatrix[0].xyz);
          gl_Position=projectionMatrix*centre;
        }`,
      fragmentShader: `
        varying vec2 coord;
        uniform float seed,opacity,phase;
        float hash(vec2 p){return fract(sin(dot(p,vec2(25.3,53.5)))*6439.37);}
        float noise(vec2 p){
          vec2 cell=floor(p),q=fract(p);
          q=q*q*(3.-2.*q);
          return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),q.x),mix(hash(cell+vec2(0.,1.)),hash(cell+vec2(1.)),q.x),q.y);
        }
        void main(){
          vec2 p=coord*2.67+seed+vec2(0.,-phase);
          float n=noise(p)*.56+noise(p*2.42)*.28+noise(p*5.23)*.16;
          float fade=1.-smoothstep(.12,1.,length(coord)+.56*(.48-n));
          gl_FragColor=vec4(vec3(.78,.88,1.)*(.51+n*.64),opacity*fade);
        }`,
    });
    const cloud = new T.Mesh(geometry, mat);
    cloud.raycast = () => {};
    cloud.userData.flame = true;
    cloud.renderOrder = 4;
    chimney.add(cloud);
    return cloud;
  });
  return (frame: Frame) => {
    const pulse = mod(frame.angle, 180) / 180;
    const scale = Math.min(1, Math.sqrt(frame.r.steam!.mass / 0.27));
    for (const [i, c] of droplets.entries()) {
      const t = mod(pulse + i / 13, 1);
      c.position.set(
        t * t * 0.52 + Math.cos(i * 23) * t * 0.12,
        0.53 + 0.79 * t,
        0.069 * Math.sin(i * 14),
      );
      c.scale.setScalar(0.18 + 0.64 * t);
      c.material.uniforms.phase.value = frame.flow * 1.567;
      c.material.uniforms.opacity.value =
        (1 - t) ** 1.41 *
        (0.118 + 0.2 * Math.cos((i / 13) * Math.PI) ** 6) *
        scale;
    }
  };
}
