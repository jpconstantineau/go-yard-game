import * as T from "three";

// The dispatch view stays sharp. At track level the depth buffer supplies both
// small contact shadows and a focus falloff behind the selected vehicle.
export class Lens {
  private prepared = false;
  private scene = new T.Scene();
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
  });
  private size = new T.Vector2();
  private uniforms = {
    image: { value: this.target.texture },
    depth: { value: this.target.depthTexture },
    pixel: { value: new T.Vector2() },
    focus: { value: 0 },
    clip: { value: new T.Vector2() },
  };
  constructor() {
    const material = new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: `varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    varying vec2 st;
    uniform sampler2D image,depth;
    uniform vec2 pixel,clip;
    uniform float focus;
    float distanceAt(vec2 p){
       return clip.x*clip.y/mix(clip.y,clip.x,texture2D(depth,p).x);
    }
    float occlusion(float dz,float scale){
       return smoothstep(.008,.075,dz/scale)*(1.-smoothstep(.11,.65,dz/scale));
    }
    void main(){
       float z=distanceAt(st);
       float blur=clamp((z-focus*1.4)/max(z,.1),0.,1.)*3.7;
       vec3 rgb=texture2D(image,st).rgb;
       float ao=0.;
       float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
       vec2 dir=vec2(cos(3.14159*noise),sin(3.14159*noise));
       for(int i=0;i<8;i++){
          dir=mat2(-.7374,.6755,-.6755,-.7374)*dir;
          float r=(float(i)+1.)/8.;
          vec2 delta=pixel*dir*(2.+r*r*min(27.,247./z));
          float s=max(.5,.056*z)*(.4+r);
          float a=occlusion(z-distanceAt(st+delta),s);
          float b=occlusion(z-distanceAt(st-delta),s);
          ao+=max(0.,a+b-.37);
          rgb+=texture2D(image,st+dir*pixel*sqrt(r)*blur).rgb;
       }
       rgb*= (1.-min(.5,ao*.065))/9.;
       vec2 uv=st-.5;
       rgb*=1.05-.49*dot(uv,uv);
       gl_FragColor=vec4(rgb,1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
       gl_FragColor.rgb+=(noise-.5)*.022;
    }`,
    });
    this.scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), material));
  }
  render(
    renderer: T.WebGLRenderer,
    world: T.Scene,
    cam: T.PerspectiveCamera,
    focus: number,
  ) {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.uniforms.pixel.value.set(1 / this.size.x, 1 / this.size.y);
    this.uniforms.focus.value = focus;
    this.uniforms.clip.value.set(cam.near, cam.far);
    renderer.setRenderTarget(this.target);
    if (!this.prepared) {
      // The close-up uses a linear HDR target. Compile with that target
      // bound so the driver can link the shaders in parallel.
      renderer.compile(world, cam);
      this.prepared = true;
    }
    renderer.render(world, cam);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }
}
