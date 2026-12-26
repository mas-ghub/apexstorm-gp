// Particles, explosions, weather and the TV helicopter.
import * as THREE from 'three';
import { ENV, ARCH, NOISE, NZ } from './kit.js';
import * as P from './props.js';
import { clamp, lerp, radialTex, TAU } from './util.js';

class Pool {
  constructor(n, tex, additive, own) {
    this.own = own;
    this.n = n; this.i = 0; this.k = new Float32Array(n * 2);
    this.p = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.s = new Float32Array(n);
    this.live = 0; this.q = new Float32Array(n * 11); // vx vy vz life max s0 s1 alpha gravity drag floor
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('kr', new THREE.BufferAttribute(this.k, 2).setUsage(THREE.DynamicDrawUsage));
    this.scale = { value: 500 }; this.light = { value: new THREE.Color(1, 1, 1) };
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: this.scale, light: this.light, uVox: ENV.uVox }, defines: {},
      vertexShader: `attribute float size;attribute vec4 col;attribute vec2 kr;uniform float scale;varying vec4 vC;varying vec2 vK;varying float vNear;
        void main(){vC=col;vK=kr;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(size*scale/-mv.z,420.);vNear=smoothstep(1.,5.,-mv.z);}`,
      fragmentShader: `uniform sampler2D map;uniform vec3 light;varying vec4 vC;varying vec2 vK;varying float vNear;uniform float uVox;
        void main(){float ca=cos(vK.y),sa=sin(vK.y);vec2 p=mat2(ca,-sa,sa,ca)*(gl_PointCoord-.5)+.5;vec4 t=texture2D(map,p);
        gl_FragColor=vec4(vC.rgb*t.rgb*light,vC.a*t.a);
        gl_FragColor.a*=vNear;
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 1) {
    const i = this.live < this.n ? this.live++ : Math.random() * this.n | 0, y0 = this.own.y0, q = this.q, o = i * 11, p = this.p, c = this.c;
    q[o] = vx; q[o + 1] = vy; q[o + 2] = vz; q[o + 3] = q[o + 4] = life; q[o + 5] = s0; q[o + 6] = s1; q[o + 7] = a; q[o + 8] = grav; q[o + 9] = drag; q[o + 10] = y0 + 0.1;
    p[i * 3] = x; p[i * 3 + 1] = y + y0; p[i * 3 + 2] = z; c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; this.k[i * 2] = 0; this.k[i * 2 + 1] = Math.random() * TAU;
  }
  clear() { this.live = 0; this.mesh.visible = false; }
  update(dt) {
    const q = this.q, p = this.p, c = this.c, kk = this.k, s = this.s; let n = this.live;
    for (let i = 0; i < n; i++) {
      let o = i * 11; q[o + 3] -= dt;
      while (q[o + 3] <= 0 && n > i) { n--; if (n === i) break; q.copyWithin(o, n * 11, n * 11 + 11); p.copyWithin(i * 3, n * 3, n * 3 + 3); c.copyWithin(i * 4, n * 4, n * 4 + 4); kk.copyWithin(i * 2, n * 2, n * 2 + 2); q[o + 3] -= dt; }
      if (n === i) break; const k = 1 - q[o + 3] / q[o + 4], f = Math.exp(-q[o + 9] * dt);
      q[o] *= f; q[o + 2] *= f; q[o + 1] = q[o + 1] * f - q[o + 8] * dt; p[i * 3] += q[o] * dt; p[i * 3 + 1] = Math.max(q[o + 10], p[i * 3 + 1] + q[o + 1] * dt); p[i * 3 + 2] += q[o + 2] * dt;
      s[i] = q[o + 5] + (q[o + 6] - q[o + 5]) * k; kk[i * 2] = k; kk[i * 2 + 1] += dt * (i & 1 ? 0.7 : -0.7); c[i * 4 + 3] = q[o + 7] * Math.min(1, (1 - k) * 2.2);
    }
    this.live = n; this.mesh.visible = n > 0; this.geo.setDrawRange(0, n); if (!n) return;
    for (const [a, z] of [['position', 3], ['col', 4], ['size', 1], ['kr', 2]]) { const t = this.geo.attributes[a]; t.clearUpdateRanges(); t.addUpdateRange(0, n * z); t.needsUpdate = true; }
  }
}

const R = (a = 1) => (Math.random() - 0.5) * 2 * a;

// ---------------------------------------------------------------- smoke
// Each puff is an eight-sided card facing the camera, cut out of round, tiling billows. It is lit from the sun's side, fades where
// it meets the ground, and breaks up into wisps as it ages instead of simply turning transparent. Flames are made the same way.
let smokeTex;
const makeSmokeTex = () => { // red: round billows, green: fine wisps, blue and alpha: which way each billow faces, for the light
  const N = 256, d = new Uint8Array(N * N * 4), B = new Float32Array(N * N), F = new Float32Array(N * N);
  const cells = (o, amp, out) => { const px = Float32Array.from({ length: o * o * 2 }, () => Math.random()), w = N / o; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / w, v = y / w, i = u | 0, j = v | 0; let m = 9; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const q = (((j + b + o) % o) * o + (i + a + o) % o) * 2, e = i + a + px[q] - u, f = j + b + px[q + 1] - v, l = e * e + f * f; if (l < m) m = l; } out[y * N + x] += amp * Math.max(0, 1 - m * 1.15); } };
  cells(3, 0.44, B); cells(6, 0.3, B); cells(12, 0.17, B); cells(25, 0.09, B); cells(9, 0.4, F); cells(19, 0.33, F); cells(40, 0.27, F);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const e = y * N + x, k = e * 4, r = 2, gx = B[y * N + (x + r) % N] - B[y * N + (x - r + N) % N], gy = B[((y + r) % N) * N + x] - B[((y - r + N) % N) * N + x]; d[k] = 255 * clamp(B[e] * 1.12 - 0.08, 0, 1); d[k + 1] = 255 * clamp(F[e], 0, 1); d[k + 2] = clamp(128 - gx * 760, 0, 255); d[k + 3] = clamp(128 - gy * 760, 0, 255); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
};
class Smoke {
  constructor(n, own, fire) {
    this.own = own; this.n = n; this.fire = fire; this.live = 0; this.q = new Float32Array(n * 12); // vx vy vz life max s0 s1 alpha gravity drag floor swirl
    this.p = new Float32Array(n * 4); this.c = new Float32Array(n * 4); this.k = new Float32Array(n * 4); this.keep = 1; this.budget = 4; this.eye = null; this.lens = 1;
    const g = new THREE.InstancedBufferGeometry(), R8 = 1 / Math.cos(Math.PI / 8); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * Math.PI / 4; return [Math.cos(a) * R8, Math.sin(a) * R8, 0]; }).flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
    for (const [name, a] of [['at', this.p], ['col', this.c], ['kr', this.k]]) g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    this.light = { value: new THREE.Color(1, 1, 1) }; this.sunV = { value: new THREE.Vector3(0.5, 0.7, 0) }; this.warm = { value: new THREE.Color(1, 0.95, 0.86) }; this.mul = { value: 1 };
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: smokeTex ||= makeSmokeTex() }, light: this.light, sunV: this.sunV, warm: this.warm, mul: this.mul }, defines: fire ? { FIRE: 1 } : {},
      vertexShader: `attribute vec4 at,col,kr;uniform float mul;varying vec4 vC;varying vec4 vK;varying vec2 vP;varying float vNear,vGr;
        void main(){vC=col;vK=kr;vP=position.xy;float h=at.w*.5*mul;vec4 mv=viewMatrix*vec4(at.xyz,1.);vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);vec3 rt=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        vec3 wp=at.xyz+(rt*position.x+up*position.y)*h;vGr=(wp.y-kr.w)/max(h*.8,.12);mv.xy+=position.xy*h;vNear=smoothstep(.8,4.5+h,-mv.z);gl_Position=vNear*col.a<.004?vec4(2.,2.,2.,1.):projectionMatrix*mv;}`,
      fragmentShader: `uniform sampler2D map;uniform vec3 light,sunV,warm;varying vec4 vC;varying vec4 vK;varying vec2 vP;varying float vNear,vGr;
        void main(){float ca=cos(vK.y),sa=sin(vK.y);mat2 M=mat2(ca,-sa,sa,ca);vec2 p=M*vP;
        #ifndef FIRE
        if(vC.a>1.01){if(abs(p.x)>.62||abs(p.y)>.36)discard;gl_FragColor=vec4(vC.rgb*light*(.75+.25*p.x),1.);
          #include <colorspace_fragment>
          return;} /* paper confetti */
        #endif
        float r=dot(vP,vP);if(r>.995)discard;float age=vK.x;vec2 o=vec2(vK.z,fract(vK.z*7.31));
        #ifdef FIRE
        vec2 uv=p*.15+o+vec2(0.,-age*.12);vec4 T=texture2D(map,uv);float fine=texture2D(map,uv*1.9+T.r*.1+vec2(0.,-age*.2)).g;
        float e=1.-sqrt(r);float h=(e*(.62+T.r*1.35)+(fine-.5)*.5*e*(2.-e)-age*.62)*1.3;if(h<=.015)discard;
        vec3 f=mix(vec3(.5,.02,0.),vec3(1.5,.26,.02),smoothstep(.05,.45,h));f=mix(f,vec3(2.6,1.25,.32),smoothstep(.5,1.15,h));
        gl_FragColor=vec4(f*vC.rgb,smoothstep(0.,.45,h)*vC.a*.46*vNear);
        #else
        vec2 uv=p*.15+o;vec4 T=texture2D(map,uv+vec2(0.,-age*.05));float fine=texture2D(map,uv*1.9+T.r*.1+vec2(age*.07,0.)).g;
        float e=1.-sqrt(r);float body=e*(.62+T.r*1.45)+(fine-.5)*.42*e*(2.-e);float cut=.10+age*age*.55;float d=smoothstep(cut,cut+.56+age*.2,body);if(d<.004)discard;
        vec2 L=normalize(sunV.xy+1e-4);float lit=clamp(.5+dot(T.ba-.5,M*L)*1.5+dot(vP,L)*.36,0.,1.);
        float back=clamp(-sunV.z,0.,1.)*(1.-d)*.6;vec3 shade=vC.rgb*light*vec3(.50,.55,.64);vec3 sun=vC.rgb*light*warm*1.16;vec3 col=mix(shade,sun,lit)+warm*light*back*vC.rgb;
        gl_FragColor=vec4(col*(.86+.2*fine),d*vC.a*vNear*smoothstep(0.,.9,vGr*(.45+fine*1.1)));
        #endif
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 1) {
    const cap = this.fire ? 1e6 : 450 + 850 * this.own.dens, full = this.live / Math.min(cap, this.n); if (a <= 1.01 && full > 0.55 && Math.random() < (full - 0.55) / 0.45) return; // thick smoke thins out rather than slowing the game down
    const i = this.live < this.n ? this.live++ : Math.random() * this.n | 0, y0 = this.own.y0, q = this.q, o = i * 12, e = i * 4;
    q[o] = vx; q[o + 1] = vy; q[o + 2] = vz; q[o + 3] = q[o + 4] = life; q[o + 5] = s0; q[o + 6] = s1; q[o + 7] = a; q[o + 8] = grav; q[o + 9] = drag; q[o + 10] = y0 + 0.06; q[o + 11] = Math.random() * TAU;
    this.p[e] = x; this.p[e + 1] = y + y0; this.p[e + 2] = z; this.p[e + 3] = s0; this.c[e] = r; this.c[e + 1] = g; this.c[e + 2] = b; this.c[e + 3] = 0; this.k[e] = 0; this.k[e + 1] = Math.random() * TAU; this.k[e + 2] = Math.random(); this.k[e + 3] = y0 + 0.02;
  }
  clear() { this.live = 0; this.mesh.visible = false; }
  update(dt) {
    const q = this.q, p = this.p, c = this.c, kk = this.k, E = this.eye, lens = this.lens, keep = this.keep, more = 1 / Math.max(0.2, keep); let n = this.live, fill = 0; const T = this.t = (this.t || 0) + dt;
    for (let i = 0; i < n; i++) {
      const o = i * 12, e = i * 4; q[o + 3] -= dt;
      while (q[o + 3] <= 0 && n > i) { n--; if (n === i) break; q.copyWithin(o, n * 12, n * 12 + 12); p.copyWithin(e, n * 4, n * 4 + 4); c.copyWithin(e, n * 4, n * 4 + 4); kk.copyWithin(e, n * 4, n * 4 + 4); q[o + 3] -= dt; }
      if (n === i) break; const k = 1 - q[o + 3] / q[o + 4], f = Math.exp(-q[o + 9] * dt), sw = q[o + 11], grow = 1 - (1 - k) * (1 - k), size = q[o + 5] + (q[o + 6] - q[o + 5]) * grow, tw = Math.min(1, size * 0.5) * dt;
      q[o] = q[o] * f + (Math.sin(p[e + 2] * 0.45 + T * 1.7 + sw) + 0.35) * 1.5 * tw; q[o + 2] = q[o + 2] * f + Math.cos(p[e] * 0.45 + T * 1.3 + sw * 1.7) * 1.5 * tw; q[o + 1] = q[o + 1] * f - q[o + 8] * dt; // slow eddies and a light breeze
      p[e] += q[o] * dt; p[e + 1] = Math.max(q[o + 10] + (q[o + 7] > 1.01 ? 0 : size * 0.27), p[e + 1] + q[o + 1] * dt); p[e + 2] += q[o + 2] * dt; p[e + 3] = size;
      kk[e] = k; kk[e + 1] += dt * Math.sin(sw) * (q[o + 7] > 1.01 ? 7 : 0.75) / (0.5 + size * 0.2); c[e + 3] = q[o + 7] > 1.01 ? 2 : q[o + 7] * Math.min(1, k * 9 + 0.25) * Math.min(1, (1 - k) * 2.6);
      if (E && q[o + 7] <= 1.01) { // how much of the screen this puff paints. Too much in total and some give way, the rest thicken
        const dx = p[e] - E.x, dy = p[e + 1] - E.y, dz = p[e + 2] - E.z, w = size * lens / Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz)), big = Math.min(1.4, w * w); if ((dx * this.fx + dz * this.fz) > -size) fill += big;
        if (keep < 1 && big > 0.02) { const v = clamp((keep - kk[e + 2]) * 7 + 0.5, 0, 1); c[e + 3] = v <= 0 ? 0 : (1 - Math.pow(1 - Math.min(0.97, c[e + 3]), more)) * v; } }
    }
    if (dt > 0) this.keep += (clamp(this.budget / Math.max(fill, 0.01), 0.2, 1) - keep) * Math.min(1, dt * (fill > this.budget ? 9 : 2)); this.fill = fill;
    this.live = n; this.mesh.visible = n > 0; this.geo.instanceCount = n; if (!n) return;
    for (const a of ['at', 'col', 'kr']) { const t = this.geo.attributes[a]; t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; }
  }
}

// ---------------------------------------------------------------- sparks
// Burning metal: every spark is drawn as the streak it leaves during one camera exposure, relative to the moving camera, so it
// stretches exactly as it does on television. Sparks cool from white through orange to red, fall, bounce off the road and split.
class Sparks {
  constructor(n, own) {
    this.own = own; this.n = n; this.live = 0; this.q = new Float32Array(n * 10); // x y z vx vy vz life max width floor
    this.a = new Float32Array(n * 4); this.b = new Float32Array(n * 4); this.cam = new THREE.Vector3(); this.camV = new THREE.Vector3(); this.first = true;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('head', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('tail', new THREE.InstancedBufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage)); this.res = { value: new THREE.Vector2(1200, 800) };
    const m = new THREE.ShaderMaterial({
      uniforms: { res: this.res, uVox: ENV.uVox },
      vertexShader: `attribute vec4 head,tail;uniform vec2 res;varying vec2 vP;varying float vH,vF;
        void main(){vP=position.xy;vH=head.w;vec4 A=projectionMatrix*viewMatrix*vec4(head.xyz,1.),B=projectionMatrix*viewMatrix*vec4(tail.xyz,1.);
        if(A.w<.3||B.w<.3){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec2 a=A.xy/A.w*res*.5,b=B.xy/B.w*res*.5,d=a-b;float l=length(d);d=l>.01?d/l:vec2(0.,1.);float w=tail.w*res.y*.5*projectionMatrix[1][1]/A.w,px=clamp(w,.95,9.);vF=min(1.,w/.95+.35);
        vec4 C=mix(B,A,position.y);vec2 o=vec2(-d.y,d.x)*position.x*px+d*(position.y*2.-1.)*px;C.xy+=o/(res*.5)*C.w;gl_Position=C;}`,
      fragmentShader: `uniform float uVox;varying vec2 vP;varying float vH,vF;void main(){float x=abs(vP.x),y=clamp(vP.y,0.,1.);float core=exp(-x*x*5.5),t=pow(y,1.35);
        vec3 hot=mix(vec3(1.,.12,.015),vec3(1.,.42,.07),smoothstep(0.,.4,vH));hot=mix(hot,vec3(1.,.80,.42),smoothstep(.35,.75,vH));hot=mix(hot,vec3(1.,.95,.82),smoothstep(.75,1.,vH));
        float I=(1.8+vH*vH*17.)*t*vF;gl_FragColor=vec4(hot*I*(core+.55*exp(-x*x*22.)),core*t);
        #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.geo = g;
  }
  emit(x, y, z, vx, vy, vz, life, w = 0.016, floor = this.own.y0 + 0.08) { const i = this.live < this.n ? this.live++ : Math.random() * this.n | 0; this.q.set([x, y, z, vx, vy, vz, life, life, w, floor], i * 10); }
  clear() { this.live = 0; this.mesh.visible = false; this.first = true; }
  update(dt, cam) {
    if (dt > 0) { if (this.first || this.cam.distanceToSquared(cam) > 400) this.camV.set(0, 0, 0); else this.camV.lerp(V.copy(cam).sub(this.cam).divideScalar(dt), 0.35); this.cam.copy(cam); this.first = false; }
    const q = this.q, a = this.a, b = this.b, C = this.camV; let n = this.live; const ex = 0.021;
    for (let i = 0; i < n; i++) {
      const o = i * 10; q[o + 6] -= dt; while (q[o + 6] <= 0 && n > i) { n--; if (n === i) break; q.copyWithin(o, n * 10, n * 10 + 10); q[o + 6] -= dt; } if (n === i) break;
      const f = Math.exp(-0.95 * dt); q[o + 3] *= f; q[o + 5] *= f; q[o + 4] = q[o + 4] * f - 13.5 * dt; q[o] += q[o + 3] * dt; q[o + 1] += q[o + 4] * dt; q[o + 2] += q[o + 5] * dt;
      if (q[o + 1] < q[o + 9]) { q[o + 1] = q[o + 9]; const hard = -q[o + 4]; q[o + 4] = hard * (0.3 + Math.random() * 0.35); q[o + 3] = q[o + 3] * 0.8 + R(hard * 0.35); q[o + 5] = q[o + 5] * 0.8 + R(hard * 0.35); if (hard > 2.2 && Math.random() < 0.35 && this.live < this.n) { const w = q[o + 8] * 0.7, l = q[o + 6] * 0.6; if (l > 0.05 && n === this.live) { this.emit(q[o], q[o + 1], q[o + 2], q[o + 3] + R(3), hard * (0.3 + Math.random() * 0.5), q[o + 5] + R(3), l, w, q[o + 9]); this.q[(this.live - 1) * 10 + 7] = q[o + 7]; n = this.live; } } }
      const e = i * 4, h = q[o + 6] / q[o + 7], dx = q[o + 3] - C.x, dy = q[o + 4] - C.y, dz = q[o + 5] - C.z; a[e] = q[o]; a[e + 1] = q[o + 1]; a[e + 2] = q[o + 2]; a[e + 3] = h * (0.8 + Math.random() * 0.2); b[e] = q[o] - dx * ex; b[e + 1] = Math.max(q[o + 9] - 0.03, q[o + 1] - dy * ex); b[e + 2] = q[o + 2] - dz * ex; b[e + 3] = q[o + 8];
    }
    this.live = n; this.mesh.visible = n > 0; this.geo.instanceCount = n; if (!n) return; for (const k of ['head', 'tail']) { const t = this.geo.attributes[k]; t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; }
  }
}
const V = new THREE.Vector3();


export class FX {
  constructor(scene) {
    this.dens = 1; this.lens = 1; this.fx = 0; this.fz = 0; this.onShock = null; this.y0 = 0;
    this.smoke = new Smoke(2400, this); this.streaks = new Sparks(2400, this);
    this.fire = new Smoke(700, this, true);
    this.glow = new Pool(1500, radialTex([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]), true, this);
    scene.add(this.smoke.mesh, this.fire.mesh, this.glow.mesh, this.streaks.mesh); this.glow.mesh.renderOrder = 7; this.fire.mesh.renderOrder = 6;
    this.flash = new THREE.PointLight(0xff8a30, 0, 90, 1.6); scene.add(this.flash);
    this.rings = []; this.debris = []; this.scorch = [];
    this.scene = scene;
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 48); this.ringGeo.rotateX(-Math.PI / 2);
    const shard = p => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(q => new THREE.Vector2(...q))), { depth: 0.035, bevelEnabled: false }); g.rotateX(-Math.PI / 2); return g; }; this.shards = [[[-0.34, -0.2], [0.1, -0.26], [0.42, -0.05], [0.16, 0.12], [-0.12, 0.3]], [[-0.16, -0.5], [0.12, -0.36], [0.2, 0.34], [0.02, 0.52], [-0.1, 0.1]], [[-0.24, -0.14], [0.3, -0.2], [0.1, 0.26]]].map(shard);
    this.scorchTex = radialTex([[0, 'rgba(0,0,0,.85)'], [0.55, 'rgba(10,6,4,.55)'], [1, 'rgba(0,0,0,0)']]);
    this.scorchGeo = new THREE.PlaneGeometry(11, 11); this.scorchGeo.rotateX(-Math.PI / 2);
    this.shake = 0;
  }
  sparks(x, z, n, vx = 0, vz = 0) {
    n = n * this.dens * 2.4; const f = this.y0 + 0.08; // an impact throws a fan of them, mostly the way things were going
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 3 + Math.random() * Math.random() * 20, k = 0.35 + Math.random() * 0.5; this.streaks.emit(x + R(0.3), this.y0 + 0.25 + Math.random() * 0.5, z + R(0.3), vx * k + Math.cos(a) * s, 1 + Math.random() * 8, vz * k + Math.sin(a) * s, 0.3 + Math.random() * 0.75, 0.012 + Math.random() * 0.014, f); }
    if (n > 20) this.glow.emit(x, 0.6, z, vx * 0.6, 1, vz * 0.6, 0.12, 3.4, 1, 3.4, 1.9, 0.8, 0.8);
  }
  // titanium blocks under the floor hitting the road: a flat, fast fan that hangs behind the car. k is how hard it is grinding
  scrape(c, dt, k) {
    const s = Math.sin(c.h), z = Math.cos(c.h), y = c.group.position.y, D = this.dens; c.sparkN = (c.sparkN || 0) + dt * k * 560 * Math.min(1.3, 0.35 + D * 0.65);
    for (; c.sparkN > 1; c.sparkN--) { const lx = (Math.random() < 0.5 ? -1 : 1) * (0.1 + Math.random() * 0.34), lz = -0.9 - Math.random() * 1.2, t = Math.random() * dt, side = lx * 3 + R(3.4) * (0.4 + Math.random()), back = 0.4 + Math.random() * 0.48, up = 0.4 + Math.pow(Math.random(), 2.2) * (4.5 + k * 4); this.streaks.emit(c.x + lx * z + lz * s - c.vx * t, y + 0.06, c.z - lx * s + lz * z - c.vz * t, c.vx * back + z * side, up + (c.slope || 0) * c.speed * back, c.vz * back - s * side, 0.22 + Math.pow(Math.random(), 1.6) * 0.95, 0.010 + Math.random() * 0.015, y - 0.02 + lz * (c.slope || 0)); }
  }
  rub(c, dt) { // bodywork dragged along a barrier
    const w = c.rub, n = w.k * 190 * dt * this.dens + Math.random(), f = this.y0 + 0.08; for (let i = 1; i < n; i++) { const k = 0.35 + Math.random() * 0.5; this.streaks.emit(w.x, this.y0 + 0.35 + Math.random() * 0.45, w.z, c.vx * k - w.nx * Math.random() * 5 + R(2), Math.random() * 4.5, c.vz * k - w.nz * Math.random() * 5 + R(2), 0.2 + Math.random() * 0.5, 0.010 + Math.random() * 0.012, f); }
  }
  tyreSmoke(x, z, a = 0.35, vx = 0, vz = 0) { const w = 0.9 + Math.random() * 0.18; this.smoke.emit(x + R(0.15), 0.25, z + R(0.15), vx * (0.28 + Math.random() * 0.14) + R(1.1), 0.5 + Math.random() * 1.1, vz * (0.28 + Math.random() * 0.14) + R(1.1), 1.3 + Math.random() * 1.3, 0.55, 4.6 + Math.random() * 3.2, 0.93 * w, 0.95 * w, w, a, -0.35, 1.5); }
  dust(x, z, col, vx = 0, vz = 0) { const w = 0.75 + Math.random() * 0.35; this.smoke.emit(x + R(0.3), 0.25, z + R(0.3), vx * 0.35 + R(2), 1 + Math.random() * 2, vz * 0.35 + R(2), 1 + Math.random() * 1.1, 0.7, 4 + Math.random() * 3, col.r * w, col.g * w, col.b * w, 0.42, 0.5, 1.7); }
  spray(x, z, vx, vz, snow) {
    const c = snow ? 0.95 : 0.66;
    this.smoke.emit(x + R(0.5), 0.4, z + R(0.5), vx * 0.42 + R(2.2), 2 + Math.random() * 2.6, vz * 0.42 + R(2.2), 0.6 + Math.random() * 0.6, 0.7, 4 + Math.random() * 2.6, c, c + 0.04, c + 0.1, 0.27, 2.2, 1.7);
  }
  damageSmoke(x, z, fire, vx = 0, vz = 0) {
    { const w = 0.05 + Math.random() * 0.07; this.smoke.emit(x + R(0.25), 0.9, z + R(0.25), vx * 0.3 + R(0.8), 2.6 + Math.random() * 1.8, vz * 0.3 + R(0.8), 1.8 + Math.random() * 1.5, 0.7, 5 + Math.random() * 3.5, w, w, w * 1.08, 0.62, -0.7, 0.9); }
    if (fire) for (let i = 0; i < 2; i++) this.fire.emit(x + R(0.3), 0.75, z + R(0.3), vx * 0.86 + R(0.7), 2.4 + Math.random() * 1.6, vz * 0.86 + R(0.7), 0.2 + Math.random() * 0.22, 1.25, 0.5, 1, 1, 1, 0.8);
  }
  pickup(x, z) { for (let i = 0; i < 26; i++) this.glow.emit(x, 1.2, z, R(14), Math.random() * 8, R(14), 0.6, 1.2, 0.1, 0.15, 1, 0.8, 1, 10, 3); }
  confetti(x, z) {
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
      this.smoke.emit(x + R(14), 13 + R(3), z + R(10), R(5), Math.random() * 4, R(5), 3.5, 0.75, 0.55, c.r * 1.6, c.g * 1.6, c.b * 1.6, 1.6, 3.5, 1.2);
    }
  }
  explode(x, z, color) {
    const D = this.dens;
    for (let i = 0; i < 60 * D; i++) this.fire.emit(x + R(1.2), 1 + Math.random() * 1.5, z + R(1.2), R(15), 2 + Math.random() * 11, R(15), 0.45 + Math.random() * 0.75, 2.5 + Math.random() * 2, 5 + Math.random() * 5, 1, 1, 1, 0.8, -4, 3.4);
    for (let i = 0; i < 130 * D; i++) { const a = Math.random() * TAU, s = 6 + Math.random() * 30; this.streaks.emit(x, this.y0 + 1, z, Math.cos(a) * s, 5 + Math.random() * 20, Math.sin(a) * s, 0.7 + Math.random() * 1.4, 0.02 + Math.random() * 0.025, this.y0 + 0.08); }
    this.onShock?.(x, z, 1, this.y0);
    for (let i = 0; i < 40 * D; i++) this.smoke.emit(x + R(2), 1.5, z + R(2), R(9), 3 + Math.random() * 8, R(9), 2 + Math.random() * 2.8, 2.6, 10 + Math.random() * 6, 0.06 + Math.random() * 0.05, 0.06, 0.06, 0.7, -1.1, 1.5);
    this.sparks(x, z, 70);
    this.flash.position.set(x, this.y0 + 5, z); this.flash.intensity = 2600;
    this.shake = Math.max(this.shake, 1.4);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.position.set(x, this.y0 + 0.4, z); this.scene.add(ring); this.rings.push({ m: ring, t: 0 });
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.5 }), black = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.7 });
    for (let i = 0; i < 16; i++) this.throwPart(new THREE.Mesh(this.shards[Math.random() * 3 | 0], i % 3 ? paint : black), x, z, 14);
    const tyre = new THREE.TorusGeometry(0.48, 0.2, 8, 16);
    for (let i = 0; i < 2; i++) this.throwPart(new THREE.Mesh(tyre, black), x, z, 18);
    const s = new THREE.Mesh(this.scorchGeo, new THREE.MeshBasicMaterial({ map: this.scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 }));
    s.position.set(x, this.y0 + 0.16, z); this.scene.add(s); this.scorch.push(s);
    if (this.scorch.length > 8) this.drop(this.scorch.shift());
  }
  firework(x, z) {
    const c = new THREE.Color().setHSL(Math.random(), 1, 0.55), y = 9 + Math.random() * 6;
    for (let i = 0; i < 90 * this.dens; i++) { const a = Math.random() * TAU, u = R(), s = Math.sqrt(1 - u * u) * 19; this.glow.emit(x, y, z, Math.cos(a) * s, u * 15 + 3, Math.sin(a) * s, 1 + Math.random() * 0.7, 0.75, 0.2, c.r * 5 + 0.4, c.g * 5 + 0.4, c.b * 5 + 0.4, 1, 7, 1.7); }
  }
  tornado(x, z, dt, sand) {
    for (let i = 0; i < 150 * dt * this.dens; i++) {
      const h = Math.random(), a = Math.random() * TAU, r = 1.4 + h * h * 9, s = 15 + 9 * (1 - h);
      this.smoke.emit(x + Math.cos(a) * r, 0.4 + h * 15, z + Math.sin(a) * r, -Math.sin(a) * s - Math.cos(a) * 5, 5, Math.cos(a) * s - Math.sin(a) * 5, 0.55, 1.6 + h * 2, 3 + h * 3, sand.r, sand.g, sand.b, 0.34, 0, 0.4);
    }
    if (Math.random() < dt * 8) { const a = Math.random() * TAU; this.throwPart(new THREE.Mesh(this.shards[Math.random() * 3 | 0], this.junk ||= new THREE.MeshStandardMaterial({ color: 0x5a4632 })), x + Math.cos(a) * 4, z + Math.sin(a) * 4, 14); }
  }
  throwPart(m, x, z, v) {
    m.position.set(x, this.y0 + 1, z); m.scale.setScalar(0.6 + Math.random() * 0.8); m.castShadow = true;
    this.scene.add(m);
    this.debris.push({ m, g: this.y0 + 0.2, vx: R(v), vy: 6 + Math.random() * 14, vz: R(v), rx: R(12), rz: R(12), life: 5 });
    while (this.debris.length > 60) this.drop(this.debris.shift().m);
  }
  drop(m) { this.scene.remove(m); }
  clear() {
    for (const d of this.debris) this.drop(d.m);
    for (const s of this.scorch) this.drop(s);
    for (const r of this.rings) this.drop(r.m);
    this.debris = []; this.scorch = []; this.rings = [];
    for (const p of [this.smoke, this.glow, this.fire, this.streaks]) p.clear();
    this.flash.intensity = 0; this.shake = 0;
  }
  update(dt, cam) {
    for (const p of [this.smoke, this.fire]) { p.eye = cam; p.lens = this.lens * p.mul.value; p.fx = this.fx; p.fz = this.fz; } this.smoke.update(dt); this.glow.update(dt); this.fire.update(dt); this.streaks.update(dt, cam);
    this.flash.intensity *= Math.exp(-dt * 7);
    this.shake *= Math.exp(-dt * 4);
    this.rings = this.rings.filter(r => {
      r.t += dt; r.m.scale.setScalar(2 + r.t * 46); r.m.material.opacity = Math.max(0, 0.35 - r.t * 0.8);
      if (r.t > 0.45) { this.drop(r.m); r.m.material.dispose(); return false; }
      return true;
    });
    this.debris = this.debris.filter(d => {
      d.life -= dt; d.vy -= 30 * dt;
      const p = d.m.position; p.x += d.vx * dt; p.y += d.vy * dt; p.z += d.vz * dt;
      if (p.y < d.g) { p.y = d.g; d.vy = -d.vy * 0.4; d.vx *= 0.7; d.vz *= 0.7; d.rx *= 0.6; d.rz *= 0.6; if (Math.abs(d.vy) < 1.5) d.vy = 0; }
      if (p.y > d.g + 0.05) { d.m.rotation.x += d.rx * dt; d.m.rotation.z += d.rz * dt; }
      if (d.life <= 0) { this.drop(d.m); return false; }
      return true;
    });
  }
}

// ---------------------------------------------------------------- weather
const PRE = (sun, sunI, hemiS, hemiG, hemiI, sky, fog, dens, wet, rain, snow, grip, night, expo, elev) =>
  ({ sun, sunI, hemiS, hemiG, hemiI, sky, fog, dens, wet, rain, snow, grip, night, expo, elev });
export const WEATHER = {
  clear:    { label: 'Sunny', icon: '☀️', ...PRE(0xfff1d6, 2.7, 0xbfe0ff, 0x6b7a4a, 0.8, 0x7fbfff, 0xbcdcff, 0.0006, 0, 0, 0, 1, 0, 1.08, 0.8) },
  sunset:   { label: 'Golden hour', icon: '🌇', ...PRE(0xffb474, 2.5, 0xc8c4f0, 0x5a4a66, 1.0, 0xff9d6b, 0xffb48a, 0.0012, 0, 0, 0, 1, 0.25, 1.05, 0.42) },
  overcast: { label: 'Overcast', icon: '☁️', ...PRE(0xdfe6f0, 1.3, 0xd0dcec, 0x60665e, 1.5, 0x9fb0c4, 0xaab8c8, 0.0018, 0.1, 0, 0, 0.98, 0.1, 1.0, 1.0) },
  rain:     { label: 'Rain', icon: '🌧️', ...PRE(0xb6c6dd, 1.0, 0x9fb4d0, 0x40463f, 1.3, 0x647790, 0x71829a, 0.0028, 1, 0.65, 0, 0.8, 0.4, 1.05, 0.9) },
  storm:    { label: 'Thunderstorm', icon: '⛈️', ...PRE(0x8fa0c0, 0.65, 0x6b7ea6, 0x2a2e33, 1.05, 0x333f57, 0x3d4a62, 0.0035, 1, 1, 0, 0.74, 0.75, 1.15, 0.8) },
  fog:      { label: 'Fog', icon: '🌫️', ...PRE(0xe8ecf2, 1.2, 0xdfe6ee, 0x6a706a, 1.4, 0xc3ccd6, 0xc3ccd6, 0.0068, 0.35, 0, 0, 0.93, 0.35, 0.95, 0.7) },
  snow:     { label: 'Snow', icon: '❄️', ...PRE(0xeaf1ff, 1.5, 0xdbe8ff, 0x8a93a6, 1.2, 0xaebfd8, 0xbccadf, 0.0034, 0.25, 0, 1, 0.76, 0.2, 0.92, 0.8) },
  night:    { label: 'Night', icon: '🌙', ...PRE(0xa9c2ff, 1.5, 0x6c8ad0, 0x2c3448, 1.9, 0x0a1230, 0x0b1330, 0.0016, 0.12, 0, 0, 0.97, 1, 1.25, 0.85) },
};
const COLS = ['sun', 'hemiS', 'hemiG', 'sky', 'fog'], NUMS = ['sunI', 'hemiI', 'dens', 'wet', 'rain', 'snow', 'grip', 'night', 'expo', 'elev'];

const skyFrag = `varying vec3 vD;uniform vec3 zen,hor,sunC,sunD;uniform float cover,night,flash,time,uVox;
${NOISE}
float fb(vec2 p){return vn(p)*.5+vn(p*2.03+7.)*.27+vn(p*4.1+3.)*.15+vn(p*8.3)*.08;}
void main(){vec3 d=normalize(vD);float y=max(d.y,0.);vec3 c=mix(hor,zen,pow(y,.42));float s=max(dot(d,sunD),0.);
  c+=sunC*(pow(s,8.)*.12+pow(s,64.)*.25)*(1.-cover*.7);c+=sunC*smoothstep(.9993,.9997,s)*7.*(1.-cover)*(night>.6?.35:1.);
  if(night>.3&&y>.0){vec2 g=d.xz/(y+.25)*90.;float r=h2(floor(g));vec2 f=fract(g)-.5;c+=vec3(.8,.9,1.)*step(.985,r)*smoothstep(.22,.0,length(f))*(.6+.4*sin(time*3.+r*99.))*night*1.6;}
  if(y>.015){vec2 p=d.xz/(y+.12)*1.15+time*vec2(.006,.002);if(uVox>.5)p=floor(p*9.)/9.;float n=fb(p),k=smoothstep(.62-cover*.34,.86-cover*.3,n);float lit=clamp((n-fb(p+sunD.xz*.16))*3.4+.62,0.,1.2);vec3 cl=mix(mix(hor,zen,.35)*.72,mix(vec3(1.),sunC,.45)*(1.1-cover*.45),lit)*(1.-night*.86);c=mix(c,cl,k*smoothstep(.015,.16,y)*.94);}
  c+=flash*vec3(.7,.8,1.)*.7;gl_FragColor=vec4(c,1.);
#include <colorspace_fragment>
}`;
export class Weather {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1; c.far = 420;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.hemi = new THREE.HemisphereLight();
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, 0.001);
    scene.background = null; this.envs = {}; this.sunDir = new THREE.Vector3(0.5, 0.7, 0.4);
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: this.sunDir }, cover: { value: 0.3 }, night: { value: 0 }, flash: { value: 0 }, time: { value: 0 }, uVox: ENV.uVox, uNz: NZ }, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: skyFrag });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    this.cur = {};
    COLS.forEach(k => this.cur[k] = new THREE.Color());
    this.lightning = 0; this.nextBolt = 4;
    // rain streaks and snow flakes around the camera focus
    const N = this.N = 2600;
    this.seeds = new Float32Array(N * 3).map(() => Math.random());
    { // rain: every drop is the streak it leaves during one exposure, seen from the moving camera. The graphics chip does the falling
      const NR = 9000, sd = new Float32Array(NR * 4).map(() => Math.random()), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('sd', new THREE.InstancedBufferAttribute(sd, 4)); g.instanceCount = 0; this.rainMax = NR; this.rainN = 2400; this.camV = new THREE.Vector3(); this.camP = new THREE.Vector3();
      const U = this.rainU = { off: { value: new THREE.Vector3() }, box: { value: new THREE.Vector3(44, 18, 44) }, mid: { value: new THREE.Vector3() }, rel: { value: new THREE.Vector3() }, col: { value: new THREE.Color() }, res: { value: new THREE.Vector2(1200, 800) }, wide: { value: 0.007 }, al: { value: 0.4 }, near: { value: 1 } };
      this.rainMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `attribute vec4 sd;uniform vec3 off,box,mid,rel;uniform vec2 res;uniform float wide,near;varying vec2 vP;varying float vA;void main(){vP=position.xy;vec3 p=mod(sd.xyz*box+off*(.85+.3*sd.w)-mid+box*.5,box)-box*.5+mid;vec4 A=projectionMatrix*viewMatrix*vec4(p,1.),B=projectionMatrix*viewMatrix*vec4(p-rel*(.8+.4*sd.w),1.);
          if(A.w<.35||B.w<.35){gl_Position=vec4(2.,2.,2.,1.);return;}vec2 a=A.xy/A.w*res*.5,b=B.xy/B.w*res*.5,d=a-b;float l=length(d);d=l>.01?d/l:vec2(0.,1.);float w=wide*(.6+sd.w)*res.y*.5*projectionMatrix[1][1]/A.w,px=clamp(w,.6,5.);
          vA=min(1.,w/px)*mix(1.,smoothstep(1.,3.4,A.w),near)*min(1.,90./max(l,1.))*smoothstep(0.,.12,min(min(p.x-mid.x+box.x*.5,mid.x+box.x*.5-p.x),min(p.z-mid.z+box.z*.5,mid.z+box.z*.5-p.z))/box.x);vec4 C=mix(B,A,position.y);C.xy+=vec2(-d.y,d.x)*position.x*px/(res*.5)*C.w;gl_Position=C;}`,
        fragmentShader: `uniform vec3 col;uniform float al;varying vec2 vP;varying float vA;void main(){float x=1.-vP.x*vP.x;gl_FragColor=vec4(col*(.8+.5*x),x*al*vA*smoothstep(0.,.3,vP.y)*smoothstep(1.,.75,vP.y));
          #include <colorspace_fragment>
        }` })); this.rainMesh.renderOrder = 6;
      // dust, seeds and rubber crumbs hanging in the air: still, until the camera tears past them
      const g2 = new THREE.InstancedBufferGeometry(); g2.setAttribute('position', g.attributes.position); g2.setIndex(g.index); g2.setAttribute('sd', new THREE.InstancedBufferAttribute(sd.slice(0, 1600), 4)); g2.instanceCount = 0;
      const U2 = this.rushU = {}; for (const k in U) U2[k] = { value: U[k].value?.clone ? U[k].value.clone() : U[k].value }; U2.res = U.res; U2.box.value.set(26, 7, 40); U2.wide.value = 0.0055; this.rush = 0; this.rushV = new THREE.Vector3(); this.rushP = new THREE.Vector3();
      const m2 = this.rainMesh.material.clone(); m2.uniforms = U2; this.rushMesh = new THREE.Mesh(g2, m2); this.rushMesh.renderOrder = 6; this.rushMesh.frustumCulled = false; this.rushMesh.visible = false; scene.add(this.rushMesh); }
    const sg = new THREE.BufferGeometry(); this.snowPos = new Float32Array(N * 3);
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.snowMesh = new THREE.Points(sg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, map: radialTex([[0, '#fff'], [0.6, 'rgba(255,255,255,.7)'], [1, 'rgba(255,255,255,0)']]), transparent: true, depthWrite: false }));
    this.rainMesh.frustumCulled = this.snowMesh.frustumCulled = false;
    this.weatherMeshes = [this.rainMesh, this.snowMesh];
    scene.add(this.rainMesh, this.snowMesh);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.set('clear', true);
  }
  set(key, instant) {
    this.key = key; this.target = WEATHER[key];
    if (instant) {
      COLS.forEach(k => this.cur[k].setHex(this.target[k]));
      NUMS.forEach(k => this.cur[k] = this.target[k]);
    }
    this.buildEnv(this.target);
  }
  // a little studio sky, so paintwork and puddles have something to reflect
  buildEnv(w) {
    if (this.envs[this.key]) { this.scene.environment = this.envs[this.key].texture; return; }
    const s = new THREE.Scene();
    const top = new THREE.Color(w.sky), hor = new THREE.Color(w.fog).lerp(new THREE.Color(0xffffff), w.night > 0.6 ? 0 : 0.3), gnd = new THREE.Color(w.hemiG);
    const dome = new THREE.SphereGeometry(50, 32, 16);
    const p = dome.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 50;
      const c = y > 0 ? hor.clone().lerp(top, Math.pow(y, 0.5)) : hor.clone().lerp(gnd, Math.min(1, -y * 4));
      col.push(c.r, c.g, c.b);
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    s.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const panel = (color, k, x, y, z, a, b) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(a, b), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    panel(w.sun, w.sunI * 3, 20, 30, 10, 14, 14);
    panel(0xffffff, 1.2 - w.night * 0.6, -28, 14, -18, 34, 4);
    panel(w.night > 0.6 ? 0xff4fb0 : 0xffffff, 1.4, 4, 10, -38, 26, 3);
    panel(w.night > 0.6 ? 0x30d8ff : w.sky, 1.6, -34, 8, 20, 22, 3);
    this.env = this.envs[this.key] = this.pmrem.fromScene(s, 0.03);
    this.scene.environment = this.env.texture;
    s.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  }
  update(dt, t, focus, track, onThunder) {
    const c = this.cur, tg = this.target, k = 1 - Math.exp(-dt * 0.45);
    COLS.forEach(n => c[n].lerp(this.tmp ||= new THREE.Color(), 0));
    COLS.forEach(n => c[n].lerp(this.tmp.setHex(tg[n]), k));
    NUMS.forEach(n => c[n] += (tg[n] - c[n]) * k);
    if (this.key === 'storm') {
      this.nextBolt -= dt;
      if (this.nextBolt < 0) { this.nextBolt = 4 + Math.random() * 9; this.lightning = 1; onThunder?.(); }
    }
    this.lightning *= Math.exp(-dt * 6);
    const flick = this.lightning * (Math.random() < 0.6 ? 1 : 0.3); this.flick = flick;
    this.sun.color.copy(c.sun); this.sun.intensity = c.sunI + flick * 7;
    this.sunDir.set(0.95 * (1.45 - c.elev), 0.28 + c.elev * 0.95, 0.55).normalize();
    const cam = this.sun.shadow.camera, tx = 2 * cam.right / this.sun.shadow.mapSize.x * 4, T = this.sun.target.position, far = Math.hypot(focus.sx - T.x, focus.sz - T.z) > cam.right * 0.16 || Math.abs(focus.y - T.y) > 8;
    const dirty = !this.cached || far || this.lastR !== cam.right || Math.abs((this.lastD ?? 9) - c.elev) > 0.015 || this.redraw > 0; if (dirty) { T.set(Math.round(focus.sx / tx) * tx, Math.round(focus.y / tx) * tx, Math.round(focus.sz / tx) * tx); this.lastR = cam.right; this.lastD = c.elev; this.redraw = Math.max(0, (this.redraw || 0) - 1); } this.renderer.shadowMap.autoUpdate = !this.cached; if (dirty) this.renderer.shadowMap.needsUpdate = true;
    this.sun.position.copy(this.sunDir).multiplyScalar(210).add(this.sun.target.position);
    this.hemi.color.copy(c.hemiS); this.hemi.groundColor.copy(c.hemiG); this.hemi.intensity = c.hemiI + flick * 2;
    this.scene.fog.color.copy(c.fog); this.scene.fog.density = c.dens;
    if (track?.theme.lava) { this.hemi.groundColor.setHex(0xa84a20); this.hemi.color.lerp(this.tmp.setHex(0xb9b4e8), 0.55); }
    this.scene.environmentIntensity = 0.55 + c.wet * 0.35; this.flick = flick;
    const S0 = this.skyMat.uniforms; S0.zen.value.copy(c.sky).multiplyScalar(0.82); S0.hor.value.copy(c.fog); S0.sunC.value.copy(c.sun); S0.night.value = c.night > 0.5 ? c.night : 0; S0.flash.value = flick; S0.time.value = t; S0.cover.value = clamp(1.25 - c.sunI * 0.36 + c.wet * 0.3, 0.12, 1) * (c.night > 0.8 ? 0.35 : 1);
    ENV.uNight.value = clamp((c.night - 0.15) / 0.75, 0, 1); ENV.uSnow.value = c.snow; ENV.uWet.value = c.wet; ENV.uT.value = t; ENV.uCloud.value = clamp((c.sunI - 1.2) / 2, 0, 1) * 0.42;
    if (track) {
      const u = track.waterMat.uniforms; u.rain.value = c.rain; u.sunDir.value.copy(this.sunDir); u.sunCol.value.copy(c.sun).multiplyScalar(clamp(c.sunI / 3 + flick, 0, 2)); u.sky.value.copy(c.sky); u.hor.value.copy(c.fog);
      if (track.grass) { track.grassU.focus.value.set(focus.gx, focus.gz); track.grassU.span.value = focus.span; track.grassU.wind.value = 0.7 + c.rain * 0.9; }
    }
    const ns = Math.floor(this.N * clamp(c.snow, 0, 1)), S = this.seeds, W = focus.rw, H = 55 * W / 150, Y0 = focus.y - (W < 100 ? 6 : 0); ENV.uRain.value = c.rain;
    const wrap = (v, centre) => ((v - centre) % W + W * 1.5) % W - W / 2 + centre;
    { const U = this.rainU, low = W < 100, B = U.box.value, V = this.camV, P = focus.eye, fall = low ? 21 : 48, wx = 3 + c.rain * 4, wz = 1.5; this.rainMesh.geometry.instanceCount = c.rain > 0.01 ? Math.floor(Math.min(this.rainMax, this.rainN) * clamp(c.rain * 1.05, 0, 1)) : 0;
      if (c.rain > 0.01 && P) { if (dt > 0) { this.tmpV ||= new THREE.Vector3(); this.tmpV.copy(P).sub(this.camP).divideScalar(dt); if (this.tmpV.lengthSq() > 160 * 160) this.tmpV.copy(V); V.lerp(this.tmpV, 0.3); this.camP.copy(P); }
        B.set(low ? 46 : W, low ? 19 : H * 1.3, low ? 46 : W); U.mid.value.set(low ? focus.rx : focus.x, low ? P.y + 2 : focus.y + B.y * 0.45, low ? focus.rz : focus.z); const o = U.off.value; o.set((o.x + wx * dt) % (B.x * 20), (o.y - fall * dt) % (B.y * 20), (o.z + wz * dt) % (B.z * 20)); const ex = low ? 0.022 : 0.03; U.rel.value.set((wx - V.x * (low ? 1 : 0)) * ex, (-fall - V.y * (low ? 1 : 0)) * ex, (wz - V.z * (low ? 1 : 0)) * ex);
        U.near.value = low ? 1 : 0; U.wide.value = low ? 0.0065 : 0.045; U.al.value = (low ? 0.34 : 0.3) + c.rain * 0.16; U.col.value.copy(c.fog).lerp(this.white ||= new THREE.Color(0xdfe9f6), 0.45).multiplyScalar(1.15 + flick * 2 - c.night * 0.25); } }
    { const P = focus.eye, V = this.rushV; if (P && dt > 0) { this.tmpV ||= new THREE.Vector3(); this.tmpV.copy(P).sub(this.rushP).divideScalar(dt); this.rushP.copy(P); if (this.tmpV.lengthSq() > 160 * 160) V.set(0, 0, 0); else V.lerp(this.tmpV, 0.25); }
      const k = W < 100 && P ? clamp((V.length() - 24) / 44, 0, 1) * (1 - clamp(c.rain * 1.5, 0, 1)) : 0, on = k > 0.02; this.rushMesh.visible = on;
      if (on) { const U = this.rushU, sp = V.length(); this.rushMesh.geometry.instanceCount = Math.floor(400 * (0.25 + 0.75 * k) * clamp(this.rainN / 2400, 0.45, 1)); U.mid.value.set(P.x + V.x / sp * 17, P.y + 0.4, P.z + V.z / sp * 17); U.rel.value.copy(V).multiplyScalar(-0.02); U.al.value = 0.3 * k + this.rush * 0.3; U.col.value.copy(c.fog).lerp(this.white ||= new THREE.Color(0xdfe9f6), 0.5).multiplyScalar(1.2 - c.night * 0.35); } }
    for (let i = 0; i < ns; i++) {
      const x = wrap(S[i * 3] * W + Math.sin(t + i) * 2 + t * 3, focus.rx), z = wrap(S[i * 3 + 2] * W + Math.cos(t * 0.7 + i) * 2, focus.rz);
      this.snowPos.set([x, Y0 + H - ((S[i * 3 + 1] * H + t * 7) % H), z], i * 3);
    }
    this.snowMesh.geometry.setDrawRange(0, ns);
    this.snowMesh.geometry.attributes.position.needsUpdate = ns > 0;
  }
}

// ---------------------------------------------------------------- helicopter
export class Helicopter {
  constructor(scene) {
    const g = this.group = new THREE.Group(), mk = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), ARCH); m.castShadow = true; g.add(m); return m; };
    this.bodyM = mk(); this.rotor = mk(); this.rotor.position.y = 2.35; this.tail = new THREE.Group(); this.tail.position.set(0.24, 1.7, -6.75); const dark = new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.4 }); for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.7, 0.13), dark); b.rotation.x = i * Math.PI / 3; this.tail.add(b); } g.add(this.tail);
    const disc = new THREE.Mesh(new THREE.RingGeometry(1.2, 5.5, 48), new THREE.MeshBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide })); disc.rotation.x = -Math.PI / 2; disc.position.y = 2.4; g.add(disc);
    this.blink = new THREE.MeshBasicMaterial({ color: 0xff0000 }); const bl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), this.blink); bl.position.set(0, 2.36, -7.1); g.add(bl); this.setStyle('real'); scene.add(g);
    // searchlight cone and pool
    const cone = new THREE.ConeGeometry(5, 18, 24, 1, true); cone.translate(0, -9, 0);
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.02, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(210,225,255,.16)'], [1, 'rgba(210,225,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(this.beam, this.spot);
    this.pos = new THREE.Vector3(0, 18, 0); this.vel = new THREE.Vector3(); this.heading = 0;
  }
  setStyle(st) { this.bodyM.geometry = P.proto('heli', P.heliBody, 0.2, st); this.rotor.geometry = P.proto('hrotor', P.heliRotor, 0.2, st); }
  update(dt, t, tx, tz, night, fx, gy0 = 0, car = null, ahead = false) {
    // matches the car's speed. Seen from above it hangs back and to one side; from behind the car it leads, so it stays in shot
    const vx = car?.vx || 0, vz = car?.vz || 0, h = car?.h || 0, sx = Math.sin(h), cz = Math.cos(h), side = 25 * Math.tanh(3 * Math.sin(t * 0.09)) , f = ahead ? 48 : -13; this.f = this.f === undefined ? f : this.f + (f - this.f) * Math.min(1, dt * 1.2); this.hx = lerp(this.hx ?? sx, sx, Math.min(1, dt * 1.5)); this.hz = lerp(this.hz ?? cz, cz, Math.min(1, dt * 1.5));
    const gx = tx + this.hx * this.f - this.hz * side, gz = tz + this.hz * this.f + this.hx * side; if (Math.hypot(gx - this.pos.x, gz - this.pos.z) > 260) { this.pos.x = gx - 40; this.pos.z = gz - 40; }
    const gy = gy0 + 17 + Math.sin(t * 0.9) * 0.8;
    this.vel.x += ((gx - this.pos.x) * 1.6 - (this.vel.x - vx) * 2.4) * dt;
    this.vel.z += ((gz - this.pos.z) * 1.6 - (this.vel.z - vz) * 2.4) * dt;
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.pos.y = gy;
    const want = Math.hypot(this.vel.x, this.vel.z) > 4 ? Math.atan2(this.vel.x, this.vel.z) : Math.atan2(tx - this.pos.x, tz - this.pos.z);
    this.heading += Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)) * Math.min(1, dt * 2);
    this.group.position.copy(this.pos);
    this.group.rotation.set(clamp(Math.hypot(this.vel.x, this.vel.z) * 0.008, 0, 0.22), this.heading, Math.sin(t * 0.7) * 0.05, 'YXZ');
    this.rotor.rotation.y += dt * 27; this.tail.rotation.x += dt * 45;
    this.blink.color.setHex(Math.floor(t * 2) % 2 ? 0xff2020 : 0x300000);
    const on = night > 0.5;
    this.beam.visible = this.spot.visible = on;
    if (on) {
      const d = new THREE.Vector3(tx - this.pos.x, gy0 - this.pos.y, tz - this.pos.z);
      this.beam.position.copy(this.pos);
      this.beam.scale.y = d.length() / 18;
      this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
      this.spot.position.set(tx, gy0 + 0.3, tz);
    }
    if (!this.quiet && Math.random() < dt * 14) {
      const a = Math.random() * TAU;
      fx.smoke.emit(this.pos.x + Math.cos(a) * 3, 0.3, this.pos.z + Math.sin(a) * 3, Math.cos(a) * 12, 0.4, Math.sin(a) * 12, 0.7, 1.5, 4, 0.8, 0.8, 0.78, 0.11, 0, 1.5);
    }
  }
}

// ---------------------------------------------------------------- sky life: display team and birds
export class SkyShow {
  constructor(scene) {
    const mk = v => { const m = new THREE.Mesh(P.proto('jet' + v, () => P.jet(v), 0.25, 'real'), ARCH); m.castShadow = true; m.visible = false; m.userData.v = v; scene.add(m); return m; };
    this.jets = [0, 1, 2, 3, 4].map(i => mk(i ? 1 : 0)); this.t = 99;
    this.cols = [[1, 1, 1], [1, 0.08, 0.1], [0.1, 0.25, 1], [1, 0.08, 0.1], [0.1, 0.25, 1]];
    const n = this.nb = 18, bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute([0,0,.3, 0,0,-.2, .6,.12,.12, .6,.12,.12, 0,0,-.2, .6,.1,-.12, .6,.12,.12, .6,.1,-.12, 1.35,.02,-.3, 0,0,.3, -.6,.12,.12, 0,0,-.2, -.6,.12,.12, -.6,.1,-.12, 0,0,-.2, -.6,.12,.12, -1.35,.02,-.3, -.6,.1,-.12, .07,0,.6, -.07,0,.6, 0,.05,-.75], 3)); bg.computeVertexNormals();
    const bm = new THREE.MeshStandardMaterial({ color: 0xf6f7fa, side: THREE.DoubleSide, roughness: 0.7 }); this.bt = { value: 0 };
    bm.onBeforeCompile = sh => { sh.uniforms.uT = this.bt; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y+=abs(position.x)*sin(uT*9.+float(gl_InstanceID)*1.7)*.55;'); };
    this.birds = new THREE.InstancedMesh(bg, bm, n); this.birds.castShadow = true; this.birds.frustumCulled = false; scene.add(this.birds); this.o = new THREE.Object3D();
  }
  setStyle(st) { for (const j of this.jets) j.geometry = P.proto('jet' + j.userData.v, () => P.jet(j.userData.v), 0.25, st); }
  flypast(x, z, y = 0) { this.t = 0; this.y = y + 25; this.x = x; this.z = z; this.a = 0.5 + Math.random() * 0.5; }
  update(dt, t, focus, fx, calm) {
    this.t += dt; const on = this.t < 10;
    this.jets.forEach((j, i) => {
      j.visible = on; if (!on) return;
      const row = Math.ceil(i / 2), s = i % 2 ? 1 : -1, d = -520 + this.t * 125 - row * 6, fxz = Math.sin(this.a), fz = Math.cos(this.a);
      const x = this.x + fxz * d + fz * row * s * 6.5, z = this.z + fz * d - fxz * row * s * 6.5;
      j.position.set(x, this.y, z); j.rotation.set(0, this.a, Math.sin(this.t * 1.5) * 0.12, 'YXZ');
      const c = this.cols[i]; for (let k = 0; k < 3; k++) fx.smoke.emit(x - fxz * (4 + k * 0.45), this.y - fx.y0, z - fz * (4 + k * 0.45), 0, -0.4, 0, 2.6, 2.9, 6.4, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0.55, 0, 1);
    });
    this.bt.value = t; this.birds.visible = calm; if (!calm) return;
    for (let i = 0; i < this.nb; i++) {
      const f = i < 11 ? 0 : 2.3, a = t * 0.11 + f, cx = focus.x + Math.cos(a) * 62, cz = focus.z + Math.sin(a * 1.3) * 40, r = Math.ceil((i % 11) / 2), s = i % 2 ? 1 : -1;
      const h = Math.atan2(-Math.sin(a), Math.cos(a * 1.3) * 0.84);
      this.o.position.set(cx - Math.sin(h) * r * 2 + Math.cos(h) * r * s * 1.7, focus.y + 16 + Math.sin(t + i) * 0.5, cz - Math.cos(h) * r * 2 - Math.sin(h) * r * s * 1.7); this.o.rotation.y = h; this.o.scale.setScalar(0.62); this.o.updateMatrix(); this.birds.setMatrixAt(i, this.o.matrix);
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
