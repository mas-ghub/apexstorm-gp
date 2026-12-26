// Open-wheel racers with a soft-body lattice, plus driving physics.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, canvasTex, radialTex, lerp, noise, smooth } from './util.js';
import { ENV, NOISE, patch, swap, voxelize } from './kit.js';
import { HALF_W, WALL, KERB } from './track.js';
import { sculpt } from './driver.js';

export const TEAMS = [
  { team: 'Solaris', driver: 'You',      a: 0xff2a1f, b: 0xffffff, num: 7,  hex: '#ff3b30' },
  { team: 'Azurite', driver: 'Kestrel',  a: 0x0a6cff, b: 0xffd400, num: 22, hex: '#2f86ff' },
  { team: 'Verdant', driver: 'Okafor',   a: 0x00b86b, b: 0x0b1f17, num: 4,  hex: '#18d98a' },
  { team: 'Halcyon', driver: 'Marlowe',  a: 0xffb300, b: 0x161616, num: 31, hex: '#ffc21f' },
  { team: 'Nocturne', driver: 'Ishida',  a: 0x17181f, b: 0x22e0ff, num: 11, hex: '#22e0ff' },
  { team: 'Magenta', driver: 'Varga',    a: 0xff1f8f, b: 0x2a0a4a, num: 68, hex: '#ff4fa8' },
  { team: 'Argent',  driver: 'Lindqvist', a: 0xc9d2dd, b: 0xe02020, num: 2, hex: '#dfe7f0' },
  { team: 'Tempest', driver: 'Moreau',   a: 0x6a2cff, b: 0xb7ff2a, num: 90, hex: '#9a6bff' },
];

// ---------- geometry ----------
const PAINT = 0, ACC = 1, CARBON = 2, STEEL = 3, VISOR = 4, RAIN = 5, NUM = 6, LID = 7, BLACK = 8, SUIT = 9, TRIM = 10, FOAM = 11, WHEEL = 12, GLOVE = 13, GRIP = 14, CUFF = 15, SCREEN = 16; // 12 and up turn with the steering wheel
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
// smooth body loft. sections: [z, halfWidth, height, baseY, squareness, undercut]
const VB = 0.09, VT = 0.085; // block sizes for bodywork and tyres
let FAR = 0; // building the light version used for cars in the distance
const loft = (sec, sub) => { const S = [], n = sec.length; for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) { const p = [sec[Math.max(0, i - 1)], sec[i], sec[i + 1], sec[Math.min(n - 1, i + 2)]]; S.push([0, 1, 2, 3, 4, 5].map(j => { const d = j === 4 ? 0.7 : j === 5 ? 1 : 0; return cr(p[0][j] ?? d, p[1][j] ?? d, p[2][j] ?? d, p[3][j] ?? d, k / sub); })); } S.push([0, 1, 2, 3, 4, 5].map(j => sec[n - 1][j] ?? (j === 4 ? 0.7 : j === 5 ? 1 : 0))); return S; };
export function hull(sec, seg = 26, sub = 5, x = 0, mir = 1) {
  if (FAR) { seg = Math.max(8, Math.round(seg * 0.5)); sub = Math.max(1, Math.round(sub * 0.4)); } const S = loft(sec, sub);
  const pos = [], uv = [], idx = []; S.forEach(([z, w, h, y, e, u], i) => { for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), sy = Math.sign(s) * Math.pow(Math.abs(s), e); let px = Math.sign(c) * Math.pow(Math.abs(c), e) * Math.max(0.004, w); if (s < 0) px *= 1 - (1 - u) * Math.abs(sy); pos.push(x + px * mir, y + h / 2 + sy * h / 2, z); uv.push(k / seg, i / S.length); } });
  const f = mir < 0; for (let i = 0; i < S.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k, b = a + seg + 1; f ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [q, fl] of [[0, !f], [S.length - 1, f]]) { const base = q * (seg + 1), c = pos.length / 3; pos.push(x, S[q][3] + S[q][2] / 2, S[q][0]); uv.push(0.5, 0.5); for (let k = 0; k < seg; k++) fl ? idx.push(c, base + k + 1, base + k) : idx.push(c, base + k, base + k + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// curved aerofoil across the car
const FOIL = [[0, 0], [0.04, 0.07], [0.18, 0.13], [0.45, 0.12], [0.75, 0.06], [1, 0.012], [1, -0.012], [0.7, -0.02], [0.4, -0.05], [0.15, -0.06], [0.03, -0.035]];
export function aero(hs, chord, y0, z0, ang, o = {}) {
  const N = FAR ? 5 : o.n || 22, pos = [], uv = [], idx = [], m = FOIL.length, a0 = o.from ?? -1, a1 = o.to ?? 1;
  for (let i = 0; i <= N; i++) { const u = a0 + (a1 - a0) * i / N, A = Math.abs(u), c = chord * (1 - (o.taper || 0) * A * A), y = y0 + (o.rise || 0) * Math.pow(A, 3), z = z0 - (o.sweep || 0) * Math.pow(A, 1.7), an = ang * (1 - (o.wash || 0) * A); FOIL.forEach(([fx, fy], k) => { const px = -fx * c, py = fy * c; pos.push(u * hs, y + py * Math.cos(an) + fx * c * Math.sin(an), z + px * Math.cos(an) + py * Math.sin(an)); uv.push(k / m, i / N); }); }
  for (let i = 0; i < N; i++) for (let k = 0; k < m; k++) { const p = i * m + k, q = i * m + (k + 1) % m; idx.push(p, p + m, q, q, p + m, q + m); }
  for (const [i, fl] of [[0, 1], [N, 0]]) for (let k = 1; k < m - 1; k++) { const b0 = i * m; fl ? idx.push(b0, b0 + k, b0 + k + 1) : idx.push(b0, b0 + k + 1, b0 + k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => { const g = FAR ? new THREE.BoxGeometry(w, h, d) : new THREE.BoxGeometry(w, h, d, 3, 1, 3); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); return g; };
const rod = (a, b, r = 0.022, flat = 1) => { const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), g = new THREE.CylinderGeometry(r, r, d.length(), FAR ? 4 : 7, FAR ? 1 : 2, !!FAR); g.scale(1, 1, flat); g.applyMatrix4(new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); return g; };
const tube = (pts, r, n = 36, s = 9) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), FAR ? Math.round(n * 0.35) : n, r, FAR ? 5 : s);
const plate = (pts, t, x) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: t, bevelEnabled: false, curveSegments: 8 }); g.translate(0, 0, -t / 2); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0); return g; };
const planExt = (pts, t, y) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1]))), { depth: t, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; };
const decal = (w, h, x, y, z, rx, ry, rz = 0) => { const g = new THREE.PlaneGeometry(w, h, 3, 3); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z)); return g; };
const fuse = list => mergeGeometries(list.map(([g, mt]) => { if (g.attributes.mt) { g.clearGroups(); return g; } if (!g.index) { const n = g.attributes.position.count; g.setIndex(Array.from({ length: n }, (_, i) => i)); } for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.clearGroups(); g.setAttribute('mt', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(mt), 1)); return g; }));

const RF = 0.47, WF = 0.42, WR = 0.54, AX = [1.84, -1.74], TX = [0.92, 0.897], WS = 0.9; // tyres are modelled at full size and scaled by WS
// the steering wheel: where it sits, how far it leans, and how much it turns for the angle of the front tyres
export const SEAT = { y: 0.745, z: 0.352, tilt: 0.42, ratio: 4.8, grip: 0.128, elbow: [0.275, 0.45, 0.075] };
// outline of the wheel as the driver sees it, with the finger holes behind the grips
export function wheelShape(k = 1, holes = true) {
  const R = [[0, 0.071], [0.07, 0.071], [0.099, 0.0655], [0.126, 0.060], [0.1425, 0.044], [0.1465, 0.01], [0.1445, -0.03], [0.135, -0.057], [0.117, -0.069], [0.098, -0.068], [0.079, -0.08], [0.05, -0.0905], [0, -0.0925]].map(p => new THREE.Vector2(p[0] * k, p[1] * k)), L = R.slice(1, -1).reverse().map(p => new THREE.Vector2(-p.x, p.y));
  const s = new THREE.Shape(); s.moveTo(R[0].x, R[0].y); s.lineTo(R[1].x, R[1].y); s.splineThru(R.slice(2, 11)); s.splineThru(R.slice(11).concat(L.slice(0, 1))); s.splineThru(L.slice(1, -1)); s.lineTo(-R[1].x, R[1].y); s.closePath();
  if (holes) for (const q of [-1, 1]) { const h = new THREE.Path(), x = 0.1005 * q * k, w = 0.0085 * k, y0 = -0.046 * k, y1 = 0.04 * k; h.moveTo(x - w, y0); h.lineTo(x - w, y1); h.absarc(x, y1, w, Math.PI, 0, true); h.lineTo(x + w, y0); h.absarc(x, y0, w, 0, Math.PI, true); s.holes.push(h); } return s;
}
export function sculpted(name, codes, m, flip) { // a sculpted piece as geometry; codes gives the material for each region
  const q = sculpt(name), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.pos.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(q.nor.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.reg.length * 2), 2)); g.setAttribute('mt', new THREE.Float32BufferAttribute(Array.from(q.reg, r => codes[r]), 1));
  const ix = Array.from(q.idx); if (flip) { g.scale(-1, 1, 1); for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } } g.setIndex(ix); if (m) g.applyMatrix4(m); return g;
}
const BODY = [[3.0, 0.03, 0.04, 0.178], [2.94, 0.082, 0.072, 0.163], [2.72, 0.112, 0.112, 0.176], [2.35, 0.143, 0.17, 0.205], [1.9, 0.186, 0.25, 0.232], [1.45, 0.24, 0.33, 0.25], [0.95, 0.31, 0.41, 0.24, 0.62], [0.45, 0.39, 0.47, 0.22, 0.58], [-0.1, 0.44, 0.5, 0.2, 0.6], [-0.8, 0.44, 0.48, 0.2, 0.7], [-1.5, 0.3, 0.4, 0.21, 0.8], [-2.1, 0.17, 0.27, 0.25, 0.85], [-2.42, 0.1, 0.17, 0.3, 0.9]];
let skinS; const skin = (x, z) => { // height of the top of the bodywork at a point
  skinS ||= loft(BODY, 8); let i = 0; while (i < skinS.length - 2 && skinS[i + 1][0] > z) i++; const a = skinS[i], b = skinS[i + 1], k = clamp((a[0] - z) / (a[0] - b[0]), 0, 1), q = j => lerp(a[j], b[j], k), c = Math.pow(clamp(Math.abs(x) / q(1), 0, 1), 1 / q(4)); return q(3) + q(2) / 2 + q(2) / 2 * Math.pow(Math.sqrt(1 - c * c), q(4));
};
const OPEN = { z: 0.125, l: 0.455, w: 0.262, e: 2.6 }; // the cockpit opening: a rounded oval cut out of the bodywork
function tub() { // the cockpit itself: padded rim, headrest and dark walls going down to the floor
  const N = FAR ? 20 : 56, P = [], ix = [], rows = [[1.045, -0.016, 0], [1.045, 0.004, 0.1], [1.02, 0.0135, 0.55], [0.985, 0.0145, 1], [0.955, 0.005, 1], [0.94, -0.05, 0.75], [0.92, -0.2, 0], [0.75, -0.27, 0], [0.001, -0.28, 0]];
  rows.forEach(([s, dy, rest], r) => { for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), pw = 2 / OPEN.e, ux = Math.sign(c) * Math.abs(c) ** pw, uz = Math.sign(n) * Math.abs(n) ** pw, back = smooth((0.09 - uz * OPEN.l - OPEN.z) / 0.2), q = s - (r > 2 && r < 6 ? 0.17 * back : r === 2 ? 0.05 * back : 0), x = ux * OPEN.w * q, z = OPEN.z + uz * OPEN.l * q; P.push(x, r > 5 ? 0.69 + dy : skin(ux * OPEN.w * Math.min(s, 1), OPEN.z + uz * OPEN.l * Math.min(s, 1)) + dy + 0.074 * rest * back, z); } });
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < N; i++) { const a = r * (N + 1) + i, b = a + N + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(P.length / 3 * 2).fill(0), 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export function mirrorAt(s) { return { x: s * 0.69, y: 0.822, z: 0.7 }; }
function bodyGeo() {
  const G = [], add = (g, m) => G.push([g, m]), both = fn => { fn(1); fn(-1); };
  add(hull(BODY, 34, 5), PAINT);
  add(hull([[-0.36, 0.1, 0.17, 0.84, 0.75], [-0.42, 0.145, 0.24, 0.8, 0.75], [-0.62, 0.17, 0.4, 0.62, 0.8], [-1, 0.175, 0.42, 0.54, 0.85], [-1.5, 0.13, 0.36, 0.48, 0.9], [-2.05, 0.06, 0.26, 0.4], [-2.35, 0.025, 0.16, 0.38]], 24, 5), PAINT); add(hull([[-0.345, 0.07, 0.11, 0.87, 0.8], [-0.4, 0.075, 0.12, 0.865, 0.8]], 18, 2), BLACK);
  add(plate([[-0.95, 0.9], [-1.35, 0.985], [-1.95, 0.985], [-2.3, 0.88], [-2.32, 0.5], [-1.6, 0.6], [-1.1, 0.8]], 0.022, 0), ACC);
  both(s => {
    add(hull([[0.62, 0.17, 0.22, 0.42, 0.55, 0.9], [0.5, 0.215, 0.29, 0.38, 0.55, 0.8], [0.15, 0.255, 0.38, 0.31, 0.6, 0.55], [-0.35, 0.27, 0.41, 0.25, 0.65, 0.55], [-0.95, 0.24, 0.35, 0.22, 0.72, 0.65], [-1.5, 0.16, 0.25, 0.21, 0.8, 0.8], [-2, 0.07, 0.15, 0.22, 0.9]], 26, 5, s * 0.6, s), PAINT);
    add(hull([[0.625, 0.135, 0.155, 0.455, 0.5], [0.5, 0.14, 0.16, 0.45, 0.5]], 18, 2, s * 0.6), BLACK); for (let i = 0; i < 5; i++) add(box(0.2 - i * 0.012, 0.008, 0.032, s * 0.62, 0.694 - i * 0.0135, -0.4 - i * 0.1, 0.35), BLACK);
    { const m = mirrorAt(s), x = m.x, y = m.y, z = m.z; add(rod([s * 0.33, 0.6, z - 0.02], [x - s * 0.03, y - 0.02, z - 0.01], 0.011, 0.45), CARBON); add(rod([s * 0.35, 0.6, z - 0.14], [x, y - 0.03, z - 0.03], 0.009, 0.45), CARBON);
      add(hull([[z + 0.085, 0.03, 0.02, y - 0.012], [z + 0.06, 0.086, 0.06, y - 0.032, 0.55], [z + 0.01, 0.108, 0.082, y - 0.041, 0.45], [z - 0.03, 0.11, 0.084, y - 0.042, 0.42], [z - 0.034, 0.104, 0.078, y - 0.039, 0.42]], 22, 3, x), ACC); add(decal(0.186, 0.062, x, y, z - 0.0355, 0, Math.PI), VISOR); }
    // suspension, ducts
    for (const [z, x1, yh] of [[AX[0], 0.17, 0.44], [AX[1], 0.2, 0.42]]) { const X = s * 0.735; for (const dz of [0.32, -0.3]) { add(rod([s * x1, yh, z + dz], [X, 0.53, z], 0.017, 0.42), CARBON); add(rod([s * x1, 0.25, z + dz], [X, 0.265, z], 0.017, 0.42), CARBON); } add(rod([s * x1, 0.27, z - 0.02], [X, 0.51, z + 0.02], 0.014), CARBON); add(rod([s * x1, 0.34, z - 0.17], [X, 0.39, z - 0.15], 0.011), CARBON); add(hull([[z + 0.23, 0.02, 0.2, 0.32], [z + 0.14, 0.055, 0.36, 0.243], [z - 0.15, 0.055, 0.36, 0.243], [z - 0.24, 0.02, 0.18, 0.335]], 16, 3, s * 0.685), CARBON); }
    for (let i = 0; i < 4; i++) add(plate([[0.96 - i * 0.11, 0.11], [0.84 - i * 0.1, 0.3 - i * 0.015], [0.7 - i * 0.1, 0.33 - i * 0.02], [0.56 - i * 0.1, 0.3 - i * 0.03], [0.5 - i * 0.1, 0.11]], 0.01, s * (0.5 + i * 0.12)), CARBON);
    for (let i = 0; i < 3; i++) add(plate([[-1.85, 0.1], [-2.4, 0.34], [-2.44, 0.12]], 0.014, s * (0.14 + i * 0.18)), CARBON);
    add(decal(0.27, 0.19, s * 0.0135, 0.895, -1.72, 0, s * Math.PI / 2), NUM);
  });
  const fl = [[0.2, 1.3], [0.46, 1.08], [0.82, 0.86], [0.93, 0.4], [0.95, -0.7], [0.86, -1.12], [0.6, -1.3], [0.56, -2.32]]; add(planExt([...fl, ...fl.slice().reverse().map(p => [-p[0], p[1]])], 0.035, 0.09), CARBON); both(s => { add(hull([[0.42, 0.012, 0.03, 0.105], [0.3, 0.016, 0.06, 0.105], [-0.6, 0.016, 0.075, 0.105], [-0.78, 0.01, 0.03, 0.11]], 10, 3, s * 0.945), CARBON); add(rod([s * 0.945, 0.178, 0.26], [s * 0.945, 0.189, -0.6], 0.0085, 1), ACC); }); add(box(1.08, 0.02, 0.62, 0, 0.23, -2.14, 0.42), CARBON);
  // cockpit, driver, wheel, halo
  const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), W = new THREE.Matrix4().makeRotationX(SEAT.tilt).setPosition(0, SEAT.y, SEAT.z), onW = g => g.applyMatrix4(W);
  add(tub(), FOAM); add(rod([0, SEAT.y - 0.01, SEAT.z + 0.02], [0, 0.66, 0.56], 0.024), BLACK); add(hull([[0.42, 0.15, 0.06, 0.6], [0.47, 0.17, 0.085, 0.585], [0.56, 0.12, 0.08, 0.57]], 18, 3), BLACK);
  if (FAR) { add(hull([[-0.2, 0.12, 0.12, 0.6], [-0.05, 0.22, 0.17, 0.57], [0.12, 0.2, 0.12, 0.58], [0.3, 0.16, 0.07, 0.64]], 14, 3), SUIT); const h = new THREE.SphereGeometry(0.14, 12, 9); h.scale(0.93, 1, 1.1); h.translate(0, 0.866, 0); add(h, LID); const v = new THREE.SphereGeometry(0.143, 10, 3, Math.PI * 0.12, Math.PI * 0.76, 1.22, 0.5); v.scale(0.93, 1, 1.1); v.translate(0, 0.866, 0); add(v, VISOR); }
  else G.push([sculpted('torso', [SUIT, BLACK, CARBON, TRIM])], [sculpted('helmet', [LID, VISOR, BLACK, ACC], T(0, 0.862, 0))]);
  { const g = new THREE.ExtrudeGeometry(wheelShape(), { depth: 0.02, bevelEnabled: false, curveSegments: 3 }); g.translate(0, 0, -0.012); add(onW(g), WHEEL); const q = new THREE.PlaneGeometry(0.104, 0.06); q.rotateY(Math.PI); q.translate(0, 0.022, -0.0135); add(onW(q), SCREEN); }
  if (!FAR) both(s => { const h = new THREE.Matrix4().makeRotationZ(s * 0.06).setPosition(s * SEAT.grip, 0.004, 0).premultiply(W); G.push([sculpted('handLo', [GLOVE, GRIP, CUFF], h, s < 0)]); const c = new THREE.CylinderGeometry(0.0155, 0.0165, 0.1, 8, 1); c.translate(s * SEAT.grip, -0.004, 0); add(onW(c), GRIP); });
  { const P = [[0.285, 0.62, -0.5], [0.312, 0.8, -0.34], [0.312, 0.905, -0.08], [0.262, 0.95, 0.22], [0.125, 0.972, 0.45], [0, 0.976, 0.5]]; add(tube([...P.slice(0, -1).map(p => [-p[0], p[1], p[2]]), P[5], ...P.slice(0, -1).reverse()], 0.0245, 60, 12), CARBON); } // no higher than the driver's head
  add(rod([0, 0.976, 0.5], [0, 0.6, 0.66], 0.0125, 3), CARBON); { const g = new THREE.SphereGeometry(0.029, 14, 10); g.scale(1.6, 0.95, 1); g.translate(0, 0.974, 0.5); add(g, CARBON); } add(hull([[0.9, 0.006, 0.02, 0.62], [0.78, 0.022, 0.07, 0.6], [0.67, 0.026, 0.1, 0.6], [0.6, 0.012, 0.1, 0.6]], 16, 4), PAINT);
  both(s => add(hull([[-0.36, 0.012, 0.03, 0.635], [-0.42, 0.04, 0.066, 0.63], [-0.54, 0.042, 0.066, 0.62], [-0.64, 0.012, 0.03, 0.62]], 16, 4, s * 0.285), CARBON));
  add(hull([[-0.34, 0.02, 0.03, 1.09], [-0.4, 0.075, 0.05, 1.075], [-0.52, 0.07, 0.045, 1.07], [-0.58, 0.02, 0.03, 1.07]], 14, 3), ACC); add(rod([0, skin(0, 1.12) - 0.01, 1.12], [0, skin(0, 1.12) + 0.12, 1.1], 0.0045), BLACK);
  { const g = new THREE.CylinderGeometry(0.062, 0.055, 0.26, 16, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0.52, -2.36); add(g, STEEL); } add(box(0.13, 0.11, 0.05, 0, 0.32, -2.56), RAIN); add(box(0.17, 0.15, 0.2, 0, 0.32, -2.47), CARBON); add(aero(0.42, 0.17, 0.46, -2.36, 0.4), CARBON);
  { const g = new THREE.PlaneGeometry(0.22, 0.26, 10, 6), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), z = 1.84 - a.getY(i); a.setXYZ(i, x, skin(x, z) + 0.004, z); } g.computeVertexNormals(); add(g, NUM); } return fuse(G);
}
function frontWingGeo() { // straight across, four elements, tips tucked in behind upright endplates
  const G = [], o = { sweep: 0.07, taper: 0.06, n: 26 }; G.push([aero(0.965, 0.27, 0.098, 3.0, 0.03, o), CARBON]);
  for (const s of [[-1, -0.085], [0.085, 1]]) { const q = { ...o, from: s[0], to: s[1], n: 14 }; G.push([aero(0.965, 0.19, 0.126, 2.8, 0.2, { ...q, wash: 0.15 }), PAINT], [aero(0.965, 0.165, 0.168, 2.655, 0.36, { ...q, wash: 0.2 }), PAINT], [aero(0.965, 0.14, 0.228, 2.53, 0.5, { ...q, wash: 0.25 }), ACC]); }
  for (const s of [-1, 1]) { G.push([plate([[2.95, 0.05], [2.955, 0.12], [2.88, 0.21], [2.74, 0.285], [2.56, 0.315], [2.36, 0.315], [2.35, 0.055]], 0.016, s * 0.972), ACC], [box(0.1, 0.012, 0.5, s * 1.012, 0.056, 2.62), CARBON], [plate([[2.9, 0.1], [2.84, 0.2], [2.7, 0.2], [2.72, 0.1]], 0.014, s * 0.06), PAINT]); } return fuse(G);
}
function rearWingGeo() {
  const G = [[aero(0.52, 0.36, 0.86, -2.24, 0.16), PAINT], [aero(0.52, 0.21, 0.955, -2.53, 0.55), ACC]]; for (const s of [-1, 1]) { G.push([plate([[-2.12, 0.5], [-2.14, 1.0], [-2.2, 1.075], [-2.3, 1.105], [-2.72, 1.115], [-2.76, 0.86], [-2.6, 0.62], [-2.58, 0.36], [-2.36, 0.34]], 0.02, s * 0.525), PAINT], [decal(0.29, 0.21, s * 0.537, 0.94, -2.44, 0, s * Math.PI / 2), NUM], [tube([[s * 0.09, 0.42, -2.3], [s * 0.09, 0.8, -2.18], [s * 0.09, 0.95, -2.3]], 0.016, 14, 7), CARBON]); for (let i = 0; i < 4; i++) G.push([box(0.024, 0.01, 0.18, s * 0.526, 0.46 + i * 0.042, -2.47), BLACK]); } return fuse(G);
}
const tintGeo = (g, hex, k = 1) => { if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i)); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r * k, c.g * k, c.b * k], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
// mt on a wheel: 0 rim, 1 front tyre, 2 rear tyre, 3 brake disc
const markGeo = (g, mt) => { g.setAttribute('mt', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(mt), 1)); return g; };
function wheelGeo(w, kind) {
  const h = w / 2, L = [], add = (g, hex, k = 1, mt = 0) => L.push(markGeo(tintGeo(g, hex, k), mt)), side = [[0.268, 0.8], [0.276, 0.93], [0.305, 0.99], [0.35, 1.02], [0.4, 1.005], [0.436, 0.95], [0.457, 0.87], [0.4665, 0.78]];
  // tread with four deep grooves cut right round it, so they show in the outline
  const pts = side.map(([r, x]) => [r, -x * h]); for (const c of [-0.51, -0.17, 0.17, 0.51]) { const x = c * h, g = kind === 1 ? 0.0095 : 0.011; pts.push([RF, x - g * 1.5], [RF - 0.019, x - g], [RF - 0.019, x + g], [RF, x + g * 1.5]); } side.slice().reverse().forEach(([r, x]) => pts.push([r, x * h]));
  const ty = new THREE.LatheGeometry((FAR ? pts.filter(p => p[0] !== RF - 0.019).filter((_, i, a) => i < 8 ? i % 2 === 0 || i === 7 : i >= a.length - 8 ? (a.length - 1 - i) % 2 === 0 || i === a.length - 8 : i === 8 || i === a.length - 9) : pts).map(p => new THREE.Vector2(...p)), FAR ? 20 : 44); ty.rotateZ(Math.PI / 2); add(ty, 0x141517, 1, kind);
  if (FAR) { for (const s of [-1, 1]) { const d = new THREE.CircleGeometry(0.268, 14); d.rotateY(s * Math.PI / 2); d.translate(s * h * 0.6, 0, 0); add(d, 0x23262a); for (let i = 0; i < 9; i++) { const sp = new THREE.PlaneGeometry(0.045, 0.25); sp.translate(0, 0.135, 0); sp.rotateZ(i / 9 * Math.PI * 2); sp.rotateY(s * Math.PI / 2); sp.translate(s * h * 0.74, 0, 0); add(sp, 0xaeb6bf); } } return mergeGeometries(L.map(g => { g.clearGroups(); return g; })); }
  for (const s of [-1, 1]) {
    const dish = new THREE.LatheGeometry([[0.272, h * 0.8], [0.272, h * 0.9], [0.262, h * 0.9], [0.252, h * 0.74], [0.247, h * 0.2]].map(p => new THREE.Vector2(...p)), 36); dish.rotateZ(-s * Math.PI / 2); add(dish, 0x30343a);
    const lip = new THREE.TorusGeometry(0.267, 0.0085, 6, 40); lip.rotateY(Math.PI / 2); lip.translate(s * h * 0.905, 0, 0); add(lip, 0xdfe5ea);
    for (let i = 0; i < 9; i++) for (const q of [-1, 1]) { const sp = new THREE.CylinderGeometry(0.0085, 0.013, 0.215, 5); sp.scale(1, 1, 1.5); sp.rotateX(q * 0.17); sp.translate(0, 0.158, q * 0.024); sp.rotateX(i / 9 * Math.PI * 2); sp.translate(s * h * 0.74, 0, 0); add(sp, 0xaeb6bf); }
    const hub = new THREE.CylinderGeometry(0.05, 0.075, 0.06, 18); hub.rotateZ(-s * Math.PI / 2); hub.translate(s * h * 0.74, 0, 0); add(hub, 0x3a3f46); const nut = new THREE.CylinderGeometry(0.026, 0.034, 0.07, 6); nut.rotateZ(-s * Math.PI / 2); nut.translate(s * h * 0.86, 0, 0); add(nut, s > 0 ? 0xd02020 : 0x2060d0);
    const disc = new THREE.RingGeometry(0.1, 0.212, 36, 1); disc.rotateY(s * Math.PI / 2); disc.translate(s * h * 0.42, 0, 0); add(disc, 0x2a2827, 1, 3);
  } return mergeGeometries(L.map(g => { g.clearGroups(); return g; }));
}
const geoCache = {};
function carGeos(style) {
  if (geoCache[style]) return geoCache[style]; const make = () => ({ body: bodyGeo(), front: frontWingGeo(), rear: rearWingGeo(), wf: wheelGeo(WF, 1), wr: wheelGeo(WR, 2) }); if (style === 'far') { FAR = 1; geoCache.far = make(); FAR = 0; return geoCache.far; } const real = geoCache.real ||= make(); if (style === 'real') return real;
  const o = { jitter: 0.6, snap: true }; return geoCache[style] = { body: voxelize(real.body, VB, o), front: voxelize(real.front, VB, o), rear: voxelize(real.rear, VB, o), wf: voxelize(real.wf, VT, o), wr: voxelize(real.wr, VT, o) };
}
let sideTex;
const TREAD = `
float ringA=atan(P1.z,P1.y)/6.28318,rr=length(P1.yz),hw=vMt<1.5?.21:.27,ax=P1.x/hw,ts=1.-uSpin;tyR=.5;tyM=.85;tyE=vec3(0.);
if(vMt>2.5){float hole=step(.72,fract(ringA*30.+rr*9.))*step(.13,rr)*step(rr,.2);diffuseColor.rgb=mix(vec3(.07,.065,.06),vec3(.01),hole*ts);tyM=.3;tyR=.5;tyE=vec3(2.6,.5,.06)*uHot*uHot*(1.-hole*.6*ts)*smoothstep(.09,.16,rr);}
else if(vMt>.5){tyM=0.;
  float crown=smoothstep(.452,.458,rr)*smoothstep(.83,.8,abs(ax)),bl=0.,a=abs(ax);
  if(uVox>.5){float lug=step(.5,fract(ringA*13.+step(0.,ax)*.5));diffuseColor.rgb=vec3(.022)*mix(1.,lug*1.9+.35,mix(.35,1.,ts)*step(.4,rr));tyR=.85;}
  else{
    float rib=a<.17?0.:a<.51?1.:2.,aw=max(fwidth(ringA*40.),.0001)*step(fwidth(ringA),.4);
    float dry=rib<.5?fract(ringA*30.+ax*1.6):rib<1.5?fract(ringA*30.-a*2.2+.3):fract(ringA*30.+a*1.1+.6),wt=fract(ringA*22.-a*1.7+(ax>0.?.5:0.)),cut=mix(.085+.05*step(1.5,rib),.27,uTread);
    float p=mix(dry,wt,step(.5,uTread));p=min(p,1.-p)*2.;bl=1.-smoothstep(cut-aw*1.3,cut+aw*1.3,p);bl=mix(bl,cut,clamp(uSpin*1.15+smoothstep(.6,1.6,aw),0.,1.));bl*=mix(1.,smoothstep(.0,.03,abs(a-.0)),0.);
    float gr=crown*max(bl,1.-smoothstep(.4535,.463,rr));tyH=-gr*.011*ts;float worn=vn(vec2(ringA*90.,ax*7.))*.5+vn(vec2(ringA*7.,ax*22.))*.5;
    diffuseColor.rgb=mix(vec3(.030,.030,.032),vec3(.058,.056,.054),crown*worn);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0045),gr*.93);tyR=mix(.62,.84,crown*(.5+.5*worn));
    if(rr<.452&&a>.85){vec2 q=P1.yz/.94;if(P1.x<0.)q.y=-q.y;q=vec2(-q.y,q.x);vec4 st=texture2D(uSide,q+.5);float al=st.a*mix(1.,.5,uSpin);diffuseColor.rgb=mix(diffuseColor.rgb,mix(uBand,vec3(.72),step(.5,st.g)),al);float rg=smoothstep(.0022,.0,abs(rr-.432))+smoothstep(.0022,.0,abs(rr-.3));diffuseColor.rgb+=.025*rg;}
  }}
else{diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.125,.135),uSpin*.55);tyR=.28;}
`;
function wheelMaterial() { // one per car, all sharing a single compiled shader
  sideTex ||= canvasTex(1024, 1024, g => {
    g.clearRect(0, 0, 1024, 1024); g.translate(512, 512); const word = (t, a0, sz, rad, gap) => { g.font = `900 ${sz}px "Anybody",system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; [...t].forEach((c, i) => { g.save(); g.rotate(a0 + (i - (t.length - 1) / 2) * gap); g.translate(0, -rad); g.fillText(c, 0, 0); g.restore(); }); };
    word('NIMBUS', 0, 92, 396, 0.215); word('NIMBUS', Math.PI, 92, 396, 0.215); g.strokeStyle = '#f00'; g.lineWidth = 15; g.lineCap = 'round'; for (const a of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, 396, a - 0.62, a + 0.62); g.stroke(); }
  }); sideTex.userData.shared = true;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 }), u = m.userData.u = { uSpin: { value: 0 }, uHot: { value: 0 }, uTread: { value: 0 }, uBand: { value: new THREE.Color(0xff2a22) }, uSide: { value: sideTex } };
  return patch(m, 'wheel', { ...u, uVox: ENV.uVox }, sh => {
    sh.vertexShader = 'attribute float mt;varying float vMt;varying vec3 vL,vNo;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', '#include <begin_vertex>\nvMt=mt;vL=position;vNo=normal;']]);
    sh.fragmentShader = 'uniform float uSpin,uHot,uTread,uVox;uniform vec3 uBand;uniform sampler2D uSide;varying float vMt;varying vec3 vL,vNo;\n' + NOISE + swap(sh.fragmentShader, [
      ['#include <color_fragment>', `#include <color_fragment>\nfloat tyR,tyM,tyH=0.;vec3 tyE;vec3 P1=uVox>.5?(floor((vL-vNo*${VT*0.4})/${VT})+.5)*${VT}:vL;` + TREAD],
      ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=tyR;'], ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=tyM;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=tyE;'],
      ['#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif(vMt>.5&&vMt<2.5&&uVox<.5){vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),r1=cross(dy,normal),r2=cross(normal,dx);float d=dot(dx,r1);vec3 gd=sign(d)*(dFdx(tyH)*r1+dFdy(tyH)*r2);normal=normalize(abs(d)*normal-gd);}']]);
  });
}
const BANDS = [0xff2a22, 0xffc814, 0xf2f2f2];
let decTex; function decalTex() { // names painted on the bodywork: one sheet, shared by every car
  if (decTex) return decTex; decTex = canvasTex(1024, 512, g => { g.clearRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = (t, x, y, room, sz) => { g.font = `900 ${sz}px "Anybody",system-ui,sans-serif`; const k = Math.min(1, room / g.measureText(t).width); g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); };
    w('PULSAR ENERGY', 512, 66, 990, 104); w('ORBITAL BANK', 512, 194, 990, 104); w('HEXOL', 256, 322, 480, 108); w('NIMBUS', 768, 322, 480, 104); w('QUILL', 256, 450, 480, 108); w('APEXSTORM', 768, 450, 490, 92); }); decTex.userData.shared = true; return decTex;
}
function carMat(t, numTex, pat, soft) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.45, side: THREE.DoubleSide }), u = m.userData.u = { uP: { value: new THREE.Color(t.a) }, uA: { value: new THREE.Color(t.b) }, uPat: { value: pat }, uRain: { value: 0.3 }, uEye: { value: 0 }, uTurn: { value: 0 }, uDec: { value: decalTex() }, uNum: { value: numTex }, uN: { value: soft } };
  patch(m, 'car', { ...u, uVox: ENV.uVox }, sh => {
    sh.vertexShader = `attribute float mt;varying float vMt;varying vec3 vL,vNo;varying vec2 vNu;uniform vec3 uN[15];uniform float uTurn,uEye;vec3 turn(vec3 v){vec3 k=vec3(0.,-.40776,.91309);float c=cos(uTurn),s=sin(uTurn);return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c);}
vec3 soft(vec3 p){float x=clamp(p.x,-1.15,1.15)/1.15,z=clamp(p.z,-2.8,2.85);int xi=x<0.?0:1;float u=x<0.?x+1.:x;int zi=z<-1.4?0:z<0.?1:z<1.4?2:3;float v=z<-1.4?(z+2.8)/1.4:z<0.?(z+1.4)/1.4:z<1.4?z/1.4:(z-1.4)/1.45;
int b=zi*3+xi;return mix(mix(uN[b],uN[b+1],u),mix(uN[b+3],uN[b+4],u),v);}
` + swap(sh.vertexShader, [['#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif(mt>11.5&&uTurn!=0.)objectNormal=turn(objectNormal);vNo=objectNormal;'], ['#include <begin_vertex>', `#include <begin_vertex>\nvL=position;vMt=mt;vNu=uv;if(mt>11.5){vec3 c=vec3(0.,${SEAT.y},${SEAT.z});transformed=c+turn(transformed-c);}if(uEye>.5&&uEye<1.5&&mt>1.5&&mt<2.5&&position.y>.6&&abs(position.x)<.35&&position.z>-.6&&position.z<.75)transformed.y+=.05*smoothstep(.62,.95,position.y);/* from inside, the bar clears the driver's view */transformed+=soft(position);`]]);
    sh.fragmentShader = 'uniform vec3 uP,uA;uniform int uPat;uniform float uRain,uVox,uEye;uniform sampler2D uNum,uDec;varying float vMt;varying vec3 vL,vNo;varying vec2 vNu;\nfloat aa(float d){return clamp(d/max(fwidth(d),1e-4)+.5,0.,1.);}\n' + swap(sh.fragmentShader, [['#include <color_fragment>', `#include <color_fragment>
      int mm=int(vMt+.5);if(uVox<.5||uEye>.5){if(mm==0&&vL.y>.55&&vL.z<.64&&pow(abs(vL.x)/.262,2.6)+pow(abs(vL.z-.125)/.455,2.6)<1.)discard;/* the cockpit is open */}
      if(uEye>.5){if(mm>11||(mm==2&&abs(vL.x)>.12&&abs(vL.x)<.24&&vL.z>.2&&vL.z<.32&&vL.y<.76&&vL.y>.58))discard;if(mm==9||mm==10)if(uEye<1.5||(abs(vL.x)>.12&&vL.z>.03))discard;if(uEye<1.5&&abs(vL.x)<.2&&vL.z<.25&&vL.z>-.25&&(mm==7||mm==4||mm==2||(mm==8&&vL.y>.62)))discard;}/* no helmet when you are inside it */float aR=.36,aM=.08,aC=.85;vec3 aE=vec3(0.);vec3 P0=uVox>.5&&uEye<.5?(floor((vL-vNo*${VB*0.4})/${VB})+.5)*${VB}:vL;if(uVox>.5&&mm==6)mm=1;
      if(mm==0){float s=abs(P0.x),z=P0.z,m=0.;
        if(uPat==0){m=aa(.09-abs(fract((z-s*1.3)*.62)-.5))*aa(.3-z);m=max(m,aa(z-2.15));}
        else if(uPat==1){m=aa(sin(z*2.2)*.2+.36-s-.1)*aa(.2-z);m=max(m,aa(z-1.9));}
        else if(uPat==2){float e=clamp((-z-.1)*.75,0.,1.);vec2 g=fract(vec2(P0.x,z)*9.)-.5;m=aa(e*.72-length(g));m=max(m,aa(z-2.3));}
        else if(uPat==3){m=aa(fract((z+s*.9)*1.15)-.55)*aa(-z-.35);m=max(m,aa(.035-abs(s-.12))*aa(z-.8));}
        else if(uPat==4){m=aa(.025-abs(s-.5-.08*sin(z*3.)));m=max(m,aa(.05-abs(fract(z*.8+s)-.5))*aa(-z));m=max(m,aa(z-2.25));}
        else if(uPat==5){m=aa(s*1.6+z*.55+.1)*aa(.75-z);m=max(m,aa(z-2.1));}
        else if(uPat==6){m=aa(P0.x)*aa(1.9-z);}
        else {float q=step(.5,fract(z*1.9))==step(.5,fract(P0.x*2.8+.25))?1.:0.;m=q*aa(-z-.5);m=max(m,aa(z-2.));}
        if(uVox<.5&&z>2.2&&s>.17)m=0.;diffuseColor.rgb=mix(uP,uA,m);diffuseColor.rgb=mix(vec3(.012),diffuseColor.rgb,max(aa(P0.y-.262),aa(P0.z-1.35)));
        if(uVox<.5){float w=.0035,g=max(aa(w-abs(z-2.13)),max(aa(w-abs(z+.93))*aa(s-.02),aa(w-abs(z-.71))*aa(.36-s)));diffuseColor.rgb*=1.-.62*g;}}
      else if(mm==1){diffuseColor.rgb=uA;if(uVox<.5&&vL.z>2.3&&abs(vL.x)>.95&&abs(vL.x)<.99){diffuseColor.rgb=mix(diffuseColor.rgb,uP,aa(.088-vL.y));}}
      else if(mm==2||mm==8){vec2 w=(vL.xz+vL.y)*70.;float k=mod(floor(w.x)+floor(w.y),2.);float fd=smoothstep(.8,.2,fwidth(w.x));diffuseColor.rgb=vec3(mm==8?.008:.016)*(1.+k*.9*fd);aR=mm==8?.7:.46;aM=mm==8?0.:.2;aC=mm==8?0.:.22;}
      else if(mm==3){diffuseColor.rgb=vec3(.6,.55,.5);aR=.25;aM=1.;aC=0.;}
      else if(mm==4){diffuseColor.rgb=vec3(.02,.03,.05);aR=.04;aM=.9;}
      else if(mm==5){diffuseColor.rgb=vec3(.3,0.,0.);aE=vec3(1.,.05,.02)*uRain;aC=0.;}
      else if(mm==6){vec4 q=texture2D(uNum,vNu);if(q.a<.5)discard;diffuseColor.rgb=q.rgb;}
      else if(mm==7){vec3 q=P0-vec3(0.,.862,0.);float x=abs(q.x),m=aa(.03-x);m=max(m,aa(.017-abs(q.y+.03-max(0.,.05-q.z)*.42))*aa(.11-q.z));m=max(m,aa(-.066-q.y)*aa(q.z+.02));diffuseColor.rgb=mix(uA,uP,m);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93),aa(.0045-abs(x-.0375)));aR=.2;aM=.05;}
      else if(mm==9||mm==13){float k=fract(vL.y*260.)*.06;diffuseColor.rgb=uP*.72+.02+uP*k;aR=.86;aM=0.;aC=0.;}
      else if(mm==10||mm==15){diffuseColor.rgb=uA*.85+.02;aR=.85;aM=0.;aC=0.;}
      else if(mm==11){diffuseColor.rgb=vec3(.017)*(gl_FrontFacing?1.:1.);aR=.82;aM=0.;aC=0.;}
      else if(mm==12){diffuseColor.rgb=vec3(.022);aR=.42;aM=.2;aC=.3;}
      else if(mm==14){diffuseColor.rgb=vec3(.016);aR=.9;aM=0.;aC=0.;}
      else if(mm==16){vec2 q=vNu;float b=step(abs(q.x-.5),.12)*step(abs(q.y-.45),.24);diffuseColor.rgb=vec3(.004);aE=vec3(.75,.8,.85)*b+vec3(.05,.8,.3)*step(.88,q.y)*step(q.x,.55)+vec3(.1,.45,.6)*step(q.y,.1)*step(q.x,.7);aE*=.8;aR=.1;}
      if(uVox<.5&&mm<2){vec3 U=vec3(0.);float ou=0.,y0=0.,hh=1.,row=0.,a0=0.,a1=1.,sg=vL.x<0.?-1.:1.,ax=abs(vL.x),z=vL.z,y=vL.y;bool odd=(uPat&1)==1,on=false; /* names, painted on by projection so they follow the curves */
        if(mm==0&&ax>.62&&z<.2&&z>-.85){U.z=-sg/.96;ou=.5-sg*.325/.96;y0=.405;hh=.12;row=odd?1.:0.;on=true;}
        else if(mm==0&&ax<.3&&ax>.02&&y>.66&&z<-.6&&z>-1.45){U.z=-sg/.66;ou=.5-sg*1.03/.66;y0=.7;hh=.165;row=odd?3.:2.;a1=.5;on=true;}
        else if(mm==0&&ax>.1&&z>.86&&z<1.66){U.z=-sg/.56;ou=.5+sg*1.24/.56;y0=.375;hh=.13;row=2.;a0=.5;on=true;}
        else if(mm==1&&z<-2.45&&ax<.5&&y>.9){float d=vNo.z>0.?1.:-1.;U.x=d/.84;ou=.5;y0=.962;hh=.1;row=odd?0.:1.;on=true;}
        else if(mm==1&&z>2.3&&ax>.95&&ax<.99&&vNo.x*sg>.5){U.z=-sg/.44;ou=.5+sg*2.6/.44;y0=.14;hh=.11;row=3.;a0=.5;on=true;}
        if(on){vec2 q=vec2(dot(vL,U)+ou,(y-y0)/hh);vec3 gx=dFdx(vL),gy=dFdy(vL);float ink=textureGrad(uDec,vec2(mix(a0,a1,q.x),1.-(row+1.-q.y)*.25),vec2(dot(gx,U)*(a1-a0),gx.y/hh*.25),vec2(dot(gy,U)*(a1-a0),gy.y/hh*.25)).a;
          ink*=step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);diffuseColor.rgb=mix(diffuseColor.rgb,dot(diffuseColor.rgb,vec3(.3,.6,.1))>.4?vec3(.012):vec3(.93),ink);}}`],
      ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=aR;'], ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=aM;'], ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=aE;'], ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=aC;']]);
  }); m.userData.shared = false; return m;
}
export const LIVERIES = [
  { name: 'Solaris', a: 0xff1a10, b: 0xffffff, pat: 0, lv: 1 }, { name: 'Midnight', a: 0x0b1030, b: 0xffc400, pat: 3, lv: 2 }, { name: 'Glacier', a: 0xe8f4ff, b: 0x0090ff, pat: 5, lv: 3 },
  { name: 'Citrus', a: 0xff7a00, b: 0x101014, pat: 1, lv: 4 }, { name: 'Voltage', a: 0x9dff00, b: 0x1a0040, pat: 2, lv: 5 }, { name: 'Flamingo', a: 0xff3d8a, b: 0xfff2c8, pat: 7, lv: 6 },
  { name: 'Phantom', a: 0x08080a, b: 0xff1530, pat: 4, lv: 8 }, { name: 'Champion', a: 0xffb000, b: 0xffffff, pat: 6, lv: 10 },
  { name: 'Kerbstone', a: 0xffffff, b: 0xe01a1a, pat: 3, st: 3 }, { name: 'Tulip', a: 0xff6a00, b: 0x1a3fb0, pat: 5, st: 7 }, { name: 'Lagoon', a: 0x00b7a8, b: 0xff5fa2, pat: 2, st: 12 }, { name: 'Night Race', a: 0x12124a, b: 0x36f0ff, pat: 7, st: 18 },
  { name: 'Ardennes', a: 0x0e4a2a, b: 0xffd21f, pat: 1, st: 25 }, { name: 'Flame Tower', a: 0xff2a00, b: 0xffc400, pat: 4, st: 33 }, { name: 'Sakura', a: 0xffb7d5, b: 0xb01050, pat: 6, st: 42 }, { name: 'Ice Blue', a: 0x9fe4ff, b: 0x0a2a6a, pat: 3, st: 52 }, { name: 'Royal', a: 0x4a0f8a, b: 0xffd76a, pat: 5, st: 63 }, { name: 'Triple Crown', a: 0xd9a514, b: 0x0a0a0a, pat: 7, st: 75 },
];
let glowTex, beamTex, shadeTex;

// ---------- soft-body lattice ----------
const NX = [-1.15, 0, 1.15], NZ = [-2.8, -1.4, 0, 1.4, 2.85];
class SoftBody { // a 15-node spring lattice; the graphics chip bends the bodywork from these 15 points
  constructor() { this.n = []; for (const z of NZ) for (const x of NX) this.n.push({ x, z, o: [0, 0, 0], v: [0, 0, 0], p: [0, 0, 0] }); this.u = this.n.map(() => new THREE.Vector3()); this.awake = 0; }
  // local-space blow: direction (dx,dz) is where the metal is pushed
  // The bodywork flexes for an instant and springs straight back: a car always looks right, however rough the race.
  hit(lx, lz, dx, dz, s) {
    s = Math.min(s, 26); for (const n of this.n) { const k = Math.max(0, 1 - Math.hypot(n.x - lx, n.z - lz) / 2.3); if (!k) continue; n.v[0] += dx * s * k * 0.075; n.v[2] += dz * s * k * 0.05; n.v[1] += (Math.random() - 0.4) * s * k * 0.03; }
    this.awake = 0.9;
  }
  reset() { for (const n of this.n) { n.o.fill(0); n.v.fill(0); n.p.fill(0); } this.awake = 0.1; }
  update(dt) {
    if (this.awake <= 0) return false;
    this.awake -= dt; if (this.awake <= 0) { this.reset(); this.awake = 0; for (const u of this.u) u.set(0, 0, 0); return false; } // settle exactly
    const h = Math.min(dt, 1 / 30);
    for (let i = 0; i < 15; i++) {
      const n = this.n[i];
      for (let a = 0; a < 3; a++) {
        let nb = 0, c = 0;
        for (const j of [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1]) if (j >= 0 && j < 15) { nb += this.n[j].o[a] - this.n[j].p[a]; c++; }
        const d = n.o[a] - n.p[a];
        n.v[a] += (-d * 420 + (nb / c - d) * 160 - n.v[a] * 15) * h;
        n.o[a] = clamp(n.o[a] + n.v[a] * h, -0.05, 0.05);
      }
    }
    for (let i = 0; i < 15; i++) this.u[i].fromArray(this.n[i].o);
    return true;
  }
}

// Ribbons of vapour that peel off the rear wing tips when the car is really travelling. One small mesh and one shader for every car
let vapG, vapM; const vapU = { uT: { value: 0 }, uCol: { value: new THREE.Color(0xffffff) } };
const vapGeo = () => { if (vapG) return vapG; const P = [], I = [], N = 14; for (const s of [-1, 1]) for (const q of [0, 1]) for (let i = 0; i <= N; i++) for (const e of [-1, 1]) { P.push(s, i / N, q ? e + 3 : e); const b = P.length / 3; if (i < N && e > 0) I.push(b - 2, b - 1, b, b - 1, b + 1, b); } vapG = new THREE.BufferGeometry(); vapG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); vapG.setIndex(I); vapG.userData.shared = true; return vapG; };
const vapMat = () => vapM ||= Object.assign(new THREE.ShaderMaterial({ uniforms: vapU, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `uniform float uT;varying vec3 vQ;void main(){vec3 p=position;float q=step(1.9,p.z),e=p.z-q*3.,f=p.y;float A=length(modelMatrix[0].xyz);vQ=vec3(e,f,A);float w=.018+f*.07,L=6.5*A;
    vec3 o=vec3(p.x*(.47-.05*f)+sin(f*9.-uT*31.+p.x)*.03*f,.93-f*.12+cos(f*7.-uT*27.+p.x*2.)*.03*f,-2.62-f*L);o+=mix(vec3(e*w,0.,0.),vec3(0.,e*w,0.),q);o.x/=max(A,.01);gl_Position=projectionMatrix*modelViewMatrix*vec4(o,1.);}`,
  fragmentShader: `uniform vec3 uCol;varying vec3 vQ;void main(){float a=(1.-vQ.x*vQ.x)*smoothstep(0.,.05,vQ.y)*pow(1.-vQ.y,1.6)*vQ.z*.22;gl_FragColor=vec4(uCol,a);
    #include <colorspace_fragment>
  }` }), { userData: { shared: true } });
export { vapU };
export class Car {
  constructor(teamIndex, envScene) {
    const t = this.team = TEAMS[teamIndex];
    this.idx = teamIndex;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.soft = new SoftBody();
    this.build();
    this.stats = { engine: 0, grip: 0, armour: 0, ers: 0 };
    envScene.add(this.group);
    this.reset(0, 0, 0, 0);
  }

  build() {
    const t = this.team, numTex = canvasTex(128, 128, g => { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(8, 14, 112, 100, 26); g.fill(); g.fillStyle = '#0c0e12'; g.font = '800 74px "Anybody",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.num, 64, 69); });
    this.mat = carMat(t, numTex, this.idx % 8, this.soft.u); this.debrisMat = new THREE.MeshStandardMaterial({ color: t.a, roughness: 0.3, metalness: 0.4 });
    const mk = () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.body.add(m); return m; };
    this.shell = mk(); this.frontWing = mk(); this.rearWing = mk(); this.wheels = []; const wheelMat = this.wheelMat = wheelMaterial(); this.uW = wheelMat.userData.u; this.hot = 0;
    for (const [x, z] of [[-TX[0], AX[0]], [TX[0], AX[0]], [-TX[1], AX[1]], [TX[1], AX[1]]]) { const steer = new THREE.Group(), m = new THREE.Mesh(new THREE.BufferGeometry(), wheelMat); m.castShadow = true; m.scale.setScalar(WS); steer.add(m); steer.position.set(x, RF * WS, z); this.group.add(steer); this.wheels.push({ steer, spin: m, x, z }); }
    this.setStyle('real');
    // headlight beams, ERS flame, identity ring
    beamTex ||= canvasTex(64, 128, g => { // computed per pixel: Safari has no canvas blur filter
      const im = g.createImageData(64, 128);
      for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
        const f = 1 - y / 127, w = 0.09 + f * 0.36, d = Math.abs(x / 63 - 0.5) / w, a = Math.exp(-d * d * 2.6) * Math.pow(1 - f, 1.5) * Math.min(1, f * 14) * Math.max(0, 1 - Math.pow(Math.abs(x / 63 - 0.5) * 2, 6));
        im.data.set([255, 238, 205, a * 235], (y * 64 + x) * 4);
      }
      g.putImageData(im, 0, 0);
    });
    glowTex ||= radialTex([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(120,200,255,.8)'], [1, 'rgba(0,80,255,0)']]);
    beamTex.userData.shared = glowTex.userData.shared = true;
    const bg = new THREE.PlaneGeometry(11, 24); bg.rotateX(-Math.PI / 2); bg.translate(0, 0.25, 14.5);
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    this.beam = new THREE.Mesh(bg, this.beamMat); this.beam.visible = false; this.group.add(this.beam);
    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffffff }));
    this.flame.position.set(0, 0.52, -2.75); this.flame.visible = false; this.group.add(this.flame);
    // soft ground shadow, so cars sit on the road even when the big shadow map is only refreshed now and then
    shadeTex ||= canvasTex(192, 448, g => { // 64 pixels to the metre, rear of the car at the top
      g.clearRect(0, 0, 192, 448); g.shadowColor = g.fillStyle = '#000'; g.shadowOffsetX = 500; const r = (x, z, w, l) => g.fillRect(96 + (x - w / 2) * 64 - 500, 224 + (z - l / 2) * 64, w * 64, l * 64);
      g.globalAlpha = 0.72; g.shadowBlur = 15; r(0, -0.35, 1.72, 2.6); r(0, 1.6, 0.42, 2.6); g.shadowBlur = 9; r(0, 2.8, 1.8, 0.34); r(0, -2.35, 0.95, 0.55); r(0, -1.8, 0.6, 1);
      g.globalAlpha = 1; for (const [x, z, w] of [[0.87, -1.74, 0.5], [0.9, 1.84, 0.38]]) for (const s of [-1, 1]) { g.shadowBlur = 12; r(x * s, z, w, 0.62); g.shadowBlur = 5; r(x * s, z, w, 0.42); r(x * s, z, w, 0.3); } });
    shadeTex.userData.shared = true;
    this.shadeMat = new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }); this.shade = new THREE.Mesh(new THREE.PlaneGeometry(3, 7).rotateX(-Math.PI / 2), this.shadeMat); this.shade.renderOrder = 2; this.group.add(this.shade);
    const ring = new THREE.RingGeometry(3.3, 3.5, 56); ring.rotateX(-Math.PI / 2); ring.translate(0, 0.16, 0);
    this.vapour = new THREE.Mesh(vapGeo(), vapMat()); this.vapour.visible = false; this.vapour.renderOrder = 5; this.vapour.frustumCulled = false; this.group.add(this.vapour);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: t.a, transparent: true, opacity: 0.55, depthWrite: false }));
    this.ring.visible = false; this.group.add(this.ring);
  }

  reset(x, z, heading, sample) {
    Object.assign(this, {
      x, z, y: 0, vy: 0, air: 0, slope: 0, h: heading, vx: 0, vz: 0, w: 0, sample, progress: 0, steer: 0, throttle: 0, brake: 0, boost: false,
      energy: 0.5, damage: 0, dead: 0, ghost: 0, lap: 0, lapStart: 0, lastLap: 0, bestLap: 0, finished: 0, boosting: false, penalty: 0, tow: 0, launch: 0, oiled: 0, revenge: 0, anger: 0, input: 0,
      speed: 0, slip: 0, gear: 1, rpm: 0.2, offTrack: false, stuck: 0, skidPrev: null, spray: 0,
    });
    this.repair();
    this.sync(0);
  }
  setStyle(style) { if (this.style === style) return; this.style = style; this.far = false; this.wear(style); }
  // cars a long way off wear a lighter body and wheels that look the same at that size
  detail(d) { this.eyeD = d; if (this.style !== 'real') return; const f = d > (this.far ? 12 : 14); if (f !== !!this.far) { this.far = f; this.wear(f ? 'far' : 'real'); } }
  wear(style) { const G = carGeos(style); this.shell.geometry = G.body; this.frontWing.geometry = G.front; this.rearWing.geometry = G.rear; this.wheels.forEach((w, i) => { const g = w.spin.geometry = i < 2 ? G.wf : G.wr; if (!g.boundingBox) g.computeBoundingBox(); w.r = g.boundingBox.max.y * WS; }); }
  setLivery(l) { const u = this.mat.userData.u; u.uP.value.setHex(l.a); u.uA.value.setHex(l.b); u.uPat.value = l.pat; this.debrisMat.color.setHex(l.a); }
  repair() {
    this.damage = 0; this.soft.reset(); this.soft.awake = 0.1;
    this.frontWing.visible = this.rearWing.visible = true;
    this.body.visible = true;
    this.wheels.forEach(w => w.steer.visible = true);
    this.soft.update(0.016);
  }

  local(wx, wz) {
    const s = Math.sin(this.h), c = Math.cos(this.h);
    // local x is mesh +x, local z forward
    return [wx * c - wz * s, wx * s + wz * c];
  }

  surface(env) { return (this.human ? 1.1 : 1) * (this.offTrack ? this.human ? 0.8 : 0.62 : 1) * env.grip * (1 + this.stats.grip * 0.05); }
  yawRate(sp, env) { return 2.75 * clamp(sp / 13, 0, 1) * (1 - 0.3 * clamp(sp / 75, 0, 1)) * (0.55 + 0.45 * Math.min(1, this.surface(env))) * (1 + this.stats.grip * 0.03); }
  gripYaw(sp, env) { const s = this.surface(env); return 62 * s * s / Math.max(sp, 6); } // fastest turn the tyres can hold
  control(dt, env) {
    if (this.dead > 0) { this.vx *= 0.9; this.vz *= 0.9; return; }
    const fx = Math.sin(this.h), fz = Math.cos(this.h), rx = -fz, rz = fx;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz;
    const st = this.stats;
    const flying = this.air > 0.18 ? 0.12 : 1; // no grip with the wheels off the ground
    const surf = flying * (this.human ? 1.1 : 1) * (this.offTrack ? this.human ? 0.8 : 0.62 : 1) * (this.oiled > 0 ? 0.3 : 1) * env.grip * (1 + st.grip * 0.05);
    const dmgF = this.damage > 55 ? 1 - (this.damage - 55) / 300 : 1;
    const pace = this.pace || 1; let vmax = (62 + st.engine * 2.2) * dmgF * (this.topMul || 1) * pace;
    let acc = (27 + st.engine * 2) * (this.accMul || 1) * (0.35 + 0.65 * pace);
    vmax += this.tow * 8; acc += this.tow * 6;
    if (this.launch > 0) { this.launch -= dt; acc += 26; }
    if (this.oiled > 0) { this.oiled -= dt; this.w += Math.sin(this.progress * 3 + this.idx) * dt * 7; }
    this.boosting = this.boost && this.energy > 0.01 && vf > 5;
    if (this.boosting) { vmax += 14 * pace; acc += 20; this.energy = Math.max(0, this.energy - dt * (0.36 - st.ers * 0.04)); }
    else this.energy = Math.min(1, this.energy + dt * (0.022 + st.ers * 0.006 + (Math.abs(vl) > 6 ? 0.07 : 0)));
    if (this.offTrack) vmax *= 0.66;
    if (this.air < 0.18) vf -= this.slope * 11 * dt;

    if (this.throttle > 0) vf += acc * this.throttle * Math.max(-0.6, 1 - Math.pow(Math.max(vf, 0) / vmax, 2.2)) * dt * Math.min(1, surf + 0.15);
    if (this.brake > 0) {
      if (vf > 0.5) vf = Math.max(0, vf - 46 * this.brake * surf * dt);
      else vf = Math.max(-14, vf - 14 * this.brake * dt);
    }
    if (this.human && vf > 20) vf -= clamp(Math.abs(this.w) * vf / (62 * surf * surf) - 0.8, 0, 0.5) * 40 * dt; // turning hard scrubs off speed, as real tyres do
    vf -= vf * (0.06 + (this.offTrack ? 0.55 : 0) + (this.throttle ? 0 : 0.35)) * dt;
    // tyres kill sideways velocity, but only so fast: that gives drift
    const want = vl * (1 - Math.exp(-(this.human ? 17 : 9) * surf * dt));
    const maxL = 62 * (this.human ? 1.4 : 1) * surf * surf * dt; // your car bites: it goes where it points unless you brake hard into a turn
    vl -= clamp(want, -maxL, maxL);
    this.slip = Math.abs(vl);

    const sp = Math.abs(vf);
    const rate = 2.75 * clamp(sp / 13, 0, 1) * (1 - 0.3 * clamp(sp / 75, 0, 1)) * (0.55 + 0.45 * Math.min(1, surf)) * (1 + st.grip * 0.03);
    const pull = this.damage > 60 ? Math.sin(this.idx * 7) * 0.08 : 0;
    const target = -(this.steer + pull * clamp(sp / 20, 0, 1)) * rate * (vf < 0 ? -1 : 1);
    this.w += (target - this.w) * Math.min(1, dt * (this.human ? 20 : 11) * Math.min(1, surf + 0.1));
    if (this.human && this.rough > 0.05 && this.air < 0.18) this.w += (Math.sin(this.x * 1.9 + this.z * 1.3) + Math.sin(this.x * 0.7 - this.z * 0.9)) * (this.rg ? 2.6 : 1.1) * this.rough * dt; // the wheel squirms in your hands
    this.h += this.w * dt;
    // rebuild velocity in the old frame so the rear can step out
    this.vx = fx * vf + rx * vl; this.vz = fz * vf + rz * vl;
  }

  integrate(dt) {
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.speed = Math.hypot(this.vx, this.vz);
  }

  // follow the road up and down; crests taken fast enough really do launch the car
  ground(track, dt) {
    this.trk = track;     const L = track.L, i = this.sample, g = track.roadY(i, this.x, this.z), al = (this.vx * L.tx[i] + this.vz * L.tz[i]), rate = L.slope[i] * al; this.slope = L.slope[i] * (Math.sin(this.h) * L.tx[i] + Math.cos(this.h) * L.tz[i]);
    this.vy -= 14 * dt; this.y += this.vy * dt; this.landed = 0; if (this.y <= g) { if (this.air > 0.35) this.landed = rate - this.vy; this.y = g; this.vy = rate; } if (this.y > g + 6) this.y = g; this.air = this.y - g;
  }
  // ridged kerbs and rutted grass: how far this bit of ground stands up under one tyre, in metres
  bump(T, i, x, z) {
    const L = T.L, o = Math.abs((x - L.x[i]) * -L.tz[i] + (z - L.z[i]) * L.tx[i]) - HALF_W, sp = Math.min(1, this.speed / 13); if (o < -0.1 || this.air > 0.2 || sp < 0.05) return 0;
    if (T.kerbed[i] && o < KERB + 0.05) { this.rk += 0.25; return 0.05 * sp * Math.abs(Math.sin((i * L.step + (x - L.x[i]) * L.tx[i] + (z - L.z[i]) * L.tz[i]) * 3.5)); }
    if (o < (T.kerbed[i] ? KERB : 0.25)) return 0; const k = T.street ? 0.3 : 1; this.rg += 0.25 * k; return sp * k * (0.13 * noise(x * 0.75, z * 0.75) + 0.075 * noise(x * 2.3 + 7, z * 2.3));
  }
  sync(dt, t = 0) {
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    // every tyre stands on the surface that is drawn under it; the chassis settles across the four of them
    this.rk = this.rg = 0; const T = this.trk, gy = this.gy ||= [0, 0, 0, 0]; let up = this.y + 0.07, pt = -this.slope, rl = 0;
    if (T && this.dead <= 0 && T.kerbed) {
      let ia = this.sample; this.wheels.forEach((w, i) => { const x = this.x + w.x * fz + w.z * fx, z = this.z - w.x * fx + w.z * fz; if (i % 2 === 0) ia = T.nearest(x, z, this.sample, 4); gy[i] = T.surfaceY(ia, x, z) + this.bump(T, ia, x, z); });
      up = (gy[0] + gy[1] + gy[2] + gy[3]) / 4 + this.air; pt = Math.atan2(gy[2] + gy[3] - gy[0] - gy[1], 2 * (AX[0] - AX[1])); rl = Math.atan2(gy[1] + gy[3] - gy[0] - gy[2], 2 * (TX[0] + TX[1]));
    }
    const ease = dt ? 1 - Math.exp(-dt * 26) : 1; this.pitch = lerp(this.pitch || 0, clamp(pt + (this.air > 0.15 ? 0.05 : 0), -0.3, 0.3), ease); this.roll = lerp(this.roll || 0, clamp(rl, -0.2, 0.2), ease); this.rise = lerp(this.rise ?? 0, up - this.y, ease);
    this.rough = lerp(this.rough || 0, this.dead > 0 || this.air > 0.2 ? 0 : Math.min(1, this.rk * 1.3 + this.rg) * Math.min(1, this.speed / 24), Math.min(1, dt * 14)); const gyr = this.y + this.rise; this.group.position.set(this.x, gyr, this.z); this.group.rotation.set(this.pitch, this.h, this.roll, 'YXZ'); const sp0 = Math.sin(this.pitch), cp0 = Math.cos(this.pitch), sr0 = Math.sin(this.roll), cr0 = Math.cos(this.roll);
    const vf = this.vx * fx + this.vz * fz;
    this.body.rotation.z = lerp(this.body.rotation.z, clamp(this.w * this.speed * 0.0005, -0.022, 0.022), 0.15);
    this.body.rotation.x = lerp(this.body.rotation.x, (this.brake ? 0.009 : 0) - (this.boosting ? 0.008 : 0), 0.1);
    const g = Math.max(0, vf);
    const bands = [0, 11, 20, 29, 38, 47, 55, 64, 90];
    let gear = 1; while (gear < 8 && g > bands[gear]) gear++;
    if (gear !== this.gear) { this.shifted = gear > this.gear ? 1 : -1; this.gear = gear; }
    this.rpm = clamp(0.35 + 0.65 * (g - bands[gear - 1]) / (bands[gear] - bands[gear - 1]), 0.3, 1);
    if (gear === 1) this.rpm = 0.22 + g / 11 * 0.7 + (this.speed < 2 ? this.throttle * 0.35 : 0);

    this.soft.update(dt);
    { const v = Math.max(this.speed, 4), geo = Math.atan(3.58 * this.w / v), most = lerp(0.3, 0.075, smooth((this.speed - 6) / 40)); const want = clamp(geo * 1.5 - this.steer * most * 0.55, -most, most); this.lock = dt ? (this.lock || 0) + (want - (this.lock || 0)) * (1 - Math.exp(-dt * 14)) : want; }
    this.wheels.forEach((w, i) => {
      w.spin.rotation.x = (w.spin.rotation.x + vf * dt / w.r) % 6.2831853;
      if (i < 2) w.steer.rotation.y = this.lock;
      const ly = T && this.dead <= 0 ? ((gy[i] + w.r - 0.008 - gyr + w.z * sp0) / cp0 - w.x * sr0) / cr0 : w.r; w.steer.position.set(w.x, clamp(ly, w.r - 0.09, w.r + 0.11), w.z);
    });
    this.hot = clamp(this.hot + (this.brake * clamp(this.speed / 30, 0, 1) * 1.7 - 0.55) * dt, 0, 1); const W = this.uW; W.uSpin.value = clamp((Math.abs(vf) - 7) / 34, 0, 0.93); W.uHot.value = this.hot; W.uTread.value = this.wetness > 0.3 ? 1 : 0; W.uBand.value.setHex(this.wetness > 0.8 ? 0x1f6bff : this.wetness > 0.3 ? 0x19b34a : BANDS[this.idx % 3]);
    this.turn = clamp(-this.lock * SEAT.ratio, -0.95, 0.95); this.mat.userData.u.uTurn.value = this.turn; this.mat.userData.u.uRain.value = this.brake ? 9 : this.rainLight && Math.floor(t * 7) % 2 ? 7 : 0.5;
    { const a = this.dead > 0 || this.air > 0.3 ? 0 : clamp((this.speed - 36) / 30, 0, 1) * (0.5 + 0.5 * Math.min(1, Math.abs(this.w * this.speed) / 34) + 0.25 * Math.min(1, this.wetness || 0)); this.vap = lerp(this.vap || 0, a, Math.min(1, dt * 5)); this.vapour.visible = this.vap > 0.04 && (this.eyeD ?? 0) < 55; this.vapour.scale.x = Math.min(1, this.vap); }
    this.flame.visible = !!this.boosting && !(this.dead > 0);
    if (this.flame.visible) this.flame.scale.setScalar(1.25 + Math.sin(t * 60) * 0.25);
    this.shown = this.dead > 0 ? 0 : Math.min(1, (this.shown ?? 1) + dt * 4); this.group.scale.setScalar(0.35 + 0.65 * this.shown); // new cars grow in rather than blink
  }

}

// ---------- soft contacts ----------
const CIRC = [1.85, 0, -1.65], R = 1.08;

export function collideCars(cars, onHit) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    if (a.dead > 0 || b.dead > 0 || a.ghost > 0 || b.ghost > 0) continue;
    if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > 50 || Math.abs(a.y - b.y) > 2.2) continue;
    const afx = Math.sin(a.h), afz = Math.cos(a.h), bfx = Math.sin(b.h), bfz = Math.cos(b.h);
    let deep = 0, nx = 0, nz = 0, px = 0, pz = 0;
    for (const p of CIRC) for (const q of CIRC) {
      const ax = a.x + afx * p, az = a.z + afz * p, bx = b.x + bfx * q, bz = b.z + bfz * q;
      const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
      const o = R * 2 - d;
      if (o > deep && d > 0.01) { deep = o; nx = dx / d; nz = dz / d; px = (ax + bx) / 2; pz = (az + bz) / 2; }
    }
    if (!deep) continue;
    a.x -= nx * deep * 0.3; a.z -= nz * deep * 0.3; b.x += nx * deep * 0.3; b.z += nz * deep * 0.3;
    const va = a.vx * nx + a.vz * nz, vb = -(b.vx * nx + b.vz * nz);
    const blame = va > vb + 3 ? a : vb > va + 3 ? b : null; // whoever drove into whom
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    const imp = Math.max(0, rel) * 0.68 + deep * 0.9;
    a.vx -= nx * imp; a.vz -= nz * imp; b.vx += nx * imp; b.vz += nz * imp;
    for (const [c, s] of [[a, -1], [b, 1]]) {
      const ox = px - c.x, oz = pz - c.z;
      c.w += clamp((oz * s * nx - ox * s * nz) * rel * 0.01, -1.2, 1.2);
    }
    if (rel > 3.5) {
      const [alx, alz] = a.local(px - a.x, pz - a.z), [adx, adz] = a.local(-nx, -nz);
      const [blx, blz] = b.local(px - b.x, pz - b.z), [bdx, bdz] = b.local(nx, nz);
      a.soft.hit(alx, alz, adx, adz, rel); b.soft.hit(blx, blz, bdx, bdz, rel);
      onHit(a, b, rel, px, pz, blame);
    }
  }
}

export function collideWalls(c, track, onHit) {
  if (c.dead > 0) return;
  const L = track.L;
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  for (const p of [2.0, -1.7]) {
    const x = c.x + fx * p, z = c.z + fz * p;
    const i = track.nearest(x, z, c.sample, 8);
    const rx = -L.tz[i], rz = L.tx[i];
    const off = (x - L.x[i]) * rx + (z - L.z[i]) * rz;
    const lim = WALL - 0.9;
    if (Math.abs(off) <= lim) continue;
    const s = Math.sign(off), pen = Math.abs(off) - lim, nx = rx * s, nz = rz * s;
    c.x -= nx * pen; c.z -= nz * pen; if (c.speed > 12) { const r = c.rub ||= {}; r.x = x + nx * 0.85; r.z = z + nz * 0.85; r.nx = nx; r.nz = nz; r.k = Math.min(1, c.speed / 40); r.on = 0.05; }
    const vn = c.vx * nx + c.vz * nz;
    if (vn > 0) {
      if (c.human) { const e = Math.atan2(L.tx[i], L.tz[i]) - c.h, d = Math.atan2(Math.sin(e), Math.cos(e)); if (Math.abs(d) < 1.4) c.h += d * Math.min(0.3, vn * 0.02); } // glance off the wall instead of digging in
      c.vx -= nx * vn * 1.32; c.vz -= nz * vn * 1.32;
      c.vx *= 1 - Math.min(0.2, vn * 0.006); c.vz *= 1 - Math.min(0.2, vn * 0.006);
      c.w += clamp((fx * -nz + fz * nx) * Math.sign(p) * vn * 0.035, -1.5, 1.5);
      if (vn > 4) {
        const [lx, lz] = c.local(x + nx - c.x, z + nz - c.z), [dx, dz] = c.local(-nx, -nz);
        c.soft.hit(lx, lz, dx, dz, vn * 1.15);
        onHit(c, vn, x + nx * 0.8, z + nz * 0.8);
      }
    }
  }
  c.offTrack = false;
  const i = c.sample;
  const off = (c.x - L.x[i]) * -L.tz[i] + (c.z - L.z[i]) * L.tx[i];
  c.lateral = off;
  if (Math.abs(off) > HALF_W + 1.5) c.offTrack = true;
}

// ---------- rival drivers ----------
export function drive(c, track, cars, skill, env) {
  const L = track.L, n = L.n;
  const sp = c.speed;
  const ahead = Math.round((7 + sp * 0.34) / L.step);
  const i = (c.sample + ahead) % n;
  let off = L.line[i] * (0.55 + 0.45 * skill) + Math.sin(c.progress * 0.021 + c.idx * 2) * (1.6 - skill);
  const fx = Math.sin(c.h), fz = Math.cos(c.h);
  for (const o of cars) {
    if (o === c || o.dead > 0) continue;
    const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx + dz * fz, s = (o.lateral || 0) - (c.lateral || 0);
    if (o.human && c.revenge > 0) { if (f > -4 && f < 16) { off = clamp(o.lateral || 0, -HALF_W + 1, HALF_W - 1); c.hunting = true; } continue; }
    if (f > 0 && f < 14 && Math.abs(s) < 3.2) off = clamp((o.lateral || 0) + ((o.lateral || 0) > 0 ? -4.4 : 4.4), -HALF_W + 1.6, HALF_W - 1.6);
  }
  const p = track.point(i, off);
  let d = Math.atan2(p.x - c.x, p.z - c.z) - c.h;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  c.steer = clamp(-d * 2.7, -1, 1);
  const look = (c.sample + Math.round(sp * 0.16 / L.step)) % n;
  const target = Math.min(L.vmax[look] * (0.8 + skill * 0.24) * (0.45 + env.grip * 0.55), 90);
  const vf = c.vx * fx + c.vz * fz;
  c.throttle = vf < target ? 1 : 0;
  c.brake = vf > target + 4 ? clamp((vf - target) / 14, 0.2, 1) : 0;
  c.boost = c.energy > 0.35 && L.vmax[(c.sample + 30) % n] > 58 && Math.abs(c.steer) < 0.25 && skill > 0.75;
}
