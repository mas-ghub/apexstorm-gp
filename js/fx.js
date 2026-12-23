// Particles, explosions, weather and the TV helicopter.
import * as THREE from 'three';
import { ENV, ARCH, NOISE } from './kit.js';
import * as P from './props.js';
import { clamp, lerp, radialTex, canvasTex, TAU } from './util.js';

class Pool {
  constructor(n, tex, additive, fire, own) {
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
      uniforms: { map: { value: tex }, scale: this.scale, light: this.light, uVox: ENV.uVox }, defines: fire ? { FIRE: 1 } : {},
      vertexShader: `attribute float size;attribute vec4 col;attribute vec2 kr;uniform float scale;varying vec4 vC;varying vec2 vK;varying float vNear;
        void main(){vC=col;vK=kr;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=min(size*scale/-mv.z,420.);vNear=smoothstep(1.,5.,-mv.z);}`,
      fragmentShader: `uniform sampler2D map;uniform vec3 light;varying vec4 vC;varying vec2 vK;varying float vNear;uniform float uVox;
        void main(){float ca=cos(vK.y),sa=sin(vK.y);vec2 p=mat2(ca,-sa,sa,ca)*(gl_PointCoord-.5)+.5;vec4 t=texture2D(map,p);if(uVox>.5){vec2 b=abs(p-.5);if(max(b.x,b.y)>.27)discard;t=vec4(vec3(.85+.15*step(b.x,.22)),.8);}
        #ifdef FIRE
        float h=t.a*(1.25-vK.x)*1.35-vK.x*.35;if(h<=.01)discard;
        vec3 f=mix(vec3(.5,.02,0.),vec3(1.5,.26,.02),smoothstep(.05,.45,h));f=mix(f,vec3(2.6,1.25,.32),smoothstep(.5,1.1,h));
        gl_FragColor=vec4(f*vC.rgb,smoothstep(0.,.35,h)*vC.a*.55);
        #else
        gl_FragColor=vec4(vC.rgb*t.rgb*light,vC.a*t.a);
        #endif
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

export class FX {
  constructor(scene) {
    const puff = canvasTex(128, 128, g => {
      for (let i = 0; i < 26; i++) {
        const x = 64 + R(30), y = 64 + R(30), r = 18 + Math.random() * 20;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      }
    });
    this.dens = 1; this.onShock = null; this.y0 = 0;
    this.smoke = new Pool(2200, puff, false, false, this);
    this.fire = new Pool(700, puff, true, true, this);
    this.glow = new Pool(1500, radialTex([[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]), true, false, this);
    scene.add(this.smoke.mesh, this.fire.mesh, this.glow.mesh); this.glow.mesh.renderOrder = 7; this.fire.mesh.renderOrder = 6;
    this.flash = new THREE.PointLight(0xff8a30, 0, 90, 1.6); scene.add(this.flash);
    this.rings = []; this.debris = []; this.scorch = [];
    this.scene = scene;
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 48); this.ringGeo.rotateX(-Math.PI / 2);
    this.debrisGeo = new THREE.BoxGeometry(0.42, 0.06, 0.6);
    this.scorchTex = radialTex([[0, 'rgba(0,0,0,.85)'], [0.55, 'rgba(10,6,4,.55)'], [1, 'rgba(0,0,0,0)']]);
    this.scorchGeo = new THREE.PlaneGeometry(11, 11); this.scorchGeo.rotateX(-Math.PI / 2);
    this.shake = 0;
  }
  sparks(x, z, n, vx = 0, vz = 0) {
    n = n * this.dens;
    for (let i = 0; i < n; i++) this.glow.emit(x, 0.6, z, vx * 0.5 + R(16), Math.random() * 10, vz * 0.5 + R(16), 0.25 + Math.random() * 0.4, 0.42, 0.12, 5, 2.6 + Math.random(), 0.7, 1, 28, 1.5);
  }
  tyreSmoke(x, z, a = 0.35) { this.smoke.emit(x, 0.4, z, R(1.5), 1.5, R(1.5), 0.9, 1.2, 4.5, 0.85, 0.86, 0.9, a, 0, 2); }
  dust(x, z, col) { this.smoke.emit(x, 0.4, z, R(3), 2 + Math.random() * 2, R(3), 0.8, 1.2, 4, col.r, col.g, col.b, 0.5, 0, 2); }
  spray(x, z, vx, vz, snow) {
    const c = snow ? 0.95 : 0.66;
    this.smoke.emit(x + R(0.4), 0.5, z + R(0.4), vx * 0.3 + R(3), 2.5 + Math.random() * 2, vz * 0.3 + R(3), 0.55, 0.8, 4.2, c, c + 0.04, c + 0.1, 0.22, 4, 2);
  }
  damageSmoke(x, z, fire) {
    this.smoke.emit(x + R(0.3), 1, z + R(0.3), R(1), 4, R(1), 1.4, 0.8, 5, 0.1, 0.1, 0.11, 0.55, -1, 1);
    if (fire) this.fire.emit(x + R(0.4), 1, z + R(0.4), R(1), 4, R(1), 0.5, 2.6, 1.2, 1, 1, 1, 0.85);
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
    for (let i = 0; i < 40 * D; i++) this.glow.emit(x, 1.2, z, R(34), 8 + Math.random() * 22, R(34), 0.8 + Math.random() * 1.1, 0.5, 0.15, 6, 2.2, 0.5, 1, 30, 0.7);
    this.onShock?.(x, z, 1);
    for (let i = 0; i < 40 * D; i++) this.smoke.emit(x + R(2), 1.5, z + R(2), R(9), 3 + Math.random() * 8, R(9), 1.6 + Math.random() * 2.2, 3, 11, 0.07, 0.065, 0.065, 0.6, -1.2, 1.6);
    this.sparks(x, z, 70);
    this.flash.position.set(x, this.y0 + 5, z); this.flash.intensity = 2600;
    this.shake = Math.max(this.shake, 1.4);
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.position.set(x, this.y0 + 0.4, z); this.scene.add(ring); this.rings.push({ m: ring, t: 0 });
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.5 }), black = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.7 });
    for (let i = 0; i < 16; i++) this.throwPart(new THREE.Mesh(this.debrisGeo, i % 3 ? paint : black), x, z, 14);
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
    if (Math.random() < dt * 8) { const a = Math.random() * TAU; this.throwPart(new THREE.Mesh(this.debrisGeo, this.junk ||= new THREE.MeshStandardMaterial({ color: 0x5a4632 })), x + Math.cos(a) * 4, z + Math.sin(a) * 4, 14); }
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
    for (const p of [this.smoke, this.glow, this.fire]) p.clear();
    this.flash.intensity = 0; this.shake = 0;
  }
  update(dt) {
    this.smoke.update(dt); this.glow.update(dt); this.fire.update(dt);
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
    this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, uniforms: { zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sunD: { value: this.sunDir }, cover: { value: 0.3 }, night: { value: 0 }, flash: { value: 0 }, time: { value: 0 }, uVox: ENV.uVox }, vertexShader: 'varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}', fragmentShader: skyFrag });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), this.skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -10; scene.add(this.sky);
    this.cur = {};
    COLS.forEach(k => this.cur[k] = new THREE.Color());
    this.lightning = 0; this.nextBolt = 4;
    // rain streaks and snow flakes around the camera focus
    const N = this.N = 2600;
    this.seeds = new Float32Array(N * 3).map(() => Math.random());
    const rg = new THREE.BufferGeometry(); this.rainPos = new Float32Array(N * 6);
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainMesh = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb8d0f0, transparent: true, opacity: 0.38, depthWrite: false }));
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
    const nr = Math.floor(this.N * clamp(c.rain, 0, 1)), ns = Math.floor(this.N * clamp(c.snow, 0, 1));
    const S = this.seeds, W = focus.rw, H = 55 * W / 150, Y0 = focus.y - (W < 100 ? 6 : 0);
    const wrap = (v, centre) => ((v - centre) % W + W * 1.5) % W - W / 2 + centre;
    for (let i = 0; i < nr; i++) {
      const x = wrap(S[i * 3] * W + t * 9, focus.rx), z = wrap(S[i * 3 + 2] * W, focus.rz);
      const y = Y0 + H - ((S[i * 3 + 1] * H + t * 62) % H), k = W / 150;
      this.rainPos.set([x, y, z, x - 0.35 * k, y + 2.4 * k, z - 0.25 * k], i * 6);
    }
    for (let i = 0; i < ns; i++) {
      const x = wrap(S[i * 3] * W + Math.sin(t + i) * 2 + t * 3, focus.rx), z = wrap(S[i * 3 + 2] * W + Math.cos(t * 0.7 + i) * 2, focus.rz);
      this.snowPos.set([x, Y0 + H - ((S[i * 3 + 1] * H + t * 7) % H), z], i * 3);
    }
    this.rainMesh.geometry.setDrawRange(0, nr * 2); this.snowMesh.geometry.setDrawRange(0, ns);
    this.rainMesh.geometry.attributes.position.needsUpdate = nr > 0;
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
    this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xcfe0ff, transparent: true, opacity: 0.035, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.spot = new THREE.Mesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(210,225,255,.75)'], [1, 'rgba(210,225,255,0)']]), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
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
      const c = this.cols[i]; for (let k = 0; k < 3; k++) fx.smoke.emit(x - fxz * (4 + k * 0.45), this.y - fx.y0, z - fz * (4 + k * 0.45), 0, -0.4, 0, 2.6, 1.3, 4.6, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0.55, 0, 1);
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
