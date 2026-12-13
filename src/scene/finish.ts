import * as T from "three";

// The scene is lit in linear HDR. Resolve short-range occlusion from the
// opaque depth buffer, then apply the camera response once, including gases.
export class Finish {
  private samples: number;
  private target: T.WebGLRenderTarget;
  private view = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private quad: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  constructor(renderer: T.WebGLRenderer) {
    const hdr = renderer.extensions.has("EXT_color_buffer_float");
    this.samples = Math.min(renderer.capabilities.maxSamples, 4);
    this.target = new T.WebGLRenderTarget(2, 2, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      depthTexture: new T.DepthTexture(2, 2),
      samples: this.samples,
    });
    const material = new T.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        enhanced: { value: true },
        picture: { value: this.target.texture },
        zMap: { value: this.target.depthTexture },
        pixel: { value: new T.Vector2() },
        range: { value: new T.Vector2() },
        projection: { value: new T.Vector2() },
        offset: { value: new T.Vector2() },
      },
      vertexShader: `varying vec2 coord;
 void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
 varying vec2 coord;
 uniform vec2 pixel,range,projection,offset;
 uniform bool enhanced;
 uniform sampler2D zMap,picture;
 vec3 point(vec2 v){
 float z=texture2D(zMap,v).r;
 float depth=range.x*range.y/(range.y-z*(range.y-range.x));
 return vec3((v*2.-1.+offset)*projection,-1.)*depth;
 }
 vec3 tangent(vec3 p,vec2 dv){
 vec3 a=point(coord+dv)-p,b=p-point(coord-dv);
 return abs(a.z)<abs(b.z)?a:b;
 }
 float occlusion(){
 vec3 p=point(coord);
 if(p.z < -range.y+.1)return 1.;
 vec3 n=normalize(cross(tangent(p,vec2(pixel.x,0.)),tangent(p,vec2(0.,pixel.y))));
 float radius=clamp(.36/(-p.z*projection.y*pixel.y*2.),10.,68.);
 float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
 float a=noise*6.283;
 vec2 d=vec2(cos(a),sin(a));
 float sum=0.;
 for(int i=0;i<22;i++){
 float t=(float(i)+.5)/22.;
 vec3 v=point(coord+d*pixel*(2.+t*t*radius))-p;
 float len=length(v);
 sum+=max(0.,dot(v,n)/max(.0001,len)-.085)*(1.-smoothstep(.045,.54,len));
 d=mat2(-.73737,.67549,-.67549,-.73737)*d;
 }
 return max(.21,exp(-4.65*sum/22.));
 }
 void main(){
 vec4 c=texture2D(picture,coord);
 if(c.a<.001){gl_FragColor=vec4(0.);return;}
 vec3 rgb=c.rgb/max(.05,c.a);
 float ao=enhanced?occlusion():1.;
 rgb*=mix(vec3(ao),vec3(1.),smoothstep(1.4,6.,rgb));
 gl_FragColor=vec4(max(vec3(0.),rgb),min(1.,c.a));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb*=gl_FragColor.a;
 }`,
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    this.quad.frustumCulled = false;
  }
  quality(enhanced: boolean) {
    const samples = enhanced ? this.samples : Math.min(this.samples, 2);
    if (this.target.samples !== samples) {
      this.target.dispose();
      this.target.samples = samples;
    }
    this.quad.material.uniforms.enhanced.value = enhanced;
  }
  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera) {
    const { width, height } = renderer.domElement;
    this.target.setSize(width, height);
    const uniforms = this.quad.material.uniforms;
    uniforms.pixel.value.set(1 / width, 1 / height);
    uniforms.range.value.set(camera.near, camera.far);
    uniforms.offset.value.set(
      camera.projectionMatrix.elements[8],
      camera.projectionMatrix.elements[9],
    );
    const half = Math.tan((camera.fov * Math.PI) / 360);
    uniforms.projection.value.set(camera.aspect * half, half);
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    // A section plane belongs to the scene, not to the screen quad.
    const planes = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    renderer.render(this.quad, this.view);
    renderer.clippingPlanes = planes;
  }
  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

// Grain lives in part-local space so it follows the shaft even at macro zoom.
// Lathe tool marks run around Y. Cast surfaces use isotropic speckle.
export function finishMetal(m: T.MeshStandardMaterial, cast: boolean) {
  m.customProgramCacheKey = () => (cast ? "cast-1" : "turned-1");
  m.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 grainPos;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ngrainPos=position;",
      );
    shader.fragmentShader =
      "varying vec3 grainPos;\n" +
      shader.fragmentShader.replace(
        "#include <roughnessmap_fragment>",
        `
 #include <roughnessmap_fragment>
 vec3 coords=grainPos;
 float pitch=length(fwidth(coords));
 vec3 cell=floor(coords*138.);
 float rough=fract(sin(dot(cell,vec3(1.741,51.191,12.17)))*11234.31)-.5;
 float rings=sin(coords.y*822.+sin(coords.y*73.)*2.);
 float amount=1.-smoothstep(.003,.037,pitch);
 float grain=${cast ? "rough*.145" : "rough*.069+.055*rings*(1.-smoothstep(.001,.009,pitch))"};
 roughnessFactor=clamp(roughnessFactor+grain*amount,.095,.94);
 diffuseColor.rgb*=1.+grain*amount*.85;
 `,
      );
  };
  return m;
}
