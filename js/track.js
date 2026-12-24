// Procedural circuits with elevation, crossover bridges and viaducts, and the world around them.
import * as THREE from 'three';
import { rng, clamp, smooth, lerp, fbm, noise, canvasTex, radialTex, TAU, nextFrame } from './util.js';
import { Kit, ENV, NOISE, NZ, ARCH, ARCHC, patch, swap, voxelize, pack, weld, METAL, CONCRETE, NEON, LAMP, FABRIC, WOOD, GLASS } from './kit.js';
import * as P from './props.js';
import { CLASSICS, intricate, spline, even, crossings } from './circuits.js';
import { SURVEY } from './survey.js';

export let HALF_W = 8.5, WALL = 14.5, KERB = 1.75; // road half-width, distance to the barrier and kerb width of the circuit in use
export function setWidths(L) { HALF_W = L.hw || 8.5; WALL = L.wall || 14.5; KERB = L.kerb || 1.75; ENV.uHalf.value = HALF_W; ENV.uTunR.value.set(...(L.tunnel ? [L.tunnel[0] * L.step / 17, L.tunnel[1] * L.step / 17] : [1e6, 1e6])); }
export const VENUES = {}; // settings built by hand for real circuits, by circuit number: a Track class
export const SPECIAL = {}; // real circuits, by circuit number: { theme, layout(), Track }
const DECK_GAP = 7.4;

export const THEMES = {
  coast:   { name: 'Riviera', ui: '#0a7ea4', grass: ['#5f9a3a', '#86b84a'], dirt: '#c9ab74', sand: '#ecd9a8', rock: '#b9a888', bed: '#1b5a60', lake: 0.6, ocean: true, relief: 5, far: 34, tuft: 0.9, flower: '#ffe36b', kerb: ['#d8262b', '#f4f4f4'], steel: '#f2f4f5' },
  forest:  { name: 'Greenwood', ui: '#1d6b3c', grass: ['#3f7a30', '#6a9c3e'], dirt: '#7a6442', sand: '#b7a27a', rock: '#7c7b72', bed: '#17423c', lake: 0.6, relief: 8, far: 70, tuft: 1.1, flower: '#eef2ff', kerb: ['#1f56c8', '#f4f4f4'], steel: '#c8502c' },
  blossom: { name: 'Blossom Valley', ui: '#c23a72', grass: ['#6a9f42', '#a3c45c'], dirt: '#a08a62', sand: '#dccaa6', rock: '#8f938a', bed: '#1d5a5a', lake: 0.58, relief: 7, far: 85, tuft: 1, flower: '#ffb3d4', kerb: ['#e8407c', '#ffffff'], steel: '#c8322a' },
  desert:  { name: 'Mirage', ui: '#b4531d', grass: ['#d3a263', '#e0b678'], dirt: '#c08a50', sand: '#efd7a0', rock: '#b06a3e', bed: '#1f6d70', lake: 0.66, relief: 8, far: 60, tuft: 0.14, kerb: ['#0f8f86', '#f6ead2'], steel: '#f6efe0' },
  alpine:  { name: 'Glacier', ui: '#2b5f9e', grass: ['#e6eef7', '#f4f8fd'], dirt: '#c4d2e0', sand: '#a9bac8', rock: '#77818e', bed: '#1d4a6a', lake: 0.6, relief: 10, far: 150, tuft: 0.06, kerb: ['#d8262b', '#20242c'], steel: '#d8262b' },
  volcano: { name: 'Caldera', ui: '#a3260f', grass: ['#3a322f', '#4a403b'], dirt: '#2c2523', sand: '#1c1412', rock: '#5a4c47', bed: '#200a05', lake: 0.57, lava: true, relief: 9, far: 120, tuft: 0, kerb: ['#ff6a00', '#17171c'], steel: '#f0a020' },
  city:    { name: 'Neon Harbour', ui: '#4b2aa8', grass: ['#6f777f', '#7a828a'], dirt: '#5a626a', sand: '#8a9098', rock: '#6a727a', bed: '#0f2c40', lake: 0.64, ocean: true, relief: 2.4, far: 0, tuft: 0, kerb: ['#ff2d95', '#22d3ee'], steel: '#e9eef2' },
};
const PREFIX = ['Azure', 'Falcon', 'Cobalt', 'Ember', 'Silver', 'Thunder', 'Coral', 'Viper', 'Crystal', 'Iron', 'Sunset', 'Aurora', 'Granite', 'Neptune', 'Comet', 'Jade', 'Raven', 'Solar'];
const SUFFIX = ['Ring', 'Park', 'Speedway', 'Circuit', 'Loop', 'Raceway', 'Bay', 'Heights', 'Run', 'Autodrome'];

// ---------------------------------------------------------------- layout
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
export function racingLine(L) {
  const n = L.n, room = (L.hw || 8.5) - 2.4; for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -10; j <= 16; j++) { const q = 1 - Math.abs(j - 3) / 16; s += L.curv[(i + j + n) % n] * q; w += q; } L.line[i] = clamp(-(s / w) * 190, -room, room); L.vmax[i] = Math.min(66, Math.sqrt(52 / Math.max(Math.abs(L.curv[i]), 1e-4))); }
  for (let k = 0; k < 2; k++) for (let i = n - 1; i >= 0; i--) L.vmax[i] = Math.min(L.vmax[i], Math.sqrt(L.vmax[(i + 1) % n] ** 2 + 2 * 34 * L.step));
}
const layouts = new Map();
export function generateLayout(seed) {
  if (layouts.has(seed)) return layouts.get(seed);
  if (SPECIAL[seed]) { const L = SPECIAL[seed].layout(); layouts.set(seed, L); return L; }
  const r = rng(seed * 7919 + 13), real = CLASSICS[seed - 1], eight = r() < 0.42; let t = null;
  if (real) t = { p: real.points() }; else for (let k = 0; k < 200 && !t; k++) t = intricate(r, eight);
  if (!t) t = { p: CLASSICS[seed % CLASSICS.length].points() };
  let p = even(spline(t.p, real ? 8 : 3), 0, 2); const n = p.length; for (let k = 0; k < 2; k++) p = p.map((q, i) => { const a = p[(i - 2 + n) % n], b = p[(i + 2) % n]; return [q[0] * 0.5 + (a[0] + b[0]) * 0.25, q[1] * 0.5 + (a[1] + b[1]) * 0.25]; }); p = even(p, n);
  const S = real && SURVEY[real.name]; let X = crossings(p, 2)[0] || null; if (S ? S.rev : !real && r() < 0.5) { p.reverse(); if (X) X = X.map(i => n - 1 - i); }
  const curvOf = (i, s = 3) => { const a = p[(i - s + n) % n], b = p[i], c = p[(i + s) % n]; return wrapA(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])) / (s * 2); };
  const cyc = (a, b) => Math.min(Math.abs(a - b), n - Math.abs(a - b)), kk = Float32Array.from({ length: n }, (_, i) => curvOf(i));
  let best = 0, bl = -1; for (let i = 0; i < n; i++) { if (Math.abs(kk[i]) < 0.011) continue; let l = 0; while (l < n && Math.abs(kk[(i + 1 + l) % n]) < 0.011) l++; let v = l; for (let j = 0; j < l; j += 4) if (X && (cyc((i + j) % n, X[0]) < 50 || cyc((i + j) % n, X[1]) < 30)) v -= 6; if (v > bl) { bl = v; best = (i + Math.min(Math.max(2, l - 3), Math.max(28, Math.round(l * 0.42)))) % n; } }
  if (S) best = Math.round((S.rev ? 1 - S.start : S.start) * n) % n; // the real start line
  p = p.slice(best).concat(p.slice(0, best)); if (X) X = X.map(i => (i - best + n) % n);
  const F = () => new Float32Array(n), L = { seed, n, x: F(), z: F(), y: F(), tx: F(), tz: F(), slope: F(), curv: F(), line: F(), vmax: F(), deck: new Uint8Array(n), cross: null, river: null, hw: 8, wall: 12.5, kerb: 1.7, km: real?.km, country: real?.country };
  let len = 0; for (let i = 0; i < n; i++) { L.x[i] = p[i][0]; L.z[i] = p[i][1]; const a = p[(i - 1 + n) % n], b = p[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); L.tx[i] = dx / l; L.tz[i] = dz / l; len += Math.hypot(b[0] - p[i][0], b[1] - p[i][1]); }
  const step = L.step = len / n; L.len = len; for (let i = 0; i < n; i++) L.curv[i] = curvOf(i) / step;
  // elevation: rolling ground, then a flyover and a viaduct
  let amp = 6.4 * (real ? real.hills : 0.7 + r() * 1.3); const fq = 0.0062 / (0.55 + amp / 14), rise = (x, z) => smooth((fbm(x * fq + seed * 1.3, z * fq - seed * 0.7) - 0.28) / 0.46);
  { let steep = 0; for (let i = 0; i < n; i += 3) steep = Math.max(steep, Math.abs(rise(L.x[(i + 12) % n], L.z[(i + 12) % n]) - rise(L.x[i], L.z[i])) / (12 * step)); amp = Math.min(amp, 0.13 / Math.max(steep, 1e-4)); } // never steeper than a real hill climb
  L.base = (x, z) => 2.7 + rise(x, z) * amp;
  let y = Array.from({ length: n }, (_, i) => L.base(L.x[i], L.z[i]));
  if (S) { // measured heights, at the scale of the map with a little extra so hills read well from the car
    const M = S.z.length, at = u => { const f = (u % 1) * M, i = f | 0, t = f - i, a = S.z[(i - 1 + M) % M], b = S.z[i % M], c = S.z[(i + 1) % M], d = S.z[(i + 2) % M]; return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); };
    let k = len / (real.km * 1000) * (S.climb < 8 ? 1.7 : 1.5), steep = 0; for (let i = 0; i < n; i += 2) steep = Math.max(steep, Math.abs(at((i + 14) / n) - at(i / n)) / (14 * step)); k = Math.min(k, 0.22 / steep);
    y = y.map((_, i) => 2.7 + at(i / n) * k); L.alt = i => S.alt + (L.y[i] - 2.7) / k; L.survey = S; L.grade = len / (real.km * 1000) / k; L.names = S.names.map(([t, f]) => [t, Math.round(f * n) % n]).sort((a, b) => a[1] - b[1]);
    // the land around follows the road: nearby heights, weighted by distance, on a coarse grid
    const G = 14, pad = 130, x0 = Math.min(...L.x) - pad, z0 = Math.min(...L.z) - pad, nx = Math.ceil((Math.max(...L.x) + pad - x0) / G) + 1, nz = Math.ceil((Math.max(...L.z) + pad - z0) / G) + 1, H = new Float32Array(nx * nz), pts = []; for (let i = 0; i < n; i += 9) pts.push([L.x[i], L.z[i], y[i]]);
    for (let b = 0; b < nz; b++) for (let a = 0; a < nx; a++) { let w = 0, h = 0; for (const q of pts) { const d = (q[0] - x0 - a * G) ** 2 + (q[1] - z0 - b * G) ** 2, e = 1 / (d * d / 4e3 + d + 60); w += e; h += e * q[2]; } H[b * nx + a] = h / w; }
    L.base = (x, z) => { const a = clamp((x - x0) / G, 0, nx - 1.001), b = clamp((z - z0) / G, 0, nz - 1.001), i = a | 0, j = b | 0, u = a - i, v = b - j, q = j * nx + i; return (H[q] * (1 - u) + H[q + 1] * u) * (1 - v) + (H[q + nx] * (1 - u) + H[q + nx + 1] * u) * v; };
  } const blur = (w, it) => { for (let k = 0; k < it; k++) { let s = 0; for (let j = -w; j <= w; j++) s += y[(j + n) % n]; const o = new Array(n); for (let i = 0; i < n; i++) { o[i] = s / (2 * w + 1); s += y[(i + w + 1) % n] - y[(i - w + n) % n]; } y = o; } }; S ? blur(4, 2) : blur(9, 3);
  if (X) { let [o, u] = X; if (y[u] > y[o]) [o, u] = [u, o]; const up = DECK_GAP - (y[o] - y[u]), flat = 19 / step, ramp = 84 / step; L.cross = [o, u]; for (let i = 0; i < n; i++) { const h = up * smooth(1 - (cyc(i, o) - flat) / ramp); y[i] += h; if (h > 2.6) L.deck[i] = 1; } }
  let rv = null, rs = 0.55; const half = Math.round((22 + r() * 9) / step); if (!S) for (let i = 50; i < n - 60; i += 3) { if (X && (cyc(i, X[0]) < 88 || cyc(i, X[1]) < 62)) continue; let m = 0; for (let j = -half; j <= half; j++) m += Math.abs(L.curv[(i + j + n) % n]); m = m * step + r() * 0.12; if (m < rs) { let ok = true; for (let q = 0; q < n && ok; q += 3) if (cyc(q, i) > 40 && (L.x[q] - L.x[i]) ** 2 + (L.z[q] - L.z[i]) ** 2 < 52 * 52) ok = false; if (ok) { rs = m; rv = i; } } }
  if (rv !== null) { L.river = { i: rv, half }; for (let i = 0; i < n; i++) { const d = cyc(i, rv); y[i] += 2.2 * smooth(1 - (d - half) / 34); if (d <= half) L.deck[i] = 2; } }
  blur(3, 2); L.y.set(y); for (let i = 0; i < n; i++) L.slope[i] = (y[(i + 1) % n] - y[(i - 1 + n) % n]) / (2 * step);
  racingLine(L);
  L.name = real ? real.name : PREFIX[Math.floor(r() * PREFIX.length)] + ' ' + SUFFIX[Math.floor(r() * SUFFIX.length)];
  L.minX = Math.min(...L.x); L.maxX = Math.max(...L.x); L.minZ = Math.min(...L.z); L.maxZ = Math.max(...L.z);
  layouts.set(seed, L); return L;
}

// ---------------------------------------------------------------- session-long materials (compiled once)
const cloudShade = 'diffuseColor.rgb*=1.-cloud(vWp.xz,uT)*uCloud;';
const wp = ['#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;'];
const std = o => new THREE.MeshStandardMaterial(o);
const speck = (base, lo, hi, n, s = 2) => canvasTex(512, 512, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = lo + Math.random() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},.5)`; g.fillRect(Math.random() * w, Math.random() * h, s, s + Math.random() * 2); } }, { repeat: true });
let M = null;
function materials() {
  if (M) return M; M = {};
  const gd = speck('#e2e2e2', 160, 255, 22000, 2); gd.userData.shared = true;
  M.kCity = { value: 0 }; M.kPlain = { value: new THREE.Vector4(0, 0, 1e-3, 1e-3) };
  M.ground = patch(std({ vertexColors: true, map: gd, bumpMap: gd, bumpScale: 1.4, roughness: 0.94 }), 'ground', { ...ENV, uCity: M.kCity, uPlain: M.kPlain }, sh => {
    sh.vertexShader = 'varying vec3 vWp;\n' + swap(sh.vertexShader, [wp]);
    sh.fragmentShader = 'uniform float uCloud,uT,uCity,uVox,uWet;uniform vec4 uPlain;varying vec3 vWp;\n' + NOISE + swap(sh.fragmentShader, [['#include <color_fragment>', `#include <color_fragment>
      vec2 gp=uVox>.5?floor(vWp.xz)+.5:vWp.xz;float big=vn(gp*.045)*.6+vn(gp*.21)*.4;diffuseColor.rgb*=.78+big*.42;
      if(uCity>1.5){vec2 aw=fwidth(vWp.xz)+.01;float gy=smoothstep(.05,.015,max(max(abs(diffuseColor.r-diffuseColor.g),abs(diffuseColor.g-diffuseColor.b))-.03,0.))*smoothstep(.5,.12,aw.x);vec2 sl=vWp.xz/vec2(2.4,1.2);sl.x+=.5*mod(floor(sl.y),2.);vec2 e=abs(fract(sl)-.5);diffuseColor.rgb*=1.-gy*(.22*smoothstep(.478,.492,max(e.x,e.y))+.1*(h2(floor(sl))-.5));}
      else if(uCity>.5&&vWp.y>.9&&length((vWp.xz-uPlain.xy)/uPlain.zw)>1.){vec2 c=mod(vWp.xz+vec2(4.),34.)-4.;vec2 aw=fwidth(vWp.xz)+.02;float rd=max(1.-smoothstep(4.-aw.x,4.+aw.x,abs(c.x)),1.-smoothstep(4.-aw.y,4.+aw.y,abs(c.y)));vec2 tl=abs(fract(vWp.xz/2.)-.5);
        vec3 pave=vec3(.44,.46,.49)*(.86+.22*big)*(1.-.25*smoothstep(.47,.49,max(tl.x,tl.y))*smoothstep(.5,.1,aw.x));vec3 tar=vec3(.085,.09,.1)*(.8+.4*big);
        float dsh=(1.-smoothstep(.09,.09+aw.x,abs(c.x)))*step(.5,fract(vWp.z/5.))*step(4.6,abs(c.y))+(1.-smoothstep(.09,.09+aw.y,abs(c.y)))*step(.5,fract(vWp.x/5.))*step(4.6,abs(c.x));
        float zeb=step(.5,fract(vWp.x*.8))*step(abs(c.x),3.6)*step(4.3,abs(c.y))*step(abs(c.y),6.6)+step(.5,fract(vWp.z*.8))*step(abs(c.y),3.6)*step(4.3,abs(c.x))*step(abs(c.x),6.6);
        diffuseColor.rgb=mix(pave,tar+vec3(.75)*clamp(dsh+zeb*.9,0.,1.),rd);}
      if(vWp.y>16.){float st=vn(vec2(vWp.y*.5+vn(vWp.xz*.05)*5.,vn(vWp.xz*.02)*7.));diffuseColor.rgb*=mix(1.,.72+.5*st,smoothstep(16.,40.,vWp.y)*.8);}
      ${cloudShade}diffuseColor.rgb*=1.-uWet*.22;`], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.5,uWet*.6);']]);
  });
  const asp = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#43464c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90000; i++) { const v = 34 + Math.random() * 74 | 0; g.fillStyle = `rgba(${v},${v},${v + 5},.6)`; g.fillRect(Math.random() * w, Math.random() * h, 1.7, 1.7); }
    for (let i = 0; i < 3; i++) { g.strokeStyle = 'rgba(24,24,28,.3)'; g.lineWidth = 1.5; g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += (Math.random() - 0.5) * 60, y += 22 + Math.random() * 30); g.stroke(); }
    
  }, { repeat: true }); asp.userData.shared = true;
  M.road = patch(std({ map: asp, bumpMap: asp, bumpScale: 0.8, roughness: 0.8 }), 'road', ENV, sh => {
    sh.vertexShader = 'varying vec3 vWp;varying vec2 vRd;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', wp[1] + '\nvRd=uv;']]);
    sh.fragmentShader = `uniform float uWet,uRain,uCloud,uT,uSnow,uReflOn,uHalf;uniform vec2 uTunR;uniform sampler2D uRefl;uniform mat4 uReflM;varying vec3 vWp;varying vec2 vRd;\n` + NOISE + swap(sh.fragmentShader, [['#include <color_fragment>', `#include <color_fragment>
      float lat=(vRd.x-.5)*2.*uHalf,ax=fwidth(lat)+.012,pud=smoothstep(.52,.72,vn(vWp.xz*.11)*.7+vn(vWp.xz*.31)*.3)*uWet;
      float rip=0.;if(uRain>.02&&ax<.05&&uTunR.x>-1.){for(int k=0;k<2;k++){vec2 g=vWp.xz*(k==0?4.1:6.3)+float(k)*5.3,c0=floor(g),f0=g-c0-.5;float h0=h2(c0),t0=fract(uT*(1.5+h0*.6)+h0*9.);float d0=length(f0-(vec2(h2(c0+3.1),h2(c0+7.7))-.5)*.5);rip+=smoothstep(.06,0.,abs(d0-t0*.4))*(1.-t0)*step(h0,uRain*1.05);}rip*=smoothstep(.05,.02,ax);} /* drops landing: rings that spread and fade */
      float rub=exp(-pow((abs(lat)-1.7)/1.15,2.))*(.55+.45*vn(vec2(lat*2.,vRd.y*3.)));diffuseColor.rgb*=(.86+.3*vn(vWp.xz*.13))*(1.-.42*rub);
      float el=smoothstep(uHalf-.42-ax,uHalf-.42,abs(lat))*(1.-smoothstep(uHalf-.14,uHalf-.14+ax,abs(lat)));float tun=smoothstep(uTunR.x,uTunR.x+.5,vRd.y)*(1.-smoothstep(uTunR.y-.5,uTunR.y,vRd.y));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.87,.88)*(.82+.2*vn(vWp.xz*2.)),el*.95);
      diffuseColor.rgb+=vec3(.20,.23,.27)*rip*(1.-tun)*uRain;diffuseColor.rgb*=(1.-uWet*.38-pud*.25)*(1.-cloud(vWp.xz,uT)*uCloud);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,1.),uSnow*(1.-tun)*.75*smoothstep(.5,.78,vn(vWp.xz*.16)*.6+vn(vWp.xz*.7)*.4)*(1.-rub*.8));`],
    ['#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nif(tun>0.){float lp=abs(fract(vRd.y*17./9.)-.5)*9.;totalEmissiveRadiance+=vec3(1.,.72,.4)*tun*.13*exp(-lat*lat*.035)*exp(-lp*lp*.09);diffuseColor.rgb*=mix(1.,.55,tun);}`],
    ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor-el*.2,.26,uWet),.03,pud);'],
    ['#include <opaque_fragment>', `if(uReflOn>.5&&uWet>.05){vec4 q=uReflM*vec4(vWp,1.);vec2 ru=q.xy/q.w;float rp=vn(vWp.xz*2.2+uT*3.)-.5;ru+=(rp+rip*.9)*mix(.012,.005,pud);vec4 R=texture2D(uRefl,ru)*.5+texture2D(uRefl,ru+vec2(.004,.007)*(1.-pud))*.25+texture2D(uRefl,ru-vec2(.004,.007)*(1.-pud))*.25;float k=uWet*mix(.3,.85,pud);outgoingLight=outgoingLight*(1.-clamp(R.a,0.,1.)*k)+min(R.rgb,vec3(6.))*k;}\n#include <opaque_fragment>`]]);
  });
  const vt = speck('#dcdcdc', 140, 255, 20000, 2); vt.userData.shared = true;
  M.verge = patch(std({ vertexColors: true, map: vt, bumpMap: vt, bumpScale: 1.5, roughness: 0.96 }), 'verge', ENV, sh => { sh.vertexShader = 'varying vec3 vWp;varying vec2 vRd;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', wp[1] + '\nvRd=uv;']]); sh.fragmentShader = 'uniform float uCloud,uT,uWet,uSnow;varying vec3 vWp;varying vec2 vRd;\n' + NOISE + swap(sh.fragmentShader, [['#include <color_fragment>', `#include <color_fragment>\nfloat mow=step(.5,fract(vRd.y*.5));float green=step(diffuseColor.r,diffuseColor.g);diffuseColor.rgb*=(.8+vn(vWp.xz*.35)*.36)*mix(1.,.9+.2*mow,green);${cloudShade}diffuseColor.rgb*=1.-uWet*.22;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.94,1.),uSnow*.6);`]]); });
  M.kerbTex = canvasTex(32, 128, () => {}, { repeat: true }); M.kerbTex.userData.shared = true;
  M.kerb = patch(std({ map: M.kerbTex, roughness: 0.5, side: THREE.DoubleSide }), 'kerb', ENV, sh => { sh.vertexShader = 'varying vec3 vWp;\n' + swap(sh.vertexShader, [wp]); sh.fragmentShader = 'uniform float uCloud,uT,uWet;varying vec3 vWp;\n' + NOISE + swap(sh.fragmentShader, [['#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb*=.86+.2*vn(vWp.xz*3.);${cloudShade}`], ['#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.15,uWet);']]); });
  const ft = canvasTex(64, 64, g => { g.clearRect(0, 0, 64, 64); g.strokeStyle = 'rgba(214,222,230,.95)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); }, { repeat: true }); ft.userData.shared = true;
  M.fence = std({ map: ft, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 }); M.fence.userData.shared = true;
  M.glow = new THREE.MeshBasicMaterial({ map: radialTex([[0, 'rgba(255,230,180,1)'], [0.45, 'rgba(255,210,150,.35)'], [1, 'rgba(0,0,0,0)']], 128), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }); M.glow.userData.shared = true;
  M.crowd = patch(std({ vertexColors: true, roughness: 0.8 }), 'crowd', ENV, sh => { sh.vertexShader = 'uniform float uT;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', `#include <begin_vertex>\nfloat ph=instanceMatrix[3].x*1.7+instanceMatrix[3].z*2.3;float hop=max(0.,sin(uT*6.5+ph))*step(.35,fract(ph*.37));transformed.y+=hop*.22;if(position.y>1.02&&abs(position.x)>.2){transformed.x+=sin(uT*8.+ph)*.09;transformed.y+=hop*.12;}`]]); });
  M.flag = patch(std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), 'flag', ENV, sh => { sh.vertexShader = 'uniform float uT;\n' + swap(sh.vertexShader, [['#include <begin_vertex>', '#include <begin_vertex>\nfloat fx=max(0.,position.x);float fp=instanceMatrix[3].x+instanceMatrix[3].z;transformed.z+=sin(position.x*2.6-uT*7.+fp)*.2*fx;transformed.y+=sin(position.x*1.9-uT*5.+fp)*.08*fx;']]); });
  M.skid = new THREE.MeshBasicMaterial({ color: 0x08080a, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 }); M.skid.userData.shared = true;
  M.tyre = std({ vertexColors: true, roughness: 0.85 }); M.tyre.userData.shared = true;
  M.lampTex = radialTex([[0, 'rgba(60,255,210,.9)'], [1, 'rgba(0,255,200,0)']]); M.lampTex.userData.shared = true;
  M.pick = std({ color: 0x20ffd0, emissive: 0x14e0b0, emissiveIntensity: 2.2, roughness: 0.2 }); M.pick.userData.shared = true;
  M.pickGlow = new THREE.SpriteMaterial({ map: M.lampTex, blending: THREE.AdditiveBlending, depthWrite: false }); M.pickGlow.userData.shared = true;
  return M;
}
// ---------------------------------------------------------------- water & lava
const wVert = `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}`;
const wFrag = `uniform float time,rain,uVox;uniform vec3 sunDir,sunCol,sky,hor,deep,shallow;uniform sampler2D hmap;uniform vec4 bounds;uniform vec3 heli;uniform sampler2D refl;uniform mat4 reflM;uniform float reflOn,cloudK;varying vec3 vW;
#include <fog_pars_fragment>
${NOISE}
float wave(vec2 p){float h=vn(p*.16+vec2(time*.35,time*.21))*.9+vn(p*.41-vec2(time*.5,-time*.33))*.4+vn(p*1.1+time*.7)*.14;float d=distance(p,heli.xy);h+=sin(d*1.4-time*14.)*.22*heli.z*smoothstep(22.,2.,d);
  if(rain>0.01){vec2 c=floor(p*.55);vec2 o=vec2(h2(c),h2(c+7.3));float t=fract(time*1.3+h2(c+3.1));float r=distance(fract(p*.55),o*.6+.2);h+=sin((r-t*.5)*46.)*smoothstep(.09,0.,abs(r-t*.5))*(1.-t)*.16*rain;}return h;}
void main(){vec2 p=vW.xz;if(uVox>.5)p=floor(p/1.2)*1.2+.6;vec2 ub=(p-bounds.xy)/bounds.zw;float gy=(ub.x<0.||ub.x>1.||ub.y<0.||ub.y>1.)?-4.:texture2D(hmap,ub).r;float depth=clamp(-gy/3.2,0.,1.);
#ifdef LAVA
  float lg=1.-depth;vec2 q=p*.09+vec2(vn(p*.05+time*.04),vn(p*.05+9.-time*.03))*2.4+vec2(time*.05,0.);float a1=abs(vn(q)*2.-1.),b1=abs(vn(q*2.3+4.)*2.-1.),crack=pow(1.-min(a1,b1*1.25),7.);
  float hot=clamp(crack+smoothstep(.55,.98,lg)*.75+vn(p*.3-time*.2)*.12,0.,1.);vec3 lc=mix(vec3(.035,.012,.01),vec3(1.7,.16,.01),smoothstep(.05,.5,hot));lc=mix(lc,vec3(4.6,1.7,.22),smoothstep(.5,1.,hot));gl_FragColor=vec4(lc*(.85+.25*sin(time*1.3+vn(p*.1)*9.)),1.);
#else
  float dist=distance(cameraPosition,vW),e=.35;float h=wave(p);float ns=mix(.75,2.2,smoothstep(120.,520.,dist));vec3 n=normalize(vec3(h-wave(p+vec2(e,0.)),e*ns,h-wave(p+vec2(0.,e))));
  vec3 v=normalize(cameraPosition-vW);float fres=.03+.97*pow(1.-max(dot(n,v),0.),5.);vec3 r=reflect(-v,n);r.y=abs(r.y);
  vec3 col=mix(shallow,deep,smoothstep(.12,.95,depth));col*=(.35+.65*clamp(dot(n,sunDir)*sunCol,0.,1.5))*(.72+.5*smoothstep(.35,1.05,h));
  float cs=pow(1.-abs(vn(p*.55+vec2(time*.4,-time*.3))*2.-1.),6.)+pow(1.-abs(vn(p*.8-vec2(time*.3,time*.45))*2.-1.),6.);col+=shallow*cs*.35*smoothstep(.75,.1,depth)*sunCol;col*=1.-cloud(p,time)*cloudK*.8;
  vec3 sk=mix(hor,sky,pow(clamp(r.y,0.,1.),.5));vec3 rf=sk;if(reflOn>.5){vec4 q=reflM*vec4(vW.x,0.,vW.z,1.);vec4 R=texture2D(refl,q.xy/q.w+n.xz*.035);rf=mix(rf,R.rgb/max(R.a,.2),clamp(R.a,0.,1.));fres=max(fres,R.a*.3);}
  col=mix(col,min(rf,vec3(6.)),clamp(fres,0.,.92));col+=sunCol*pow(max(dot(r,sunDir),0.),260.)*2.2;
  float fo=smoothstep(.2,.03,depth)*(.5+.5*sin(depth*52.-time*2.2+vn(p*.5)*5.))+smoothstep(.05,.0,depth);col=mix(col,vec3(.93,.97,1.)*(.35+.65*sunCol),clamp(fo,0.,1.)*.85);gl_FragColor=vec4(col,mix(.7,.98,smoothstep(0.,.45,depth)));
#endif
#include <fog_fragment>
#include <colorspace_fragment>
}`;
const waters = {};
function waterMat(lava) {
  return waters[lava] ||= (() => { const m = new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { time: { value: 0 }, rain: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, sky: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, shallow: { value: new THREE.Color() }, hmap: { value: null }, bounds: { value: new THREE.Vector4() }, heli: { value: new THREE.Vector3() } }]), vertexShader: wVert, fragmentShader: wFrag, fog: true, transparent: !lava, defines: lava ? { LAVA: 1 } : {} }); Object.assign(m.uniforms, { uNz: NZ, refl: ENV.uRefl, reflM: ENV.uReflM, reflOn: ENV.uReflOn, cloudK: ENV.uCloud, uVox: ENV.uVox }); m.userData.shared = true; return m; })();
}

const CELL = 3;
export class Track {
  static async create(seed, themeKey, style, opts = {}, onStep = () => {}, yieldNow = nextFrame) {
    const t = new (SPECIAL[seed]?.Track || VENUES[seed] || Track)(seed, themeKey, style, opts), phases = ['buildField', 'buildTerrain', 'buildGrass', 'buildRoad', 'buildBridges', 'buildBarriers', 'buildVenue', 'buildScenery', 'buildTrees', 'buildExtras', 'buildPack'];
    // work is cut into slices of about 10ms, so taps are answered while a circuit is being built
    let t0 = performance.now(); let tf = t0; const soft = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }), breathe = async () => { const n = performance.now(); if (!yieldNow || n - t0 < 10) return; if (n - tf > 45) { await yieldNow(); tf = performance.now(); } else await soft(); t0 = performance.now(); };
    for (let i = 0; i < phases.length; i++) { const run = t[phases[i]](); if (run?.next) while (!run.next().done) await breathe(); onStep((i + 1) / phases.length); await breathe(); }
    return t;
  }
  constructor(seed, themeKey, style, opts) {
    this.L = generateLayout(seed); setWidths(this.L); this.theme = THEMES[themeKey]; this.themeKey = themeKey; this.style = style; this.vox = style === 'voxel'; this.opts = opts;
    this.group = new THREE.Group(); this.flat = new THREE.Group(); this.group.add(this.flat); this.r = rng(seed * 31 + 5); this.anim = []; this.boats = []; this.trees = []; this.M = materials(); this.used = []; ENV.uVox.value = this.vox ? 1 : 0; this.M.kCity.value = themeKey === 'city' ? 1 : themeKey === 'monaco' ? 2 : 0;
  }
  dispose() { this.group.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); const m = o.material; if (m && !Array.isArray(m) && !m.userData.shared) { m.map?.dispose(); m.dispose(); } }); this.hmap?.dispose(); this.packTable?.dispose(); }

  // distance and blended height of the circuit, splatted into a grid in one pass
  buildField() {
    const L = this.L, pad = 110, x0 = this.fx = L.minX - pad, z0 = this.fz = L.minZ - pad, nx = this.nx = Math.ceil((L.maxX - L.minX + pad * 2) / CELL) + 1, nz = this.nz = Math.ceil((L.maxZ - L.minZ + pad * 2) / CELL) + 1;
    const D = this.D = new Float32Array(nx * nz).fill(90 * 90), DA = this.DA = new Float32Array(nx * nz).fill(90 * 90), W = new Float32Array(nx * nz), Y = this.Y = new Float32Array(nx * nz), R = 84, CP = this.CP = new Float32Array(nx * nz).fill(70); const inDeck = i => { let a = 0; while (a < 7 && L.deck[(i + a + 1) % L.n] && L.deck[(i - a - 1 + L.n) % L.n]) a++; return a; };
    for (let i = 0; i < L.n; i++) {
      const cx = (L.x[i] - x0) / CELL, cz = (L.z[i] - z0) / CELL, q = Math.ceil(R / CELL), dk = L.deck[i], cap = dk ? L.y[i] - 0.7 - 2.3 * Math.min(1, inDeck(i) / 5) : 0;
      for (let b = Math.max(0, Math.floor(cz - q)); b <= Math.min(nz - 1, cz + q); b++) for (let a = Math.max(0, Math.floor(cx - q)); a <= Math.min(nx - 1, cx + q); a++) { const dx = (a - cx) * CELL, dz = (b - cz) * CELL, d = dx * dx + dz * dz; if (d > R * R) continue; const k = b * nx + a; if (d < DA[k]) DA[k] = d; if (dk) { if (d < 380 && cap < CP[k]) CP[k] = cap; continue; } if (d < D[k]) D[k] = d; const w = 1 / (this.sharp ? d * d * d + 400 : d * d + 60); W[k] += w; Y[k] += w * L.y[i]; }
    }
    for (let k = 0; k < D.length; k++) { D[k] = Math.sqrt(D[k]); DA[k] = Math.sqrt(DA[k]); Y[k] = W[k] ? Y[k] / W[k] : 4; }
    if (L.river) { const i = L.river.i; this.rv = { x: L.x[i], z: L.z[i], tx: L.tx[i], tz: L.tz[i], w: L.river.half * L.step - 3 }; }
  }
  samp(A, x, z, def) { const a = (x - this.fx) / CELL, b = (z - this.fz) / CELL; if (a < 0 || b < 0 || a >= this.nx - 1 || b >= this.nz - 1) return def; const i = a | 0, j = b | 0, u = a - i, v = b - j, k = j * this.nx + i; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + this.nx] * (1 - u) + A[k + this.nx + 1] * u) * v; }
  dist(x, z) { return this.samp(this.DA, x, z, 90); }
  heightAt(x, z) { const h = this.rawHeight(x, z); return this.samp(this.DA, x, z, 90) < 24 ? Math.min(h, this.samp(this.CP, x, z, 70)) : h; }
  rawHeight(x, z) {
    const L = this.L, th = this.theme, d = this.samp(this.D, x, z, 90), n = fbm(x * 0.012 + L.seed * 3.7, z * 0.012 - L.seed);
    let h = L.base(x, z); const off = smooth((d - WALL - 16) / 40);
    h += th.relief * off * smooth((th.lake - 0.02 - n) / 0.2) * (fbm(x * 0.027 + 7, z * 0.027 + L.seed) * 1.2 - 0.1);
    const cx = Math.max(0, L.minX - 120 - x, x - L.maxX - 120), cz = Math.max(0, L.minZ - 90 - z, th.ocean ? 0 : z - L.maxZ - 150), fd = Math.hypot(cx, cz);
    if (fd > 0 && th.far) { const m = fbm(x * 0.0034 + 3, z * 0.0034 + 9), rg = 1 - Math.sqrt((m * 2 - 1) ** 2 + 0.006); h += smooth(fd / 420) * th.far * (0.1 + Math.pow(rg, 1.6) * 1.25 + fbm(x * 0.016, z * 0.016 + 5) * 0.22); }
    let sink = smooth((n - th.lake) / 0.07);
    if (th.ocean) { const e = L.maxZ + 44 + (noise(x * 0.03, 4.2) - 0.5) * 26; sink = Math.max(sink, smooth((z - e) / 20)); }
    if (this.rv) { const q = this.rv, dx = x - q.x, dz = z - q.z, a = dx * q.tx + dz * q.tz, b = -dx * q.tz + dz * q.tx, m = Math.sin(b * 0.03 + L.seed) * 9 * smooth((Math.abs(b) - 18) / 40); sink = Math.max(sink, smooth((q.w - Math.abs(a + m)) / 11) * smooth((190 - Math.abs(b)) / 60)); }
    h = lerp(h, -4.2, sink * smooth((d - WALL - 3.5) / 13));
    if (d < WALL + 40) h = lerp(this.samp(this.Y, x, z, h) - 0.45, h, smooth((d - WALL - 2.2) / 30)); else return h;
    return sink > 0 && d > WALL + 3.5 ? Math.min(h, lerp(h, -4.2, sink * smooth((d - WALL - 3.5) / 13))) : h;
  }
  nearest(x, z, hint, range = 14) { const L = this.L; let bi = hint, bd = 1e12; for (let j = -range; j <= range; j++) { const k = (hint + j + L.n) % L.n, d = (L.x[k] - x) ** 2 + (L.z[k] - z) ** 2; if (d < bd) { bd = d; bi = k; } } return bi; }
  point(i, off, up = 0) { const L = this.L; i = ((Math.floor(i) % L.n) + L.n) % L.n; return { x: L.x[i] - L.tz[i] * off, z: L.z[i] + L.tx[i] * off, y: L.y[i] + up, h: Math.atan2(L.tx[i], L.tz[i]), i }; }
  roadY(i, x, z) { const L = this.L; return L.y[i] + L.slope[i] * ((x - L.x[i]) * L.tx[i] + (z - L.z[i]) * L.tz[i]); }
  // height of the surface as it is actually drawn: tarmac, kerbs and verge included
  surfaceY(i, x, z) {
    const L = this.L, n = L.n, a = (x - L.x[i]) * L.tx[i] + (z - L.z[i]) * L.tz[i], j = a >= 0 ? (i + 1) % n : (i - 1 + n) % n, f = Math.min(1.5, Math.abs(a) / L.step), o = Math.abs((x - L.x[i]) * -L.tz[i] + (z - L.z[i]) * L.tx[i]) - HALF_W;
    let h = 0.07; if (o > -0.12) { h = this.kerbed[i] ? o < 0.5 ? 0.08 + (o + 0.12) / 0.62 * 0.09 : o < KERB - 0.4 ? 0.17 : 0.17 - Math.min(1, (o - KERB + 0.4) / 0.4) * 0.12 : o > 0 ? 0.04 : 0.07; } return L.y[i] + (L.y[j] - L.y[i]) * f + h;
  }
  inTunnel(i) { const t = this.L.tunnel; return !!t && i >= t[0] && i <= t[1]; }
  free(x, z, clear) { return this.dist(x, z) > clear && this.heightAt(x, z) > 0.6; }
  freeBox(x, z, ry, w, d, clear = WALL + 2) { const s = Math.sin(ry), c = Math.cos(ry); let lo = 1e9, hi = -1e9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const px = x + c * a * w / 2 + s * b * d / 2, pz = z - s * a * w / 2 + c * b * d / 2; if (this.dist(px, pz) < clear) return null; const h = this.heightAt(px, pz); if (h < 0.7) return null; lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 3.4) return null; const R = Math.hypot(w, d) / 2; for (const u of this.used) if ((u[0] - x) ** 2 + (u[1] - z) ** 2 < (u[2] + R) ** 2 * 0.72) return null; return { y: lo, hi }; }
  take(x, z, r) { this.used.push([x, z, r]); }

  *buildTerrain() {
    const L = this.L, th = this.theme, axis = (a, b) => { const s = this.vox ? 3 : 3.3, v = []; for (let p = a; p <= b; p += s) v.push(p); let g = s, lo = a, hi = v[v.length - 1]; const left = [], right = []; while (g < 170) { g *= this.vox ? 1.24 : 1.13; left.unshift(lo -= g); right.push(hi += g); } return [...left, ...v, ...right]; };
    const X = axis(L.minX - (th.skirt || 78), L.maxX + (th.skirt || 78)), Z = axis(L.minZ - (th.skirt || 78), L.maxZ + (th.skirt || 82)), nx = X.length, nz = Z.length, H = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) H[j * nx + i] = this.heightAt(X[i], Z[j]); if (j % 6 === 5) yield; }
    const gA = new THREE.Color(th.grass[0]), gB = new THREE.Color(th.grass[1]), rk = new THREE.Color(th.rock), sd = new THREE.Color(th.sand), bed = new THREE.Color(th.bed), dt = new THREE.Color(th.dirt), snow = new THREE.Color('#f3f7fc'), c = new THREE.Color();
    const tint = (x, z, h, sl) => { if (this.tint) return this.tint(c, x, z, h, sl); const q = fbm(x * 0.022 + 5, z * 0.022); c.copy(gA).lerp(gB, smooth((q - 0.3) / 0.4)); c.lerp(dt, smooth((noise(x * 0.06, z * 0.06 + 40) - 0.68) / 0.2) * 0.6); c.lerp(rk, smooth((sl - 0.42) / 0.35)); if (h > (th.snow ?? 42) && !th.lava) c.lerp(snow, smooth((h - (th.snow ?? 42) - 4 - sl * 26) / 22)); if (h < 1.7) c.lerp(sd, smooth((1.7 - h) / 0.9)); if (h < -0.4) c.lerp(bed, smooth((-0.4 - h) / 2.6)); if (this.paint) this.paint(c, x, z, h, sl); return c; };
    const g = new THREE.BufferGeometry(), pos = [], col = [], uv = [], nor = [], blocks = new Map(), at2 = (i, j) => { const bs = 36, k = (i / bs | 0) + ',' + (j / bs | 0); return blocks.get(k) || blocks.set(k, []).get(k); };
    if (!this.vox) {
      for (let j = 0; j < nz; j++) { if (j % 6 === 5) yield; for (let i = 0; i < nx; i++) { const k = j * nx + i, h = H[k]; const sx = (H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)]) / (X[Math.min(nx - 1, i + 1)] - X[Math.max(0, i - 1)]), sz = (H[Math.min(nz - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i]) / (Z[Math.min(nz - 1, j + 1)] - Z[Math.max(0, j - 1)]); pos.push(X[i], h, Z[j]); const l = Math.hypot(sx, 1, sz); nor.push(-sx / l, 1 / l, -sz / l); uv.push(X[i] / 9, Z[j] / 9); tint(X[i], Z[j], h, Math.hypot(sx, sz)); col.push(c.r, c.g, c.b); if (i < nx - 1 && j < nz - 1) at2(i, j).push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1); } }
    } else { // stepped blocks
      const S = 0.75, B = new Float32Array((nx - 1) * (nz - 1)), at = (i, j) => i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1 ? -9 : B[j * (nx - 1) + i];
      for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) { const x = (X[i] + X[i + 1]) / 2, z = (Z[j] + Z[j + 1]) / 2, d = this.samp(this.D, x, z, 90), big = X[i + 1] - X[i] > 5; let h = Math.round(this.heightAt(x, z) / S) * S; if (big) h = Math.round(h / 3) * 3; if (d < WALL + 5) h = Math.min(H[j * nx + i], H[j * nx + i + 1], H[(j + 1) * nx + i], H[(j + 1) * nx + i + 1]) - 0.12; B[j * (nx - 1) + i] = h; }
      const Q = (a, b, cc, d, n, k) => { const o = pos.length / 3; for (const p of [a, b, cc, d]) { pos.push(...p); nor.push(...n); uv.push(p[0] / 9, p[2] / 9); col.push(c.r * k, c.g * k, c.b * k); } cur.push(o, o + 1, o + 2, o, o + 2, o + 3); }; let cur;
      for (let j = 0; j < nz - 1; j++) { if (j % 6 === 5) yield; for (let i = 0; i < nx - 1; i++) { cur = at2(i, j); const h = at(i, j), a = X[i], b = X[i + 1], p = Z[j], q = Z[j + 1], x = (a + b) / 2, z = (p + q) / 2; tint(x, z, h, 0); const v = 0.92 + noise(i * 3.7, j * 5.1) * 0.16; Q([a, h, p], [a, h, q], [b, h, q], [b, h, p], [0, 1, 0], v); const side = (o, p1, p2, n) => { if (o < h - 0.01) { if (h > 0.5) c.lerp(dt, 0.55); Q([p1[0], o, p1[1]], [p2[0], o, p2[1]], [p2[0], h, p2[1]], [p1[0], h, p1[1]], n, v * 0.9); tint(x, z, h, 0); } }; side(at(i + 1, j), [b, q], [b, p], [1, 0, 0]); side(at(i - 1, j), [a, p], [a, q], [-1, 0, 0]); side(at(i, j + 1), [a, q], [b, q], [0, 0, 1]); side(at(i, j - 1), [b, p], [a, p], [0, 0, -1]); } }
    }
    const f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); f('position', pos, 3); f('normal', nor, 3); f('uv', uv, 2); f('color', col, 3);
    yield; for (const ix of blocks.values()) { const b = new THREE.BufferGeometry(); for (const n of ['position', 'normal', 'uv', 'color']) b.setAttribute(n, g.attributes[n]); b.setIndex(ix); const bx = new THREE.Box3(), v = new THREE.Vector3(); for (let q = 0; q < ix.length; q += 3) bx.expandByPoint(v.fromArray(pos, ix[q] * 3)); b.boundingSphere = bx.getBoundingSphere(new THREE.Sphere()); b.boundingSphere.radius += 6; const m = new THREE.Mesh(b, this.M.ground); m.receiveShadow = true; m.matrixAutoUpdate = false; this.flat.add(m); }
    // height and planting mask for water depth and grass
    yield; const hd = new Uint16Array(this.nx * this.nz * 4), hf = THREE.DataUtils.toHalfFloat; for (let j = 0; j < this.nz; j++, j % 8 || (yield)) for (let i = 0; i < this.nx; i++) { const k = j * this.nx + i, h = this.heightAt(this.fx + i * CELL, this.fz + j * CELL); hd[k * 4] = hf(h); hd[k * 4 + 1] = hf(this.DA[k] > WALL + 2.2 && h > 1.5 ? 1 : 0); hd[k * 4 + 3] = hf(1); }
    const t = this.hmap = new THREE.DataTexture(hd, this.nx, this.nz, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.bnd = new THREE.Vector4(this.fx - CELL / 2, this.fz - CELL / 2, this.nx * CELL, this.nz * CELL);
    const wm = this.waterMat = waterMat(!!th.lava), u = wm.uniforms; u.hmap.value = t; u.bounds.value.copy(this.bnd); u.deep.value.set(this.themeKey === 'city' ? '#0b4a78' : this.themeKey === 'alpine' ? '#0f5788' : '#077a9c'); u.shallow.value.set(this.themeKey === 'city' ? '#1a6a86' : this.themeKey === 'alpine' ? '#5fb8cf' : '#2cc9b8');
    const wg = new THREE.PlaneGeometry(5200, 5200); wg.rotateX(-Math.PI / 2); const w = new THREE.Mesh(wg, wm); w.position.set((L.minX + L.maxX) / 2, 0, (L.minZ + L.maxZ) / 2); w.renderOrder = -1; this.flat.add(w); this.hasWater = true;
  }

  buildGrass() {
    const th = this.theme; this.grass = null; if (!th.tuft || this.vox) return;
    const N = Math.round(80000 * Math.min(1, th.tuft)), pos = [], tip = [], r = Math.random;
    for (let b = 0; b < 6; b++) { const a = b / 6 * TAU + r(), lean = 0.3 + r() * 0.4, w = 0.07, h = 0.5 + r() * 0.42, c = Math.cos(a), s = Math.sin(a), ox = c * 0.12, oz = s * 0.12; pos.push(ox - s * w, 0, oz + c * w, ox + s * w, 0, oz - c * w, ox + c * lean, h, oz + s * lean); tip.push(0, 0, 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('tip', new THREE.Float32BufferAttribute(tip, 1));
    const rnd = new Float32Array(N * 4); for (let i = 0; i < rnd.length; i++) rnd[i] = r(); g.setAttribute('rnd', new THREE.InstancedBufferAttribute(rnd, 4)); g.instanceCount = 0;
    const U = this.M.grassU ||= { focus: { value: new THREE.Vector2() }, span: { value: 150 }, wind: { value: 1 }, heli: { value: new THREE.Vector2(1e5, 0) }, hmap: { value: null }, bnd: { value: new THREE.Vector4() }, gA: { value: new THREE.Color() }, gB: { value: new THREE.Color() }, gF: { value: new THREE.Color() } };
    this.grassU = U; U.hmap.value = this.hmap; U.bnd.value.copy(this.bnd); U.gA.value.set(th.grass[0]).multiplyScalar(0.62); U.gB.value.set(th.grass[1]).lerp(new THREE.Color('#e8ff9a'), 0.12).multiplyScalar(1.1); U.gF.value.set(th.flower || th.grass[1]);
    const m = this.M.grass ||= patch(std({ side: THREE.DoubleSide, roughness: 0.8 }), 'grass', { ...ENV, ...U }, sh => {
      sh.vertexShader = `attribute float tip;attribute vec4 rnd;uniform vec2 focus,heli;uniform float span,wind,uT;uniform sampler2D hmap;uniform vec4 bnd;varying vec4 vG;varying vec2 vP;\n` + NOISE + swap(sh.vertexShader, [['#include <begin_vertex>', `vec2 gp=focus+mod(rnd.xy*span-focus+span*.5,span)-span*.5;vec4 hm=texture2D(hmap,(gp-bnd.xy)/bnd.zw);
        float gs=step(.97,hm.g)*(.55+rnd.z*.9)*smoothstep(span*.5,span*.42,length(gp-focus));gs*=(.4+vn(gp*.09)*1.)*.8;float ca=cos(rnd.w*6.28),sa=sin(rnd.w*6.28);vec3 transformed=vec3(position.x*ca-position.z*sa,position.y,position.x*sa+position.z*ca)*gs*vec3(1.35,1.1,1.35);
        float gust=vn(gp*.05-uT*vec2(1.3,.6)*wind);transformed.xz+=tip*gs*vec2(.6,.3)*(gust*1.3-.35+sin(uT*4.+rnd.z*20.)*.12)*wind;vec2 hd=gp-heli;float hl=length(hd);transformed.xz+=tip*gs*normalize(hd+.001)*smoothstep(15.,2.,hl)*(.7+.3*sin(hl*2.-uT*22.));
        transformed+=vec3(gp.x,hm.r-.05,gp.y);vG=vec4(tip,rnd.z,gust,step(.94,fract(rnd.w*7.3)));vP=gp;`]]);
      sh.fragmentShader = 'uniform vec3 gA,gB,gF;uniform float uCloud,uT,uSnow;varying vec4 vG;varying vec2 vP;\n' + NOISE + swap(sh.fragmentShader, [['#include <color_fragment>', `diffuseColor.rgb=mix(gA,gB*(.8+vG.y*.4+vG.z*.25),vG.x);diffuseColor.rgb=mix(diffuseColor.rgb,gF,vG.w*smoothstep(.55,.8,vG.x));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.94,1.),uSnow*vG.x*.8);diffuseColor.rgb*=1.-cloud(vP,uT)*uCloud;`], ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);']]);
    });
    const mesh = this.grass = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; this.grassMax = N; this.flat.add(mesh);
  }
  setDetail(l) {
    if (this.grass) { this.grass.geometry.instanceCount = Math.min(this.grassMax, Math.round(l.grass * this.theme.tuft)); this.grass.visible = l.grass > 0; }
    for (const m of this.trees) m.geometry.setDrawRange(0, m.geometry.userData.cards ? Math.round(m.geometry.userData.cards * l.leaf) * 6 : Infinity);
    if (this.fence) this.fence.visible = l.fence; for (const m of this.crowd?.userData.parts || []) m.count = Math.round(m.userData.full * l.crowd);
  }

  // push a cross-section along the circuit: prof is [offset, height] pairs
  sweep(prof, o = {}) {
    const L = this.L, n = L.n, a = o.from ?? 0, b = o.to ?? n, pos = [], uv = [], col = [], idx = [], c = new THREE.Color(), st = o.step || 1; let acc = 0;
    for (let s = 0; s < prof.length - 1; s++) {
      const len = Math.hypot(prof[s + 1][0] - prof[s][0], prof[s + 1][1] - prof[s][1]) || 1; const base = pos.length / 3; let row = 0;
      for (let i = a; i <= b; i += st) {
        const k = ((i % n) + n) % n;
        for (let e = 0; e < 2; e++) { const [of, h0] = prof[s + e], oo = typeof of === 'function' ? of(k) : of, hy = typeof h0 === 'function' ? h0(k) : h0; pos.push(L.x[k] - L.tz[k] * oo, L.y[k] + hy, L.z[k] + L.tx[k] * oo); uv.push(o.wide ? (oo + HALF_W) / (HALF_W * 2) : (acc + e * len) / (o.uW || 1), i * L.step / (o.uL || 1)); if (o.color) { c.set(o.color(k, i)).multiplyScalar(o.gain || 1); col.push(c.r, c.g, c.b); } }
        if (i + st <= b && (!o.mask || (o.mask(k) && o.mask((k + st) % n)))) { const q = base + row * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } row++;
      } acc += len;
    }
    const g = new THREE.BufferGeometry(), f = (nm, v, z) => g.setAttribute(nm, new THREE.Float32BufferAttribute(v, z)); f('position', pos, 3); f('uv', uv, 2); if (o.color) f('color', col, 3); g.setIndex(idx);
    if (o.mt !== undefined) f('mt', new Array(pos.length / 3).fill(o.mt), 1); g.computeVertexNormals();
    const m = new THREE.Mesh(g, o.mat || ARCH); m.receiveShadow = true; m.castShadow = !!o.cast; (o.flat === false ? this.group : this.flat).add(m); return m;
  }

  buildRoad() {
    { const L = this.L; this.kerbed = Uint8Array.from({ length: L.n }, (_, i) => { for (let j = -6; j <= 6; j += 3) if (Math.abs(L.curv[(i + j + L.n) % L.n]) > 0.011) return 1; return 0; }); }
    const L = this.L, th = this.theme, K = this.M.kerbTex, cg = K.image.getContext('2d'); cg.fillStyle = th.kerb[0]; cg.fillRect(0, 0, 32, 64); cg.fillStyle = th.kerb[1]; cg.fillRect(0, 64, 32, 64); K.needsUpdate = true;
    const corner = i => Math.abs(L.curv[i]) > 0.012, gc = new THREE.Color(th.grass[0]).lerp(new THREE.Color(th.grass[1]), 0.4), tc = new THREE.Color(th.sand).multiplyScalar(0.9), dk = new THREE.Color('#9aa0a5');
    const vc = i => L.deck[i] ? dk : corner(i) ? tc : gc;
    for (const s of [-1, 1]) { this.sweep(s > 0 ? [[HALF_W, 0.04], [WALL + 1.6, 0.02]] : [[-WALL - 1.6, 0.02], [-HALF_W, 0.04]], { mat: this.M.verge, color: vc, uW: 5, uL: 5 }); this.sweep([[s * (WALL + 1.6), 0.02], [s * (WALL + 2), -2.4]], { mt: CONCRETE, color: () => '#8d8f8c', step: 2 }); }
    const road = this.sweep([[-HALF_W, 0.07], [HALF_W, 0.07]], { mat: this.M.road, wide: true, uL: 17 }); road.geometry.computeVertexNormals();
    for (const s of [-1, 1]) this.sweep([[s * (HALF_W - 0.12), 0.08], [s * (HALF_W + 0.5), 0.17], [s * (HALF_W + KERB - 0.4), 0.17], [s * (HALF_W + KERB), 0.05]], { mat: this.M.kerb, uL: 5, uW: 2, mask: i => this.kerbed[i] });
    const chk = canvasTex(256, 48, g => { for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + j) & 1 ? '#141414' : '#f6f6f6'; g.fillRect(i * 16, j * 16, 16, 16); } }), s = this.point(0, 0);
    const pitch = i => -Math.atan(L.slope[i]), line = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 3.2).rotateX(-Math.PI / 2), std({ map: chk, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3 })); line.rotation.set(pitch(0), s.h, 0, 'YXZ'); line.position.set(s.x, s.y + 0.1, s.z); line.receiveShadow = true; this.flat.add(line);
    const k = new Kit(); k.box(3.4, 0.01, 0.28, 0, 0, 3.7, '#e9ebee', 0, { b: 0 }); for (const x of [-1.7, 1.7]) k.box(0.2, 0.01, 2, x, 0, 2.8, '#e9ebee', 0, { b: 0 }); const list = []; for (let q = 0; q < 8; q++) { const g = this.gridSlot(q); list.push({ x: g.x, y: g.y + 0.1, z: g.z, ry: g.h, rx: pitch(g.i) }); } this.inst(k.build(), list, { flat: true, cast: false, own: true });
  }
  gridSlot(k) { const back = Math.round((8 + k * 5.2) / this.L.step), q = this.point(this.L.n - back, k & 1 ? 3.6 : -3.6); q.back = back; return q; }

  // one-off buildings and props are joined up by neighbourhood, so a city costs a handful of drawings instead of hundreds
  buildPack() {
    if (this.opts.loose) return; const l = [], keep = new Set([...(this.crowd?.userData.parts || []), ...(this.pool?.userData.parts || []), ...this.trees]); this.group.traverse(m => { if (m.isInstancedMesh && (m.material === ARCH || m.material === ARCHC) && !m.userData.mover && !keep.has(m) && m.count <= 8 && m.visible && m.count * (m.geometry.index || m.geometry.attributes.position).count < 45000 && (m.geometry.index || m.geometry.attributes.position).count < 9000) l.push(m); });
    const was = l.map(m => m.instanceMatrix.version + m.matrixWorld.elements.join()); for (const t of [0.7, 1.9]) for (const f of this.anim) f(t); this.group.updateMatrixWorld(true); const still = l.filter((m, i) => m.instanceMatrix.version + m.matrixWorld.elements.join() === was[i] && m.matrixWorld.determinant() === 1); this.packs = pack(still); this.packTable = this.packs.table;
  }
  // instances are grouped into 85m blocks, so anything off screen costs nothing
  inst(geo, list, o = {}) {
    if (!list.length) return null; if (this.vox && o.vox) geo = voxelize(geo, o.vox); if (!geo.index && geo.drawRange.count === Infinity && !this.M.cards) weld(geo);
    const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3, sets = new Map(); if (o.whole || tris * list.length < (o.block ? 1500 : 16000)) sets.set(0, list); else for (const q of list) { const B = o.block || 100, k = Math.floor(q.x / B) + ',' + Math.floor(q.z / B); (sets.get(k) || sets.set(k, []).get(k)).push(q); }
    const t = new THREE.Object3D(), c = new THREE.Color(), parts = []; t.rotation.order = 'YXZ'; if (!geo.boundingSphere) geo.computeBoundingSphere();
    for (const set of sets.values()) {
      const m = new THREE.InstancedMesh(geo, o.mat || ARCH, set.length); set.forEach((q, i) => { t.position.set(q.x, q.y || 0, q.z); t.rotation.set(q.rx || 0, q.ry || 0, q.rz || 0); t.scale.set(q.sx || q.s || 1, q.sy || q.s || 1, q.sz || q.s || 1); t.updateMatrix(); m.setMatrixAt(i, t.matrix); if (q.c !== undefined) m.setColorAt(i, c.set(q.c)); });
      m.castShadow = o.cast !== false; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.full = set.length; m.matrixAutoUpdate = false; (o.flat ? this.flat : this.group).add(m); parts.push(m);
    }
    if (o.own) geo.userData.shared = false; parts[0].userData.parts = parts; return parts[0];
  }
  prop(name, fn, list, vox = 0.5, o = {}) { return this.inst(P.proto(name, fn, vox, this.style), list, o); }

  // flyovers, steel arches, cable-stayed viaducts
  buildBridges() {
    const L = this.L, th = this.theme, n = L.n, runs = []; this.bridges = runs;
    for (let i = 0; i < n; i++) if (L.deck[i] && !L.deck[(i - 1 + n) % n]) { let b = i; while (L.deck[(b + 1) % n]) b++; runs.push([i, b, L.deck[i]]); }
    for (const [a, b, type] of runs) {
      const from = a - 2, to = b + 2, W = WALL + 1.6, steel = th.steel;
      this.sweep([[-W, 0], [-W - 0.35, -0.2], [-W - 0.35, -1.25], [-W * 0.52, -2.1], [W * 0.52, -2.1], [W + 0.35, -1.25], [W + 0.35, -0.2], [W, 0]], { from, to, mt: CONCRETE, color: () => '#c4c6c4', cast: true, flat: false });
      for (const s of [-1, 1]) this.sweep([[s * (W + 0.37), -0.35], [s * (W + 0.37), -0.75]], { from, to, mt: NEON, color: () => th.ui, flat: false });
      const k = new Kit(), at = i => this.point(i, 0), mid = Math.round((a + b) / 2), pier = [], bearing = [];
      for (let i = a + 5; i <= b - 4; i += 9) { const p = at(i); for (const s of [-6.2, 6.2]) { const q = this.point(i, s), g = this.heightAt(q.x, q.z); if (this.samp(this.D, q.x, q.z, 90) < WALL + 1.9) continue; const h = q.y - 2.1 - g + 1.5; if (h > 1.2) { pier.push({ x: q.x, z: q.z, y: g - 1.5, sy: h, ry: q.h }); bearing.push({ x: q.x, z: q.z, y: q.y - 2.9, ry: q.h }); } } }
      const pk = new Kit(); pk.cyl(1.25, 1.1, 1, 0, 0, 0, '#bcbeba', CONCRETE, 18); this.inst(pk.build(), pier, { own: true }); const bk = new Kit(); bk.box(3.4, 0.9, 2.6, 0, 0, 0, '#aeb1ad', CONCRETE, { b: 0.2 }); this.inst(bk.build(), bearing, { own: true });
      if (type === 1) { // tied arch each side of the flyover
        const h0 = Math.max(a, mid - 17), h1 = Math.min(b, mid + 17), R = 10; for (const s of [-1, 1]) { const top = i => { const t = (i - h0) / (h1 - h0), p = this.point(i, s * (W + 0.1)); return [p.x, p.y + Math.sin(t * Math.PI) * R - 0.3, p.z]; }, pts = []; for (let i = h0; i <= h1; i += 2) pts.push(top(i)); if (pts.length < 4) continue; k.tube(pts, 0.55, steel, METAL, 48, 10); for (let i = h0 + 3; i < h1 - 1; i += 3) { const t = top(i), p = this.point(i, s * (W + 0.1)); k.rod(t, [p.x, p.y - 0.2, p.z], 0.1, '#f2f4f5', METAL, 6); } }
        for (let i = mid - 6; i <= mid + 6; i += 4) { const t = (i - h0) / (h1 - h0), y = Math.sin(t * Math.PI) * R, p = this.point(i, -W), q = this.point(i, W); if (y > 7.5) k.rod([p.x, p.y + y - 0.3, p.z], [q.x, q.y + y - 0.3, q.z], 0.26, steel, METAL, 8); }
      } else { // twin-pylon cable-stayed viaduct
        const H = 25; for (const m of b - a > 34 ? [mid - Math.round((b - a) * 0.24), mid + Math.round((b - a) * 0.24)] : [mid]) { const p = this.point(m, 0), L0 = this.point(m, -W - 1.2), R0 = this.point(m, W + 1.2), gy = Math.min(this.heightAt(L0.x, L0.z), this.heightAt(R0.x, R0.z), -1) - 1; const leg = (q, s) => { const top = this.point(m, s * 5.2); k.tube([[q.x, gy, q.z], [q.x, q.y + 1, q.z], [(q.x + top.x) / 2, q.y + H * 0.62, (q.z + top.z) / 2], [top.x, q.y + H, top.z]], 0.95, '#f3f4f3', CONCRETE, 22, 10); return top; }; const tl = leg(L0, -1), tr = leg(R0, 1); k.rod([tl.x, p.y + H - 0.4, tl.z], [tr.x, p.y + H - 0.4, tr.z], 0.7, '#f3f4f3', CONCRETE, 10); { const bw = (W + 6.4) / 2 + 0.5, a1 = this.point(m, -bw), a2 = this.point(m, bw); k.rod([a1.x, p.y + 14.6, a1.z], [a2.x, p.y + 14.6, a2.z], 0.6, '#f3f4f3', CONCRETE, 10); } k.rod([L0.x, p.y - 2.4, L0.z], [R0.x, p.y - 2.4, R0.z], 1, '#d9dbd8', CONCRETE, 10); for (const q of [tl, tr]) k.cyl(0.22, 0.22, 0.4, q.x, p.y + H + 0.7, q.z, '#ff2a2a', LAMP, 8);
          const span = Math.round((b - a) * 0.23) + 4; for (const s of [-1, 1]) for (let c = 1; c <= 7; c++) for (const d of [-1, 1]) { const e = this.point(m + d * c * span / 7, s * (W + 0.1)), t = s < 0 ? tl : tr; k.rod([t.x, p.y + H - 1 - c * 0.25, t.z], [e.x, e.y - 0.1, e.z], 0.075, '#ffffff', METAL, 5); } }
      }
      const M1 = new THREE.Mesh(this.vox ? voxelize(k.build(), 0.6) : k.build(), ARCH); M1.geometry.userData.shared = false; M1.castShadow = M1.receiveShadow = true; this.group.add(M1);
    }
  }

  buildBarriers() {
    const L = this.L, th = this.theme, n = L.n, out = (i, s) => Math.abs(L.curv[i]) > 0.016 && Math.sign(L.curv[i]) === s, dk = i => !!L.deck[i];
    const beam = (y, s) => [[s * (WALL + 0.62), y], [s * (WALL + 0.42), y + 0.1], [s * (WALL + 0.62), y + 0.2], [s * (WALL + 0.42), y + 0.3], [s * (WALL + 0.62), y + 0.4]], posts = [], tyres = [], par = [], fences = [];
    for (const s of [-1, 1]) {
      for (const y of [0.32, 0.8]) this.sweep(beam(y, s), { mt: METAL, color: i => this.street ? '#dfe4e9' : (i % 24 < 12) ? '#e6eaee' : th.kerb[0], mask: i => !dk(i), flat: false, cast: true });
      this.sweep([[s * (WALL + 0.45), 0], [s * (WALL + 0.62), 0.5], [s * (WALL + 0.72), 1.05], [s * (WALL + 1), 1.05], [s * (WALL + 1.1), 0]], { mt: CONCRETE, color: i => (i % 16 < 8) ? '#eceeee' : th.kerb[0], mask: dk, flat: false, cast: true });
      for (let i = 0; i < n; i += 2) { const p = this.point(i, s * (WALL + 0.75)); if (dk(i)) { if (i % 4 === 0) par.push({ x: p.x, y: p.y + 1.05, z: p.z, ry: p.h }); } else posts.push({ x: p.x, y: p.y - 0.2, z: p.z, ry: p.h }); if (out(i, s) && !dk(i) && !this.inTunnel(i) && (!this.street || Math.abs(L.curv[i]) > 0.036)) for (const o of [0, 1]) { const q = this.point(i + o, s * (WALL + 0.02)); tyres.push({ x: q.x, y: q.y, z: q.z, ry: i + o, c: ((i >> 2) & 1) ? th.kerb[0] : i & 4 ? '#f2f2f2' : '#26282c' }); } }
    }
    const k = new Kit(); k.box(0.16, 1.5, 0.16, 0, 0, 0, '#6a727a', METAL, { b: 0.02 }); this.inst(k.build(), posts, { own: true, cast: false });
    const q = new Kit(); q.rod([0, 0, 0], [0, 0.9, 0], 0.06, '#dfe4e8'); q.box(0.2, 0.08, 7.9, 0, 0.85, 0, '#dfe4e8', METAL, { b: 0.02 }); this.inst(q.build(), par, { own: true, cast: false });
    this.prop('tyres', P.tyreStack, tyres, 0.22);
    const fm = s => i => !dk(i) && !this.inTunnel(i) && (Math.abs(L.curv[i]) > 0.01 ? Math.sign(L.curv[i]) === s : i % 90 < 46), fg = new THREE.Group(); this.fence = fg; this.group.add(fg);
    for (const s of [-1, 1]) { const f = this.sweep([[s * (WALL + 0.95), 1.1], [s * (WALL + 0.95), 3.6], [s * (WALL + 0.5), 4.3]], { mat: this.M.fence, uW: 0.7, uL: 0.7, mask: fm(s), flat: false }); this.group.remove(f); fg.add(f); f.receiveShadow = false; for (let i = 0; i < n; i += 3) if (fm(s)(i)) { const p = this.point(i, s * (WALL + 0.98)); fences.push({ x: p.x, y: p.y, z: p.z, ry: p.h + (s > 0 ? Math.PI : 0) }); } }
    const fp = new Kit(); fp.tube([[0, 0, 0], [0, 3.6, 0], [-0.5, 4.35, 0]], 0.055, '#9aa4ae', METAL, 6, 5); this.inst(fp.build(), fences, { own: true, cast: false });
    const ads = [['PULSAR ENERGY', '#d8262b', '#fff'], ['NIMBUS TYRES', '#ffce1f', '#15171a'], ['HEXOL', '#1436d8', '#fff'], ['ORBITAL BANK', '#101418', '#4ff0cc'], ['QUILL COFFEE', '#f3efe6', '#7a3b1c']];
    ads.forEach(([name, bg, fg2], e) => {
      const list = []; for (let i = 8 + e * 8; i < n; i += 40) { if (Math.abs(L.curv[i]) > 0.008 || L.deck[i] || this.inTunnel(i)) continue; for (const s of [-1, 1]) { const p = this.point(i, s * (WALL + (this.street ? 1.25 : 1.75))); if (this.dist(p.x, p.z) > WALL + (this.street ? 0.9 : 1.2)) list.push({ x: p.x, y: p.y + (this.street ? 0.95 : 1.35), z: p.z, ry: p.h + (s > 0 ? Math.PI / 2 : -Math.PI / 2), rx: this.street ? 0 : -0.4, s: this.street ? 0.62 : 1 }); } }
      const m = this.M['ad' + e] ||= (() => { const t = canvasTex(1024, 192, g => { g.fillStyle = bg; g.fillRect(0, 0, 1024, 192); g.fillStyle = fg2; g.font = '800 118px "Anybody",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 512, 102, 940); }); t.userData.shared = true; const x = std({ map: t, emissiveMap: t, emissive: 0xffffff, roughness: 0.45 }); x.userData.shared = true; return x; })(); this.inst(this.M.adGeo ||= Object.assign(new THREE.BoxGeometry(10.4, 1.95, 0.18), { userData: { shared: true } }), list, { mat: m });
    });
  }

  // start gantry, pit buildings, grandstands, paddock
  buildVenue() {
    const L = this.L, th = this.theme, n = L.n, r = this.r, flags = [], s0 = this.point(3, 0), Wg = WALL + 1.6;
    const k = new Kit(), wide = Wg; for (const s of [-1, 1]) { for (const [a, b] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) k.rod([s * wide + a, -1, b], [s * wide + a, 10.6, b], 0.13, '#e9edf0', METAL, 8); for (let i = 0; i < 6; i++) for (const b of [-0.8, 0.8]) k.rod([s * wide - 0.8, i * 1.75, b], [s * wide + 0.8, (i + 1) * 1.75, b], 0.06, '#e9edf0', METAL, 5); k.box(2.6, 1.1, 2.6, s * wide, -0.4, 0, '#9da1a4', CONCRETE, { b: 0.2 }); }
    for (const y of [8.8, 10.6]) for (const z of [-0.8, 0.8]) k.rod([-wide, y, z], [wide, y, z], 0.12, '#e9edf0', METAL, 8); const nb = 16; for (let i = 0; i < nb; i++) for (const z of [-0.8, 0.8]) { const x = -wide + i * wide * 2 / nb; k.rod([x, i & 1 ? 8.8 : 10.6, z], [x + wide * 2 / nb, i & 1 ? 10.6 : 8.8, z], 0.055, '#e9edf0', METAL, 5); } k.box(17, 2.7, 0.35, 0, 8.4, -1.05, '#14171b', 0); k.box(17, 2.7, 0.35, 0, 8.4, 1.05, '#14171b', 0); k.box(7, 0.8, 0.5, 0, 7.4, -1.05, '#14171b', 0);
    const g = new THREE.Group(); g.position.set(s0.x, s0.y, s0.z); g.rotation.y = s0.h; const gm = new THREE.Mesh(this.vox ? voxelize(k.build(), 0.4) : k.build(), ARCH); gm.geometry.userData.shared = false; gm.castShadow = gm.receiveShadow = true; g.add(gm);
    const bt = canvasTex(1024, 160, q => { q.fillStyle = th.ui; q.fillRect(0, 0, 1024, 160); q.fillStyle = '#fff'; q.font = '800 96px "Anybody",system-ui,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(L.name, 512, 86, 960); }), bm = std({ map: bt, emissiveMap: bt, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 }); for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 2.4), bm); b.position.set(0, 9.75, s * 1.25); b.rotation.y = s < 0 ? Math.PI : 0; g.add(b); }
    this.lamps = []; for (let i = 0; i < 5; i++) { const m = std({ color: 0x220000, emissive: 0xff1010, emissiveIntensity: 0 }); const l = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 10), m); l.position.set((i - 2) * 1.3, 7.8, -1.32); g.add(l); this.lamps.push(m); } this.group.add(g);
    // pits on whichever side has room
    const pits = [], trucks = [], tents = [], cars = [], bay = (i, s, w = 11, o = 0) => { const p = this.point(i, s * (WALL + 2.6 + w / 2 + o)); return { ...p, ry: p.h + (s > 0 ? 0 : Math.PI) }; }; let side = 1, bestN = -1;
    for (const s of this.pitSide ? [this.pitSide] : this.pitPref ? [this.pitPref, -this.pitPref] : [-1, 1]) { if (this.pitPref && bestN > 7) break; let c = 0; for (let q = 0; q < 14; q++) { const b = bay(n - 4 - Math.round(q * 7 / L.step), s); if (Math.abs(L.curv[b.i]) < 0.006 && this.freeBox(b.x, b.z, b.ry, 12, 6.6, WALL + 1.4)) c++; else break; } if (c > bestN) { bestN = c; side = s; } }
    for (let q = 0; q < bestN; q++) { const b = bay(n - 4 - Math.round(q * 7 / L.step), side); pits.push({ x: b.x, y: b.y - 0.25, z: b.z, ry: b.ry, c: '#ffffff' }); }
    for (const p of pits) { this.take(p.x, p.z, 5); const off = side * (WALL + 2.6 + 21), i = this.nearest(p.x, p.z, n - 20, 60), t = this.point(i, off); if (this.freeBox(t.x, t.z, t.h, 5, 10)) { const y = this.heightAt(t.x, t.z); (trucks.length < tents.length * 2 + 2 ? trucks : tents).push({ x: t.x, y: y + 0.1, z: t.z, ry: t.h + Math.PI / 2, c: ['#d8262b', '#1f56c8', '#0f8f5e', '#f0a020', '#24282d', '#d03a80', '#ffffff'][trucks.length % 7] }); this.take(t.x, t.z, 3.6); } }
    this.prop('garage', P.garageBay, pits, 0.5); if (bestN > 2) { const b = bay(n - 4 - Math.round((bestN + 0.7) * 7 / L.step), side), f = this.freeBox(b.x, b.z, b.ry, 9, 9, WALL + 1.4); if (f) { this.prop('ctower', P.controlTower, [{ x: b.x, y: Math.min(b.y, f.hi) - 0.2, z: b.z, ry: b.ry }], 0.5); this.take(b.x, b.z, 7); } }
    this.prop('truck', P.truck, trucks, 0.3); this.prop('tent', P.tent, tents, 0.35);
    // grandstands follow the bends
    const stands = [], crowd = []; let groups = 0; for (let i = 6; i < n - 8 && stands.length < (this.maxStands || 46); ) { const s = this.noStand?.(i) ? 0 : this.standSide ? this.standSide(i) : Math.abs(L.curv[i]) > 0.008 ? Math.sign(L.curv[i]) : (i % 7 < 4 ? -side : side); if (!s) { i += 3; continue; } let c = 0; const got = []; while (c < 9) { const j = i + Math.round(c * 7.15 / L.step), p = this.point(j, s * (WALL + 7.8)); if (L.deck[p.i] || j > n - 4 || this.noStand?.(p.i) || (this.standSide && this.standSide(j % n) !== s)) break; const f = this.freeBox(p.x, p.z, p.h, 11.5, 6, WALL + 1.3); if (!f || Math.abs(f.y - p.y) > 2.6) break; got.push({ x: p.x, y: p.y - 0.1, z: p.z, ry: p.h + (s > 0 ? 0 : Math.PI), h: p.h, side: s, i: j }); c++; } if (c >= 3) { for (const q of got) { stands.push(q); this.take(q.x, q.z, 4.6); } groups++; i += Math.round(c * 7.15 / L.step) + 34; } else i += 7; }
    const pal = this.fans || ['#e8432f', '#2f6fd8', '#f4c531', '#f5f5f2', '#28a06a', '#e2509a', '#30343a', '#ff8a2a'];
    for (const q of stands) { q.ry = q.side > 0 ? q.h + Math.PI : q.h; for (let w = 0; w < P.ROWS; w++) for (let e = 0; e < 11; e++) if (r() < 0.8) { const o = this.rot(-4.7 + w * 1.05, -3.05 + e * 0.61 + (r() - 0.5) * 0.12, q.ry); crowd.push({ x: q.x + o[0], y: q.y + 1.32 + w * 0.62, z: q.z + o[1], ry: q.ry + Math.PI / 2 + (r() - 0.5) * 0.5, c: pal[Math.floor(r() * 8)], s: 0.95 + r() * 0.2 }); } }
    this.stands = stands; this.prop('stand', P.standBay, stands, 0.5, { mat: ARCHC });
    crowd.sort(() => r() - 0.5); this.crowdN = crowd.length; this.crowd = this.inst(P.proto('person', P.person, 0.25, this.style), crowd, { mat: this.M.crowd, cast: false });
    stands.forEach((q, i) => { if (i % 2) { const w = this.rot(5.4, 0, q.ry); flags.push({ x: q.x + w[0], y: q.y + 12.6, z: q.z + w[1], c: [th.ui, '#ffffff', th.kerb[0], '#ffce1f'][i % 4], ry: 0.6 }); } });
    for (let q = 0; q < pits.length; q += 2) flags.push({ x: pits[q].x, y: pits[q].y + 7.9, z: pits[q].z, c: ['#d8262b', '#1f56c8', '#0f8f5e', '#f0a020', '#c9d2dd', '#d03a80', '#6a2cff'][q % 7], ry: 0.6 });
    const f = new Kit(); f.rod([0, 0, 0], [0, 4.2, 0], 0.05, '#e6eaee'); for (let i = 0; i < 8; i++) f.quad([i * 0.3, 2.7, 0], [i * 0.3 + 0.3, 2.7, 0], [i * 0.3 + 0.3, 4.1, 0], [i * 0.3, 4.1, 0], '#ffffff', 0); this.inst(this.M.flagGeo ||= f.build(), flags, { mat: this.M.flag, cast: false });
    const posts = []; for (let i = 24; i < n - 20; i += 46) for (const s of [Math.sign(L.curv[i]) || 1]) { const p = this.point(i, -s * (WALL + 3.4)); if (!L.deck[i] && this.freeBox(p.x, p.z, p.h, 3, 3, WALL + 1.4)) { posts.push({ x: p.x, y: p.y - 0.2, z: p.z, ry: p.h + (s > 0 ? 0 : Math.PI) }); this.take(p.x, p.z, 1.8); } } this.prop('marshal', P.marshalPost, posts, 0.25);
    // floodlights and their pools of light
    const fl = [], pools = []; for (let i = 0; i < n; i += Math.round(38 / L.step)) { const s = (i / 19 | 0) & 1 ? 1 : -1, p = this.point(i, s * (WALL + 1.9)), q = this.point(i, s * HALF_W * 0.45); if (this.dist(p.x, p.z) < WALL + 1.2 || this.inTunnel(i)) continue; fl.push({ x: p.x, y: p.y - 0.3, z: p.z, ry: p.h + (s > 0 ? Math.PI / 2 : -Math.PI / 2) }); pools.push({ x: q.x, y: q.y + 0.22, z: q.z, ry: q.h, rx: -Math.atan(L.slope[q.i]) }); }
    this.prop(this.street ? 'lamp' : 'flood', this.street ? P.streetLamp : P.floodlight, fl, 0.25); this.pool = this.inst(this.M.poolGeo ||= Object.assign(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), { userData: { shared: true } }), pools, { mat: this.M.glow, cast: false, flat: true }); if (this.pool) for (const m of this.pool.userData.parts) m.receiveShadow = false;
  }
  rot(x, z, a) { return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]; }

  get size() { const L = this.L; return this.sz ||= clamp((L.maxX - L.minX + 160) * (L.maxZ - L.minZ + 160) / 260000, 1, 2.4); }
  scatter(count, w, d, fn, o = {}) { if (count > 6) count = Math.round(count * this.size); // find level, unused ground
    const L = this.L, r = this.r; let c = 0; for (let t = 0; t < count * 26 && c < count; t++) { const near = o.near ?? 0.6, q = r() < near ? this.point(Math.floor(r() * L.n), (r() < 0.5 ? -1 : 1) * (WALL + 6 + r() * r() * 70)) : { x: L.minX - 60 + r() * (L.maxX - L.minX + 120), z: L.minZ - 60 + r() * (L.maxZ - L.minZ + 120), h: r() * TAU }, ry = o.align ? q.h + Math.round(r() * 3) * Math.PI / 2 : r() * TAU, f = this.freeBox(q.x, q.z, ry, w, d, WALL + (o.clear ?? 4)); if (!f) continue; this.take(q.x, q.z, Math.hypot(w, d) / 2 * 0.8); fn({ x: q.x, y: f.y + 0.05, z: q.z, ry }, c++); }
  }
  spin(name, fn, vox, list, act) { const g = P.proto(name, fn, vox, this.style); for (const q of list) { const m = new THREE.Mesh(g, ARCH); m.userData.mover = 1; m.position.set(q.x, q.y, q.z); m.rotation.order = 'YXZ'; m.rotation.y = q.ry || 0; m.castShadow = true; this.group.add(m); this.anim.push(t => act(m, q, t)); } }

  *buildScenery() {
    const L = this.L, th = this.theme, r = this.r, k = this.themeKey, group = (name, variants, fn, count, w, d, vox, o) => { const lists = Array.from({ length: variants }, () => []); this.scatter(count, w, d, (q, c) => lists[c % variants].push(q), o); lists.forEach((l, v) => this.prop(name + v, () => fn(v), l, vox, { mat: ARCHC })); };
    if (k === 'city') { // towers on a street grid; tall ones stand further from the racing
      const lists = {}, S = 34; for (let gx = Math.floor((L.minX - 110) / S); gx <= (L.maxX + 110) / S; gx++) for (let gz = Math.floor((L.minZ - 130) / S); gz <= (L.maxZ + 70) / S; gz++) { const x = gx * S + 17 - 4, z = gz * S + 17 - 4; let d = this.dist(x, z); if (this.freeBox(x, z, 0, 19, 19, WALL + 3)) { const maxH = (d - WALL - 8) * 1.5 + 13, opts = P.TOWERS.filter(t => t[1] <= maxH); if (!opts.length) continue; const [kind, h] = opts[Math.floor(Math.pow(r(), 0.7) * opts.length)], f = this.heightAt(x, z); (lists[kind + h] ||= { kind, h, l: [] }).l.push({ x, y: f - 0.3, z, ry: Math.floor(r() * 4) * Math.PI / 2, c: ['#ffffff', '#f3ece2', '#dfe8ee', '#fff4e0'][Math.floor(r() * 4)] }); this.take(x, z, 11); } }
      for (const q of Object.values(lists)) { this.prop('tower' + q.kind, () => P.tower(q.kind, q.h), q.l, 1, { mat: ARCHC }); yield; }
    }
    if (k === 'coast') { group('villa', 4, P.villa, 20, 18, 16, 0.4, { align: true }); const l = []; this.scatter(1, 14, 12, q => l.push(q), { near: 0.2, clear: 22 }); this.prop('light', P.lighthouse, l, 0.5); const um = [[], [], []]; for (let t = 0, c = 0; t < 1600 && c < 60; t++) { const x = L.minX - 40 + r() * (L.maxX - L.minX + 80), z = L.minZ + r() * (L.maxZ - L.minZ + 70), h = this.heightAt(x, z); if (h > 0.55 && h < 1.6 && this.dist(x, z) > WALL + 5) um[c++ % 3].push({ x, y: h, z, ry: r() * TAU }); } um.forEach((l2, v) => this.prop('sun' + v, () => P.parasol(v), l2, 0.2)); }
    if (k === 'forest') group('chalet', 3, P.chalet, 15, 14, 14, 0.35, { align: true });
    if (k === 'alpine') { group('chalet', 3, P.chalet, 20, 14, 14, 0.35, { align: true }); const a = this.point(Math.floor(L.n * 0.3), 60), b = this.point(Math.floor(L.n * 0.8), 60), py = [], N = 5; for (let i = 0; i <= N; i++) { const x = lerp(a.x, b.x, i / N), z = lerp(a.z, b.z, i / N) - 30, h = this.heightAt(x, z); if (this.dist(x, z) > WALL + 4) py.push({ x, y: h, z, ry: Math.atan2(b.x - a.x, b.z - a.z) }); } this.prop('pylon', P.pylon, py, 0.4); if (py.length > 1) { const c = new Kit(); for (let i = 0; i < py.length - 1; i++) for (const s of [-1, 1]) { const o = this.rot(s * 2.8, 0, py[0].ry), p = py[i], q = py[i + 1]; c.tube([[p.x + o[0], p.y + 17.3, p.z + o[1]], [(p.x + q.x) / 2 + o[0], (p.y + q.y) / 2 + 15.6, (p.z + q.z) / 2 + o[1]], [q.x + o[0], q.y + 17.3, q.z + o[1]]], 0.05, '#30363c', METAL, 12, 4); } const m = new THREE.Mesh(c.build(), ARCH); m.geometry.userData.shared = false; this.group.add(m); const cabs = Array.from({ length: 6 }, (_, i) => ({ x: 0, y: 0, z: 0, ry: py[0].ry, o: i / 6 })); this.spin('gondola', P.gondola, 0.25, cabs, (m2, q, t) => { let u = (q.o + t * 0.012) % 1, s = 1; u *= 2; if (u > 1) { u = 2 - u; s = -1; } const f = u * (py.length - 1), i = Math.min(py.length - 2, f | 0), v = f - i, p = py[i], e = py[i + 1], o = this.rot(s * 2.8, 0, q.ry); m2.position.set(lerp(p.x, e.x, v) + o[0], lerp(p.y, e.y, v) + 17.3 - Math.sin(v * Math.PI) * 1.75, lerp(p.z, e.z, v) + o[1]); m2.rotation.z = Math.sin(t * 1.1 + q.o * 20) * 0.04; }); } }
    if (k === 'blossom') { const pg = [[], []]; this.scatter(4, 17, 17, (q, c) => pg[c % 2].push(q), { clear: 7 }); this.prop('pagoda5', () => P.pagoda(5), pg[0], 0.5); this.prop('pagoda3', () => P.pagoda(3), pg[1], 0.45); const th2 = []; this.scatter(12, 15, 12, q => th2.push(q), { align: true }); this.prop('tea', P.teahouse, th2, 0.35); const gt = []; this.scatter(9, 11, 4, q => gt.push(q), { clear: 3 }); this.prop('gate', P.gate, gt, 0.3); }
    if (k === 'desert') { group('adobe', 3, P.adobe, 20, 16, 11, 0.35, { align: true }); const dm = []; this.scatter(2, 25, 25, q => dm.push(q), { near: 0.5, clear: 8 }); this.prop('dome', P.dome, dm, 0.6); }
    if (k === 'volcano') { const cl = [], ob = []; this.scatter(3, 34, 18, q => cl.push(q), { near: 0.5, clear: 6 }); this.prop('cool', P.cooling, cl, 0.6); this.vents = cl.map(q => ({ x: q.x, y: q.y + 18, z: q.z })); this.scatter(2, 14, 14, q => ob.push(q), { near: 0.5 }); this.prop('obs', P.observatory, ob, 0.45); group('basalt', 3, P.basalt, 60, 9, 9, 0.5, { clear: 1 }); }
    yield; // rocks everywhere but downtown
    if (k !== 'city') { const c = { desert: ['#8f4f2c', '#d99a62'], volcano: ['#2b2321', '#5a4a44'], alpine: ['#6d7682', '#aab4c0'] }[k] || ['#6f6d64', '#a9a598'], ls = [[], [], []], big = k === 'desert' ? 26 : 0; for (let t = 0, m = 0; t < 1400 && m < 110; t++) { const x = L.minX - 90 + r() * (L.maxX - L.minX + 180), z = L.minZ - 90 + r() * (L.maxZ - L.minZ + 180), h = this.heightAt(x, z), d = this.dist(x, z), S = m < big ? 3.5 + r() * 3.5 : 0.5 + r() * r() * 1.7; if (h < -1.4 || d < WALL + 3 + S * 2.2 || this.used.some(u => (u[0] - x) ** 2 + (u[1] - z) ** 2 < (u[2] + S * 2) ** 2)) continue; ls[m % 3].push({ x, y: h - S * 0.4, z, s: S, sy: S * (m < big ? 1.25 : 0.8), ry: r() * TAU }); if (S > 1.2) this.take(x, z, S * 2); m++; } ls.forEach((l, v) => this.prop('rock' + k + v, () => P.rockGeo(v, ...c), l, 0.4)); }
    yield; // landmarks that move
    if (['coast', 'forest', 'desert', 'alpine'].includes(k)) { const tb = []; this.scatter(k === 'forest' ? 6 : 5, 9, 9, q => { q.ry = 0.5; tb.push(q); }, { near: 0.15, clear: 26 }); this.prop('mast', P.turbineMast, tb, 0.6); this.spin('rotor', P.turbineRotor, 0.35, tb.map(q => ({ ...q, y: q.y + 27.6, z: q.z + 2.6 * Math.cos(0.5), x: q.x + 2.6 * Math.sin(0.5) })), (m, q, t) => { m.rotation.z = t * 1.1 + q.x; }); }
    if (['coast', 'city'].includes(k)) { let fw = null; this.scatter(1, 26, 15, q => fw = q, { near: 0.9, clear: 12 }); if (fw) { this.prop('fwf', P.wheelFrame, [fw], 0.5); this.spin('fwr', P.wheelRing, 0.45, [{ ...fw, y: fw.y + 20 }], (m, q, t) => { m.rotation.z = t * 0.12; }); this.spin('fwc', P.wheelCabin, 0.3, Array.from({ length: 20 }, (_, i) => ({ ...fw, a: i / 20 * TAU })), (m, q, t) => { const a = q.a + t * 0.12, o = Math.cos(a) * 17; m.position.set(q.x + Math.cos(q.ry) * o, q.y + 20 + Math.sin(a) * 17, q.z - Math.sin(q.ry) * o); }); } }
    if (['blossom', 'desert', 'forest'].includes(k)) for (let v = 0; v < 4; v++) { const a = v * 1.7 + r(), q = { x: (L.minX + L.maxX) / 2 + Math.cos(a) * (L.maxX - L.minX) * 0.62, z: (L.minZ + L.maxZ) / 2 - Math.abs(Math.sin(a)) * (L.maxZ - L.minZ) * 0.8 - 40, y: 34 + v * 9 }; this.spin('bal' + v, () => P.balloon(v), 0.5, [q], (m, e, t) => { m.position.set(e.x + Math.sin(t * 0.05 + v) * 14, e.y + Math.sin(t * 0.21 + v * 2) * 2.4, e.z + Math.cos(t * 0.04 + v) * 9); }); }
    this.carParks(k === 'city' ? 3 : 5);
    // boats
    const bl = [[], [], [], []]; if (!th.lava) { for (let t = 0, c = 0; t < 1500 && c < 18; t++) { const x = L.minX - 60 + r() * (L.maxX - L.minX + 120), z = th.ocean && r() < 0.75 ? L.maxZ + 62 + r() * 70 : L.minZ - 40 + r() * (L.maxZ - L.minZ + 80); if (this.heightAt(x, z) > -3 || this.dist(x, z) < WALL + 9 || this.boats.some(b => (b.x - x) ** 2 + (b.z - z) ** 2 < 260)) continue; const q = { x, z, y: 0, ry: r() * TAU, ph: r() * 9 }; this.boats.push(q); bl[c++ % 4].push(q); } bl.forEach((l, v) => this.spin('boat' + v, () => P.hexBoat(v), 0.3, l, (m, q, t) => { m.position.y = 0.05 + Math.sin(t * 1.5 + q.ph) * 0.12; m.rotation.z = Math.sin(t * 1.1 + q.ph) * 0.05; m.rotation.x = Math.sin(t * 0.9 + q.ph) * 0.03; })); }
  }

  carParks(count) { const r = this.r, pc = []; this.scatter(count, 32, 15, q => { for (let a = 0; a < 11; a++) for (let b = 0; b < 2; b++) if (r() < 0.85) { const w = this.rot(-14 + a * 2.8, -4 + b * 8, q.ry), x = q.x + w[0], z = q.z + w[1]; pc.push({ x, y: this.heightAt(x, z) + 0.05, z, ry: q.ry + (b ? Math.PI : 0), c: ['#f4f4f2', '#22262b', '#9aa2aa', '#b3261e', '#1f4f9c', '#d9a02a', '#3f6b4f', '#d6d9dc'][Math.floor(r() * 8)] }); } }, { near: 0.75, clear: 4 }); this.prop('saloon', P.saloon, pc, 0.22); }

  buildTrees() {
    const L = this.L, r = this.r, k = this.wood || this.themeKey, plan = this.plan || { coast: [['palm', 0.5, 150], ['oak2', 0.25, 90], ['cypress', 0.25, 110]], forest: [['pine', 0.6, 420], ['oak', 0.25, 150], ['oak2', 0.15, 110]], blossom: [['blossom', 0.62, 260], ['oak2', 0.2, 80], ['pine', 0.18, 80]], desert: [['cactus', 0.6, 90], ['palm', 0.4, 60]], alpine: [['pine', 1, 430]], volcano: [], city: [['oak2', 1, 150]] }[k]; if (!plan.length) return;
    const total = Math.round(plan.reduce((s, p) => s + p[2], 0) * this.size), spots = plan.map(() => []), W2 = L.maxX - L.minX + 190, H2 = L.maxZ - L.minZ + 190, blocked = (x, z, q) => { for (const u of this.used) if ((u[0] - x) ** 2 + (u[1] - z) ** 2 < (u[2] + q) ** 2) return true; return false; };
    for (let t = 0, c = 0; t < total * 9 && c < total; t++) { let x = L.minX - 95 + r() * W2, z = L.minZ - 95 + r() * H2; if (k === 'city') { x = Math.round(x / 34) * 34 + (r() < 0.5 ? 5.4 : -5.4) - 0; z = Math.round(z / 8.5) * 8.5; } else if (noise(x * 0.032 + 9, z * 0.032) < (this.clump ?? 0.44) && r() < 0.85) continue; if (this.noTree && this.noTree(x, z)) continue; const h = this.heightAt(x, z), v = c % total; if (h < 1.7 || this.dist(x, z) < WALL + (this.treeGap || 4.6) || blocked(x, z, k === 'city' ? 0.5 : 2.2)) continue; let a = r(), e = 0; while (e < plan.length - 1 && a > plan[e][1]) a -= plan[e++][1]; spots[e].push({ x, y: h - 0.1, z, ry: r() * TAU, s: (0.8 + r() * 0.75) * (k === 'city' ? 0.75 : 1) }); c++; }
    plan.forEach(([name], i) => { const l = spots[i]; if (!l.length) return; if (name === 'palm') { this.prop('palm0', () => P.palm(0), l.filter((_, j) => j % 2), 0.3); this.prop('palm1', () => P.palm(1.6), l.filter((_, j) => !(j % 2)), 0.3); return; } if (name === 'cactus') return void this.prop('cactus', P.cactus, l, 0.22); const [tr, lf, kind] = P.TREES[name], sn = k === 'alpine' ? 1 : 0, all = spots[i]; this.prop('trunk' + name, tr, all, 0.3, { block: 170 }); const m = this.inst(P.proto('leaf' + name, lf, 0.62, this.style), all, { mat: P.leafMat(kind, sn), block: 170 }); if (m && !this.vox) this.trees.push(...m.userData.parts); });
    if (this.farPines ?? (k === 'alpine' || k === 'forest' || k === 'blossom')) { const far = []; for (let t = 0; t < 900 && far.length < 260; t++) { const a = r() * TAU, d = 1 + r() * 0.9, x = (L.minX + L.maxX) / 2 + Math.cos(a) * (L.maxX - L.minX) * 0.72 * d, z = (L.minZ + L.maxZ) / 2 + Math.sin(a) * (L.maxZ - L.minZ) * 0.95 * d, h = this.heightAt(x, z); if (h > 2 && h < 60 && this.dist(x, z) > 60) far.push({ x, y: h - 0.2, z, s: 1.1 + r() * 0.9, ry: r() * TAU }); } const m = this.inst(P.proto('leafpine', P.TREES.pine[1], 0.62, this.style), far, { mat: P.leafMat('needle', k === 'alpine' ? 1 : 0), cast: false }); if (m && !this.vox) this.trees.push(...m.userData.parts); }
  }

  buildExtras() {
    const N = this.skidMax = 2200, g = new THREE.BufferGeometry(), L = this.L; this.skidPos = new Float32Array(N * 12); const idx = []; for (let i = 0; i < N; i++) { const a = i * 4; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } g.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3)); g.setIndex(idx); const m = new THREE.Mesh(g, this.M.skid); m.frustumCulled = false; m.renderOrder = 1; this.skidGeo = g; this.skidI = 0; this.flat.add(m);
    this.pickups = []; const pg = this.M.pickGeo ||= (() => { const k = new Kit(); k.cyl(0.52, 0.52, 1.5, 0, -0.75, 0, '#22ffd0', NEON, 6, { flat: true }); k.cyl(0.7, 0.7, 0.24, 0, 0.72, 0, '#e9eef0', METAL, 6, { flat: true }); k.cyl(0.7, 0.7, 0.24, 0, -0.96, 0, '#e9eef0', METAL, 6, { flat: true }); return k.build(); })();
    for (let k = 1; k <= 5; k++) { const p = this.point(Math.floor(k / 6 * L.n + this.r() * 10), (this.r() - 0.5) * (HALF_W * 1.3)), e = new THREE.Mesh(pg, ARCH); e.position.set(p.x, p.y + 1.4, p.z); e.castShadow = true; const s = new THREE.Sprite(this.M.pickGlow); s.scale.setScalar(5); e.add(s); this.group.add(e); this.pickups.push({ mesh: e, x: p.x, y: p.y, z: p.z, off: 0 }); }
    this.oil = []; if (this.opts.hazards) { const r = this.r, tex = canvasTex(256, 256, g2 => { for (let i = 0; i < 13; i++) { const a = r() * TAU, d = r() * 55, s = 26 + r() * 36, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, q = g2.createRadialGradient(x, y, s * 0.6, x, y, s); q.addColorStop(0, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = q; g2.fillRect(0, 0, 256, 256); } }), om = new THREE.MeshPhysicalMaterial({ map: tex, color: 0x0a0a10, transparent: true, opacity: 0.92, roughness: 0.04, metalness: 0.4, iridescence: 0.5, iridescenceIOR: 1.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 }); for (let k = 0; k < 3; k++) { const p = this.point(Math.floor((0.2 + k * 0.3 + r() * 0.12) * L.n), (r() < 0.5 ? -1 : 1) * (2 + r() * 3.4)), q = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), om); q.position.set(p.x, p.y + 0.14, p.z); q.rotation.set(-Math.atan(L.slope[p.i]), p.h, 0, 'YXZ'); this.flat.add(q); this.oil.push(p); } }
    if (!this.cams) this.buildCams();
  }
  // anything that would cover less than about four pixels is not drawn at all
  trim(cam, h) {
    this.small ||= (() => { const l = []; this.group.traverse(m => { if (m.isInstancedMesh && !m.userData.mover && m.boundingSphere) { const g = m.geometry.boundingSphere, r = (g.center.length() * 0.5 + g.radius) * 1.15; if (r < 7) l.push([m, r]); } else if (m.userData.packR) l.push([Object.assign(m, { boundingSphere: m.geometry.boundingSphere }), m.userData.packR]); }); return l; })();
    const k = h / (2 * Math.tan(cam.fov * Math.PI / 360)) * 2 / 4.5, p = cam.position; for (const [m, r] of this.small) { const s = m.boundingSphere, f = Math.max(0, Math.hypot(s.center.x - p.x, s.center.y - p.y, s.center.z - p.z) - s.radius), on = f < r * k * (m.userData.off ? 0.94 : 1); m.userData.off = !on; m.layers.mask = on ? 1 : 0; }
  }
  buildCams() {
    const L = this.L;
    // trackside camera positions for TV coverage
    this.cams = []; for (let i0 = 0; i0 < L.n; i0 += Math.round(46 / L.step)) spot: for (const e of this.street ? [0, 2, 4, 6, 8, 10, 12] : [0]) { const i = (i0 + e) % L.n; for (const s of [-(Math.sign(L.curv[(i + 8) % L.n]) || 1), Math.sign(L.curv[(i + 8) % L.n]) || 1]) { const tn = this.inTunnel(i), p = this.point(i, s * (WALL + (tn ? -0.5 : 1.5))), y = p.y + (tn ? 4.4 : (this.street ? 4.2 : 5.6) + (i * 7 % 4)); if (!tn && (L.deck[p.i] || (L.cross && Math.abs(i - L.cross[1]) < 26) || this.used.some(u => (u[0] - p.x) ** 2 + (u[1] - p.z) ** 2 < (u[2] + 2.5) ** 2) || this.heightAt(p.x, p.z) > y - 2)) continue; this.cams.push({ x: p.x, y, z: p.z, i }); break spot; } }
  }
  skid(ax, az, bx, bz, y0, y) { const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05 || l > 6) return; const nx = -dz / l * 0.2, nz = dx / l * 0.2; y += 0.1; y0 += 0.1; this.skidPos.set([ax + nx, y0, az + nz, ax - nx, y0, az - nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz], this.skidI * 12); this.skidI = (this.skidI + 1) % this.skidMax; this.skidDirty = true; }
  setLamps(n, green) { this.lamps.forEach((m, i) => { m.emissive.setHex(green ? 0x10ff40 : 0xff1010); m.emissiveIntensity = (green || i < n) ? 5 : 0; }); }
  update(dt, t, night) {
    this.waterMat.uniforms.time.value = t; for (const f of this.anim) f(t); this.M.glow.opacity = night * 0.3; if (this.pool) for (const m of this.pool.userData.parts) m.visible = night > 0.02; for (let e = 0; e < 5; e++) if (this.M['ad' + e]) this.M['ad' + e].emissiveIntensity = 0.04 + night * 0.7;
    for (const p of this.pickups) { if (p.off > 0) p.off -= dt; p.sz = clamp((p.sz ?? 1) + (p.off > 0 ? -dt * 9 : dt * 3), 0.001, 1); p.mesh.scale.setScalar(p.sz); p.mesh.rotation.y = t * 2.5; p.mesh.position.y = p.y + 1.5 + Math.sin(t * 3 + p.x) * 0.25; }
    if (this.skidDirty) { this.skidGeo.attributes.position.needsUpdate = true; this.skidDirty = false; }
  }
}
