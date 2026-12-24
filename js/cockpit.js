// The cockpit you sit in: a detailed steering wheel with a working display and shift lights, sculpted gloves that turn
// with it, sleeves, and working mirrors. Shown to whoever is riding along: the Onboard and Driver's eyes cameras.
import * as THREE from 'three';
import { clamp, canvasTex } from './util.js';
import { ENV, patch, swap } from './kit.js';
import { sculpt } from './driver.js';
import { SEAT, wheelShape, mirrorAt } from './cars.js';

const V2 = p => new THREE.Vector2(...p), FONT = '"Anybody",system-ui,sans-serif', PI = Math.PI;
const tint = (g, hex) => { if (g.index) g = g.toNonIndexed(); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const merge = l => { const g = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) { let n = 0; for (const q of l) n += q.attributes[k].array.length; const a = new Float32Array(n); n = 0; for (const q of l) { a.set(q.attributes[k].array, n); n += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, s)); } return g; };
const PANEL = [[0, 0.0665], [0.0675, 0.0665], [0.0855, 0.058], [0.0895, 0.03], [0.0885, -0.044], [0.076, -0.0735], [0.048, -0.0855], [0, -0.0875]], X0 = -0.092, X1 = 0.092, Y0 = -0.09, Y1 = 0.07;
const DIALS = [[-0.051, -0.033, 'DIFF', '#ffd21f'], [0, -0.044, 'STRAT', '#ff4fa3'], [0.051, -0.033, 'BALANCE', '#22c7d8']];
const KEYS = [[-0.0715, 0.0475, '#e8332a', 'N'], [-0.0735, 0.0245, '#2f86ff', 'RADIO'], [-0.0735, 0.001, '#f2f2f2', 'DRINK'], [-0.028, -0.021, '#ff8a1f', 'MARK'], [0.0715, 0.0475, '#1fb35a', 'BOOST'], [0.0735, 0.0245, '#ffd21f', 'WING'], [0.0735, 0.001, '#b04dff', 'LIMIT'], [0.028, -0.021, '#e8332a', 'PIT']];

function drawPanel(g, w, h, accent) { // the printed carbon face: weave, outline, dial scales and labels
  const s = w / (X1 - X0), X = x => (x - X0) * s, Y = y => (Y1 - y) * s; g.fillStyle = '#101216'; g.fillRect(0, 0, w, h);
  const t = document.createElement('canvas'); t.width = t.height = 12; const q = t.getContext('2d'); q.fillStyle = '#0d0f12'; q.fillRect(0, 0, 12, 12); q.fillStyle = '#1b1e23'; q.fillRect(0, 0, 6, 6); q.fillRect(6, 6, 6, 6); q.fillStyle = 'rgba(255,255,255,.035)'; q.fillRect(0, 0, 6, 2); q.fillRect(6, 6, 6, 2); g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, w, h);
  const path = k => { g.beginPath(); PANEL.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X(x * k), Y(y * k - (1 - k) * 0.008))); PANEL.slice().reverse().forEach(([x, y]) => g.lineTo(X(-x * k), Y(y * k - (1 - k) * 0.008))); g.closePath(); }; g.lineJoin = 'round'; path(0.965); g.strokeStyle = accent; g.lineWidth = s * 0.0011; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle'; const text = (v, x, y, sz, c = '#e9edf2', wt = 800) => { g.fillStyle = c; g.font = `${wt} ${sz * s}px ${FONT}`; g.fillText(v, X(x), Y(y)); };
  for (const [x, y, n, c] of DIALS) { for (let i = 0; i < 12; i++) { const a = (-225 + i * 24.5) * PI / 180, r0 = 0.0152, r1 = i % 3 ? 0.0166 : 0.0176; g.strokeStyle = i > 7 ? c : '#c4cad2'; g.lineWidth = s * 0.0005; g.beginPath(); g.moveTo(X(x) + Math.cos(a) * r0 * s, Y(y) + Math.sin(a) * r0 * s); g.lineTo(X(x) + Math.cos(a) * r1 * s, Y(y) + Math.sin(a) * r1 * s); g.stroke(); } text(n, x, y - 0.0195, 0.0042, c); }
  for (const [x, y, c, n] of KEYS) { g.strokeStyle = c; g.lineWidth = s * 0.0007; g.beginPath(); g.arc(X(x), Y(y), 0.0092 * s, 0, 7); g.stroke(); text(n, x, y - 0.0117, 0.0036); }
  text('APEXSTORM', 0, -0.0775, 0.0062, accent, 900); for (const [x, y] of [[-0.05, 0.0625], [0.05, 0.0625], [-0.08, -0.05], [0.08, -0.05], [-0.032, -0.079], [0.032, -0.079]]) { g.fillStyle = '#050608'; g.beginPath(); g.arc(X(x), Y(y), 0.0016 * s, 0, 7); g.fill(); g.strokeStyle = '#6d747d'; g.lineWidth = s * 0.0004; g.stroke(); }
}
const cloth = o => patch(new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, ...o }), 'cloth', {}, sh => { // a fine weave, fading out before it can shimmer
  sh.vertexShader = 'varying vec3 vC;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', '#include <begin_vertex>\nvC=position;']]);
  sh.fragmentShader = 'varying vec3 vC;\n' + swap(sh.fragmentShader, [['#include <color_fragment>', '#include <color_fragment>\nvec2 q=vec2(vC.x+vC.z,vC.y-vC.z*.6)*2100.;float k=sin(q.x)*sin(q.y)*smoothstep(1.6,.5,max(fwidth(q.x),fwidth(q.y)));diffuseColor.rgb*=1.+k*.22;']]);
});
function handGeo(flip) { // three pieces, one for each colour of the glove
  const s = sculpt('hand'), P = s.pos.slice(), N = s.nor.slice(), C = new Float32Array(P.length), sets = [[], [], []]; for (let i = 0; i < s.ao.length; i++) { const a = (s.ao[i] / 255) ** 1.25; C.fill(a, i * 3, i * 3 + 3); if (flip) { P[i * 3] *= -1; N[i * 3] *= -1; } }
  for (let i = 0; i < s.idx.length; i += 3) { const [a, b, c] = [s.idx[i], s.idx[i + 1], s.idx[i + 2]]; sets[s.reg[a]].push(...(flip ? [b, a, c] : [a, b, c])); }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new THREE.BufferAttribute(a, 3)); let n = 0; g.setIndex(sets.flat()); sets.forEach((l, i) => { g.addGroup(n, l.length, i); n += l.length; }); return g;
}
const RING = 30, ROWS = 30;
function sleeveGeo() { // a forearm with folds in the cloth. Kept as rings, which bend() lays along the arm
  const R = RING, S = ROWS, len = 1, P = [], C = [], ix = [], A = [];
  for (let i = 0; i <= S; i++) { const t = i / S, r0 = 0.0365 + 0.0115 * Math.sqrt(t) + (i === 0 ? -0.004 : 0); for (let j = 0; j <= R; j++) { const a = j / R * PI * 2, w = Math.sin(t * 38 + Math.sin(a * 2) * 1.6 + Math.sin(a + t * 9) * 1.3), f = 0.0023 * w * Math.exp(-t * 1.6) + 0.0018 * Math.sin(a * 3 + t * 14) * t, r = r0 + f + 0.0022 * Math.exp(-Math.pow((t - 0.02) / 0.02, 2)); P.push(Math.cos(a) * r, Math.sin(a) * r * 0.95, i === 0 ? 0.012 : t * len); C.push(...Array(3).fill(clamp(0.8 + w * 0.2, 0, 1))); } }
  for (let i = 0; i < S; i++) for (let j = 0; j < R; j++) { const a = i * (R + 1) + j, b = a + R + 1, t = [a, a + 1, b, a + 1, b + 1, b], e = j / R; (Math.abs(e - 0.25) < 0.045 || (i > 1 && i < 4) ? A : ix).push(...t); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex([...ix, ...A]); g.addGroup(0, ix.length, 0); g.addGroup(ix.length, A.length, 1);
  const N = new Float32Array(P.length), dt = 0.3 / S; for (let i = 0; i <= S; i++) for (let j = 0; j <= R; j++) { const k = i * (R + 1) + j, r = q => Math.hypot(P[q * 3], P[q * 3 + 1]), a = j / R * PI * 2, dr = (r(Math.min(S, Math.max(1, i) + 1) * (R + 1) + j) - r(Math.max(1, i - 1) * (R + 1) + j)) / (2 * dt), da = (r(i * (R + 1) + (j + 1) % R) - r(i * (R + 1) + (j - 1 + R) % R)) / (4 * PI / R * r(k)), n = Math.hypot(1, da, dr); N[k * 3] = (Math.cos(a) + Math.sin(a) * da) / n; N[k * 3 + 1] = (Math.sin(a) - Math.cos(a) * da) / n; N[k * 3 + 2] = -dr / n; }
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.userData = { P: Float32Array.from(P), N: N.slice() }; return g;
}
const T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), E = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z0 = new THREE.Vector3(), Z1 = new THREE.Vector3(), Q = new THREE.Quaternion(), M4 = new THREE.Matrix4();
function bend(g, a, d, b) { // lays the sleeve along a curve that leaves the glove straight and then drops to the elbow
  const { P, N } = g.userData, p = g.attributes.position.array, n = g.attributes.normal.array, L = a.distanceTo(b), cx = a.x + d.x * L * 0.34, cy = a.y + d.y * L * 0.34, cz = a.z + d.z * L * 0.34, w = RING + 1; Z0.copy(d); X.set(0, 0, 1).cross(d); if (X.lengthSq() < 0.05) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z0, X);
  for (let i = 0; i <= ROWS; i++) { const t = P[i * w * 3 + 2], u = 1 - t, x = u * u * a.x + 2 * u * t * cx + t * t * b.x, y = u * u * a.y + 2 * u * t * cy + t * t * b.y, z = u * u * a.z + 2 * u * t * cz + t * t * b.z; Z1.set(u * (cx - a.x) + t * (b.x - cx), u * (cy - a.y) + t * (b.y - cy), u * (cz - a.z) + t * (b.z - cz)).normalize(); Q.setFromUnitVectors(Z0, Z1); X.applyQuaternion(Q); Y.applyQuaternion(Q); Z0.copy(Z1);
    for (let j = 0; j < w; j++) { const k = (i * w + j) * 3, q = P[k], r = P[k + 1], e = N[k], f = N[k + 1], h = N[k + 2]; p[k] = x + X.x * q + Y.x * r; p[k + 1] = y + X.y * q + Y.y * r; p[k + 2] = z + X.z * q + Y.z * r; n[k] = X.x * e + Y.x * f + Z1.x * h; n[k + 1] = X.y * e + Y.y * f + Z1.y * h; n[k + 2] = X.z * e + Y.z * f + Z1.z * h; } }
  g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
}

export class Cockpit {
  constructor() { this.group = new THREE.Group(); this.group.visible = false; this.car = null; this.was = ''; this.t = 0; this.a = 0; }
  build() { // made the first time it is needed
    this.built = true; const g = this.group, lean = this.lean = new THREE.Group(), w = this.wheel = new THREE.Group(), f = new THREE.Group(); lean.position.set(0, SEAT.y, SEAT.z); lean.rotation.x = SEAT.tilt; lean.add(w); w.add(f); g.add(lean); f.rotation.y = PI; // f: x right, y up, z towards the driver
    const L = [], put = (geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { if (rz) geo.rotateZ(rz); if (rx) geo.rotateX(rx); if (ry) geo.rotateY(ry); geo.translate(x, y, z); L.push(tint(geo, hex)); }, mesh = (geo, mat, to = f) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.receiveShadow = true; to.add(m); return m; };
    // carbon frame
    const weave = canvasTex(64, 64, c => { c.fillStyle = '#0c0d10'; c.fillRect(0, 0, 64, 64); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const k = (x + y) % 4 < 2; c.fillStyle = k ? '#1d2025' : '#101216'; c.fillRect(x * 8, y * 8, 8, 8); c.fillStyle = 'rgba(255,255,255,.05)'; k ? c.fillRect(x * 8, y * 8 + 1, 8, 2) : c.fillRect(x * 8 + 1, y * 8, 2, 8); } }, { repeat: true }); weave.repeat.set(52, 52); weave.userData.shared = true;
    const frame = new THREE.ExtrudeGeometry(wheelShape(0.985), { depth: 0.014, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0035, bevelSegments: 4, curveSegments: 14 }); frame.translate(0, 0, -0.007); mesh(frame, new THREE.MeshPhysicalMaterial({ map: weave, roughness: 0.42, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
    // printed face
    const sh = new THREE.Shape([...PANEL.map(V2), ...PANEL.slice(1, -1).reverse().map(p => new THREE.Vector2(-p[0], p[1]))]), face = new THREE.ExtrudeGeometry(sh, { depth: 0.0022, bevelEnabled: true, bevelSize: 0.0009, bevelThickness: 0.0009, bevelSegments: 2 }); { const p = face.attributes.position, u = face.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) - X0) / (X1 - X0), (p.getY(i) - Y0) / (Y1 - Y0)); } face.translate(0, 0, 0.0098);
    const cv = this.fc = document.createElement('canvas'); cv.width = 1150; cv.height = 1000; this.ftex = new THREE.CanvasTexture(cv); this.ftex.colorSpace = THREE.SRGBColorSpace; this.ftex.anisotropy = 8; mesh(face, new THREE.MeshStandardMaterial({ map: this.ftex, roughness: 0.5, metalness: 0.1 }));
    const Z = 0.0128; // top of the face
    // grips: moulded rubber
    for (const s of [-1, 1]) { const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.112, 0.0605], [0.1265, 0.0555], [0.134, 0.042], [0.1365, 0.02], [0.1365, -0.012], [0.1335, -0.038], [0.1255, -0.0585], [0.111, -0.0665]].map(p => new THREE.Vector3(p[0] * s, p[1], 0))), 34, 0.0142, 14); t.scale(1, 1, 1.12); put(t, '#0d0e10'); }
    // display housing, screen and shift lights
    { const r = 0.006, a = 0.0565, b = 0.0375, q = new THREE.Shape(); q.moveTo(-a + r, -b); q.lineTo(a - r, -b); q.absarc(a - r, -b + r, r, -PI / 2, 0); q.lineTo(a, b - r); q.absarc(a - r, b - r, r, 0, PI / 2); q.lineTo(-a + r, b); q.absarc(-a + r, b - r, r, PI / 2, PI); q.lineTo(-a, -b + r); q.absarc(-a + r, -b + r, r, PI, PI * 1.5); put(new THREE.ExtrudeGeometry(q, { depth: 0.003, bevelEnabled: true, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 3, curveSegments: 6 }), '#08090b', 0, 0.0235, Z); }
    const sc = this.cv = document.createElement('canvas'); sc.width = 640; sc.height = 432; this.g2 = sc.getContext('2d'); this.tex = new THREE.CanvasTexture(sc); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    this.glow = new THREE.MeshBasicMaterial({ map: this.tex, fog: false }); const pg = new THREE.PlaneGeometry(0.106, 0.07155); pg.translate(0, 0.0235, Z + 0.0044); mesh(pg, this.glow);
    // buttons with collars and domed caps
    for (const [x, y, c] of KEYS) { put(new THREE.TorusGeometry(0.0069, 0.0011, 8, 26), '#2c3036', x, y, Z + 0.0006); put(new THREE.CylinderGeometry(0.0056, 0.0062, 0.0062, 26), c, x, y, Z + 0.0025, PI / 2); const d = new THREE.SphereGeometry(0.0082, 22, 6, 0, PI * 2, 0, 0.75); d.translate(0, -0.006, 0); put(d, c, x, y, Z + 0.0056, PI / 2); }
    // knurled dials with pointers
    this.dials = DIALS.map(([x, y, , c]) => { const D = [], q = new THREE.CylinderGeometry(0.0108, 0.0122, 0.0095, 60, 1), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.005) { const k = 1 - 0.065 * (Math.sin(a * 20) > 0 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } q.computeVertexNormals(); q.rotateX(PI / 2); q.translate(0, 0, 0.005); D.push(tint(q, '#17191d')); const r = new THREE.CylinderGeometry(0.0086, 0.0092, 0.0022, 30); r.rotateX(PI / 2); r.translate(0, 0, 0.0106); D.push(tint(r, '#23262c')); const b = new THREE.BoxGeometry(0.0022, 0.0098, 0.0012); b.translate(0, 0.0036, 0.0121); D.push(tint(b, c)); const m = new THREE.Mesh(merge(D), null); m.position.set(x, y, Z); m.frustumCulled = false; f.add(m); return m; });
    // thumb rollers, shift and clutch paddles, hub
    for (const s of [-1, 1]) { for (let i = 0; i < 9; i++) put(new THREE.BoxGeometry(0.0115, 0.0024, 0.0024), i % 2 ? '#3a3f46' : '#1a1c20', s * 0.0885 + 0, 0.0125 + Math.sin((i - 4) * 0.34) * 0.0085, Z - 0.0065 + Math.cos((i - 4) * 0.34) * 0.0085, -(i - 4) * 0.34);
      const P = (pts, z, hex) => { const q = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0] * s, p[1]))); put(new THREE.ExtrudeGeometry(q, { depth: 0.0022, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.0008, bevelSegments: 2 }), hex, 0, 0, z); }; P([[0.045, 0.012], [0.045, 0.046], [0.085, 0.066], [0.119, 0.082], [0.124, 0.062], [0.108, 0.02], [0.085, 0.008]], -0.03, '#22252b'); P([[0.045, -0.052], [0.05, -0.024], [0.092, -0.02], [0.112, -0.03], [0.108, -0.05], [0.08, -0.06]], -0.032, '#191b1f'); }
    put(new THREE.CylinderGeometry(0.021, 0.024, 0.05, 26), '#1c1f24', 0, 0, -0.034, PI / 2); put(new THREE.TorusGeometry(0.0235, 0.0032, 8, 28), '#ffc62b', 0, 0, -0.019);
    const parts = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.08 }); mesh(merge(L), parts); this.dials.forEach(d => d.material = parts);
    // gloves and sleeves
    this.cloth = [cloth({ vertexColors: true }), cloth({ vertexColors: true, color: 0x191b1f }), cloth({ vertexColors: true })]; this.arms = [1, -1].map(s => { const h = new THREE.Group(); h.position.set(s * SEAT.grip, 0.004, 0); h.rotation.z = s * 0.06; w.add(h); mesh(handGeo(s < 0), this.cloth, h); const c = new THREE.Object3D(); c.position.set(s * 0.0439, -0.0558, -0.0855); const d = new THREE.Vector3(s * 0.3, -0.6, -0.74).normalize(); h.add(c); const a = mesh(sleeveGeo(), [this.cloth[0], this.cloth[2]], g); return { s, c, a, d, h }; });
    // mirrors: both halves of one view to the rear
    this.mirror = new THREE.MeshBasicMaterial({ color: 0xdfe6ee, fog: false }); this.glass = [1, -1].map(s => { const q = mirrorAt(s), m = new THREE.PlaneGeometry(0.19, 0.0645), u = m.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, s > 0 ? 1 - u.getX(i) * 0.5 : 0.5 - u.getX(i) * 0.5); m.rotateY(PI); m.translate(q.x, q.y, q.z - 0.0368); const o = mesh(m, this.mirror, g); o.visible = false; return o; });
    this.seen = new THREE.PerspectiveCamera(16, 6, 0.6, 120);
  }
  paint(m) { // team colours, taken from the car
    const u = m.userData.u, a = u.uP.value.getHex(), b = u.uA.value.getHex(), k = a + ':' + b; if (k === this.key) return; this.key = k; const [M, , A] = this.cloth; M.color.setHex(a).multiplyScalar(0.62).addScalar(0.012); A.color.setHex(b).multiplyScalar(0.72).addScalar(0.02);
    const lum = h => { const c = new THREE.Color(h); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1; }; const on = lum(a) > 0.03 ? a : lum(b) > 0.03 ? b : 0xe6e9ee; drawPanel(this.fc.getContext('2d'), 1150, 1000, '#' + on.toString(16).padStart(6, '0')); this.ftex.needsUpdate = true;
  }
  // mode: 0 hidden, 1 inside the helmet, 2 riding above it
  show(c, mode, all) {
    if (mode && !this.built) this.build(); const was = this.car; this.group.visible = !!mode; const look = ENV.uVox.value > 0.5 ? 'voxel' : 'real'; if (was && (was !== c || mode !== 1) && was.style !== look) was.setStyle(look); if (was && (was !== c || !mode)) was.mat.userData.u.uEye.value = 0; if (!mode) { if (was) { this.group.removeFromParent(); this.car = null; } return; }
    if (this.group.parent !== c.body) c.body.add(this.group); if (mode === 1) c.setStyle('real'); /* from the seat, block cars show their full cockpit too */ this.car = c; c.mat.userData.u.uEye.value = mode; this.paint(c.mat);
  }
  update(c, dt, i) { // i: what the display shows
    this.wheel.rotation.z = c.turn || 0; this.lean.updateMatrix(); this.wheel.updateMatrix(); // all worked out in the car's own space
    for (const { s, c: cuff, a, d, h } of this.arms) { h.rotation.z = s * 0.06 - this.wheel.rotation.z * 0.42; h.updateMatrix(); M4.multiplyMatrices(this.lean.matrix, this.wheel.matrix).multiply(h.matrix); T1.copy(cuff.position).applyMatrix4(M4); T2.copy(d).transformDirection(M4); E.set(s * SEAT.elbow[0], SEAT.elbow[1], SEAT.elbow[2]); bend(a.geometry, T1, T2, E); }
    this.dials[0].rotation.z = -0.6; this.dials[1].rotation.z = c.boosting ? 1.4 : 0.35; this.dials[2].rotation.z = 0.9;
    this.t += dt; if (this.t < 0.066) return; this.t = 0; const top = c.rpm > 0.955, on = top ? (this.blink = !this.blink) ? 15 : 0 : Math.round(clamp((c.rpm - 0.5) / 0.44, 0, 1) * 15), key = [on, Math.round(i.kmh), c.gear, Math.round(c.energy * 40), c.boosting, i.time, i.pos, i.lap, Math.round(c.damage / 5), i.gap].join(); if (key === this.was) return; this.was = key; this.draw(c, i, on);
  }
  draw(c, i, on) {
    const g = this.g2, W = 640, H = 432, F = (z, w = 800) => { g.font = `${w} ${z}px ${FONT}`; }, text = (t, x, y, z, col = '#fff', al = 'center', w = 800) => { F(z, w); g.fillStyle = col; g.textAlign = al; g.fillText(t, x, y); }, card = (x, y, w, h, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, 12); g.fill(); };
    g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 15; k++) { const x = 40 + k * 40, col = k < 5 ? '#19ff5b' : k < 10 ? '#ff2a1c' : '#3d6bff', lit = k < on; if (lit) { g.globalAlpha = 0.35; g.fillStyle = col; g.beginPath(); g.arc(x, 26, 19, 0, 7); g.fill(); g.globalAlpha = 1; } g.fillStyle = lit ? col : '#17191d'; g.beginPath(); g.arc(x, 26, 13, 0, 7); g.fill(); if (lit) { g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(x, 26, 6, 0, 7); g.fill(); } }
    const boost = c.boosting; card(228, 62, 184, 214, boost ? '#ffd21f' : '#11151b'); text(c.speed < 0.5 ? 'N' : c.gear, 320, 176, 210, boost ? '#111' : '#fff', 'center', 900);
    card(12, 62, 204, 100, '#0b0e13'); text(Math.round(i.kmh), 114, 104, 72); text('km/h', 114, 146, 22, '#8c98a8', 'center', 600); card(12, 174, 204, 102, '#0b0e13'); text(i.lapText, 114, 212, 40); text(i.lapNote, 114, 252, 22, '#8c98a8', 'center', 600);
    card(424, 62, 204, 100, i.pos === 1 ? '#7a5a00' : '#0b0e13'); text('P' + i.pos, 526, 104, 72); text('of ' + i.n, 526, 146, 22, '#aab4c2', 'center', 600); card(424, 174, 204, 102, i.good === 1 ? '#0d5a2a' : i.good === -1 ? '#6a1712' : '#0b0e13'); text(i.gap, 526, 212, 40); text(i.gapNote, 526, 252, 22, '#c0cad6', 'center', 600);
    card(12, 288, 616, 52, '#0b0e13'); text(i.time, 320, 316, 44, '#ffe14a'); const gauge = (x, w, v, col, name) => { card(x, 352, w, 68, '#0b0e13'); g.fillStyle = col; g.beginPath(); g.roundRect(x + 6, 358, Math.max(8, (w - 12) * v), 56, 9); g.fill(); text(name, x + w / 2, 388, 34, '#fff', 'center', 900); g.save(); g.beginPath(); g.rect(x + 6, 352, (w - 12) * v, 68); g.clip(); text(name, x + w / 2, 388, 34, '#04161c', 'center', 900); g.restore(); };
    const e = clamp(c.energy, 0, 1), h = clamp(1 - c.damage / 100, 0, 1); gauge(12, 410, e, boost ? '#ffd21f' : e > 0.3 ? '#1fd8ff' : '#ff5a3c', boost ? 'BOOST' : 'BOOST ' + Math.round(e * 100) + '%'); gauge(434, 194, h, h > 0.65 ? '#23e05a' : h > 0.35 ? '#ffb01f' : '#ff3b2a', 'CAR'); this.tex.needsUpdate = true;
  }
}
