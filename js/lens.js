// Rain on the camera lens. Every drop is simulated: it lands, hangs, grows by swallowing its neighbours, and when it is heavy
// enough it runs, leaving beads behind. Drops are drawn into a small picture that says how far each spot bends the view.
import * as THREE from 'three';
import { clamp } from './util.js';

const MAX = 420, R = Math.random;
export class Lens {
  constructor() {
    this.live = 0; this.amt = 0; this.due = 0; this.d = new Float32Array(MAX * 9); // x y r stretch vx vy life seed kind(0 bead, 1 runner)
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('a', this.a); g.setAttribute('b', this.b); this.geo = g;
    this.asp = { value: 1.6 };
    this.mat = new THREE.ShaderMaterial({ uniforms: { asp: this.asp }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 a,b;uniform float asp;varying vec2 p;varying float s,fade;void main(){p=position.xy*1.08;s=b.z;fade=b.w;vec2 dir=b.xy,o=vec2(position.x,position.y*a.w)*a.z*1.08;o=vec2(o.x*dir.y+o.y*dir.x,-o.x*dir.x+o.y*dir.y);gl_Position=vec4(((a.xy+o)*vec2(1./asp,1.))*2.,0.,1.);}`,
      // red and green: which way the surface of the water leans, blue: how deep it is, alpha: is there water here
      fragmentShader: `varying vec2 p;varying float s,fade;void main(){float an=atan(p.y,p.x);float w=1.+.09*sin(an*2.+s*40.)+.05*sin(an*3.+s*90.);float r=length(p*vec2(1.+.22*max(p.y,0.),1.))*w;if(r>1.)discard;
        float k=smoothstep(1.,.86,r);vec2 n=p*(.42+.58*r*r);gl_FragColor=vec4(n*.5+.5,sqrt(max(0.,1.-r*r)),k*fade);}` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh); this.cam = new THREE.Camera();
  }
  size(h) { h = clamp(Math.round(h * 0.62), 180, 720); const w = Math.round(h * this.asp.value); if (this.rt?.width === w && this.rt.height === h) return; this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); }
  add(x, y, r, kind = 0) { if (this.live >= MAX) return; const o = this.live++ * 9; this.d.set([x, y, r, 1, 0, 0, kind ? 99 : r < 0.008 ? 1.5 + R() * 2.5 : 6 + R() * 7, R(), kind], o); }
  clear() { this.live = 0; this.amt = 0; this.due = 0; }
  // rain: 0 to 1 on the glass, wind: how fast the air pushes the drops (0 to 1), flow: 1 when it streams out from the middle, as on a visor
  update(dt, rain, wind, flow) {
    this.amt += (rain - this.amt) * Math.min(1, dt * 1.4); if (rain < 0.01 && !this.live) { this.amt = 0; return false; } const A = this.asp.value / 2, d = this.d;
    this.due += dt * rain * rain * (62 + wind * 34); for (; this.due > 1; this.due--) { const big = R(); this.add((R() - 0.5) * 2 * A, R() - 0.5, big > 0.9 ? 0.017 + R() * 0.018 * (0.4 + rain) : big > 0.62 ? 0.008 + R() * 0.009 : 0.0035 + R() * 0.004); }
    let n = this.live;
    for (let i = 0; i < n; i++) {
      const o = i * 9; let x = d[o], y = d[o + 1], r = d[o + 2]; d[o + 6] -= dt; if (d[o + 6] <= 0) d[o + 2] = r -= dt * 0.012;
      if (!d[o + 8] && r > 0.0165 && R() < dt * (0.5 + wind * 1.6 + r * 30)) { d[o + 8] = 1; d[o + 6] = 99; } // too heavy to hang on
      if (d[o + 8]) {
        const out = flow * wind, sp = (0.1 + r * 9) * (0.55 + 0.45 * Math.sin(d[o + 7] * 60 + y * 46)) * (1 + wind * 1.7), wob = Math.sin(y * 34 + d[o + 7] * 50) * 0.16 * sp; let tx = x * 2.2 * out * sp + wob, ty = -sp * (1 - out * 1.15) + y * 2.6 * out * sp; const e = Math.min(1, dt * 7);
        d[o + 4] += (tx - d[o + 4]) * e; d[o + 5] += (ty - d[o + 5]) * e; const px = x, py = y; x += d[o + 4] * dt; y += d[o + 5] * dt; d[o] = x; d[o + 1] = y; const v = Math.hypot(d[o + 4], d[o + 5]); d[o + 3] += (1 + Math.min(1.1, v * 1.5) - d[o + 3]) * e;
        if (R() < v * dt * 20) { this.add(px + (R() - 0.5) * r * 0.5, py, r * (0.16 + R() * 0.24)); d[o + 2] = r *= 0.985; } if (r < 0.009) d[o + 8] = 0;
        for (let j = 0; j < n; j++) { const q = j * 9; if (j === i || d[q + 2] > r || d[q + 2] <= 0) continue; const ex = d[q] - x, ey = d[q + 1] - y, l = r * 0.95 + d[q + 2] * 0.5; if (ex * ex + ey * ey < l * l) { d[o + 2] = r = Math.min(0.042, Math.cbrt(r * r * r + d[q + 2] ** 3 * 0.8)); d[q + 2] = 0; } }
      }
      if (r < 0.0016 || Math.abs(x) > A + 0.08 || Math.abs(y) > 0.6) { d[o + 2] = 0; }
    }
    n = this.live; for (let i = 0; i < n;) { if (d[i * 9 + 2] > 0) { i++; continue; } n--; if (i !== n) d.copyWithin(i * 9, n * 9, n * 9 + 9); } this.live = n;
    const a = this.a.array, b = this.b.array; for (let i = 0; i < n; i++) { const o = i * 9, e = i * 4, v = Math.hypot(d[o + 4], d[o + 5]); a[e] = d[o]; a[e + 1] = d[o + 1]; a[e + 2] = d[o + 2]; a[e + 3] = d[o + 3]; if (v > 0.02) { b[e] = -d[o + 4] / v; b[e + 1] = -d[o + 5] / v; } else { b[e] = 0; b[e + 1] = 1; } b[e + 2] = d[o + 7]; b[e + 3] = clamp(d[o + 2] / 0.003, 0, 1); }
    this.geo.instanceCount = n; for (const t of [this.a, this.b]) { t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; } return n > 0;
  }
  draw(r) { const c = this.cc ||= new THREE.Color(), a = r.getClearAlpha(); r.getClearColor(c); r.setRenderTarget(this.rt); r.setClearColor(0x808000, 0); r.clear(); r.render(this.scene, this.cam); r.setClearColor(c, a); return this.rt.texture; }
}
