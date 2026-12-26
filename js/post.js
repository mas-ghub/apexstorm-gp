// Hand-built render pipeline: HDR scene > planar reflections > AO > bloom > lens and grade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { Lens } from './lens.js';

// px = pixel budget for the 3D view. The 60fps governor can go below it, never above.
export const LEVELS = [
  { name: 'Battery',  hint: 'Longest play time', px: 0.75e6, msaa: 0, shadow: 0,    bloom: 0, ao: 0, reflect: 0,    grass: 0,     blur: 0, lens: 0, parts: 0.4, spot: 0, leaf: 0.4, crowd: 0.25, fence: false , cache: 1, dryRefl: 0, mirror: 0, fill: 1.1 },
  { name: 'Smooth',   hint: 'Shadows and glow', px: 1.3e6,  msaa: 0, shadow: 1024, bloom: 1, ao: 0, reflect: 0,    grass: 4500,  blur: 0, lens: 1, parts: 0.7, spot: 0, leaf: 0.55, crowd: 0.45, fence: true , cache: 1, dryRefl: 0, mirror: 0, fill: 1.8 },
  { name: 'High',     hint: 'Grass, reflections, lens rain', px: 2.0e6,  msaa: 2, shadow: 2048, bloom: 1, ao: 0, reflect: 0.35, grass: 10000, blur: 0, lens: 1, parts: 1, spot: 1, leaf: 0.75, crowd: 0.6, fence: true , cache: 1, dryRefl: 0, mirror: 4, fill: 3 },
  { name: 'Ultra',    hint: 'Ambient occlusion, speed blur', px: 4.2e6,  msaa: 4, shadow: 2048, bloom: 1, ao: 1, reflect: 0.5,  grass: 26000, blur: 1, lens: 1, parts: 1.3, spot: 1, leaf: 1, crowd: 1, fence: true , cache: 0, dryRefl: 1, mirror: 2, fill: 7 },
  { name: 'Insane',   hint: 'Everything on, full resolution', px: 9e6,    msaa: 4, shadow: 4096, bloom: 1, ao: 1, reflect: 1,    grass: 60000, blur: 1, lens: 1, parts: 1.8, spot: 1, leaf: 1, crowd: 1, fence: true , cache: 0, dryRefl: 1, mirror: 1, fill: 16 },
];

// phones and tablets: the same five steps, sized for what those chips can draw 60 times a second without getting hot
export function touchLevels() { const T = [{ px: 0.6e6, fill: 0.8 }, { px: 1.0e6, crowd: 0.35, leaf: 0.5, grass: 3000 }, { px: 1.5e6, crowd: 0.45, leaf: 0.6, grass: 7000, reflect: 0.3, fill: 2.2, mirror: 5 }, { px: 2.2e6, msaa: 2, crowd: 0.7, leaf: 0.8, grass: 14000, ao: 0, blur: 0, reflect: 0.4, cache: 1, dryRefl: 0, fill: 4, mirror: 3, hint: 'Sharper picture, more grass and crowd' }, { px: 3.4e6, msaa: 4, shadow: 2048, grass: 26000, reflect: 0.5, fill: 8, mirror: 2 }]; T.forEach((t, i) => Object.assign(LEVELS[i], t, { q4: i < 4 })); }

const vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const mat = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

export class Post {
  constructor(renderer, scene, camera) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    this.quad = new FullScreenQuad();
    this.pre = mat(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px,sc;uniform float thr;
      vec3 s(vec2 o){vec3 c=min(texture2D(t,min(vUv+o*px,1.-px)*sc).rgb,vec3(24.));float l=max(c.r,max(c.g,c.b));return c*smoothstep(thr,thr*1.6+.2,l)/(1.+l*.12);}
      void main(){gl_FragColor=vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.25,1.);}`, { t: { value: null }, px: { value: new THREE.Vector2() }, thr: { value: 1 }, sc: { value: new THREE.Vector2(1, 1) } });
    this.down = mat(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;
      void main(){vec3 c=texture2D(t,vUv).rgb*4.;c+=texture2D(t,vUv-px).rgb+texture2D(t,vUv+px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`,
      { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.up = mat(`varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float k;
      void main(){vec3 c=texture2D(t,vUv+vec2(-px.x*2.,0)).rgb+texture2D(t,vUv+vec2(px.x*2.,0)).rgb+texture2D(t,vUv+vec2(0,px.y*2.)).rgb+texture2D(t,vUv+vec2(0,-px.y*2.)).rgb;
      c+=2.*(texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb);gl_FragColor=vec4(c/12.*k,1.);}`,
      { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.8 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.aoMat = mat(`varying vec2 vUv;uniform sampler2D tD;uniform vec2 tanH,sc;uniform float near,far;
      vec3 P(vec2 u){float d=texture2D(tD,u*sc).x;float z=(near*far)/((far-near)*d-far);return vec3((u*2.-1.)*tanH*-z,z);}
      void main(){vec3 p=P(vUv);vec3 n=normalize(cross(dFdx(p),dFdy(p)));
        float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.283;float o=0.;float R=2.6;vec2 s=R/(-p.z*tanH*2.);
        for(int i=0;i<12;i++){float f=(float(i)+.5)/12.;float t=a+float(i)*2.4;vec3 v=P(vUv+vec2(cos(t),sin(t))*s*f)-p;float l=dot(v,v);
          o+=max(0.,dot(v,n)/sqrt(l+.0001)-.12)*smoothstep(R*R*1.6,0.,l);}
        gl_FragColor=vec4(vec3(clamp(1.-o/12.*2.1*(1.-smoothstep(70.,170.,-p.z))*smoothstep(.5,2.2,-p.z),0.,1.)),1.);}`,
      { sc: { value: new THREE.Vector2(1, 1) }, tD: { value: null }, tanH: { value: new THREE.Vector2() }, near: { value: 1 }, far: { value: 1 } });
    this.u = {
      sc: { value: new THREE.Vector2(1, 1) }, hp: { value: new THREE.Vector2() }, tR: { value: null }, lens: { value: 0 }, tS: { value: null }, tB: { value: null }, tA: { value: null }, res: { value: new THREE.Vector2() }, time: { value: 0 }, bloomK: { value: 0.5 },
      expo: { value: 1 }, vel: { value: new THREE.Vector2() }, focus: { value: new THREE.Vector2(0.5, 0.5) }, sat: { value: 1.18 }, warm: { value: 0 },
      shock: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 0, 0)) }, hurt: { value: 0 }, zoom: { value: 0 }, tilt: { value: 0.5 },
    };
    this.final = mat(`varying vec2 vUv;uniform sampler2D tS,tB,tA,tR;uniform vec2 res,vel,focus,sc,hp;uniform float lens;uniform float time,bloomK,expo,sat,warm,hurt,tilt,zoom;uniform vec4 shock[3];
      #define S(u) texture2D(tS,clamp(u,hp,1.-hp)*sc)
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec3 rrt(vec3 v){vec3 a=v*(v+.0245786)-.000090537;vec3 b=v*(.983729*v+.4329510)+.238081;return a/b;}
      vec3 aces(vec3 c){const mat3 A=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
        return clamp(B*rrt(A*(c*expo/.6)),0.,1.);}
      void main(){
        vec2 uv=vUv;vec2 asp=vec2(res.x/res.y,1.);float glint=0.;
        for(int i=0;i<3;i++){if(shock[i].w>0.){vec2 d=(uv-shock[i].xy)*asp;float l=length(d);float w=smoothstep(.07,0.,abs(l-shock[i].z))*shock[i].w;uv-=normalize(d+1e-5)/asp*w*.035;glint+=w*.035;}}
        #if LENS
        float wet=0.;vec2 wn=vec2(0.);float haze=0.;if(lens>.004){vec4 d=texture2D(tR,vUv);wet=smoothstep(.25,.75,d.a);wn=(d.rg*2.-1.)*wet;
          uv=mix(uv,clamp(vUv-wn*vec2(.17,.26)*(1.2-d.b*.5),0.,1.),wet);haze=lens*(1.-wet);} /* each drop is a tiny wide-angle lens, showing the scene upside down */
        #endif
        vec2 c=uv-.5;float edge=smoothstep(.3,1.05,length((uv-focus)*max(asp,vec2(1.)))*1.25);
        vec3 col;
        #if BLUR
        vec2 v=(vel+c*zoom*2.)*edge;float ty=smoothstep(.27,.6,abs(uv.y-focus.y))*tilt;vec3 acc=vec3(0.);float ws=0.;float j=h(gl_FragCoord.xy+fract(time));
        for(int i=0;i<12;i++){float f=(float(i)+j)/12.;float a=f*17.;vec2 o=v*(f-.5)+vec2(cos(a),sin(a))*sqrt(f)*ty*.0085/asp;vec3 s=min(S(uv+o).rgb,vec3(12.));acc+=s;ws+=1.;}
        col=acc/ws;
        #else
        col=S(uv).rgb;
        #if SHARP
        vec2 zv=c*zoom*2.*edge;if(dot(zv,zv)>2e-6){float j=h(gl_FragCoord.xy+fract(time));vec3 q=col;for(int i=0;i<5;i++)q+=min(S(uv+zv*((float(i)+j)/5.-.5)).rgb,vec3(12.));col=q/6.;}
        else{vec3 a=S(uv+vec2(hp.x*1.6,0.)).rgb,b=S(uv-vec2(hp.x*1.6,0.)).rgb,c1=S(uv+vec2(0.,hp.y*1.6)).rgb,d=S(uv-vec2(0.,hp.y*1.6)).rgb;vec3 lo=min(col,min(min(a,b),min(c1,d))),hi=max(col,max(max(a,b),max(c1,d)));col=clamp(col+(col*4.-a-b-c1-d)*.24,lo,hi);}
        #endif
        #endif
        #if LENS
        vec2 ca=c*dot(c,c)*.0011;if(wet<.01){col.r=mix(col.r,S(uv+ca).r,.8);col.b=mix(col.b,S(uv-ca).b,.8);}
        if(lens>.004){if(haze>.01){vec2 z=vec2(.0055,.0055*asp.x);vec3 m=(S(uv+z).rgb+S(uv-z).rgb+S(uv+vec2(z.x,-z.y)).rgb+S(uv+vec2(-z.x,z.y)).rgb)*.25;col=mix(col,min(m,vec3(6.))*1.02,haze*.38*(.35+.65*smoothstep(.1,.75,length(c))));} /* a film of water softens the glass */
          float rim=smoothstep(.55,1.,length(wn));col*=1.-wet*(rim*.42*(.55-wn.y*.6));col+=wet*(smoothstep(.45,.9,dot(wn,vec2(-.35,.9)))*.16+smoothstep(.93,1.,dot(normalize(wn+1e-4),vec2(-.5,.86)))*smoothstep(.35,.6,length(wn))*smoothstep(.85,.6,length(wn))*.5);}
        #endif
        #if AO
        vec2 q=1.5/res;col*=(texture2D(tA,uv+q).r+texture2D(tA,uv-q).r+texture2D(tA,uv+vec2(q.x,-q.y)).r+texture2D(tA,uv+vec2(-q.x,q.y)).r)*.25;
        #endif
        #if BLOOM
        col+=texture2D(tB,uv).rgb*bloomK;
        #endif
        col+=glint*vec3(.8,.9,1.);
        col=aces(col);
        float l=dot(col,vec3(.2126,.7152,.0722));col=mix(vec3(l),col,sat);
        col*=mix(vec3(1.),mix(vec3(.93,.98,1.08),vec3(1.09,1.,.9),smoothstep(.1,.8,l)),.55+warm*.6);
        col=mix(col,col*col*(3.-2.*col),.22);
        float vg=smoothstep(.45,1.25,length(c*vec2(1.15,1.))*1.55);col*=1.-vg*.55;col=mix(col,vec3(.75,.02,.03),vg*hurt*.6);
        col=pow(max(col,0.),vec3(1./2.2));
        col+=(h(gl_FragCoord.xy+fract(time)*91.)-.5)*.022;
        gl_FragColor=vec4(col,1.);}`, this.u, { defines: { LENS: 1, BLUR: 1, AO: 1, BLOOM: 1, SHARP: 0 } }); this.lens = new Lens(); this.scale = 1;
    this.reflCam = new THREE.PerspectiveCamera();
    this.reflM = { value: new THREE.Matrix4() }; this.reflTex = { value: null }; this.reflOn = { value: 0 };
    this.shocks = [];
  }
  // how much of the picture is really drawn. Costs nothing to change, so it can follow the frame rate without a hitch
  setScale(k) {
    this.scale = k; const w = this.w = Math.max(2, Math.round(this.W * k)), h = this.h = Math.max(2, Math.round(this.H * k)); this.rt.viewport.set(0, 0, w, h); this.rt.scissor.set(0, 0, w, h); this.rt.scissorTest = k < 1;
    this.u.sc.value.set(w / this.W, h / this.H); this.pre.uniforms.sc.value.copy(this.u.sc.value); this.aoMat.uniforms.sc.value.copy(this.u.sc.value); this.u.hp.value.set(0.5 / w, 0.5 / h);
  }
  setSize(w, h, L) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (this.L === L && this.W === w && this.H === h) return;
    this.L = L; this.W = this.w = w; this.H = this.h = h; this.lens.asp.value = w / h; if (L.lens) this.lens.size(h);
    this.dispose();
    const HF = { type: THREE.HalfFloatType };
    this.rt = new THREE.WebGLRenderTarget(w, h, { ...HF, samples: L.msaa });
    if (L.ao) { this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.ao = new THREE.WebGLRenderTarget(w >> 1, h >> 1); }
    this.mips = [];
    if (L.bloom) for (let i = L.q4 ? 2 : 1; i <= 6; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { ...HF, depthBuffer: false }));
    if (L.reflect) { this.refl = new THREE.WebGLRenderTarget(Math.max(2, w * L.reflect | 0), Math.max(2, h * L.reflect | 0), HF); this.reflTex.value = this.refl.texture; }
    this.reflOn.value = 0;
    Object.assign(this.final.defines, { LENS: L.lens, BLUR: L.blur, AO: L.ao, BLOOM: L.bloom, SHARP: L.blur ? 0 : 1 }); this.final.needsUpdate = true;
    this.u.res.value.set(w, h); this.setScale(this.scale);
  }
  dispose() {
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.ao?.dispose(); this.refl?.dispose(); this.mips?.forEach(m => m.dispose());
    this.ao = this.refl = null; this.reflTex.value = null;
  }
  shock(x, z, s = 1, y = 0) { this.shocks.push({ p: new THREE.Vector3(x, y + 1, z), t: 0, s }); if (this.shocks.length > 3) this.shocks.shift(); }
  pass(m, target) { this.quad.material = m; this.r.setRenderTarget(target); this.quad.render(this.r); }

  reflection(hide) {
    const c = this.camera, v = this.reflCam, r = this.r, s = this.scene;
    const target = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion).add(c.position); const H = this.level || 0; target.y = 2 * H - target.y; // the mirror lies at the height of the road you are on, not at sea level
    v.position.set(c.position.x, 2 * H - c.position.y, c.position.z);
    v.up.set(0, 1, 0).applyQuaternion(c.quaternion); v.up.y *= -1;
    v.lookAt(target); v.projectionMatrix.copy(c.projectionMatrix); v.updateMatrixWorld();
    v.matrixWorldInverse.copy(v.matrixWorld).invert();
    { const P = this.pl ||= new THREE.Plane(), C = this.cp ||= new THREE.Vector4(), q = this.cq ||= new THREE.Vector4(), e = v.projectionMatrix.elements; P.normal.set(0, 1, 0); P.constant = -H - 0.02; P.applyMatrix4(v.matrixWorldInverse); C.set(P.normal.x, P.normal.y, P.normal.z, P.constant); q.set((Math.sign(C.x) + e[8]) / e[0], (Math.sign(C.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); C.multiplyScalar(2 / C.dot(q)); e[2] = C.x; e[6] = C.y; e[10] = C.z + 1 - 0.003; e[14] = C.w; } // nothing below that height may show
    this.reflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false);
    const bg = s.background, auto = r.shadowMap.autoUpdate, a = r.getClearAlpha();
    s.background = null; r.shadowMap.autoUpdate = false; r.setClearAlpha(0);
    r.setRenderTarget(this.refl); r.clear(); r.render(s, v);
    s.background = bg; r.shadowMap.autoUpdate = auto; r.setClearAlpha(a); hide.forEach((o, i) => o.visible = vis[i]);
  }
  // the view behind, for the mirrors: drawn small, without the car it belongs to
  mirror(cam, hide) {
    const r = this.r, s = this.scene, auto = r.shadowMap.autoUpdate, on = this.reflOn.value, vis = hide.map(o => o.visible); this.rear ||= new THREE.WebGLRenderTarget(960, 160, { type: THREE.HalfFloatType, samples: 2 });
    hide.forEach(o => o.visible = false); r.shadowMap.autoUpdate = false; this.reflOn.value = 0; r.setRenderTarget(this.rear); r.clear(); r.render(s, cam); this.reflOn.value = on; r.shadowMap.autoUpdate = auto; hide.forEach((o, i) => o.visible = vis[i]); return this.rear.texture;
  }
  render(dt, hide, needReflection) {
    const r = this.r, L = this.L, cam = this.camera;
    cam.updateMatrixWorld();
    if (L.reflect && needReflection) { this.reflection(hide); this.reflOn.value = 1; } else this.reflOn.value = 0;
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, cam);
    const tanY = Math.tan(cam.fov * Math.PI / 360);
    if (L.ao) {
      const u = this.aoMat.uniforms; u.tD.value = this.rt.depthTexture; u.tanH.value.set(tanY * cam.aspect, tanY); u.near.value = cam.near; u.far.value = cam.far;
      this.pass(this.aoMat, this.ao); this.u.tA.value = this.ao.texture;
    }
    if (L.bloom) {
      const m = this.mips; this.pre.uniforms.t.value = this.rt.texture; { const k = L.q4 ? 1 : 0.5; this.pre.uniforms.px.value.set(k / this.w, k / this.h); } this.pass(this.pre, m[0]);
      for (let i = 1; i < m.length; i++) { this.down.uniforms.t.value = m[i - 1].texture; this.down.uniforms.px.value.set(0.5 / m[i].width, 0.5 / m[i].height); this.pass(this.down, m[i]); }
      const ac = r.autoClear; r.autoClear = false;
      for (let i = m.length - 1; i > 0; i--) { this.up.uniforms.t.value = m[i].texture; this.up.uniforms.px.value.set(0.5 / m[i].width, 0.5 / m[i].height); this.pass(this.up, m[i - 1]); }
      r.autoClear = ac; this.u.tB.value = m[0].texture;
    }
    this.shocks = this.shocks.filter(s => (s.t += dt) < 0.75);
    for (let i = 0; i < 3; i++) {
      const s = this.shocks[i], v = this.u.shock.value[i];
      if (!s) { v.w = 0; continue; }
      const far = s.p.distanceTo(cam.position), p = s.p.clone().project(cam); const k = s.t / 0.75; if (p.z > 1 || far > 170) { v.w = 0; continue; }
      v.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, (1 - (1 - k) ** 2) * 16 / (Math.max(far, 9) * tanY), (1 - k) * s.s * Math.min(1, far / 30));
    }
    if (L.lens && this.lens.live) { this.u.tR.value = this.lens.draw(r); this.u.lens.value = Math.max(0.005, this.lens.amt); } else this.u.lens.value = 0;
    this.u.tS.value = this.rt.texture;
    this.pass(this.final, null);
  }
}
