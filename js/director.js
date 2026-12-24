// The broadcast director: runs the cameras on the home screen. It looks for the closest fight, cuts to crashes as they
// happen, and works through trackside, kerb, helicopter, drone, onboard, side-by-side and landmark views.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { HALF_W, WALL, KERB } from './track.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a);
const SHOTS = { trackside: 3, kerb: 3, rear: 2.6, side: 2.6, sight: 6, drone: 2.2, heli: 1.4, onboard: 1.5, chase: 1.4, nose: 1.3, crane: 1.4 };
export class Director {
  constructor() { this.clock = 0; this.last = null; this.s = null; this.recent = []; this.hot = null; }
  reset() { this.s = null; this.hot = null; this.spots = null; this.recent = []; }
  // something worth cutting to: a crash or a heavy touch
  event(kind, c) { if (this.last != null && this.clock - this.last < (kind === 'crash' ? 15 : 11)) return; /* a crash now and then is a thrill, one after another is just smoke */ if (this.hot && this.hot.kind === 'crash' && kind !== 'crash') return; this.hot = { kind, c, x: c.x, y: c.y, z: c.z, h: c.h, t: 0 }; }
  gap(track, a, b) { const n = track.L.n; let d = (a - b) % n; if (d < 0) d += n; return d; } // samples from b forward to a
  fight(track, cars) { // the car behind in the tightest scrap
    const l = cars.filter(c => c.dead <= 0 && c.speed > 12).sort((a, b) => b.progress - a.progress); if (!l.length) return cars[0]; let best = l[0], s = -1;
    for (let i = 1; i < l.length; i++) { const g = Math.hypot(l[i].x - l[i - 1].x, l[i].z - l[i - 1].z), near = l.filter(o => o !== l[i] && Math.hypot(o.x - l[i].x, o.z - l[i].z) < 22).length, q = near * 1.2 + 14 / (g + 4) + (i < 4 ? 0.8 : 0) + Math.random() * 1.2; if (q > s) { s = q; best = l[i]; } } return best;
  }
  // places by the road from which a landmark can be seen over the cars, worked out once for each circuit
  findSpots(track) {
    const L = track.L, out = []; for (const m of track.sights || []) { let best = null; for (let i = 0; i < L.n; i += 5) { if (L.deck[i] || track.inTunnel(i)) continue; const dx = m.x - L.x[i], dz = m.z - L.z[i], side = Math.sign(dx * -L.tz[i] + dz * L.tx[i]) || 1, p = track.point(i, -side * (WALL - 1.1)), D = Math.hypot(m.x - p.x, m.z - p.z), across = Math.abs(dx * -L.tz[i] + dz * L.tx[i]) / (Math.hypot(dx, dz) || 1), see = (m.top - p.y - 2) / D; if (D < m.r + 30 || D > 420 || across < 0.45) continue; let ok = true; for (const s of track.stands || []) { const ax = s.x - p.x, az = s.z - p.z, q = (ax * (m.x - p.x) + az * (m.z - p.z)) / D; if (q > 6 && q < D && Math.abs(ax * (m.z - p.z) - az * (m.x - p.x)) / D < 6) { ok = false; break; } } if (!ok) continue; const score = 1 - Math.abs(see - 0.34) * 1.7 + across * 0.3; if (!best || score > best.score) best = { i, side, m, D, score }; } if (best && best.score > 0.35) out.push(best); } return out;
  }
  choose(track, cars, c) {
    this.spots ||= this.findSpots(track); const n = track.L.n, sp = this.spots.filter(q => { const g = this.gap(track, q.i, c.sample); return g > 14 && g < 95 && !this.recent.includes(q); });
    const pool = Object.entries(SHOTS).filter(([k]) => (k !== 'sight' || sp.length) && !this.recent.slice(-3).includes(k)); let r = Math.random() * pool.reduce((s, p) => s + p[1], 0), k = pool[0][0]; for (const [q, w] of pool) if ((r -= w) <= 0) { k = q; break; }
    const spot = k === 'sight' ? sp[Math.floor(Math.random() * sp.length)] : null; this.recent.push(spot || k); while (this.recent.length > 6) this.recent.shift(); if (spot) this.recent.push(k); return { k, spot };
  }
  begin(k, c, track, spot) {
    const s = this.s = { k, c, t: 0, len: { trackside: 5.2, kerb: 4.4, rear: 4.6, side: 4.4, sight: 6.5, drone: 6, heli: 5.5, onboard: 4.2, chase: 4.4, nose: 3.8, crane: 5, crash: 3.4 }[k] * rnd(0.85, 1.15), a: rnd(0, 6.28), side: Math.random() < 0.5 ? -1 : 1, spot };
    if (k === 'kerb' || k === 'crane') { const i = c.sample + Math.round((k === 'kerb' ? rnd(1.1, 1.6) : 2) * Math.max(c.speed, 25) / track.L.step), b = track.L.curv[((i % track.L.n) + track.L.n) % track.L.n], sd = Math.abs(b) > 0.008 ? Math.sign(b) : s.side; s.i = i; s.p = k === 'kerb' ? track.point(i, sd * (HALF_W + KERB + 0.7), 0.5) : track.point(i, sd * (WALL - 0.6), track.inTunnel(((i % track.L.n) + track.L.n) % track.L.n) ? 2.4 : 7.5); s.sd = sd; }
    if (k === 'side') s.side = (c.lateral || 0) > 0 ? -1 : 1; return s;
  }
  // a camera that circles a car must not wander through a barrier or into a building
  inside(track, v, hint) { const L = track.L, i = track.nearest(v.pos.x, v.pos.z, hint, 26), dx = v.pos.x - L.x[i], dz = v.pos.z - L.z[i], o = -dx * L.tz[i] + dz * L.tx[i], m = WALL - 1; if (Math.abs(o) > m) { const k = Math.sign(o) * m - o; v.pos.x -= L.tz[i] * k; v.pos.z += L.tx[i] * k; } return v; }
  update(dt, track, cars, shoot, aspect) {
    this.clock += dt;
    if (this.hot) { this.hot.t += dt; if (this.hot.t > 1.6) this.hot = null; } let cut = false; const s0 = this.s; const gone = s0 && (s0.c.dead > 0 && s0.k !== 'crash' && s0.t > 0.9 || !cars.includes(s0.c));
    if (this.hot && (!s0 || (s0.k !== 'crash' && s0.t > (this.hot.kind === 'crash' ? 0.5 : 2.4)))) { const h = this.hot; this.hot = null; this.begin('crash', h.c, track); this.last = this.clock; this.s.h = h; if (h.kind !== 'crash') this.s.len = 2.4; cut = true; }
    else if (!s0 || gone || s0.t > s0.len || s0.done) { const c = this.fight(track, cars), q = this.choose(track, cars, c); this.begin(q.k, c, track, q.spot); cut = true; }
    const s = this.s, c = s.c, L = track.L; s.t += dt; const fx = Math.sin(c.h), fz = Math.cos(c.h), rx = -fz, rz = fx, wide = 1 / Math.min(1, aspect); let v;
    if (s.k === 'trackside') v = shoot('tv', c, dt, { snap: cut });
    else if (s.k === 'heli') v = shoot('heli', c, dt, { orbit: 1, snap: cut });
    else if (s.k === 'onboard' || s.k === 'chase') v = shoot(s.k, c, dt, { snap: cut });
    else if (s.k === 'rear') v = { pos: V(c.x + fx * 7.4 + rx * s.side * 0.9, c.y + 1.35 + c.slope * 7.4, c.z + fz * 7.4 + rz * s.side * 0.9), tgt: V(c.x - fx * 9, c.y + 0.75 - c.slope * 9, c.z - fz * 9), fov: 52 * wide ** 0.4, low: 1, rate: 16 };
    else if (s.k === 'side') { const o = clamp((c.lateral || 0) + s.side * 6.2, -WALL + 1.3, WALL - 1.3) - (c.lateral || 0), k = lerp(3.4, -2.6, clamp(s.t / s.len, 0, 1)); v = { pos: V(c.x + rx * o + fx * k, c.y + 0.95, c.z + rz * o + fz * k), tgt: V(c.x + fx * 0.6, c.y + 0.65, c.z + fz * 0.6), fov: 54 * wide ** 0.5, low: 1, rate: 14 }; }
    else if (s.k === 'nose') v = { pos: V(c.x + fx * 0.55 + rx * s.side * 1.42, c.y + 0.78 + c.slope * 0.5, c.z + fz * 0.55 + rz * s.side * 1.42), tgt: V(c.x + fx * 16 + rx * s.side * 0.5, c.y + 0.55 + c.slope * 16, c.z + fz * 16 + rz * s.side * 0.5), fov: 72, low: 1, hard: 1 };
    else if (s.k === 'drone') { const b = track.point(c.sample - 17, Math.sin(s.t * 0.7 + s.a) * 6, track.inTunnel((c.sample - 17 + L.n) % L.n) || track.inTunnel(c.sample) ? 3 : 7.5 + Math.sin(s.t * 0.9) * 2); v = { pos: V(b.x, b.y, b.z), tgt: V(c.x + fx * 9, c.y + 0.5, c.z + fz * 9), fov: 60, low: 1, rate: 3.6 }; }
    else if (s.k === 'kerb' || s.k === 'crane') { const p = s.p, d = Math.hypot(p.x - c.x, p.z - c.z), past = this.gap(track, c.sample, ((s.i % L.n) + L.n) % L.n); if (past > 13 && past < 200 || s.t > 7) s.done = true; const near = s.k === 'kerb'; v = { pos: V(p.x, p.y + (near ? 0 : s.t * (track.inTunnel(((s.i % L.n) + L.n) % L.n) ? 0.12 : 0.5)), p.z), tgt: V(c.x + c.vx * 0.04, c.y + 0.6, c.z + c.vz * 0.04), fov: clamp(near ? 620 / Math.max(d, 7) : 780 / Math.max(d, 10), near ? 20 : 22, near ? 74 : 60) * wide ** 0.3, low: 1, rate: near ? 15 : 10 }; s.len = 9; }
    else if (s.k === 'sight') { const q = s.spot, p = track.point(q.i, -q.side * (WALL - 1.3), 4.6 + s.t * 0.3), m = q.m, dr = (s.t - 3) * 0.7, x = p.x + L.tx[p.i] * dr, z = p.z + L.tz[p.i] * dr, up = Math.min(m.top - p.y, q.D * 0.62), pass = this.gap(track, c.sample, q.i); const k = 0.17 * clamp(1 - Math.abs(pass > L.n / 2 ? pass - L.n : pass) / 26, 0, 1), tx = lerp(m.x, c.x, k), tz = lerp(m.z, c.z, k); v = { pos: V(x, p.y, z), tgt: V(tx, p.y + up * 0.36, tz), fov: clamp(2 * Math.atan(up * 0.72 / q.D) * 57.3, 34, 66) * wide ** 0.3, low: 1, rate: 5 }; }
    else { const h = s.h || c, a = s.a + s.t * 0.55, r = 10.5 * wide ** 0.5 + s.t; const cx = s.h && s.h.kind !== 'crash' ? c.x : h.x, cz = s.h && s.h.kind !== 'crash' ? c.z : h.z, cy = h.y; v = { pos: V(cx + Math.sin(a) * r, cy + 2.6 + s.t * 0.7, cz + Math.cos(a) * r), tgt: V(cx, cy + 0.9, cz), fov: 52, low: 1, rate: s.h && s.h.kind !== 'crash' ? 16 : 7 }; this.inside(track, v, c.sample || 0); }
    if (v.low && s.k !== 'onboard' && s.k !== 'nose') { const g = track.heightAt(v.pos.x, v.pos.z) + 0.35; if (v.pos.y < g) v.pos.y = g; } v.cut = v.cut || cut; return v;
  }
}
