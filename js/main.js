import * as THREE from 'three';
import { clamp, lerp, smooth, pick, rng, nextFrame } from './util.js';
import { ENV } from './kit.js';
import { Track, THEMES, SPECIAL, generateLayout, setWidths, HALF_W, WALL } from './track.js';
import { MONACO } from './monaco.js';
import { CLASSICS, classic } from './circuits.js';
import { CALENDAR } from './venues.js';
import { vapU, Car, TEAMS, LIVERIES, collideCars, collideWalls, drive } from './cars.js';
import { FX, Weather, WEATHER, Helicopter, SkyShow } from './fx.js';
import { Audio } from './audio.js';
import { Voice, WHO } from './voice.js';
import { Post, LEVELS, touchLevels } from './post.js';
import { Cockpit } from './cockpit.js';
import { Director } from './director.js';
import { VERSION, DATE } from './version.js';

const $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1, handheld = matchMedia('(pointer: coarse)').matches; // a laptop with a touch screen is still a laptop
if (handheld) touchLevels();

// ---------------------------------------------------------------- saved progress
const KEY = 'apexstorm-v1';
const fresh = () => ({ credits: 0, stats: { engine: 0, grip: 0, armour: 0, ers: 0 }, runs: {}, trophies: {}, endlessBest: 0, records: {}, stars: {}, streak: 0, xp: 0, livery: 0, anger: {}, ghosts: {}, daily: {},
  settings: { q: isTouch ? 3 : 4, hold60: true, touch: 'stick', sens: 1, lefty: false, fps: false, look: 'real', assist: 1, pace: isTouch ? 0.74 : 0.87, autoGas: isTouch, cam: 'top', voice: true, music: true, muted: false } });
let save = fresh();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) save = { ...save, ...s, settings: { ...save.settings, ...s.settings } }; } catch {}
if (!['top', 'heli', 'chase', 'onboard', 'immersive', 'tv', 'full'].includes(save.settings.cam)) save.settings.cam = 'top';
if (!(save.v >= 3)) Object.assign(save, { ghosts: {}, records: {}, daily: {} }); // circuits changed shape in version 3
if (!(save.v >= 6)) { save.v = 6; save.settings.assist = 1; save.settings.pace = isTouch ? 0.74 : 0.87; } // help acts only while you steer, and the field runs at a calmer pace
if (!(save.v >= 7)) { save.v = 7; save.runs = {}; Object.assign(save, { ghosts: {}, records: {}, daily: {}, seen: 0 }); } // every circuit was replaced in version 7
if (!(save.v >= 8)) { save.v = 8; Object.assign(save, { ghosts: {}, records: {}, daily: {}, seen: 0 }); } // real start lines and hills in version 8: old lap times no longer compare
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {} };

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.4, 3200);
const post = new Post(renderer, scene, camera);
ENV.uRefl = Object.assign(ENV.uRefl, post.reflTex); post.reflTex = ENV.uRefl; ENV.uReflM.value = post.reflM.value; post.reflM = ENV.uReflM; post.reflOn = ENV.uReflOn;

// Quality slider sets the ceiling; the governor trades resolution, then effects, to hold 60fps.
let W = 1, H = 1; const gov = { scale: 1, drop: 0, avg: 16, t: 0, ceil: 1, ceilT: 0, fps: 60, js: 3 };
const level = () => LEVELS[clamp(save.settings.q - 1 - gov.drop, 0, 4)];
function resize() {
  W = innerWidth; H = innerHeight;
  const L = level(), dpr = Math.min(devicePixelRatio || 1, save.settings.q >= 5 ? 2.5 : 2);
  const base = Math.min(dpr, Math.sqrt(L.px / (W * H)));
  const pr = Math.max(0.4, base), cw = Math.round(W * pr), ch = Math.round(H * pr), cv = renderer.domElement;
  if (cv.width !== cw || cv.height !== ch) { renderer.setPixelRatio(1); renderer.setSize(cw, ch, false); }
  post.scale = gov.scale; post.setSize(cw, ch, L); post.setScale(gov.scale);
  camera.aspect = W / H; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const weather = new Weather(renderer, scene);
const fx = new FX(scene);
const heli = new Helicopter(scene);
const audio = new Audio();
const voice = new Voice(audio);
const sky = new SkyShow(scene);
const all = TEAMS.map((_, i) => new Car(i, scene));
let cars = all; // cars taking part in this session
const cockpit = new Cockpit(), director = new Director(), T0 = new THREE.Vector3();
fx.onShock = (x, z, s, y) => post.shock(x, z, s, y);
const lamp = new THREE.SpotLight(0xfff0cf, 0, 75, 0.42, 0.85, 1.1); lamp.visible = false; scene.add(lamp, lamp.target);
let track = null;

audio.muted = save.settings.muted; { const S = save.settings; if (S.comm === undefined) S.comm = S.talk = S.voice !== false; voice.comm = S.comm; voice.radio = S.talk; voice.rude = !!S.rude; } audio.musicOn = save.settings.music;
const DRIVER = Object.fromEntries(TEAMS.slice(1).map(t => [t.driver.toLowerCase(), t]));
const helmet = (a, b) => `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 27C6 13 15 5 26 5s18 9 18 20c0 9-3 16-8 18H17C10 41 6 35 6 27z" fill="${a}"/><path d="M12 9c9-6 21-5 27 3l-5 3c-6-5-13-5-19-2z" fill="${b}"/><path d="M22 20h21c1 5 1 9-1 12H25c-4 0-7-3-7-6s1-6 4-6z" fill="#0b1222"/><path d="M25 22h15l-9 4h-9c0-2 1-4 3-4z" fill="#8fd8ff" opacity=".7"/></svg>`;
const ICON = { mic: '<svg viewBox="0 0 24 24"><path d="M12 3a3.5 3.5 0 0 0-3.500 3.500v5a3.500 3.500 0 0 0 7 0v-5A3.500 3.500 0 0 0 12 3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3.500M8.500 21.500h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', head: '<svg viewBox="0 0 24 24"><path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14v3a2 2 0 0 0 2 2h1v-7H6a2 2 0 0 0-2 2zM20 14v3a2 2 0 0 1-2 2h-1v-7h1a2 2 0 0 1 2 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>', flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h13l-3 4 3 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>' };
voice.onLine = (who, text, dur) => {
  if (G.state === 'home') return; const d = DRIVER[who], r = $('radio');
  $('r-face').innerHTML = d ? helmet(d.hex, '#' + d.b.toString(16).padStart(6, '0')) : who === 'eng' ? ICON.head : who === 'steward' ? ICON.flag : ICON.mic;
  $('r-name').textContent = d ? `${d.driver}, team radio` : WHO[who]; $('r-text').textContent = text; r.style.setProperty('--c', d ? d.hex : who === 'eng' ? '#2f6fd8' : who === 'steward' ? '#e07a00' : THEMES[G.cfg.theme].ui);
  r.classList.toggle('angry', !!d && G.rowing > G.t); r.classList.add('show');
};
voice.onEnd = () => $('radio').classList.remove('show');
const key = c => c?.team && c !== all[0] ? c.team.driver.toLowerCase() : null;
const chance = p => Math.random() < p;

// ---------------------------------------------------------------- championships
const THEME_KEYS = Object.keys(THEMES).filter(k => !THEMES[k].fixed); // Monaco has one layout, so it is never paired with a random one
const fix = c => { const f = THEMES[c.theme]?.fixed; if (f) c.seed = f; else if (SPECIAL[c.seed]) c.seed++; return c; };
const classicCfg = (c, o = {}) => ({ seed: c.id, theme: c.theme, wx: c.wx, laps: 3, skill: save.quickSkill || 0.68, humans: 1, label: 'Quick race', ...o });
const calendarCfg = (n, o = {}) => n === 'Monaco' ? monacoCfg(o) : classicCfg(classic(n), o);
const monacoCfg = (o = {}) => ({ seed: MONACO, theme: 'monaco', wx: 'clear', laps: 3, skill: save.quickSkill || 0.68, humans: 1, label: 'Monaco', ...o });
const round = (seed, theme, wx, then) => ({ seed, theme, wx, then });
const at = (name, wx, then, laps) => { const c = classic(name); return { seed: c.id, theme: c.theme, wx: wx || c.wx, then, laps }; };
const SEASON_WX = { Melbourne: ['clear'], Shanghai: ['overcast', 'rain'], Suzuka: ['clear'], Montreal: ['clear', 'rain'], Silverstone: ['overcast', 'rain'], Spa: ['clear', 'storm'], Zandvoort: ['overcast', 'clear'], Monza: ['clear'], 'S\u00e3o Paulo': ['overcast', 'storm'] };
const CUPS = {
  season: { name: 'The Full Season', blurb: 'All 24 rounds in calendar order, 2 laps each', laps: 2, skill: 0.8, rounds: CALENDAR.map(n => n === 'Monaco' ? round(MONACO, 'monaco', 'clear') : at(n, ...(SEASON_WX[n] || []))) },
  rookie: { name: 'Rookie Cup', blurb: '4 rounds, 2 laps, friendly rivals', laps: 2, skill: 0.55, rounds: [at('Montreal'), at('Melbourne'), at('Spielberg'), at('Zandvoort', 'clear', 'rain')] },
  monaco: { name: 'Monaco Weekend', blurb: '3 rounds, 2 laps, day into night', laps: 2, skill: 0.66, rounds: [round(MONACO, 'monaco', 'clear'), round(MONACO, 'monaco', 'sunset'), round(MONACO, 'monaco', 'night')] },
  storm:  { name: 'Storm Series', blurb: '5 rounds, 3 laps, wild weather', laps: 3, skill: 0.76, rounds: [at('Sepang'), at('Watkins Glen'), at('Singapore', 'night', 'storm'), at('S\u00e3o Paulo', 'overcast', 'storm'), at('N\u00fcrburg')] },
  blossom: { name: 'Wild Trophy', blurb: '5 rounds, 3 laps, oil, tornadoes, chaos', laps: 3, skill: 0.72, hazards: true, rounds: [round(311, 'blossom', 'clear'), round(317, 'desert', 'overcast'), round(331, 'volcano', 'sunset'), round(347, 'forest', 'clear', 'storm'), round(353, 'coast', 'storm')] },
  world:  { name: 'World Championship', blurb: '10 rounds, 3 laps, Monaco finale', laps: 3, skill: 0.92, rounds: [at('Sakhir'), at('Suzuka'), at('Imola'), at('Silverstone', 'overcast', 'rain'), at('Spa', 'clear', 'storm'), at('Monza'), at('Singapore'), at('Austin'), at('S\u00e3o Paulo'), round(MONACO, 'monaco', 'clear')] },
  legends: { name: 'Legends Grand Tour', blurb: '8 rounds, 4 laps, for the very brave', laps: 4, skill: 1.0, hazards: true, rounds: [at('Kyalami', 'night'), at('Portim\u00e3o'), at('Mugello'), at('Baku', 'storm'), at('Suzuka', 'fog', 'rain'), at('Istanbul', 'sunset'), at('Budapest', 'night'), at('Spa', 'storm')] },
};
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

// ---------------------------------------------------------------- stars: three on every real circuit, for a podium, a win and a quick lap
const starKey = cfg => cfg.seed === MONACO || CLASSICS[cfg.seed - 1]?.theme === cfg.theme ? cfg.seed : 0, nStars = b => (b & 1) + (b >> 1 & 1) + (b >> 2 & 1), allStars = () => Object.values(save.stars).reduce((s, b) => s + nStars(b), 0), MAX_STARS = (CLASSICS.length + 1) * 3;
const starLaps = {};
function starLap(seed) { // as quick as the best of the field: worked out from the shape of the road and the speed you play at
  const p = save.settings.pace, k = seed + '@' + p; if (starLaps[k]) return starLaps[k]; const L = generateLayout(seed); let t = 0; for (let i = 0; i < L.n; i++) t += L.step / Math.min(L.vmax[i], 62 * p); return starLaps[k] = t * lerp(1.055, 1.14, clamp((p - 0.74) / 0.26, 0, 1));
}
const starGoal = seed => { const b = save.stars[seed] | 0; return !(b & 1) ? 'Next star: finish in the top 3' : !(b & 2) ? 'Next star: win here' : !(b & 4) ? `Next star: a lap under ${fmt(starLap(seed))}` : 'All three stars won'; };
const starRow = b => `<em class="st" aria-label="${nStars(b)} of 3 stars">${[1, 2, 4].map(k => `<i class="${b & k ? 'on' : ''}"></i>`).join('')}</em>`;
const livOpen = l => l.st ? allStars() >= l.st : lvl() >= l.lv, livNext = () => LIVERIES.filter(l => l.st && allStars() < l.st).sort((a, b) => a.st - b.st)[0];
function earnStar(seed, bit) { const b = save.stars[seed] | 0; if (b & bit) return false; const had = LIVERIES.filter(livOpen).length; save.stars[seed] = b | bit; G.newStars.push(bit); if (LIVERIES.filter(livOpen).length > had) G.unlocked = LIVERIES.filter(l => l.st === allStars())[0]; persist(); return true; }

// ---------------------------------------------------------------- state
const G = { state: 'attract', t: 0, stateT: 0, cfg: null, humans: [], order: [], paused: false, camShot: 0, camT: 0, fastest: 0, endless: null, idle: 0 };
const camState = { x: 0, z: 0, d: 150, tilt: 0.5, yaw: 0 };

const inRace = () => ['grid', 'race', 'finished'].includes(G.state);
function setScreen(id) {
  document.body.classList.toggle('slides', slides()); document.body.classList.toggle('tilting', tiltLive()); document.body.classList.toggle('autogas', save.settings.autoGas); document.body.classList.toggle('lefty', save.settings.lefty); document.body.dataset.touch = save.settings.touch;
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
  $('hud').classList.toggle('on', inRace()); $('touch').classList.toggle('on', isTouch && ['grid', 'race'].includes(G.state) && !id);
}
function setState(s) { G.state = s; G.stateT = 0; }
const same = (a, b) => a && b && a.seed === b.seed && a.theme === b.theme && a.look === b.look && !!a.hazards === !!b.hazards;
let building = 0;
async function prepare(cfg, bar) { // returns false if something newer took over
  fix(cfg); cfg.look = save.settings.look; const id = ++building; if (track && same(track.cfg, cfg)) return true;
  const t = await Track.create(cfg.seed, cfg.theme, cfg.look, { hazards: cfg.hazards }, bar || undefined, bar ? nextFrame : null);
  if (id !== building) { t.dispose(); ENV.uVox.value = track?.vox ? 1 : 0; if (track) setWidths(track.L); return false; }
  t.cfg = { ...cfg }; if (track) { scene.remove(track.group); track.dispose(); } track = t; scene.add(t.group); t.setDetail(level());
  dynShadows(); for (const c of all) c.setStyle(cfg.look); heli.setStyle(cfg.look); sky.setStyle(cfg.look); return true;
}
function lineUp(cfg) { // put the field on the grid of the current track
  G.cfg = cfg; fx.clear(); post.lens.clear(); audio.silence(); voice.clear(); weather.set(cfg.wx, true);
  const solo = cfg.mode === 'time'; cars = solo ? [all[0]] : [...all];
  all.forEach(c => { c.group.visible = cars.includes(c); c.x = c.z = 9999; }); all[0].setLivery(LIVERIES[save.livery]);
  G.humans = []; const humans = cfg.humans | 0, r = rng(cfg.seed + 99), order = solo ? [] : all.map((_, i) => i).slice(humans).sort(() => r() - 0.5);
  for (let h = 0; h < humans; h++) order.splice(Math.min(order.length, 3 + h), 0, h);
  order.forEach((ci, slot) => {
    const c = all[ci], g = track.gridSlot(slot); c.reset(g.x, g.z, g.h, g.i); c.y = track.L.y[g.i]; c.progress = -g.back;
    const human = ci < humans; c.human = human ? ci + 1 : 0; c.skill = clamp(cfg.skill - 0.09 + (slot < 4 ? 0.07 : 0) + r() * 0.1, 0.4, 1.05); c.topMul = human ? 1 : 0.9 + cfg.skill * 0.1; c.accMul = human ? 1 : 0.88 + cfg.skill * 0.12;
    c.stats = human && cfg.upgrades ? { ...save.stats } : { engine: 0, grip: 0, armour: 0, ers: 0 }; c.ring.material.color.set(ci === 1 && humans > 1 ? 0x2f86ff : 0xffffff);
    c.name = human ? (humans > 1 ? 'Player ' + (ci + 1) : 'You') : ci === 0 ? 'Brandt' : c.team.driver; c.code = human ? (humans > 1 ? 'P' + (ci + 1) : 'You') : c.name; c.anger = human ? 0 : (save.anger[ci] || 0) * 0.5; c.cleanT = 99; c.name0 = key(c); if (human) G.humans[ci] = c;
  });
  G.pace = humans ? save.settings.pace : 1; for (const c of all) c.pace = G.pace; weather.redraw = 2;
  Object.assign(G, { order: [...cars], go: false, fastest: 0, raceT: 0, wxDone: false, paused: false, lastPos: null, finishCount: 0, lights: 0, out: [], offences: 0, rowing: 0, slow: 0, style: 0, combo: 0, nextOut: 26, ghostRec: [], flew: false, worst: 0, towT: 0 });
  G.twister = cfg.hazards && chance(cfg.mode ? 0.6 : 0.75) ? { i: track.L.n * 0.55, x: 0, z: 0, y: 0, on: false } : null;
  G.newStars = []; G.nearMiss = null; director.reset(); tilt.yaw0 = tilt.yaw; track.setLamps(0); setupGhost(cfg); buildMinimap(); document.documentElement.style.setProperty('--ui', THEMES[cfg.theme].ui);
  const p = all[order[0]]; camState.x = p.x; camState.y = p.y; camState.z = p.z; heli.pos.set(p.x - 30, p.y + 17, p.z - 30);
}
// attract mode: leave the home screen alone and the menus make way for a broadcast that tours the circuits
const demo = { idle: 0, on: false, t: 0, busy: false, seen: [], hud: 0, lead: null };
function wake() { demo.idle = 0; if (!demo.on) return false; demo.on = false; document.body.classList.remove('attract'); voice.clear(); return true; }
function demoCard() { const L = track.L, S = L.survey; $('at-name').textContent = L.name; $('at-sub').textContent = [L.country, L.km && L.km.toFixed(1) + ' km', S && S.climb > 6 && Math.round(S.climb) + ' m of climb', WEATHER[G.cfg.wx].label.toLowerCase()].filter(Boolean).join(', '); $('at-card').classList.remove('in'); void $('at-card').offsetWidth; $('at-card').classList.add('in'); }
async function demoNext() {
  demo.busy = true; document.body.classList.add('fade'); await new Promise(r => setTimeout(r, 420)); let left = CALENDAR.filter(n => !demo.seen.includes(n) && n !== track.L.name); if (!left.length) { demo.seen = []; left = CALENDAR.filter(n => n !== track.L.name); }
  const n = pick(left); demo.seen.push(n); if (demo.on && G.state === 'home') { await goHome(calendarCfg(n, chance(0.3) ? { wx: pick(['rain', 'sunset', 'clear', 'night']) } : {}), () => {}); demo.t = 0; demoCard(); voice.say('place', 'in_' + n, 0, 0); } document.body.classList.remove('fade'); demo.busy = false;
}
function demoTick(dt) {
  if (G.state !== 'home') { demo.idle = 0; if (demo.on) wake(); return; } if (G.sheet || document.hidden || document.body.classList.contains('busy') || $('cal').classList.contains('on')) { demo.idle = 0; return; }
  demo.idle += dt; if (!demo.on && demo.idle > 20) { demo.on = true; demo.t = 0; demo.seen.push(track.L.name); document.body.classList.add('attract'); demoCard(); voice.say('place', 'in_' + track.L.name, 0, 0); }
  if (!demo.on) return; demo.t += dt; if (demo.t > 42 && !demo.busy) demoNext(); if ((demo.hud -= dt) > 0) return; demo.hud = 0.25;
  const o = ranking(), c = director.s?.c, i = o.indexOf(c); $('at-board').innerHTML = o.slice(0, 5).map((q, k) => `<li class="${q === c ? 'me' : ''}"><span>${k + 1}</span><i style="background:${q.team.hex}"></i>${q.name}</li>`).join('');
  const N = track.L.names; let w = ''; if (N && c) { w = N[N.length - 1][0]; for (const [t, s] of N) if (s <= c.sample) w = t; } txt('at-where', w); if (o[0] !== demo.lead) { if (demo.lead && key(o[0])) voice.say('lead', 'lead_' + key(o[0]), 0, 14); demo.lead = o[0]; } else if (i > 0 && Math.hypot(o[i - 1].x - c.x, o[i - 1].z - c.z) < 9) voice.say('lead', 'close', 0, 26);
}
$('attract').addEventListener('pointerup', () => setTimeout(wake, 30));
// home screen: the circuit you are about to race, with a live demo race running on it
async function goHome(cfg, bar) { regain();
  cfg ||= G.next || quickCfg(); G.next = cfg; closeSheet(); setState('home'); G.camT = 0; if (track) setScreen('home');
  save.seen = 1; if (!await prepare(cfg, bar || null)) return; lineUp({ ...cfg, humans: 0, laps: 999, skill: 0.86, mode: '' }); G.go = true; cars.forEach(c => { c.energy = 1; }); drawHome(); setScreen('home');
}
const quickCfg = () => !save.seen ? classicCfg(classic('Spa')) : Math.random() < 0.72 ? calendarCfg(pick(CALENDAR.filter(n => nStars(save.stars[n === 'Monaco' ? MONACO : classic(n).id]) < 3 && !(G.next && generateLayout(G.next.seed).name === n)).concat(chance(0.2) ? CALENDAR : []) ) || pick(CALENDAR)) : Math.random() < 0.5 ? classicCfg(pick(CLASSICS)) : ({ seed: 1000 + Math.floor(Math.random() * 99999), theme: pick(THEME_KEYS), wx: pick(['clear', 'clear', 'sunset', 'overcast', 'rain', 'night']), laps: 3, skill: save.quickSkill || 0.68, humans: 1, label: 'Quick race' });
async function startRace(cfg) { regain();
  fix(cfg); audio.unlock(); closeSheet(); const wait = track && same(track.cfg, { ...cfg, look: save.settings.look }) ? null : $('wait');
  if (wait) { $('w-name').textContent = generateLayout(cfg.seed).name; $('w-map').innerHTML = outline(cfg.seed); wait.style.background = THEMES[cfg.theme].ui; wait.classList.add('on'); $('w-bar').style.transform = 'scaleX(0)'; await nextFrame(); }
  const ok = await prepare(cfg, wait ? k => { $('w-bar').style.transform = `scaleX(${k})`; } : null); if (!ok) return;
  setState('grid'); lineUp(cfg); setScreen(null); snapCamera(); tick(1 / 60); wait?.classList.remove('on');
  $('card-title').textContent = track.L.name; $('card-sub').textContent = `${cfg.label}. ${cfg.mode === 'elim' ? 'Last car out every 20 seconds' : cfg.mode === 'time' ? 'Beat the clock' : cfg.laps + ' laps'}, ${WEATHER[cfg.wx].label.toLowerCase()}${cfg.humans === 1 && starKey(cfg) ? '. ' + starGoal(cfg.seed) : ''}`; $('card').classList.add('show');
  setTimeout(() => { if (G.state === 'grid') { const n = 'in_' + track.L.name; if (cfg.mode === 'time') voice.say('lead', 'ghost', 1, 0); else if (voice.has('place', n)) voice.say('place', n, 1, 0); else voice.say('lead', 'th_' + cfg.theme, 1, 0); } }, 150);
}

// ---------------------------------------------------------------- input
const keys = new Set();
const touch = { steer: 0, id: null, x0: 0, brake: false, boost: false, gas: false };
addEventListener('keydown', e => { if (wake()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && inRace() && !G.paused && !G.sheet) e.preventDefault();
  audio.unlock(); G.idle = 0;
  if (e.repeat) return;
  keys.add(e.code);
  if (G.state === 'home' && !G.sheet && (e.code === 'Enter' || e.code === 'Space')) { if (document.activeElement?.tagName !== 'BUTTON') startRace(G.next); return; }
  if (G.state === 'grid' && (e.code === 'Space' || e.code === 'Enter')) skipGrid();
  if (e.code === 'Escape' && G.sheet) { closeSheet(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'KeyC') cycleCam();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyF') fullscreen();
  if (e.code === 'KeyR' && G.state === 'race') G.humans.forEach(c => respawn(c));
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, () => { const c = audio.ctx; if (c && c.state !== 'running' && !document.hidden) c.resume().catch(() => {}); }, { passive: true, capture: true }); // calls, alarms and Siri take the sound away: the next touch brings it back
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (G.state === 'race' || G.state === 'grid') togglePause(true); audio.ctx?.suspend(); } else audio.ctx?.resume(); });
addEventListener('pointerdown', () => { audio.unlock(); demo.idle = 0; });
addEventListener('pointermove', e => { demo.idle = 0; if (demo.on && e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 12) wake(); });

// Steering zone. 'stick' suits the camera: behind the car it is a left-right slide, from above you point where to go.
$('modes').addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) $('modes').scrollLeft += e.deltaY; }, { passive: true });
const pad = $('steerzone'), knob = $('knob'), nub = $('nub');
Object.assign(touch, { y0: 0, dir: null, tilt: 0 });
const slides = () => save.settings.touch === 'slide' || (save.settings.touch === 'stick' && LOW.has(save.settings.cam));
const reach = () => clamp(Math.min(W, H) * 0.1, 46, 84) * (slides() ? 1.45 / save.settings.sens : 1); // thumb travel for full lock, in pixels
function thumb(dx, dy) {
  const R = reach();
  if (slides()) { touch.steer = clamp(dx / R, -1, 1); touch.dir = null; } else { touch.steer = 0; if (Math.hypot(dx, dy) > R * 0.28) touch.dir = Math.atan2(dx, dy); }
}
function steerMove(e) {
  if (save.settings.touch === 'arrows') { const b = pad.getBoundingClientRect(); touch.steer = e.clientX < b.left + b.width / 2 ? -1 : 1; pad.dataset.d = touch.steer; return; }
  const R = reach(), sl = slides(); let dx = e.clientX - touch.x0, dy = sl ? 0 : e.clientY - touch.y0; const l = Math.hypot(dx, dy);
  if (l > R) { touch.x0 += dx * (1 - R / l); touch.y0 += dy * (1 - R / l); dx *= R / l; dy *= R / l; } // the base trails the thumb, so you never run out of room
  thumb(dx, dy); knob.classList.toggle('wide', sl); knob.style.width = sl ? R * 2 + 66 + 'px' : ''; knob.style.marginLeft = sl ? -(R + 33) + 'px' : ''; nub.style.transform = `translate(${dx}px,${dy}px)`; knob.style.left = touch.x0 + 'px'; knob.style.top = touch.y0 + 'px';
}

// ---- tilt: turn the device like a steering wheel. Works wherever the browser passes the motion sensor to the page.
const tilt = { state: 'checking', raw: 0, seen: 0, perm: null, can: null, armed: false, log: [], frame: null, off: 0, lean: 0 };
// Which way up the picture is: read from gravity, never from the browser, because home-screen apps on the iPad can report the wrong angle.
// 0 portrait, 90 and 270 landscape, 180 upside down. Until the sensor has spoken, the browser's word and the shape of the window have to do.
const osAngle = () => ((screen.orientation?.angle ?? window.orientation ?? 0) % 360 + 360) % 360, guessAngle = () => { const a = osAngle(); return innerWidth > innerHeight * 1.05 && a % 180 === 0 && screen.width < 1400 && isTouch ? 90 : a; }, screenAngle = () => tilt.frame ?? guessAngle();
const calKey = () => screenAngle() % 180 ? 'land' : 'port';
// Centre is true level, measured against gravity, unless you calibrate. Portrait and landscape are calibrated separately.
const tiltCal = () => { const c = save.settings.cals?.[calKey()], o = save.settings.cals?.[calKey() === 'land' ? 'port' : 'land']; return c || { z: 0, l: o?.l || 22, r: o?.r || 22 }; };
const tiltMean = (from, to = 0) => { const n = performance.now(), l = tilt.log.filter(q => q[0] >= n - from && q[0] <= n - to); return l.length ? l.reduce((a, q) => a + q[1], 0) / l.length : tilt.raw; };
const permOf = r => typeof r === 'string' ? r : r?.motion?.state ?? r?.motion ?? r?.state ?? null;
async function tiltSetup() { // can this view ever have motion?
  if (!('DeviceOrientationEvent' in window) && !('DeviceMotionEvent' in window)) { tilt.state = 'unavailable'; return tiltNote(); }
  const wait = window.claude?.use ? window.claude.use('permissions').then(async p => { tilt.perm = p; if (p?.state) tilt.can = permOf(await p.state('motion')); }).catch(() => {}) : Promise.resolve();
  await Promise.race([wait, new Promise(r => setTimeout(r, 4000))]); if (tilt.state === 'checking') tilt.state = tilt.can === 'unavailable' ? 'unavailable' : tilt.can === 'denied' ? 'denied' : tilt.can === 'granted' ? 'ready' : 'off'; tiltNote();
  wait.then(() => { if (tilt.can === 'unavailable' && tilt.state !== 'on') { tilt.state = 'unavailable'; tiltNote(); } });
}
const tiltOf = (x, y, frame, turn = 0) => { // held up, this is the turn of the wheel itself, however far back you lean it; laid flat, it is how far one edge drops
  const a = frame * Math.PI / 180, side = x * Math.cos(a) - y * Math.sin(a), up = x * Math.sin(a) + y * Math.cos(a), w = smooth((Math.hypot(x, y) - 0.3) / 0.35), upright = clamp(Math.atan2(side, up), -1.9, 1.9); return { v: -lerp(Math.asin(clamp(side, -1, 1)) + turn, upright, w) * 57.3, upright, w };
};
const upFrame = (x, y) => ((Math.round(Math.atan2(x, y) / (Math.PI / 2)) * 90) % 360 + 360) % 360;
const level3 = (x, y, z, yaw = null) => { // world "up" in device axes -> how far the wheel is turned, in degrees, right positive
  const now = performance.now(), dt = now - tilt.seen, held = Math.hypot(x, y); tilt.lean = Math.atan2(held, Math.abs(z)) * 57.3;
  const dir = Math.atan2(x, y) * 57.3, near = Math.round(dir / 90) * 90, best = (near % 360 + 360) % 360; // the edge that points up is the top of the picture
  if (tilt.frame === null) { if (held > 0.47) tilt.frame = best; else if (save.settings.frame !== undefined) tilt.frame = save.settings.frame; else if (held > 0.12) { const wide = innerWidth > innerHeight; tilt.frame = !/iP(ad|hone)|Macintosh/.test(navigator.userAgent) ? best : wide ? x > 0 ? 90 : 270 : y > 0 ? 0 : 180; } }
  else if (best === tilt.frame || held < 0.47) tilt.off = 0; // lying nearly flat, a dipped edge looks just like a turned picture, so nothing changes there
  else { tilt.off += Math.min(dt, 200); const race = inRace() && !G.paused; if (tilt.off > (race ? 1600 : 300) && Math.abs(dir - near) < (race ? 24 : 42)) { tilt.frame = best; tilt.off = 0; tilt.log.length = 0; } } // and a big turn of the wheel is not a turn of the picture
  const { upright, w } = tiltOf(x, y, screenAngle());
  let turn = 0;
  if (yaw !== null) { // gravity cannot feel a wheel-like turn of a phone lying flat. There the heading of its edge can help, but only once it has been seen to agree with gravity while held up
    if (tilt.yaw0 === undefined || dt > 1500 || tilt.yawA !== screenAngle()) { tilt.yaw0 = tilt.yaw = yaw; tilt.yawA = screenAngle(); tilt.up0 = upright; }
    const rel = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), dy = rel(yaw, tilt.yaw), du = upright - (tilt.up0 ?? upright); if (w > 0.7 && Math.abs(dy) < 0.3 && Math.abs(du) < 0.3) tilt.proof = clamp((tilt.proof || 0) * 0.9995 + dy * du * 20, -1, 1); tilt.up0 = upright; tilt.yaw = yaw;
    const d = rel(yaw, tilt.yaw0); tilt.yaw0 += d * Math.min(1, Math.min(dt, 100) / ((tilt.spun = Math.abs(d) > (tilt.spun ? 0.04 : 0.9)) ? 500 : 14000)); if (Math.abs(tilt.proof || 0) > 0.12) turn = clamp(d, -1.1, 1.1) * Math.sign(tilt.proof);
  }
  const v = tiltOf(x, y, screenAngle(), turn).v; tilt.raw = dt > 300 ? v : tilt.raw + (v - tilt.raw) * (1 - Math.exp(-dt / 22)); tilt.seen = now; tilt.log.push([now, tilt.raw, x, y]); while (tilt.log[0][0] < now - 1600) tilt.log.shift(); if (tilt.state !== 'on') { tilt.state = 'on'; tiltNote(); if (inRace()) { document.body.classList.add('tilting'); toast('Tilt is on'); } } };
function onTilt(e) { if (e.beta === null || e.gamma === null || e.beta === undefined) return; tilt.ori = performance.now(); const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180; let yaw = null;
  if (e.alpha !== null && e.alpha !== undefined) { const al = e.alpha * Math.PI / 180, q = screenAngle() * Math.PI / 180, rx = Math.cos(q), ry = -Math.sin(q), ca = Math.cos(al), sa = Math.sin(al); // direction of the right-hand edge over the ground
    const X = (ca * Math.cos(g) - sa * Math.sin(b) * Math.sin(g)) * rx - sa * Math.cos(b) * ry, Y = (sa * Math.cos(g) + ca * Math.sin(b) * Math.sin(g)) * rx + ca * Math.cos(b) * ry; if (Math.hypot(X, Y) > 0.35) yaw = Math.atan2(Y, X); }
  level3(-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g), yaw); }
function onMotion(e) { // some devices only send this one
  const a = e.accelerationIncludingGravity; if (!a || a.x === null || performance.now() - (tilt.ori || -1e9) < 1000) return; const l = Math.hypot(a.x, a.y, a.z), s = /iP(ad|hone)|Macintosh/.test(navigator.userAgent) ? -1 : 1; if (l > 4) level3(s * a.x / l, s * a.y / l, s * a.z / l);
}
function tiltListen() { for (const [n, f] of [['deviceorientation', onTilt], ['devicemotion', onMotion]]) { removeEventListener(n, f); addEventListener(n, f); } }
// iPadOS only accepts the request straight from a tap, so both requests go out together before anything else is awaited
function tiltArm() {
  if (tilt.armed || tilt.state === 'on' || tilt.state === 'unavailable' || (tilt.perm && tilt.can !== 'granted')) return; tilt.armed = true; tiltListen();
  const asks = [window.DeviceMotionEvent, window.DeviceOrientationEvent].filter(E => E?.requestPermission).map(E => { try { return Promise.resolve(E.requestPermission()); } catch (x) { return Promise.reject(x); } });
  Promise.allSettled(asks).then(async r => {
    if (r.length && !r.some(x => x.value === 'granted')) { tilt.armed = false; tilt.state = r.some(x => x.value === 'denied') ? 'denied' : ++tilt.tries > 3 ? 'unavailable' : 'ready'; return tiltNote(); }
    tiltListen(); await new Promise(q => setTimeout(q, 1500)); if (tilt.state !== 'on') { tilt.state = 'unavailable'; tilt.armed = false; tiltNote(); if (inRace()) toast('No tilt sensor here, use your thumb'); }
  });
}
tilt.tries = 0;
async function tiltOn() { // from the settings button: ask the platform first, then the device
  if (tilt.state === 'on') return; if (tilt.perm && tilt.can !== 'granted') { tilt.state = 'asking'; tiltNote(); persist(); try { tilt.can = permOf(await tilt.perm.request(['motion'])) || permOf(await tilt.perm.state?.('motion')); } catch { tilt.can = null; } tilt.state = tilt.can === 'granted' ? 'ready' : tilt.can === 'denied' ? 'denied' : tilt.can === 'unavailable' ? 'unavailable' : 'off'; return tiltNote(); }
  if (tilt.state === 'unavailable') { tilt.state = 'off'; tilt.tries = 0; } tiltArm();
}
const DEV = /iPhone|Mobile/.test(navigator.userAgent) && !/iPad/.test(navigator.userAgent) ? 'phone' : /iPad|Macintosh/.test(navigator.userAgent) ? 'iPad' : 'tablet';
const inClaude = !!window.claude?.use; // the same code runs inside Claude and as its own web app
for (const e of document.querySelectorAll('.ver')) e.textContent = `Version ${VERSION}, ${DATE}`;
function tiltNote() {
  const el = $('tilt-note'); if (!el) return; const on = save.settings.touch === 'tilt'; $('tilt-box').hidden = !on;
  el.textContent = { on: save.settings.cals?.[calKey()] ? `Tilt is calibrated to you. Turn the ${DEV} like a steering wheel.` : `Turn the ${DEV} like a steering wheel. Level is straight ahead. Calibrate it if you hold the ${DEV} at an angle, or want lighter or heavier steering.`, checking: 'Checking for a motion sensor.', off: inClaude ? 'Tap Turn on tilt and allow motion. The page may reload once.' : 'Tap Turn on tilt and allow motion.', ready: 'Nearly there. Tap Start tilt.', asking: 'Waiting for your answer to the motion question.', denied: inClaude ? 'Motion is blocked for this game. Allow it from the Permissions menu on this page, or in Safari website settings, then reload.' : 'Motion is blocked for this game. Close it completely, open it again and choose Allow.', unavailable: inClaude ? 'Tilt cannot work here. The Claude app does not share the motion sensor with games. Copy the link and paste it into Safari to play with tilt.' : 'No motion sensor is reaching the game on this device. Tilt needs a phone or tablet.' }[tilt.state];
  $('tilt-go').hidden = !['off', 'ready'].includes(tilt.state); $('tilt-go').textContent = tilt.state === 'ready' ? 'Start tilt' : 'Turn on tilt'; $('tilt-copy').hidden = tilt.state !== 'unavailable' || !inClaude; $('tilt-bar').hidden = $('tilt-flip').hidden = $('tilt-cal').hidden = tilt.state !== 'on'; $('tilt-reset').hidden = tilt.state !== 'on' || !save.settings.cals?.[calKey()]; $('p-cal').hidden = !tiltLive();
}
const tiltLive = () => save.settings.touch === 'tilt' && tilt.state === 'on' && performance.now() - tilt.seen < 1500;
const tiltSteer = () => { const c = tiltCal(), d = (tilt.raw - c.z) * (save.settings.flip ? -1 : 1), full = (d < 0 ? c.l : c.r) / save.settings.sens; return clamp(Math.sign(d) * Math.max(0, Math.abs(d) - 1) / Math.max(4, full - 1), -1, 1); };
// Setting up tilt: one screen that shows live what the game feels. Hold it as you like, say that is straight, choose how far to turn. No steps to get stuck in.
const cal = { step: 0, note: 0 };
function calStart() { cal.step = 1; cal.note = 0; $('cal').classList.add('on'); calShow(); }
function calEnd() { cal.step = 0; $('cal').classList.remove('on'); tiltNote(); syncMenu(); }
function calShow() { const c = tiltCal(); $('cal-deg').value = Math.round((c.l + c.r) / 2); $('cal-dn').textContent = `Full steering at ${Math.round((c.l + c.r) / 2)}\u00b0`; $('cal-flip').setAttribute('aria-pressed', !!save.settings.flip); $('cal-key').textContent = calKey() === 'land' ? 'Landscape' : 'Portrait'; }
function calSave(o) { const c = tiltCal(); (save.settings.cals ||= {})[calKey()] = { z: c.z, l: c.l, r: c.r, ...o }; persist(); calShow(); }
function calTick(dt) {
  if (!cal.step) return; if (performance.now() - tilt.seen > 1500) { $('cal-p').textContent = tilt.state === 'on' ? 'Waiting for the motion sensor. Move it a little.' : 'The motion sensor is not on yet.'; return; }
  const st = tiltSteer(), d = tilt.raw - tiltCal().z; if (cal.key !== calKey()) { cal.key = calKey(); calShow(); }
  $('cal-w').style.transform = `rotate(${d}deg)`; $('cal-dot').style.left = 50 + st * 46 + '%'; $('cal-n').textContent = Math.abs(st) < 0.03 ? 'Straight ahead' : `${st < 0 ? 'Left' : 'Right'} ${Math.round(Math.abs(st) * 100)}%`;
  cal.note -= dt; $('cal-p').textContent = cal.note > 0 ? 'Set. Now turn left and right and watch the marker.' : `Hold the ${DEV} the way you like to drive, then tap Set straight ahead.`;
  $('cal-dbg').textContent = `Sensor: turned ${Math.round(tilt.raw)}\u00b0, leaning ${Math.round(tilt.lean)}\u00b0, holding ${screenAngle()}\u00b0, browser says ${osAngle()}\u00b0`;
}
function setStraight() { // the moment just before the tap, because tapping nudges it. It is straight now, so gravity also says for certain which way up it is
  const n = performance.now(), l = tilt.log.filter(q => q[0] >= n - 900 && q[0] <= n - 150), k = l.length || 1, x = l.reduce((a, q) => a + q[2], 0) / k, y = l.reduce((a, q) => a + q[3], 0) / k; if (l.length && Math.hypot(x, y) > 0.07) tilt.frame = save.settings.frame = upFrame(x, y);
  tilt.off = 0; tilt.yaw0 = tilt.yaw; const c = tiltCal(); (save.settings.cals ||= {})[calKey()] = { l: c.l, r: c.r, z: l.length ? clamp(tiltOf(x, y, screenAngle()).v, -45, 45) : 0 }; tilt.log.length = 0; persist();
}
function tiltCentre() { setStraight(); tiltNote(); toast('Straight ahead is set'); }
// Browsers on touch screens only send a click for a single, still finger, and can cancel it. This answers every deliberate tap:
// any finger, even while another is steering, as long as it is lifted on or next to the button it landed on.
const taps = new Map(), echoes = []; // echoes: taps already answered, whose late browser click must be ignored once
const pressed = (b, on) => b.classList.toggle('press', on), scroller = b => b.closest('.body, .panel, #modes, #home'), scrolled = s => s ? s.scrollTop + s.scrollLeft : 0;
function endTap(e, cancelled) {
  const s = taps.get(e.pointerId); taps.delete(e.pointerId); if (!s) return; pressed(s.b, false); if (s.b.dataset.native !== undefined) return;
  let b = s.b; if (!b.isConnected) b = document.elementFromPoint(s.x, s.y)?.closest('button'); if (!b || b.disabled) return; // the menu was redrawn under the finger
  const x = cancelled ? s.lx : e.clientX, y = cancelled ? s.ly : e.clientY, r = b.getBoundingClientRect(), m = b.closest('#hud') ? 26 : 12, moved = Math.hypot(x - s.x, y - s.y);
  if (x < r.left - m || x > r.right + m || y < r.top - m || y > r.bottom + m || Math.abs(scrolled(s.sc) - s.at) > 6 || (cancelled && (moved > 24 || e.timeStamp - s.t > 700 || (s.sc && (s.sc.scrollHeight > s.sc.clientHeight + 2 || s.sc.scrollWidth > s.sc.clientWidth + 2))))) return; /* in a list, a cancelled touch is the start of a scroll */
  echoes.push({ x: e.clientX || x, y: e.clientY || y, t: e.timeStamp }); b.click();
}
addEventListener('pointerdown', e => { const b = e.target.closest?.('button'); if (b && !b.disabled && e.pointerType !== 'mouse') { const sc = scroller(b); taps.set(e.pointerId, { b, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: e.timeStamp, sc, at: scrolled(sc) }); pressed(b, true); } }, true);
addEventListener('pointermove', e => { const s = taps.get(e.pointerId); if (s) { s.lx = e.clientX; s.ly = e.clientY; } }, { capture: true, passive: true });
addEventListener('pointerup', e => endTap(e, false), true); addEventListener('pointercancel', e => endTap(e, true), true);
addEventListener('click', e => { if (!e.isTrusted) return; audio.unlock(); if (save.settings.touch === 'tilt') tiltArm(); while (echoes.length && e.timeStamp - echoes[0].t > 900) echoes.shift(); /* compares when the finger lifted, not when a busy page got round to it */ const i = e.pointerType === 'mouse' ? -1 : echoes.findIndex(q => Math.hypot(q.x - e.clientX, q.y - e.clientY) < 40); if (i >= 0) { echoes.splice(i, 1); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, e => e.preventDefault(), { passive: false }); // a pinch or double tap must not zoom the page and move the buttons
addEventListener('touchend', () => { audio.unlock(); if (save.settings.touch === 'tilt') tiltArm(); }, { capture: true, passive: true });

pad.addEventListener('pointerdown', e => {
  if (touch.id !== null) return;
  e.preventDefault(); touch.id = e.pointerId; touch.x0 = e.clientX; touch.y0 = e.clientY; touch.dir = null; touch.steer = 0; if (tiltLive()) { touch.steerBrake = true; pad.dataset.d = 2; return; } try { pad.setPointerCapture(e.pointerId); } catch {}
  pad.classList.add('used'); if (save.settings.touch !== 'arrows') knob.classList.add('on'); steerMove(e);
});
pad.addEventListener('pointermove', e => { if (e.pointerId === touch.id && !touch.steerBrake) { const l = e.getCoalescedEvents?.(); steerMove(l?.length ? l[l.length - 1] : e); } });
const endSteer = e => { if (e.pointerId !== touch.id) return; touch.id = null; touch.steer = 0; touch.dir = null; touch.steerBrake = false; pad.dataset.d = 0; knob.classList.remove('on'); nub.style.transform = ''; };
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(ev, endSteer);
// Pedal zone: anywhere near a button counts, and thumbs can slide from one to the next
const pz = $('pedalzone'), held = new Map(), PB = { brake: $('bBrake'), boost: $('bBoost'), gas: $('bGas') };
const syncPedals = () => { const on = new Set(held.values()); for (const k in PB) { touch[k] = on.has(k); PB[k].classList.toggle('down', touch[k]); } };
const nearestPedal = e => { let best = null, bd = 1e9; for (const k in PB) { const b = PB[k].getBoundingClientRect(); if (!b.width) continue; const d = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) - b.width / 2; if (d < bd) { bd = d; best = k; } } return best; };
pz.addEventListener('pointerdown', e => { e.preventDefault(); try { pz.setPointerCapture(e.pointerId); } catch {} held.set(e.pointerId, nearestPedal(e)); syncPedals(); });
pz.addEventListener('pointermove', e => { if (held.has(e.pointerId)) { held.set(e.pointerId, nearestPedal(e)); syncPedals(); } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) pz.addEventListener(ev, e => { held.delete(e.pointerId); syncPedals(); });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => { if (!e.target.closest('.body, .panel, #modes, #home, input')) e.preventDefault(); } /* stop the page dragging in a race, never in a menu */, { passive: false });

function humanControls(c, dt) {
  const two = G.humans.length > 1, p = c.human;
  const k = (...a) => a.some(x => keys.has(x));
  let left, right, up, down, boost;
  if (!two) {
    left = k('ArrowLeft', 'KeyA'); right = k('ArrowRight', 'KeyD'); up = k('ArrowUp', 'KeyW'); down = k('ArrowDown', 'KeyS'); boost = k('Space', 'ShiftLeft', 'ShiftRight');
  } else if (p === 1) {
    left = k('KeyA'); right = k('KeyD'); up = k('KeyW'); down = k('KeyS'); boost = k('ShiftLeft', 'Space');
  } else {
    left = k('ArrowLeft'); right = k('ArrowRight'); up = k('ArrowUp'); down = k('ArrowDown'); boost = k('ShiftRight', 'Enter', 'Slash');
  }
  let steerT = (right ? 1 : 0) - (left ? 1 : 0), analog = null, aim = null, gas = up ? 1 : 0, brake = down ? 1 : 0;
  if (p === 1) {
    if (tiltLive()) { analog = tiltSteer(); if (touch.steerBrake) brake = 1; }
    else if (touch.id !== null && save.settings.touch === 'arrows') steerT = touch.steer;
    else if (touch.dir !== null) aim = touch.dir + camState.yaw; // overhead: a heading on screen
    else if (touch.id !== null) analog = touch.steer;
    if (touch.brake) brake = 1;
    if (touch.boost) boost = true;
    if (touch.gas) gas = 1;
  }
  let gp = null;
  try { gp = [...(navigator.getGamepads?.() || [])].filter(Boolean)[p - 1]; } catch {} // blocked in some embedded views
  if (gp) {
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.12) analog = ax;
    if (gp.buttons[14]?.pressed) steerT = -1;
    if (gp.buttons[15]?.pressed) steerT = 1;
    gas = Math.max(gas, gp.buttons[7]?.value || 0, gp.buttons[0]?.pressed ? 1 : 0);
    brake = Math.max(brake, gp.buttons[6]?.value || 0, gp.buttons[1]?.pressed ? 1 : 0);
    if (gp.buttons[2]?.pressed || gp.buttons[5]?.pressed) boost = true;
  }
  if (save.settings.autoGas && !brake) gas = 1;
  c.input ??= 0;
  if (analog !== null) c.input += (analog - c.input) * Math.min(1, dt * 34); // as direct as possible: lag is what makes people over-correct
  else { const rate = steerT === 0 || steerT * c.input < 0 ? 9 : 4.6; c.input += clamp(steerT - c.input, -rate * dt, rate * dt); }
  // Everything below works in turn rate, so the car is never asked for more than the tyres can give
  const L = track.L, n = L.n, a = save.settings.assist, sp = Math.max(c.speed, 0.1), wrapPi = x => Math.atan2(Math.sin(x), Math.cos(x)), full = c.yawRate(sp, weather.cur), drift = brake > 0.5 && Math.abs(c.input) > 0.85 ? 1.6 : 1;
  const wMax = Math.min(full, (a === 2 ? 9 : 2.15) * drift, c.gripYaw(sp, weather.cur) * 1.04 * drift), look = (c.sample + Math.round((2.5 + sp * 0.13) / L.step)) % n, road = Math.atan2(L.tx[look], L.tz[look]); let bend = 0; for (let j = -2; j <= 3; j++) bend += L.curv[(look + j + n) % n]; bend /= 6;
  // Steady (level 1): on a straight the car holds its line; in a bend it does nothing until you steer, then it sharpens the turn you asked for
  const push = smooth((Math.abs(c.input) - 0.05) / 0.2), straight = 1 - smooth((Math.abs(bend) - 0.0035) / 0.005), agree = Math.sign(-c.input) === Math.sign(bend), F = a === 2 ? 0.94 : a ? 0.86 * Math.max(straight, push * (agree ? 1 : 0.45)) : 0, E = a === 2 ? 1 : a ? (aim !== null ? 0.8 : push) : 0;
  const lat = c.lateral || 0, edge = Math.sign(lat) * Math.max(0, Math.abs(lat + (c.vx * -L.tz[c.sample] + c.vz * L.tx[c.sample]) * 0.22) - (HALF_W - 3.3)), away = wrapPi(road - c.h); let w;
  if (aim !== null) { // pointing: turn to that heading, eased towards the road when you are roughly along it
    let e = wrapPi(aim - c.h); const off = wrapPi(aim - road); const P = a === 2 ? 0.94 : a ? 0.8 : 0; if (P && Math.abs(off) < 1.1) e = wrapPi(road + off * (1 - P * 0.7) + edge * 0.085 * E - c.h); if (Math.abs(wrapPi(aim - c.h)) > 2.5 && sp > 12) brake = 1; w = clamp(e * 4.4 * save.settings.sens, -wMax, wMax); if (P && Math.abs(off) < 1.1) w = clamp(w + bend * sp * P * 0.5, -wMax, wMax);
  } else { // your input sets an angle across the road, so centring always straightens the car and it cannot start weaving
    const i = c.input, spin = -(i * 0.5 + i * i * i * 0.5) * wMax, /* gentle near the centre, everything at the edge */ ang = clamp(17 / sp, 0.24, 0.8), held = a === 1 && agree ? i - Math.sign(i) * (1 - straight) * Math.min(Math.abs(i), 0.38) : i, e = wrapPi(road - held * ang + edge * 0.085 * E - c.h), lane = e * 4.6 + bend * sp * 0.5; w = clamp(lerp(spin, lane, drift > 1 ? 0 : F), -wMax, wMax);
  }
  if (sp < 9 || Math.abs(away) > 1.9) w = aim !== null ? w : -c.input * full; // slow or facing the wrong way: plain steering to recover
  let assistBrake = 0; if (a === 2 && sp > 8) { const q = (c.sample + Math.round(sp * 0.21 / L.step)) % n, safe = L.vmax[q] * (a === 2 ? 0.97 : 0.99) * (0.45 + weather.cur.grip * 0.55); if (sp > safe + 1.5) assistBrake = clamp((sp - safe) / 9, 0, a === 2 ? 1 : 0.9); const wide = Math.abs(edge) - 1; if (wide > 0 && sp > 24) assistBrake = Math.max(assistBrake, Math.min(0.55, wide * 0.22)); }
  c.steer = full > 0.05 ? clamp(-w / full, -1, 1) : 0; c.throttle = (assistBrake > 0.15 && !(boost && a < 2)) || (a === 2 && c.slip > 9 && !up) ? 0 : gas; c.brake = Math.max(brake, assistBrake);
  if (G.raceT < 0.45 && (boost || up) && !c.launched && c.launch <= 0 && (up ? G.gasEarly !== true : true)) { c.launched = true; c.launch = 0.9; if (c === G.humans[0]) { addStyle('Perfect start', 150); voice.say('lead', 'perfect', 2, 0); } }
  if (boost && !c.boost) { if (c.energy > 0.05) audio.sfx('boost'); else if (c === G.humans[0]) toast('Boost is empty, it refills as you drive'); }
  c.boost = boost;
}

// ---------------------------------------------------------------- race events
const audible = () => G.state !== 'home' || demo.on;
function near(x, z) { return clamp(1 - Math.hypot(x - camState.x, z - camState.z) / 110, 0, 1); }
let lastCrashSfx = 0;
function damage(c, amt) {
  if (!G.go || c.dead > 0 || c.ghost > 0 || c.finished) return;
  const mul = G.state === 'home' ? 1.3 : c.human ? (1 - c.stats.armour * 0.18) * (save.settings.assist === 2 ? 0.6 : 1) : 1.15;
  c.damage += amt * mul;
  if (c.damage > 55 && c.frontWing.visible) {
    c.frontWing.visible = false;
    for (let i = 0; i < 4; i++) fx.throwPart(new THREE.Mesh(fx.debrisGeo, c.debrisMat), c.x + Math.sin(c.h) * 3, c.z + Math.cos(c.h) * 3, 9);
    if (c.human) voice.say('eng', 'dmg', 1, 15);
  }
  if (c.damage >= 100) wreck(c);
}
function wreck(c) {
  fx.y0 = c.y; c.dead = 2.2; c.damage = 100; c.body.visible = false; c.wheels.forEach(w => w.steer.visible = false); c.vx = c.vz = 0;
  fx.explode(c.x, c.z, c.team.a);
  if (G.state === 'home' || G.state === 'results') { director.event('crash', c); if (G.t - (G.slowAt || -9) > 14) { G.slowAt = G.t; G.slow = 1.1; } }
  if (audible()) audio.sfx('boom', G.state === 'home' ? 0.35 : 0.3 + near(c.x, c.z) * 0.7);
  const k = c.name0, hit = c.hitBy && G.t - c.hitBy.t < 1.6 ? c.hitBy.car : null;
  if (!audible()) return;
  if (c.human) {
    navigator.vibrate?.(200); G.slow = 0.75;
    { const o = cars.filter(q => !q.human && q.dead <= 0).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0]; if (voice.rude && !hit && o && chance(0.55)) voice.talk([chance(0.5) ? ['lead', 'youcrash'] : null, [key(o), 'mock'], chance(0.6) ? ['eng', 'crash'] : ['colour', 'b_crash']], 2, 0); else if (hit && !hit.human) voice.talk([['lead', 'youcrash'], ['eng', 'theirs'], [key(hit), hit.anger > 1.4 ? 'retort' : 'sorry']], 2, 0);
    else voice.talk([['lead', 'youcrash'], chance(0.5) ? ['colour', 'b_crash'] : ['eng', 'crash']], 2, 0); }
  } else if (hit?.human) { // you did that. Expect a phone call.
    c.anger += 1.5; c.revenge = 16; G.rowing = G.t + 9; offence(2);
    voice.talk([['lead', 'wreck_' + k], [k, 'wreck'], ['eng', 'guilty']], 2, 0);
  } else if (hit) { G.rowing = G.t + 8; voice.talk([['lead', 'wreck_' + k], [k, 'wreck'], [key(hit), 'retort']], 1, 14); }
  else voice.talk([['lead', 'wreck_' + k], chance(0.5) ? ['colour', 'b_crash'] : null], 1, 12);
}
// race control keeps count, but only of contact that was your fault
function offence(n) {
  if (G.state !== 'race' || G.cfg.mode) return;
  const before = G.offences; G.offences += n;
  if (before < 3 && G.offences >= 3) voice.say('steward', 'warn', 1, 0);
  else if (Math.floor(G.offences / 8) > Math.floor(before / 8)) { G.humans[0].penalty += 5; flash('+5 seconds', 'Causing a collision', 2400); voice.say('steward', 'pen', 2, 0); }
}
function respawn(c) {
  if (!c) return;
  const L = track.L, i = c.sample, p = track.point(i, L.line[i] * 0.6);
  c.x = p.x; c.z = p.z; c.y = p.y; c.vy = 0; c.h = p.h; c.vx = Math.sin(p.h) * 10; c.vz = Math.cos(p.h) * 10; c.w = 0; c.dead = 0; c.ghost = 2.2; c.stuck = 0; c.skidPrev = null;
  c.repair(); c.energy = Math.max(c.energy, 0.5);
}
function onCarHit(a, b, rel, x, z, blame) {
  fx.y0 = a.y;
  fx.sparks(x, z, Math.min(30, rel * 2 | 0), (a.vx + b.vx) / 2, (a.vz + b.vz) / 2);
  if (audible() && near(x, z) > 0.2 && G.t - lastCrashSfx > 0.1) { audio.sfx('crash', clamp(rel / 30, 0.15, 1) * near(x, z)); lastCrashSfx = G.t; }
  for (const c of [a, b]) {
    const other = c === a ? b : a;
    if (rel > 6) { c.hitBy = blame === other ? { car: other, t: G.t } : c.hitBy; c.cleanT = 0; }
    damage(c, Math.max(0, rel - 6) * 0.55);
    if (c.human && rel > 9) { fx.shake = Math.max(fx.shake, rel / 45); navigator.vibrate?.(40); }
  }
  if (G.state === 'home' && rel > 10) { if (G.t - (G.touchAt || -9) > 6) { G.touchAt = G.t; director.event('touch', blame || a); } if (demo.on && near(x, z) > 0.4) voice.say('lead', 'contact', 0, 18); }
  if (G.state === 'race' && rel > 5) argument(a, b, rel, blame);
}
function argument(a, b, rel, blame) {
  const me = a.human ? a : b.human ? b : null;
  if (!me) { // rivals squabbling among themselves
    if (rel > 9 && near(a.x, a.z) > 0.25) { const x = blame === a ? b : a, y = x === a ? b : a; if (voice.talk([[key(x), chance(0.5) ? 'hit' : 'row'], [key(y), 'retort'], chance(0.6) ? ['colour', 'b_row'] : null], 1, 25)) G.rowing = G.t + 7; }
    return;
  }
  const r = me === a ? b : a, k = key(r); if (!k) return; // two-player contact stays between friends
  if (blame === me) {
    r.anger += 0.35 + rel / 28; if (rel > 9) offence(1);
    if (r.anger < 1.3) voice.talk([[k, 'hit'], chance(0.3) ? ['colour', 'b_contact'] : null], 1, voice.rude ? 6 : 10);
    else { r.revenge = 14; G.rowing = G.t + 8; voice.talk([[k, 'angry'], chance(0.6) ? ['eng', 'guilty'] : ['colour', 'b_row'], chance(0.4) ? ['eng', 'watch'] : null], 1, 10); }
  } else if (blame === r) {
    if (r.revenge > 0) { voice.talk([[k, 'revenge'], ['eng', 'theirs']], 1, 12); r.revenge = Math.min(r.revenge, 3); r.anger *= 0.6; }
    else if (rel > 8) voice.talk([[k, 'sorry'], chance(0.5) ? ['eng', 'theirs'] : null], 1, 14);
    r.anger = Math.max(0, r.anger - 0.2);
  } else if (rel > 8) { G.rowing = G.t + 7; voice.talk(chance(0.5) ? [[k, 'hit'], ['eng', 'defend'], [k, 'retort'], chance(0.5) ? ['steward', 'clear'] : null] : [['lead', 'contact'], ['colour', 'b_contact']], 1, 16); }
}
function addStyle(name, pts) {
  if (G.state !== 'race') return;
  G.style += pts; const el = document.createElement('div'); el.innerHTML = `${name} <b>+${Math.round(pts)}</b>`; $('style').prepend(el);
  while ($('style').children.length > 3) $('style').lastChild.remove(); setTimeout(() => el.remove(), 1900); audio.sfx('style');
}
function onWallHit(c, vn, x, z) {
  fx.y0 = c.y;
  fx.sparks(x, z, Math.min(30, vn * 1.6 | 0), c.vx, c.vz);
  if (audible() && near(x, z) > 0.2 && G.t - lastCrashSfx > 0.1) { audio.sfx('crash', clamp(vn / 35, 0.15, 1) * near(x, z)); lastCrashSfx = G.t; }
  damage(c, Math.max(0, vn - 9) * 0.85);
  if (c.human && vn > 16) { fx.shake = Math.max(fx.shake, vn / 45); navigator.vibrate?.(60); voice.talk(chance(0.45) && voice.has('eng', 'wall') && voice.radio ? [['eng', 'wall'], chance(0.5) ? ['colour', 'b_wall'] : null] : [['lead', 'wall'], chance(0.4) ? ['colour', 'b_wall'] : null], 1, 9); }
}

// ---------------------------------------------------------------- simulation
function step(dt) {
  const L = track.L, n = L.n, wx = weather.cur;
  if (G.go) G.raceT += dt;
  for (const c of cars) { // slipstream
    c.tow *= 1 - dt * 3; c.cleanT = (c.cleanT || 0) + dt; if (c.revenge > 0) c.revenge -= dt;
    if (c.speed < 30 || c.dead > 0) continue;
    const fx0 = Math.sin(c.h), fz0 = Math.cos(c.h);
    for (const o of cars) { if (o === c || o.dead > 0 || o.speed < 25) continue; const dx = o.x - c.x, dz = o.z - c.z, f = dx * fx0 + dz * fz0; if (f > 5 && f < 30 && Math.abs(dx * fz0 - dz * fx0) < 2.8) c.tow = Math.min(1, c.tow + dt * 5 * (1 - f / 36)); }
  }
  if (G.state === 'home' || G.state === 'results') { const p = cars.map(c => c.progress).sort((a, b) => a - b); G.mid = p[p.length >> 1]; }
  const tw = G.twister;
  if (tw && G.go) {
    tw.on = G.raceT > 14 || G.state === 'home';
    if (tw.on) {
      tw.i = (tw.i - dt * 4 + n) % n; const p = track.point(tw.i, Math.sin(G.raceT * 0.37) * 9); tw.x += (p.x - tw.x) * (tw.live ? dt * 3 : 1); tw.z += (p.z - tw.z) * (tw.live ? dt * 3 : 1); tw.live = true; tw.y = p.y;
      for (const c of cars) { const dx = tw.x - c.x, dz = tw.z - c.z, d = Math.hypot(dx, dz); if (d < 13 && c.dead <= 0) { const k = (1 - d / 13) * dt; c.vx += (dx * 5 - dz * 9) * k; c.vz += (dz * 5 + dx * 9) * k; c.w += 11 * k; if (c.human && d < 11) voice.talk([['eng', 'twister'], ['lead', 'tornado']], 1, 40); } }
    }
  }
  for (const c of cars) {
    if (c.dead > 0) { c.dead -= dt; if (c.dead <= 0) respawn(c); continue; }
    if (c.ghost > 0) c.ghost -= dt;
    if (c.human && !c.finished && G.go) humanControls(c, dt);
    else if (G.go) {
      // gentle rubber-banding keeps the fight close
      let sk = c.skill || 0.8;
      const lead = G.humans[0];
      if (lead && !c.human) {
        const gap = (c.progress - lead.progress) * L.step;
        sk += clamp(-gap / 900, -0.09, 0.12) * (G.cfg.skill > 0.85 ? 0.5 : 1);
      }
      const show = G.state === 'home' || G.state === 'results'; if (show) { const g = (c.progress - G.mid) * L.step; sk += clamp(-g / 220, -0.14, 0.13); c.energy = Math.min(1, c.energy + dt * 0.07); c.topMul = 1 - clamp(g / 1100, -0.05, 0.05); }
      c.hunting = false; drive(c, track, cars, sk, wx);
      if (show) { // on the home screen they lean on each other far more than they would dare in a race
        if (c.nudge > 0) { c.nudge -= dt; c.steer = clamp(c.steer + c.nudgeTo * 0.3, -1, 1); }
        else if (Math.random() < dt * 0.35 && c.speed > 22) for (const o of cars) if (o !== c && o.dead <= 0 && Math.hypot(o.x - c.x, o.z - c.z) < 6.5) { const s = (o.lateral || 0) - (c.lateral || 0); if (Math.abs(s) > 1.9 && Math.abs(s) < 5) { c.nudge = 0.35; c.nudgeTo = Math.sign(s); break; } }
      }
      if (c.hunting && c.revenge > 0 && !c.warned) { c.warned = true; voice.say(key(c), 'revenge', 0, 0); }
      if (c.finished) c.throttle *= 0.6;
    } else {
      c.throttle = 0; c.brake = 1; c.steer = 0;
      if (c.human) c.rpm = (keys.has('ArrowUp') || keys.has('KeyW') || touch.gas) ? 0.85 : 0.25;
    }
    if (G.go) c.control(dt, wx); else { c.vx = c.vz = 0; }
    c.integrate(dt);
  }
  collideCars(cars, onCarHit);
  for (const c of cars) {
    if (c.dead > 0) continue;
    collideWalls(c, track, onWallHit);
    const i = track.nearest(c.x, c.z, c.sample, 6);
    let d = i - c.sample; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    c.sample = i; c.progress += d; c.ground(track, dt);
    if (c.air > 0.5 && !c.flew) { c.flew = true; if (c.human && G.state === 'race') { addStyle('Air', 90); voice.say('lead', 'air', 1, 30); } }
    if (c.landed) { c.flew = false; c.soft.hit(0, 0, 0, 0, 7); if (c.human && c.landed > 3) { fx.y0 = c.y; fx.shake = Math.max(fx.shake, 0.25); audio.sfx('land', clamp(c.landed / 12, 0.2, 1)); fx.sparks(c.x, c.z, 14, c.vx, c.vz); } }
    if (!G.go) continue;
    for (const o of track.oil) if (c.oiled <= 0 && c.speed > 15 && (c.x - o.x) ** 2 + (c.z - o.z) ** 2 < 9 && Math.abs(c.y - o.y) < 2) { c.oiled = 0.75; if (c.human) { audio.sfx('crash', 0.12); voice.say('eng', 'oil', 1, 20); } }
    const lap = Math.floor(c.progress / n) + 1;
    if (lap > c.lap) {
      if (c.lap >= 1) lapDone(c);
      else c.lapStart = G.raceT;
      c.lap = lap;
      if (!c.finished && lap > G.cfg.laps && G.cfg.mode !== 'elim') finishCar(c);
    }
    // pickups
    for (const p of track.pickups) if (p.off <= 0 && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < 9 && Math.abs(c.y - p.y) < 3) {
      p.off = 7; c.energy = Math.min(1, c.energy + 0.45); c.damage = Math.max(0, c.damage - 30);
      if (c.damage < 30) c.frontWing.visible = true;
      fx.y0 = p.y; fx.pickup(p.x, p.z);
      if (c.human) { audio.sfx('pickup'); addStyle('Energy', 25); voice.say('eng', 'boost', 0, 25); }
    }
    // unstick
    const facing = Math.sin(c.h) * L.tx[i] + Math.cos(c.h) * L.tz[i];
    c.stuck = (c.speed < 3 || facing < -0.4) && (c.throttle > 0 || !c.human) ? c.stuck + dt : 0;
    if (c.stuck > (c.human ? 4 : 2.2)) respawn(c);
  }
}

function lapDone(c) {
  const t = G.raceT - c.lapStart; c.lapStart = G.raceT; c.lastLap = t;
  if (!c.bestLap || t < c.bestLap) c.bestLap = t;
  if (c.human && G.humans.length === 1 && starKey(G.cfg) && t < starLap(G.cfg.seed) && earnStar(G.cfg.seed, 4)) { flash('Star lap', fmt(t), 2400); audio.sfx('fanfare'); voice.say('place', nStars(save.stars[G.cfg.seed]) === 3 ? 'star3' : 'star1', 2, 0); }
  const lapNo = c.lap;
  if (G.state === 'race' && lapNo >= 1 && (!G.fastest || t < G.fastest)) {
    const had = G.fastest; G.fastest = t;
    if (had && c.human) { flash('Fastest lap', fmt(t)); addStyle('Fastest lap', 200); voice.say('lead', 'fastest', 1, 0); }
  }
  if (c.human && G.state === 'race') {
    const left = G.cfg.laps - lapNo;
    if (G.cfg.mode === 'time') ghostLap(t);
    else if (G.cfg.mode === 'elim') voice.say('eng', 'laps', 0);
    else if (left === 1) { flash('Final lap', ''); voice.talk([['lead', 'final'], chance(0.5) ? ['colour', 'b_final'] : ['eng', 'final']], 2, 0); }
    else if (left > 1) voice.say('eng', G.order[0] === c ? 'p1' : G.order[1] === c ? 'p2' : 'laps', 0);
  }
}

function finishCar(c) {
  c.finished = G.raceT + c.penalty;
  G.finishCount++;
  if (G.finishCount === 1) { fx.y0 = c.y; fx.confetti(c.x, c.z); audio.sfx('fanfare'); audio.sfx('cheer'); if (!c.human) voice.talk([['lead', 'win_' + c.name0], [c.name0, 'win']], 2, 0); }
  if (c.human) {
    const pos = G.finishCount;
    flash(pos === 1 ? 'Winner' : ordinal(pos), fmt(c.finished), 2500);
    G.slow = pos === 1 ? 1.1 : 0;
    const second = ranking().find(x => !x.human);
    if (pos === 1) voice.talk([['lead', 'youwin'], ['eng', 'win'], second ? [key(second), second.anger > 1.2 ? 'angry' : 'lose'] : null, ['colour', 'b_win']], 2, 0);
    else if (pos <= 3) voice.talk([['lead', 'podium'], ['eng', 'pod']], 2, 0);
    else voice.talk([['lead', 'finish'], ['eng', 'lose']], 2, 0);
    if (G.humans.every(h => h.finished)) { setState('finished'); setScreen(null); }
  }
}

const eta = c => c.finished || G.raceT + c.penalty + (G.cfg.laps * track.L.n - c.progress) * track.L.step / 48;
function ranking() {
  const live = [...cars].sort(G.state === 'results' ? (a, b) => eta(a) - eta(b) : (a, b) => (a.finished || 1e9) - (b.finished || 1e9) || b.progress - a.progress);
  return live.concat([...(G.out || [])].reverse());
}

// ---------------------------------------------------------------- time trial ghost & elimination
let ghost = null;
const gkey = cfg => cfg.seed + cfg.theme + cfg.wx + (G.pace === 1 ? '' : '@' + G.pace);
function setupGhost(cfg) {
  if (ghost) { scene.remove(ghost); ghost = null; }
  if (cfg.mode !== 'time') return;
  G.ghost = save.ghosts[gkey(cfg)] || null;
  all[1].repair(); ghost = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
  all[1].body.traverse(o => { if (o.isMesh) { const q = new THREE.Mesh(o.geometry, m); q.frustumCulled = false; ghost.add(q); } });
  ghost.visible = false; scene.add(ghost);
}
function ghostLap(t) {
  const best = G.ghost?.t;
  if (!best || t < best) {
    G.ghost = { t, p: G.ghostRec, at: Date.now() }; save.ghosts[gkey(G.cfg)] = G.ghost;
    const ks = Object.keys(save.ghosts); if (ks.length > 6) delete save.ghosts[ks.sort((a, b) => save.ghosts[a].at - save.ghosts[b].at)[0]];
    persist(); flash('New best', fmt(t), 2200); voice.say('lead', best ? 'record' : 'flying', 1, 0);
  } else flash('+' + (t - best).toFixed(2), 'behind your ghost', 1800);
  G.ghostRec = [];
}
function ghostTick(me) {
  const lt = G.raceT - me.lapStart;
  if (me.lap >= 1 && G.ghostRec.length / 3 <= lt * 15) G.ghostRec.push(Math.round(me.x * 10) / 10, Math.round(me.z * 10) / 10, Math.round(me.h * 100) / 100);
  const g = G.ghost, i = Math.floor(lt * 15), f = lt * 15 - i; if (!ghost) return;
  ghost.visible = !!g && me.lap >= 1 && (i + 1) * 3 + 2 < g.p.length; if (!ghost.visible) return;
  const a = i * 3, b = a + 3, P = g.p; const gx = lerp(P[a], P[b], f), gz = lerp(P[a + 1], P[b + 1], f); G.gi = track.nearest(gx, gz, i < 2 ? 0 : G.gi || 0, 16); ghost.position.set(gx, track.surfaceY(G.gi, gx, gz), gz); ghost.rotation.y = lerp(P[a + 2], P[b + 2], f);
}
function eliminate() {
  G.nextOut = 20;
  const c = [...cars].sort((a, b) => a.progress - b.progress)[0];
  if (c.dead <= 0) { c.dead = 99; c.body.visible = false; c.wheels.forEach(w => w.steer.visible = false); fx.explode(c.x, c.z, c.team.a); audio.sfx('boom', 0.35 + near(c.x, c.z) * 0.6); }
  G.out.push(c); cars = cars.filter(x => x !== c); setTimeout(() => { if (G.out.includes(c)) c.group.visible = false; }, 60);
  flash(c.human ? 'Eliminated' : c.name + ' is out', `${cars.length} left`, 1900);
  const humansLeft = cars.filter(x => x.human).length;
  if (!humansLeft || cars.length === 1) {
    const win = cars.length === 1 && humansLeft; cars.concat(G.humans).forEach(x => x.finished ||= G.raceT); G.finishCount = 1;
    if (win) { audio.sfx('fanfare'); voice.talk([['lead', 'youwin'], ['eng', 'win']], 2, 0); } else voice.talk([['lead', 'elim'], ['eng', 'lose']], 2, 0);
    setState('finished'); setScreen(null);
  } else voice.talk([['lead', 'elim'], chance(0.4) ? [key(c), 'wreck'] : null], 1, 0);
}

// ---------------------------------------------------------------- results & garage
const ordinal = n => n + (['st', 'nd', 'rd'][n - 1] || 'th');
const fmt = t => t ? `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}` : '–';

function showResults() {
  setState('results'); const order = ranking(), cfg = G.cfg, me = G.humans[0], pos = order.indexOf(me) + 1;
  if (!cfg.mode) all.forEach((c, i) => { if (i) save.anger[i] = Math.round(clamp(c.anger, 0, 3) * 10) / 10; });
  const xp = cfg.humans > 1 ? 0 : Math.round((9 - Math.min(8, pos)) * 25 + G.style * 0.09), lv0 = lvl(); save.xp += xp; const up = lvl() > lv0;
  const sk = cfg.humans === 1 && !cfg.mode ? starKey(cfg) : 0; let starHtml = '', close = false, starSay = '';
  if (cfg.humans === 1 && !cfg.mode) { save.streak = pos === 1 ? (save.streak | 0) + 1 : 0; if (save.streak > 2) save.xp += Math.round(xp * Math.min(0.5, save.streak * 0.1)); }
  if (sk) {
    if (pos <= 3) earnStar(sk, 1); if (pos === 1) earnStar(sk, 2); const b = save.stars[sk] | 0, tgt = starLap(sk), won = G.newStars.length, end = c => c.finished ? c.finished + (c.penalty || 0) : 0, gapTo = p => end(me) && end(order[p]) ? end(me) - end(order[p]) : 0;
    const miss = [!(b & 1) && [gapTo(2), 'the podium star'], !(b & 2) && [gapTo(0), 'the win star'], !(b & 4) && me.bestLap && [me.bestLap - tgt, 'the lap star']].filter(m => m && m[0] > 0).sort((x, y) => x[0] - y[0])[0]; close = !!miss && miss[0] < 1.6;
    starHtml = `<div class="stars">${[[1, 'Podium'], [2, 'Win'], [4, 'Lap under ' + fmt(tgt)]].map(([k, l]) => `<div class="${b & k ? 'on' : ''} ${G.newStars.includes(k) ? 'new' : ''}"><i></i><span>${l}</span></div>`).join('')}</div><p class="goal">${miss ? `${close ? 'So close: only' : ''} ${miss[0].toFixed(2)} s ${close ? 'from' : 'away from'} ${miss[1]}` : starGoal(sk)}</p>${G.unlocked ? `<p class="goal win">New colours unlocked: ${G.unlocked.name}</p>` : ''}`;
    starSay = won ? (nStars(b) === 3 ? 'star3' : won > 1 ? 'star2' : 'star1') : close ? 'soclose' : ''; if (G.unlocked) setTimeout(() => { if (G.state === 'results') voice.say('place', 'unlock', 1, 0); }, 4200); G.unlocked = null;
    if (starSay) setTimeout(() => { if (G.state === 'results') { if (won) audio.sfx('pickup'); voice.say('place', starSay, 1, 0); } }, 1500);
  }
  if (save.streak === 3 && !starSay) setTimeout(() => { if (G.state === 'results') voice.say('place', 'streak', 1, 0); }, 1500);
  let title = pos === 1 ? 'You won' : `You finished ${ordinal(pos)}`, note = save.streak > 1 && !cfg.mode && cfg.humans === 1 ? `${save.streak} wins in a row${save.streak > 2 ? `, bonus XP` : ''}` : '', next = 'Race again', go = () => startRace(cfg), extra = '', nextCfg = null;
  const rows = order.map((c, i) => `<tr class="${c.human ? 'me' : ''}"><td>${i + 1}</td><td><i style="background:${c.team.hex}"></i>${c.name}${c.human ? '' : `<small>${mood(c.anger)}</small>`}</td><td>${c.bestLap ? fmt(c.bestLap) : ''}</td><td>${cfg.cup ? POINTS[i] : c.penalty ? '+' + c.penalty + 's' : ''}</td></tr>`).join('');
  if (cfg.cup) {
    const run = save.runs[cfg.cup], cup = CUPS[cfg.cup]; order.forEach((c, i) => run.points[c.idx] += POINTS[i]); run.round++; const earned = POINTS[pos - 1]; save.credits += earned; note = `${earned} upgrade credits earned`;
    const tb = run.points.map((p, i) => ({ i, p })).sort((a, b) => b.p - a.p || a.i - b.i); extra = `<h3>${cup.name} standings</h3><table>${tb.map((q, k) => `<tr class="${q.i ? '' : 'me'}"><td>${k + 1}</td><td><i style="background:${TEAMS[q.i].hex}"></i>${q.i ? TEAMS[q.i].driver : 'You'}</td><td></td><td>${q.p}</td></tr>`).join('')}</table>`;
    if (run.round >= cup.rounds.length) { const f = tb.findIndex(q => !q.i) + 1; title = f === 1 ? 'Champion!' : `${ordinal(f)} in the ${cup.name}`; if (f <= 3) save.trophies[cfg.cup] = Math.min(f, save.trophies[cfg.cup] || 9); if (f === 1) { audio.sfx('fanfare'); voice.say('lead', 'champion', 2, 0); } delete save.runs[cfg.cup]; next = 'Back to home'; go = () => goHome(); }
    else { nextCfg = cupCfg(cfg.cup); next = `Round ${run.round + 1}`; go = () => startRace(nextCfg); extra = garageHtml() + extra; }
  } else if (cfg.endless) {
    const n = cfg.endless; if (pos <= 3) { save.endlessBest = Math.max(save.endlessBest, n); save.credits += 8; title = `Circuit ${n} cleared`; note = 'Finish in the top 3 to keep going'; nextCfg = endlessCfg(n + 1); next = 'Next circuit'; go = () => startRace(nextCfg); extra = garageHtml(); }
    else { title = 'Run over'; note = `You cleared ${n - 1} circuit${n === 2 ? '' : 's'}. Your best is ${save.endlessBest}`; next = 'Start a new run'; go = () => startRace(endlessCfg(1)); }
  } else if (cfg.mode === 'elim') { title = pos === 1 ? 'Last one standing' : `You survived to ${ordinal(pos)}`; nextCfg = { ...cfg, seed: 1000 + Math.floor(Math.random() * 98999), theme: pick(THEME_KEYS) }; next = 'New circuit'; go = () => startRace(nextCfg); }
  else if (cfg.daily) { const d = save.daily.id === cfg.daily ? save.daily : (save.daily = { id: cfg.daily, best: 0 }); if (!d.best || me.finished < d.best) { d.best = me.finished; note = 'Your best time today'; } else note = `Today's best is ${fmt(d.best)}`; }
  else { const k = cfg.seed + cfg.theme + (G.pace === 1 ? '' : '@' + G.pace); if (me.bestLap && (!save.records[k] || me.bestLap < save.records[k])) { save.records[k] = me.bestLap; note = 'New lap record on this circuit'; } if (G.humans.length > 1) title = `${order.find(c => c.human).name} wins the duel`; if (cfg.label === 'Quick race') { save.quickSkill = clamp((save.quickSkill || 0.68) + (pos === 1 ? 0.06 : pos > 4 ? -0.05 : 0), 0.45, 1); nextCfg = quickCfg(); next = 'New circuit'; go = () => startRace(nextCfg); } }
  let again = () => startRace(cfg), againT = 'Race this one again'; if (close && nextCfg && !cfg.cup && !cfg.endless) { const g = go; go = again; again = g; againT = next; next = 'One more go'; } // a near miss: the rematch comes first
  if (cfg.humans === 1) note += `${note ? '. ' : ''}${xp} XP${up ? `, now level ${lvl()}` : ''}`;
  persist(); $('res-title').textContent = title; $('res-note').textContent = note; $('res-body').innerHTML = `${starHtml}<table>${rows}</table>${extra}`; wireGarage($('res-body')); $('res-next').textContent = next; $('res-next').onclick = () => { audio.sfx('ui'); go(); }; $('res-again').hidden = !nextCfg || !!cfg.cup; $('res-again').textContent = againT; $('res-again').onclick = () => { audio.sfx('ui'); again(); }; setScreen('results');
}
const lvl = () => Math.floor(Math.sqrt(save.xp / 110)) + 1, mood = a => a > 2 ? 'furious with you' : a > 1.2 ? 'angry with you' : a > 0.5 ? 'annoyed' : '';
const UPGRADES = { engine: ['Power unit', 'Faster and punchier'], grip: ['Aero and tyres', 'Sharper cornering'], armour: ['Survival cell', 'Takes harder hits'], ers: ['Energy store', 'Longer boost'] };
const garageHtml = () => `<h3>Garage, ${save.credits} credits</h3><div class="ups">${Object.entries(UPGRADES).map(([k, [n, d]]) => { const v = save.stats[k], c = 12 * (v + 1); return `<button data-up="${k}" ${v >= 3 || save.credits < c ? 'disabled' : ''}><b>${n}</b><span>${d}</span><em>${[0, 1, 2].map(i => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}${v >= 3 ? 'Fully upgraded' : c + ' credits'}</em></button>`; }).join('')}</div>`;
function wireGarage(el) { el.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const k = b.dataset.up; save.credits -= 12 * (save.stats[k] + 1); save.stats[k]++; persist(); audio.sfx('pickup'); const box = b.closest('.ups'), h = box.previousElementSibling, t = document.createElement('div'); t.innerHTML = garageHtml(); h.replaceWith(t.children[0]); box.replaceWith(t.children[0]); wireGarage(el); }); }
function cupCfg(id) { const cup = CUPS[id], i = (save.runs[id] ||= { round: 0, points: TEAMS.map(() => 0) }).round, rd = cup.rounds[i]; return { ...rd, laps: rd.laps || cup.laps, skill: cup.skill, humans: 1, cup: id, upgrades: true, hazards: cup.hazards, label: `${cup.name}, round ${i + 1} of ${cup.rounds.length}` }; }
function endlessCfg(n) { return { seed: 1000 + Math.floor(Math.random() * 98999), theme: pick(THEME_KEYS), wx: n === 1 ? 'clear' : pick(Object.keys(WEATHER)), then: chance(0.3) ? pick(Object.keys(WEATHER)) : null, laps: 3, skill: Math.min(1.02, 0.55 + n * 0.045), humans: 1, endless: n, upgrades: true, hazards: n > 2, label: `Endless, circuit ${n}` }; }
function dailyCfg() { const d = new Date(), id = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(), r = rng(id); return { seed: 1000 + id % 98993, theme: THEME_KEYS[Math.floor(r() * THEME_KEYS.length)], wx: Object.keys(WEATHER)[Math.floor(r() * 8)], laps: 3, skill: 0.8, humans: 1, hazards: r() < 0.5, daily: id + '@' + save.settings.pace, label: 'Daily circuit' }; }

// ---------------------------------------------------------------- home and sheets
const qr = { seed: 1000 + Math.floor(Math.random() * 98999), theme: 'coast', wx: 'clear', laps: 3, skill: 0.75, humans: 1, mode: '', hazards: false };
function outline(seed, w = 10) { const L = generateLayout(seed), sx = L.maxX - L.minX, sz = L.maxZ - L.minZ, p = 16; let d = ''; for (let i = 0; i < L.n; i += 3) d += (i ? 'L' : 'M') + (L.x[i] - L.minX + p).toFixed(0) + ' ' + (L.z[i] - L.minZ + p).toFixed(0); let o = ''; if (L.cross) { const c = L.cross[0]; for (let k = -12; k <= 12; k += 3) { const i = (c + k + L.n) % L.n; o += (k > -12 ? 'L' : 'M') + (L.x[i] - L.minX + p).toFixed(0) + ' ' + (L.z[i] - L.minZ + p).toFixed(0); } } return `<svg viewBox="0 0 ${(sx + p * 2).toFixed(0)} ${(sz + p * 2).toFixed(0)}" aria-hidden="true"><path d="${d}Z" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linejoin="round"/>${o ? `<path d="${o}" fill="none" stroke="var(--gap,#000)" stroke-width="${w * 2.1}"/><path d="${o}" fill="none" stroke="currentColor" stroke-width="${w}"/>` : ''}<circle cx="${(L.x[0] - L.minX + p).toFixed(0)}" cy="${(L.z[0] - L.minZ + p).toFixed(0)}" r="${w * 1.1}" fill="var(--dot,#fff)" stroke="currentColor" stroke-width="${w * 0.45}"/></svg>`; }
function profile(L) { // the climb and fall of one lap, with the highest and lowest points marked
  const W = 300, HH = 44, a = Array.from({ length: 101 }, (_, i) => L.y[Math.floor(i / 100 * L.n) % L.n]), lo = Math.min(...a), hi = Math.max(...a), k = (HH - 16) / Math.max(hi - lo, 9), y = v => HH - 4 - (v - lo) * k, iH = a.indexOf(hi), iL = a.indexOf(lo), S = L.survey, m = i => S ? Math.round(S.alt + (i === iH ? S.climb : 0)) + ' m' : '', an = i => i < 12 ? 'start' : i > 88 ? 'end' : 'middle';
  return `<svg viewBox="0 0 ${W} ${HH + 12}" aria-hidden="true"><path d="M0 ${HH}L${a.map((v, i) => (i * 3) + ' ' + y(v).toFixed(1)).join('L')}L${W} ${HH}Z" fill="currentColor" opacity=".28"/><path d="M${a.map((v, i) => (i * 3) + ' ' + y(v).toFixed(1)).join('L')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>${S && S.climb > 6 ? [iH, iL].map(i => `<circle cx="${i * 3}" cy="${y(a[i]).toFixed(1)}" r="3.6" fill="currentColor"/><text x="${clamp(i * 3, 2, 298)}" y="${i === iH ? Math.max(9, y(a[i]) - 6).toFixed(1) : HH + 10}" text-anchor="${an(i)}" fill="currentColor" font-size="11" font-weight="650">${m(i)}</text>`).join('') : ''}</svg>`;
}
function drawHome() {
  const c = fix(G.next), L = generateLayout(c.seed), th = THEMES[c.theme], f = [L.cross && 'flyover', L.river && 'viaduct'].filter(Boolean).join(' and ');
  $('h-map').innerHTML = outline(c.seed, 13); $('h-hill').innerHTML = profile(L); { const k = starKey(c); $('h-star').innerHTML = k ? starRow(save.stars[k] | 0) + `<span>${starGoal(k)}</span>` : ''; } $('h-name').textContent = L.name; $('h-sub').textContent = L.real ? `The real street circuit, ${WEATHER[c.wx].label.toLowerCase()}, 3.3 km` : `${L.country || th.name}, ${WEATHER[c.wx].label.toLowerCase()}, ${(L.km || L.len / 330).toFixed(1)} km${!L.country && f ? ' with a ' + f : ''}`;
  const run = Object.entries(save.runs)[0], tiles = [['tracks', 'Circuits', `${allStars()} of ${MAX_STARS} stars won`], ['monaco', 'Monaco', 'Harbour, tunnel and Casino'], ['cups', 'Championships', run ? `Resume ${CUPS[run[0]].name}, round ${run[1].round + 1}` : 'Seven to win, one with all 24 rounds'], ['endless', 'Endless', save.endlessBest ? `Best run: ${save.endlessBest} circuits` : 'Finish top 3 to keep going'], ['daily', 'Daily circuit', save.daily.id === dailyCfg().daily && save.daily.best ? `Today: ${fmt(save.daily.best)}` : 'One track for everyone today'], ['elim', 'Elimination', 'Last car out every 20 seconds'], ['time', 'Time trial', 'Race your own ghost'], ['custom', 'Build a race', 'Pick track, weather and rivals'], ['car', 'My car', livNext() ? `${livNext().st - allStars()} more star${livNext().st - allStars() === 1 ? '' : 's'} for ${livNext().name}` : `Level ${lvl()}, ${LIVERIES[save.livery].name}`]];
  $('modes').innerHTML = tiles.map(([k, a, b]) => `<button data-m="${k}"><b>${a}</b><span>${b}</span></button>`).join(''); const act = { tracks: () => openSheet('tracks'), monaco: () => { G.next = monacoCfg(); startRace({ ...G.next }); }, cups: () => openSheet('cups'), endless: () => startRace(endlessCfg(1)), daily: () => startRace(dailyCfg()), elim: () => startRace({ ...G.next, wx: G.next.wx, laps: 99, mode: 'elim', humans: 1, label: 'Elimination', cup: 0, endless: 0, daily: 0 }), time: () => startRace({ ...G.next, laps: 99, mode: 'time', humans: 1, label: 'Time trial', cup: 0, endless: 0, daily: 0 }), custom: () => openSheet('custom'), car: () => openSheet('car') };
  $('modes').querySelectorAll('button').forEach(b => b.onclick = () => { audio.unlock(); audio.sfx('ui'); act[b.dataset.m](); }); syncLook();
}
function syncLook() { document.querySelectorAll('[data-look]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.look === save.settings.look); b.onclick = () => { if (save.settings.look === b.dataset.look) return; save.settings.look = b.dataset.look; persist(); audio.sfx('ui'); syncLook(); if (G.state === 'home') swapHome(G.next); }; }); }
async function swapHome(cfg) { // the new circuit's name and map appear at once, then the world fills in behind them
  const id = swapHome.id = (swapHome.id || 0) + 1, bar = $('h-bar'); G.next = cfg; drawHome(); document.body.classList.add('busy'); bar.style.transform = 'scaleX(0.04)'; await nextFrame(); await goHome(cfg, k => { if (id === swapHome.id) bar.style.transform = `scaleX(${k})`; }); if (id === swapHome.id) document.body.classList.remove('busy');
}
function openSheet(id) { G.sheet = id; audio.unlock(); $('sheet').classList.add('on'); document.querySelectorAll('.page').forEach(p => p.classList.toggle('on', p.id === 'pg-' + id)); $('s-title').textContent = { tracks: 'Circuits', cups: 'Championships', custom: 'Build a race', car: 'My car', settings: 'Settings' }[id]; syncMenu(); $('sheet').querySelector('.body').scrollTop = 0; }
function closeSheet() { G.sheet = null; $('sheet').classList.remove('on'); }
function chips(el, opts, get, set) { $(el).innerHTML = opts.map(([v, l]) => `<button class="chip" aria-pressed="${String(get()) === String(v)}">${l}</button>`).join(''); $(el).querySelectorAll('button').forEach((b, i) => b.onclick = () => { set(opts[i][0]); audio.sfx('ui'); syncMenu(); }); }
const CAMS = [['top', 'Overhead'], ['heli', 'Helicopter'], ['chase', 'Chase'], ['onboard', 'Onboard'], ['immersive', 'Driver\'s eyes'], ['tv', 'TV'], ['full', 'Whole circuit']];
function syncMenu() {
  const S = save.settings, on = id => G.sheet === id;
  if (on('tracks')) drawTracks();
  if (on('cups')) $('cups').innerHTML = Object.entries(CUPS).map(([id, c]) => { const run = save.runs[id], t = save.trophies[id]; return `<button data-cup="${id}"><b>${c.name}</b><span>${run ? `Resume at round ${run.round + 1} of ${c.rounds.length}` : c.blurb}${t ? `. Best: ${ordinal(t)}` : ''}</span><div class="maps">${c.rounds.map((r, i) => `<i style="color:${THEMES[r.theme].ui};--gap:#fff;opacity:${run && i < run.round ? 0.3 : 1}">${outline(r.seed, 20)}</i>`).join('')}</div></button>`; }).join(''); $('cups').querySelectorAll('button').forEach(b => b.onclick = () => startRace(cupCfg(b.dataset.cup)));
  chips('q-mode', [['', 'Race'], ['elim', 'Elimination'], ['time', 'Time trial']], () => qr.mode, v => qr.mode = v); chips('q-haz', [[false, 'Clean track'], [true, 'Oil and tornadoes']], () => qr.hazards, v => qr.hazards = v); chips('q-theme', [...THEME_KEYS, 'monaco'].map(k => [k, THEMES[k].name]), () => qr.theme, v => qr.theme = v); chips('q-wx', Object.entries(WEATHER).map(([k, w]) => [k, w.label]), () => qr.wx, v => qr.wx = v); chips('q-laps', [[2, '2 laps'], [3, '3 laps'], [5, '5 laps']], () => qr.laps, v => qr.laps = v); chips('q-skill', [[0.55, 'Easy'], [0.75, 'Medium'], [0.95, 'Hard']], () => qr.skill, v => qr.skill = v); chips('q-players', isTouch ? [[1, '1 player']] : [[1, '1 player'], [2, '2 players']], () => qr.humans, v => qr.humans = v); drawQ();
  chips('s-pace', [[0.74, 'Relaxed'], [0.87, 'Fast'], [1, 'Flat out']], () => S.pace, v => { S.pace = v; persist(); if (G.state === 'home') drawHome(); }); chips('s-assist', [[0, 'None'], [1, 'Steady'], [2, 'Steers and brakes for me']], () => S.assist, v => { S.assist = v; persist(); }); chips('s-gas', [[true, 'Automatic'], [false, 'Manual']], () => S.autoGas, v => { S.autoGas = v; persist(); }); chips('s-cam', CAMS, () => S.cam, v => { S.cam = v; persist(); }); chips('s-comm', [[true, 'On'], [false, 'Off']], () => S.comm, v => { S.comm = voice.comm = v; persist(); if (!v) voice.clear(); }); chips('s-talk', [[true, 'On'], [false, 'Off']], () => S.talk, v => { S.talk = voice.radio = v; persist(); if (!v) voice.clear(); }); chips('s-rude', [[false, 'Off'], [true, 'On, and rude']], () => !!S.rude, async v => { S.rude = voice.rude = v; persist(); if (!v) { voice.clear(); return; } $('s-rudep').textContent = 'Fetching the filthy bits'; const ok = await voice.loadRude(); $('s-rudep').textContent = ok ? 'Ready. Very strong language, and most of it is aimed at you.' : 'Could not download it. Check the connection and try again.'; if (ok && S.talk) { audio.unlock(); voice.clear(); voice.say(pick(['marlowe', 'varga', 'moreau', 'okafor', 'kestrel', 'lindqvist']), 'angry', 2, 0); } }); chips('s-music', [[true, 'On'], [false, 'Off']], () => S.music, v => { S.music = audio.musicOn = v; persist(); });
  chips('s-60', [[true, 'Hold 60 fps'], [false, 'Always full quality']], () => S.hold60, v => { S.hold60 = v; gov.scale = gov.ceil = 1; gov.drop = 0; persist(); applyQuality(); }); chips('s-fps', [[true, 'Show'], [false, 'Hide']], () => S.fps, v => { S.fps = v; persist(); }); chips('s-touch', [['stick', 'Thumb'], ['slide', 'Slide only'], ['arrows', 'Two buttons'], ['tilt', 'Tilt']], () => S.touch, v => { S.touch = v; persist(); tiltNote(); }); chips('tilt-flip', [[false, 'Normal'], [true, 'Reversed']], () => !!S.flip, v => { S.flip = v; persist(); }); tiltNote(); chips('s-hand', [[false, 'Steer with left'], [true, 'Steer with right']], () => S.lefty, v => { S.lefty = v; persist(); }); $('s-sens').value = S.sens; syncQ(); syncLook();
  $('car-lv').textContent = `Level ${lvl()}. ${110 * lvl() ** 2 - save.xp} XP to the next level. ${allStars()} star${allStars() === 1 ? '' : 's'} won.`; const hx = n => '#' + n.toString(16).padStart(6, '0'); $('liveries').innerHTML = LIVERIES.map((l, i) => `<button class="liv" aria-pressed="${save.livery === i}" ${livOpen(l) ? '' : 'disabled'}>${helmet(hx(l.a), hx(l.b))}<b>${l.name}</b><span>${!livOpen(l) ? l.st ? l.st + ' stars' : 'Level ' + l.lv : save.livery === i ? 'In use' : 'Unlocked'}</span></button>`).join(''); $('liveries').querySelectorAll('button').forEach((b, i) => b.onclick = () => { save.livery = i; all[0].setLivery(LIVERIES[i]); persist(); audio.sfx('pickup'); syncMenu(); });
}
function drawTracks() { // pick a circuit: it opens on the home screen, ready for a race, time trial or elimination
  const mc = { id: MONACO, name: 'Monaco', country: 'The real streets', theme: 'monaco' }, best = c => Object.entries(save.records).filter(([k]) => k.startsWith(c.id + c.theme)).map(e => e[1]).sort((a, b) => a - b)[0], cal24 = CALENDAR.map(n => n === 'Monaco' ? mc : classic(n)), list = [...cal24, ...CLASSICS.filter(c => !cal24.includes(c))], climb = c => generateLayout(c.id).survey?.climb;
  $('tracks').innerHTML = `<h3>The 24-race calendar</h3><button data-new><b>Invent a new one</b><span>Different every time</span></button>` + list.map((c, i) => { const t = best(c); return `<button data-i="${i}" aria-pressed="${G.next?.seed === c.id}"><i style="color:${THEMES[c.theme].ui}">${outline(c.id, 17)}</i><b>${i < 24 ? `<small>${i + 1}</small> ` : ''}${c.name}</b><span>${t ? 'Best lap ' + fmt(t) : c.country}${climb(c) > 12 ? `, ${Math.round(climb(c))} m climb` : ''}</span>${starRow(save.stars[c.id] | 0)}</button>${i === 23 ? '<h3>More circuits</h3>' : ''}`; }).join('');
  $('tracks').querySelectorAll('button').forEach(b => b.onclick = () => { audio.sfx('ui'); closeSheet(); const c = list[b.dataset.i]; swapHome(!c ? { seed: 1000 + Math.floor(Math.random() * 98999), theme: pick(THEME_KEYS), wx: pick(['clear', 'clear', 'sunset', 'overcast']), laps: 3, skill: save.quickSkill || 0.68, humans: 1, label: 'Quick race' } : c === mc ? monacoCfg() : classicCfg(c)); });
}
function drawQ() { const own = THEMES[qr.theme].fixed, seed = own || qr.seed; $('q-seed').value = seed; $('q-seed').disabled = $('q-dice').disabled = !!own; const L = generateLayout(seed); $('q-map').innerHTML = outline(seed, 12); $('q-map').style.color = THEMES[qr.theme].ui; $('q-name').textContent = L.name; }
$('q-seed').oninput = e => { qr.seed = Math.max(1, parseInt(e.target.value) || 1); if (SPECIAL[qr.seed]) qr.seed++; clearTimeout(qr.t); qr.t = setTimeout(drawQ, 250); }; $('q-dice').onclick = () => { if (THEMES[qr.theme].fixed) return; qr.seed = 1000 + Math.floor(Math.random() * 98999); audio.sfx('ui'); drawQ(); };
$('q-go').onclick = () => startRace({ seed: qr.seed, theme: qr.theme, wx: qr.wx, skill: qr.skill, hazards: qr.hazards, mode: qr.mode, laps: qr.mode ? 99 : qr.laps, humans: qr.mode === 'time' ? 1 : qr.humans, label: { elim: 'Elimination', time: 'Time trial' }[qr.mode] || 'Custom race' });
$('s-test').onclick = async () => { audio.sfx('ui'); $('s-test').disabled = true; $('s-tout').innerHTML = await speedTest(t => $('s-tout').textContent = t) || ''; $('s-test').disabled = false; };
$('s-sens').oninput = e => { save.settings.sens = +e.target.value; persist(); };
function syncQ() { for (const p of ['s', 'p']) { const l = LEVELS[save.settings.q - 1]; $(p + '-q').value = save.settings.q; $(p + '-qn').innerHTML = `<b>${l.name}</b> ${l.hint}`; } }
for (const p of ['s', 'p']) $(p + '-q').oninput = e => { save.settings.q = +e.target.value; gov.scale = gov.ceil = 1; gov.drop = 0; persist(); syncQ(); applyQuality(); };
$('h-go').onclick = () => { audio.unlock(); startRace(G.next); }; $('h-new').onclick = () => { audio.unlock(); audio.sfx('ui'); swapHome(quickCfg()); }; $('h-set').onclick = () => openSheet('settings'); $('s-close').onclick = closeSheet; $('scrim').onclick = closeSheet;
const openMenu = () => { G.paused = false; goHome(); };
function skipGrid() { if (G.stateT > 0.25 && G.stateT < 1.5) G.stateT = 1.5; }
addEventListener('pointerdown', () => { if (G.state === 'grid') skipGrid(); });

function togglePause(force) {
  if (G.state === 'finished' && force !== true) { G.stateT = Math.max(G.stateT, 3); return; } // straight to the results
  if (!['grid', 'race'].includes(G.state)) return;
  G.paused = force === true ? true : !G.paused;
  tiltNote(); if (G.paused) { audio.silence(); voice.clear(); syncQ(); }
  setScreen(G.paused ? 'pause' : null);
}
function toggleMute() { save.settings.muted = !save.settings.muted; audio.setMuted(save.settings.muted); if (save.settings.muted) voice.clear(); document.body.classList.toggle('muted', save.settings.muted); persist(); }
function cycleCam() { const i = CAMS.findIndex(c => c[0] === save.settings.cam), c = CAMS[(i + 1) % CAMS.length]; save.settings.cam = c[0]; persist(); document.body.classList.toggle('slides', slides()); pad.classList.remove('used'); toast(c[1] + ' camera'); }
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 1300); }
function fullscreen() {
  const d = document.documentElement;
  if (document.fullscreenElement) document.exitFullscreen?.(); else (d.requestFullscreen || d.webkitRequestFullscreen)?.call(d)?.catch?.(() => {});
}
function dynShadows() { // on the lighter levels only scenery goes into the shadow map; cars carry their own soft shadow
  const cached = !!LEVELS[save.settings.q - 1].cache; weather.cached = cached; weather.redraw = 2; const set = o => { if (o.isMesh && o.userData.casts === undefined) o.userData.casts = o.castShadow; if (o.isMesh) o.castShadow = !cached && o.userData.casts; };
  for (const c of all) c.group.traverse(set); heli.group.traverse(set); sky.jets.forEach(j => j.traverse(set)); set(sky.birds); track?.group.traverse(o => { if (o.userData.mover) set(o); });
}
function applyQuality(auto) {
  const L = level(), sun = weather.sun, sh = sun.shadow, want = LEVELS[save.settings.q - 1].shadow > 0; if (sun.castShadow !== want) sun.castShadow = want;
  const sz = L.shadow || 1024; if (sh.mapSize.x !== sz) { sh.mapSize.set(sz, sz); sh.map?.dispose(); sh.map = null; } fx.dens = L.parts; fx.smoke.budget = L.fill; fx.fire.budget = L.fill * 0.7; weather.rainN = [700, 1300, 2300, 4500, 9000][LEVELS.indexOf(L)]; dynShadows(); if (!auto || !inRace()) track?.setDetail(L); const sp = LEVELS[save.settings.q - 1].spot > 0; if (lamp.visible !== sp) lamp.visible = sp; resize();
}
$('tilt-go').onclick = tiltOn; $('tilt-copy').onclick = async () => { const u = 'https://claude.ai/artifact/3f1Uj3Y3C34xkQ9Ar3sSNB'; try { await navigator.clipboard.writeText(u); $('tilt-copy').textContent = 'Link copied'; } catch { $('tilt-copy').textContent = u; } };
$('p-set').onclick = () => openSheet('settings'); $('tilt-cal').onclick = $('p-cal').onclick = calStart; $('cal-x').onclick = calEnd; $('cal-set').onclick = () => { setStraight(); calShow(); cal.note = 5; audio.sfx('pickup'); navigator.vibrate?.(30); }; $('cal-deg').oninput = e => calSave({ l: +e.target.value, r: +e.target.value }); $('cal-flip').onclick = () => { save.settings.flip = !save.settings.flip; persist(); calShow(); audio.sfx('ui'); }; $('cal-std').onclick = () => { save.settings.cals = null; save.settings.flip = false; delete save.settings.frame; persist(); calShow(); audio.sfx('ui'); }; $('bCentre').onclick = tiltCentre; $('tilt-reset').onclick = () => { save.settings.cals = null; save.settings.flip = false; persist(); tiltNote(); toast('Level is straight ahead again'); };
$('bPause').onclick = () => togglePause();
$('bCam').onclick = cycleCam;
$('bMute').onclick = toggleMute;
$('bFull').onclick = fullscreen; if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) $('bFull').hidden = true; // no dead button where the browser cannot do it
$('p-resume').onclick = () => togglePause();
$('p-restart').onclick = () => startRace(G.cfg);
$('p-quit').onclick = openMenu;
$('res-menu').onclick = openMenu;
document.body.classList.toggle('muted', save.settings.muted);

// ---------------------------------------------------------------- presentation
let flashTimer = 0;
function flash(big, small = '', ms = 1800) {
  $('big').textContent = big; $('small').textContent = small;
  const m = $('msg'); m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
  clearTimeout(flashTimer); flashTimer = setTimeout(() => m.classList.remove('show'), ms);
}

const mini = $('mini'), mg = mini.getContext('2d');
let miniBase, miniMap, hillY = () => 0.5;
function buildMinimap() {
  const L = track.L, S = 300; { let lo = 1e9, hi = -1e9; for (const y of L.y) { lo = Math.min(lo, y); hi = Math.max(hi, y); } const k = 26 / Math.max(hi - lo, 12), p = Array.from({ length: 81 }, (_, i) => `${(i * 1.25).toFixed(2)} ${(30 - (L.y[Math.floor(i / 80 * L.n) % L.n] - lo) * k).toFixed(1)}`).join('L'); $('hill').innerHTML = `<svg viewBox="0 0 100 34" preserveAspectRatio="none"><path d="M0 34L${p}L100 34Z" fill="rgba(0,0,0,.5)"/><path d="M${p}" fill="none" stroke="#e9eefc" stroke-width="2.4" vector-effect="non-scaling-stroke"/></svg><i></i>`; hillY = s => (30 - (L.y[s] - lo) * k) / 34; }
  miniBase = document.createElement('canvas'); miniBase.width = miniBase.height = mini.width = mini.height = S;
  const g = miniBase.getContext('2d');
  const sc = (S - 30) / Math.max(L.maxX - L.minX, L.maxZ - L.minZ);
  miniMap = (x, z) => [S / 2 + (x - (L.minX + L.maxX) / 2) * sc, S / 2 + (z - (L.minZ + L.maxZ) / 2) * sc];
  g.lineJoin = g.lineCap = 'round';
  for (const [w, c] of [[17, 'rgba(0,0,0,.55)'], [9, '#e9eefc']]) {
    g.beginPath(); for (let i = 0; i <= L.n; i++) { const p = miniMap(L.x[i % L.n], L.z[i % L.n]); i ? g.lineTo(...p) : g.moveTo(...p); }
    g.strokeStyle = c; g.lineWidth = w; g.stroke();
  }
  const s = miniMap(L.x[0], L.z[0]); g.fillStyle = '#ff2d3f'; g.fillRect(s[0] - 5, s[1] - 5, 10, 10);
}

let hudT = 0, hillW = 0; const hudHill = () => hillW ||= $('hill').clientWidth || 110; addEventListener('resize', () => hillW = 0);
const hudWas = {}, els = {}, el = id => els[id] ||= $(id), txt = (id, v) => { if (hudWas[id] !== v) { hudWas[id] = v; el(id).textContent = v; } }, bar = (id, v) => { v = Math.round(v * 100) / 100; if (hudWas[id] !== v) { hudWas[id] = v; el(id).style.transform = `scaleX(${v})`; } };
// what people say when nothing dramatic is going on, and what they shout at you when you are in the way
const TALKS = [1, 2, 3, 4, 5, 6, 7, 8], RUDE = [9, 10, 11]; let said = [];
function chatter(me, order, pos, ahead, back) {
  const v = voice, T = G.raceT, C = G.ch ||= { slow: 0, off: 0, idle: 0, back: 0, next: 2.5, p: me.progress }; if (T < 0.3) { G.ch = null; return; }
  const dt = 0.1, sp = me.speed / G.pace, alive = me.dead <= 0; C.slow = alive && T > 6 && sp < 28 && sp > 2 ? C.slow + dt : 0; C.off = alive && me.offTrack && sp > 4 ? C.off + dt : 0; C.idle = alive && sp <= 2 ? C.idle + dt : 0; C.back = alive && me.progress < C.p - 0.02 && sp > 4 ? C.back + dt : 0; C.p = me.progress;
  if (C.idle > 3.5 && v.say('eng', 'idle', 1, 7)) return; if (C.back > 1.5 && v.say('eng', 'backwards', 1, 8)) return; if (C.off > 1.1 && v.say('eng', 'off', 1, 12)) return; if (C.slow > 2.5 && v.say('eng', 'slow', 1, 14)) return;
  if (back && alive && T > 5 && back.speed > me.speed + 3 && Math.hypot(back.x - me.x, back.z - me.z) < 13 && G.t - (C.blk || -9) > 12) { const k = key(back), c = v.has(k, 'block') ? 'block' : 'row'; if (k && v.say(k, c, 1, 18)) { C.blk = G.t; G.rowing = G.t + 3; return; } }
  if (v.cur || v.now() < Math.max(v.freeAt, C.hold || 0) + C.next) return; C.next = 1.2 + Math.random() * 2.8; C.hold = v.now();
  const n = order.length, total = track.L.n * (G.cfg.mode ? 1e9 : G.cfg.laps), o = [], add = (w, ...l) => { if (l.every(q => v.has(q[0], q[1]) && v.allowed(q[0])) && !said.includes(l[0].join())) o.push([w, l]); };
  if (T < 16) add(6, ['lead', 'early']); if (me.progress / total > 0.45 && me.progress / total < 0.6) add(5, ['lead', 'half']);
  add(4, ['lead', pos === 1 ? 'pbp_lead' : pos === n && n > 2 ? 'pbp_last' : 'pbp_mid']); if (order.some((c, i) => i && c !== me && order[i - 1] !== me && c.dead <= 0 && Math.abs(order[i - 1].progress - c.progress) < 3)) add(3, ['lead', 'battle']); if (pos === n && n > 2) add(3, ['eng', 'last']);
  for (const k of v.rude ? [...TALKS, ...RUDE, ...RUDE] : TALKS) if (T > 12 && !(ahead && Math.abs(ahead.progress - me.progress) < 2)) add(0.55, ['lead', `c${k}a`], ['colour', `c${k}b`]);
  add(1.6, ['colour', 'enc']); add(1.6, ['eng', 'mood']); for (const c of order) if (key(c) && c.dead <= 0) add(0.45, [key(c), 'chat']); if (!o.length) { said = []; return; }
  let r = Math.random() * o.reduce((a, q) => a + q[0], 0); const q = o.find(q => (r -= q[0]) <= 0) || o[0]; if (v.talk(q[1], 0, 0)) { said.push(q[1][0].join()); if (said.length > 9) said.shift(); }
}
function updateHud(dt) {
  const me = G.humans[0]; if (!me) return;
  bar('rpm', me.rpm); bar('ers', me.energy); bar('dmg', Math.max(0, 1 - me.damage / 100)); txt('speed', Math.round(me.speed * 5 / G.pace)); txt('gear', me.speed < 0.5 ? 'N' : me.gear);
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  mg.clearRect(0, 0, 300, 300); mg.drawImage(miniBase, 0, 0);
  for (let i = cars.length - 1; i >= 0; i--) { const c = cars[i], [x, y] = miniMap(c.x, c.z); mg.beginPath(); mg.arc(x, y, c.human ? 10 : 7, 0, 7); mg.fillStyle = c.team.hex; mg.fill(); if (c.human) { mg.lineWidth = 3; mg.strokeStyle = '#fff'; mg.stroke(); } }
  const dc = me.damage > 65 ? '#e0241b' : me.damage > 35 ? '#f0a000' : '#111'; if (hudWas.dc !== dc) $('dmg').style.background = hudWas.dc = dc; const e = Math.round(me.energy * 40) / 40; if (hudWas.e !== e) { hudWas.e = e; $('bBoost').style.setProperty('--e', e); $('bBoost').classList.toggle('empty', e < 0.08); }
  const order = G.go ? ranking() : G.order.slice().sort((a, b) => b.progress - a.progress), pos = order.indexOf(me) + 1;
  txt('pos', pos); txt('of', ordinal(pos).slice(String(pos).length)); if (!G.cfg.mode) txt('lap', `Lap ${clamp(me.lap, 1, G.cfg.laps)} of ${G.cfg.laps}`); txt('time', fmt(G.go ? G.raceT - me.lapStart : 0)); if (!me.penalty) { const k = G.humans.length === 1 && starKey(G.cfg); txt('best', me.bestLap ? 'Best ' + fmt(me.bestLap) : k && !(save.stars[k] & 4) ? 'Star lap ' + fmt(starLap(k)) : ''); };
  const sig = order.map(c => c.idx + (c.dead > 0 ? 'x' : '')).join(); if (hudWas.board !== sig + G.cfg.seed) { hudWas.board = sig + G.cfg.seed; $('board').innerHTML = order.map((c, i) => `<li class="${c.human ? 'me' : ''}${c.dead > 0 ? ' out' : ''}"><span>${i + 1}</span><i style="background:${c.team.hex}"></i>${c.code}</li>`).join(''); }
  if (G.state === 'race' && !me.finished) {
    if (G.lastPos && pos !== G.lastPos && G.raceT > 4 && me.dead <= 0) {
      if (pos < G.lastPos) {
        const beaten = order[pos], bk = key(beaten); addStyle('Overtake', 60 * (G.lastPos - pos));
        if (pos === 1) { flash('P1', 'You lead'); voice.talk([['lead', 'takelead'], chance(0.4) ? ['eng', 'p1'] : null], 1, 12); }
        else voice.talk([chance(0.45) && bk ? ['lead', 'pass_' + bk] : ['lead', 'overtake'], bk && voice.has(bk, 'passed') && chance(0.6) ? [bk, 'passed'] : bk && beaten.cleanT > 6 && chance(0.3) ? [bk, 'respect'] : chance(0.3) ? ['colour', 'b_overtake'] : null], 0, 7);
      } else {
        const by = order[pos - 2], bk = key(by);
        voice.talk([bk && chance(0.6) ? ['lead', 'passed_' + bk] : ['lead', 'lostplace'], bk && chance(0.45) ? [bk, 'taunt'] : chance(0.5) && voice.has('eng', 'lostplace') ? ['eng', 'lostplace'] : chance(0.4) ? ['colour', 'b_lost'] : null], 0, 8);
      }
    }
    G.lastPos = pos;
    if (me.speed > 72 * G.pace) voice.say('lead', 'flying', 0, 45);
    if (me.tow > 0.6) voice.say('eng', 'slip', 0, 40);
    if (track.L.deck[me.sample] && me.speed > 45 * G.pace) voice.say('lead', 'bridge', 0, 70);
    if (me.damage > 78) voice.say('eng', 'dmg2', 1, 30);
    const ahead = order[pos - 2], back = order[pos];
    if (ahead && Math.abs(ahead.progress - me.progress) < 4 && back && Math.abs(back.progress - me.progress) < 4) voice.talk([['lead', 'close'], chance(0.5) ? ['colour', 'b_close'] : null], 0, 40);
    else if (back && me.progress - back.progress < 4 && G.raceT > 15) voice.say('eng', 'behind', 0, 45);
    chatter(me, order, pos, ahead, back);
    if (G.worst - pos >= 4) { G.worst = pos; voice.say('lead', 'comeback', 1, 60); }
    G.worst = Math.max(G.worst || 0, pos);
  }
  { const N = track.L.names; let w = ''; if (N?.length && G.go) { w = N[N.length - 1][0]; for (const [t, i] of N) if (i <= me.sample) w = t; if (w !== G.where) { if (G.where && voice.has('place', 'at_' + w) && !me.finished && chance(me.lap < 2 ? 1 : 0.3)) voice.say('place', 'at_' + w, w === 'Eau Rouge' ? 1 : 0, 50); G.where = w; } } else G.where = '';
    const L = track.L, S = L.survey, d = $('hill').lastChild; if (d) d.style.transform = `translate(${(me.sample / L.n * hudHill()).toFixed(1)}px,${(hillY(me.sample) * 26).toFixed(1)}px)`; const g = Math.round((L.y[(me.sample + 5) % L.n] - L.y[(me.sample - 5 + L.n) % L.n]) / (10 * L.step) * (L.grade || 1) * 100); G.gr = Math.abs(g - (G.gr || 0)) > 1 || Math.abs(g) < 4 ? g : G.gr; txt('where', w + (Math.abs(G.gr) > 3 ? `${w ? '  ' : ''}${G.gr > 0 ? '\u25b2' : '\u25bc'} ${Math.abs(G.gr)}%` : '')); }
  const tw = me.tow > 0.35; if (hudWas.tow !== tw) $('tow').style.opacity = (hudWas.tow = tw) ? 1 : 0;
  if (G.cfg.mode === 'elim' && G.go) txt('lap', `Next out in ${Math.max(0, Math.ceil(G.nextOut))}s`);
  if (G.cfg.mode === 'time') txt('lap', G.ghost ? `Lap ${Math.max(1, me.lap)}, ghost ${fmt(G.ghost.t)}` : `Lap ${Math.max(1, me.lap)}`);
  if (me.penalty) txt('best', `Penalty +${me.penalty}s`);
}

const tmpCol = new THREE.Color();
function updateEffects(dt) {
  const wx = weather.cur, snow = wx.snow > 0.5;
  for (const c of cars) {
    fx.y0 = c.y; if (c.air > 0.3 && c.dead <= 0) { c.skidPrev = null; continue; }
    const fxz = Math.sin(c.h), fzz = Math.cos(c.h);
    const rearX = c.x - fxz * 1.6, rearZ = c.z - fzz * 1.6;
    if (c.dead > 0) { if (Math.random() < dt * 30) fx.damageSmoke(c.x, c.z, true); continue; }
    const drifting = G.go && c.speed > 14 && (c.slip > 6 || (c.brake > 0.8 && c.speed > 30) || (c.throttle && c.speed < 22 && G.raceT < 2)), close = near(c.x, c.z), dry = wx.wet < 0.4;
    const wheel = (s, l) => [c.x + fzz * s + fxz * l, c.z - fxz * s + fzz * l];
    if (drifting && !c.offTrack) {
      const pts = [0.87, -0.87].map(s => [rearX - fzz * s, rearZ + fxz * s]);
      if (c.skidPrev) pts.forEach((p, i) => track.skid(c.skidPrev[i][0], c.skidPrev[i][1], p[0], p[1], c.skidY ?? c.y, c.y));
      c.skidPrev = pts; c.skidY = c.y;
      if (dry) { const hard = clamp((c.slip - 4) / 11, 0, 1), spin = c.speed < 22 && G.raceT < 2 ? 1 : 0, lock = c.brake > 0.8 && c.speed > 26 ? 0.55 : 0, k = Math.max(hard, spin, lock); // thick where the tyre really slides, wisps where it only complains
        for (c.smoking = (c.smoking || 0) + dt * (14 + 62 * k) * (0.25 + 0.75 * close) * Math.min(1.2, fx.dens); c.smoking > 1; c.smoking--) { const t = Math.random() * dt, w = wheel(Math.random() < 0.5 ? 0.87 : -0.87, lock > hard && Math.random() < 0.6 ? 1.75 : -1.95); fx.tyreSmoke(w[0] - c.vx * t, w[1] - c.vz * t, 0.13 + 0.24 * k, c.vx, c.vz); } }
    } else c.skidPrev = null;
    if ((wx.wet > 0.4 || snow) && c.speed > 16) { c.spray += dt * c.speed * 0.75 * Math.max(wx.wet, wx.snow) * (0.4 + 0.6 * close); while (c.spray > 1) { c.spray--; const w = wheel(Math.random() < 0.5 ? 0.7 : -0.7, -2.3); fx.spray(w[0], w[1], c.vx, c.vz, snow); } }
    if (c.offTrack && c.speed > 8) for (c.dusty = (c.dusty || 0) + dt * Math.min(60, 12 + c.speed) * fx.dens; c.dusty > 1; c.dusty--) { const w = wheel(Math.random() < 0.5 ? 0.87 : -0.87, -1.9); fx.dust(w[0], w[1], tmpCol.set(THEMES[track.themeKey].sand), c.vx, c.vz); }
    { // sparks: the floor grounds in dips and compressions, over kerbs, under boost, and at random when really flying
      const top = c.speed / (62 * G.pace), sl = c.slLag = c.slLag === undefined ? c.slope : c.slLag + (c.slope - c.slLag) * Math.min(1, dt * 7), dip = (c.slope - sl) * c.speed, lat = Math.abs(c.lateral || 0), kerb = track.kerbed?.[c.sample] && lat > HALF_W - 0.9 && lat < HALF_W + 1.6;
      if (!(c.grind > 0) && c.speed > 24 * G.pace && G.go) { const p = (dip > 0.55 ? 9 * (dip - 0.4) : 0) + (kerb ? 4 : 0) + Math.max(0, top - 0.74) * 6.5 + (c.boosting ? 2.2 : 0); if (chance(dt * p)) { c.grind = 0.09 + Math.random() * Math.random() * 0.75; c.grindK = 0.35 + Math.random() * 0.45 + (dip > 0.55 ? 0.35 : 0) + (c.boosting ? 0.2 : 0); if (c.human && c.grind > 0.2) audio.sfx('scrape', c.grindK); } }
      if (c.grind > 0) { c.grind -= dt; if (c.air < 0.06 && close > 0) fx.scrape(c, dt, Math.min(1.2, c.grindK) * (0.55 + 0.45 * Math.random()) * (dry ? 1 : 0.4) * (0.3 + 0.7 * close)); }
      if (c.rub?.on > 0) { c.rub.on -= dt; if (close > 0) fx.rub(c, dt); }
    }
    if (c.damage > 45 && Math.random() < dt * (c.damage - 40) * 0.35) fx.damageSmoke(c.x - fxz, c.z - fzz, c.damage > 78, c.vx, c.vz);
    if (c.boosting && close > 0) for (let i = 0, n = 4 * Math.min(1, dt * 60); i < n; i++) { const b = 2.6 + i * 0.3 + Math.random() * 0.25, k = 1 - i / 6; fx.fire.emit(c.x - fxz * b, 0.5, c.z - fzz * b, c.vx * 0.985, 0.15, c.vz * 0.985, 0.045 + Math.random() * 0.04, 0.7 * k, 0.24, 0.5, 0.75, 1.5, 0.6); }
    if (c.boosting && Math.random() < dt * 30) fx.glow.emit(c.x - fxz * 2.8, 0.5, c.z - fzz * 2.8, c.vx * 0.5, 0.5, c.vz * 0.5, 0.22, 1.3, 0.2, 0.2, 0.6, 1, 0.8);
  }
  const D = fx.dens, th = track.theme;
  for (const c of cars) {
    fx.y0 = c.y; c.rainLight = wx.wet > 0.5; c.wetness = wx.wet;
    if (c.shifted) { if (c.human) audio.sfx('shift', 0.8); if (c.shifted > 0 || chance(0.4)) for (let i = 0; i < 4 * D; i++) fx.fire.emit(c.x - Math.sin(c.h) * (2.55 + i * 0.16), 0.5, c.z - Math.cos(c.h) * (2.55 + i * 0.16), c.vx * 0.97, 0.3, c.vz * 0.97, 0.05 + Math.random() * 0.05, 0.62 - i * 0.09, 0.3, 1, 1, 1, 0.75); c.shifted = 0; }
  }
  { const me = G.humans[0], r = me && G.state === 'race' && me.dead <= 0 ? me.rough || 0 : 0; if (r > 0.12 && G.t - (G.hap || 0) > 0.09) { G.hap = G.t; navigator.vibrate?.(r > 0.55 ? 22 : 11); for (const p of navigator.getGamepads?.() || []) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 120, strongMagnitude: Math.min(1, r * 0.8), weakMagnitude: Math.min(1, r) })?.catch?.(() => {}); } }
  fx.y0 = camState.y; if (track.vents?.length && chance(dt * 9 * D)) { const v = pick(track.vents); fx.smoke.emit(v.x, v.y - fx.y0, v.z, 3, 5, 1, 7, 6, 22, 1, 1, 1, 0.32, -0.3, 0.2); }
  if (track.flares && chance(dt * 11 * D)) { const v = pick(track.flares); fx.smoke.emit(v.x + (Math.random() - 0.5) * 26, v.y - fx.y0, v.z + (Math.random() - 0.5) * 26, 2.4, 2.6, 1.2, 5, 2.4, 13, ...v.c, 0.5, -0.2, 0.3); }
  if (th.lava) for (let i = 0; i < 2; i++) if (chance(dt * 45 * D)) fx.glow.emit(camState.x + (Math.random() - 0.5) * 130, 0.5, camState.z + (Math.random() - 0.5) * 90, 2, 2.5 + Math.random() * 3, 1, 3.5, 0.35, 0.1, 5, 1.3, 0.2, 1, -0.6, 0.2);
  if (th.tree === 'blossom' && !snow && chance(dt * 40 * D)) fx.smoke.emit(camState.x + (Math.random() - 0.5) * 120, 9, camState.z + (Math.random() - 0.5) * 80, 4, -1.4, 2, 5, 0.42, 0.42, 1.6, 0.95, 1.25, 1.3, 0.1, 0.1);
  if (G.twister?.on) { fx.y0 = G.twister.y; fx.tornado(G.twister.x, G.twister.z, dt, tmpCol.set(th.sand).lerp(new THREE.Color(0x6b5a48), 0.4)); fx.y0 = camState.y; }
  if (G.state === 'finished') { if (Math.random() < dt * 14) fx.confetti(camState.x, camState.z); if (G.finishCount === 1 && chance(dt * 1.7)) { fx.firework(camState.x + (Math.random() - 0.5) * 50, camState.z + (Math.random() - 0.5) * 34); audio.sfx('firework'); } }
  const me = G.humans[0];
  if (me && G.state === 'race' && me.dead <= 0) { // style points
    if (me.slip > 7 && me.speed > 24 && !me.offTrack) { G.combo = (G.combo || 0) + dt; } else if (G.combo) { if (G.combo > 0.45) { addStyle('Drift', G.combo * 120); if (G.combo > 0.8) voice.talk([['lead', 'drift'], chance(0.4) ? ['colour', 'b_drift'] : null], 0, 25); } G.combo = 0; }
    if (me.tow > 0.5) G.towT = (G.towT || 0) + dt; else if (G.towT) { if (G.towT > 0.8) addStyle('Slipstream', G.towT * 45); G.towT = 0; }
    { const hx = Math.sin(me.h), hz = Math.cos(me.h); for (const o of cars) { if (o === me || o.dead > 0) { o.along = undefined; continue; } const dx = o.x - me.x, dz = o.z - me.z, a = dx * hx + dz * hz, l = dx * hz - dz * hx, was = o.along; o.along = a; // someone goes by: air, a shove, a rattle
      if (was !== undefined && was * a < 0 && Math.abs(a) < 6 && Math.abs(l) < 5.5 && me.speed > 20 && G.t - (o.byT || -9) > 0.8) { const k = clamp((Math.abs(o.speed - me.speed) + 5) / 20, 0.3, 1) * (1.25 - Math.abs(l) / 8); o.byT = G.t; audio.whoosh(-Math.sign(l), k); fx.shake = Math.max(fx.shake, 0.16 + 0.24 * k); } } }
    for (const o of cars) if (o !== me && o.cleanT > 1.5 && me.cleanT > 1.5 && Math.hypot(o.x - me.x, o.z - me.z) < 3.3 && Math.abs(o.speed - me.speed) > 9 && G.t - (G.nearT || 0) > 2) { G.nearT = G.t; addStyle('Near miss', 80); voice.say('lead', 'near', 0, 30); }
  }
}

// ---------------------------------------------------------------- camera director
const LOW = new Set(['chase', 'onboard', 'immersive', 'tv', 'heli']), V3 = (x, y, z) => new THREE.Vector3(x, y, z), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const cam = { pos: V3(0, 100, 100), tgt: V3(0, 0, 0), fov: 32, h: 0, snap: true, tv: null, y: 0, shot: 0 };
const snapCamera = () => { cam.snap = true; };
const vfov = (v, across) => Math.min(112, Math.max(v, 2 * Math.atan(Math.tan(across * Math.PI / 360) / (W / H)) * 57.2958)); // an upright phone still sees this many degrees from side to side
const dashI = {}; let dashT = 0, dashC = null;
function dash(c) { // what the display on the steering wheel shows
  const now = performance.now(), D = dashI; D.kmh = c.speed * 5 / G.pace; D.time = fmt(G.go && inRace() ? Math.max(0, G.raceT - c.lapStart) : 0); if (now - dashT < 120 && dashC === c) return D; dashT = now; dashC = c;
  const l = G.go && inRace() ? ranking() : (cars.length ? cars : all).slice().sort((a, b) => b.progress - a.progress), p = l.indexOf(c), laps = G.cfg?.laps, solo = l.length < 2, o = p > 0 ? l[p - 1] : l[1]; D.pos = p + 1; D.n = l.length; D.lapText = G.cfg?.mode ? 'LAP ' + Math.max(1, c.lap) : `LAP ${clamp(c.lap, 1, laps || 1)}/${laps || 1}`; D.lapNote = c.bestLap ? 'best ' + fmt(c.bestLap) : 'no lap yet';
  if (solo || !o) { D.gap = c.bestLap ? fmt(c.bestLap) : '--'; D.gapNote = 'best lap'; D.good = 0; } else { const s = Math.min(99, Math.abs(o.progress - c.progress) * track.L.step / Math.max(12, c.speed)); D.gap = (p ? '-' : '+') + s.toFixed(1); D.gapNote = (p ? 'to ' : 'over ') + (o.code || o.name || ''); D.good = p ? (s < 1 ? 1 : 0) : s < 0.8 ? -1 : 1; } return D;
}
// how the camera hears a car: pitch up as it closes in, down as it leaves, and which ear it is in
const whiteC = new THREE.Color(0xffffff), doppler = o => { const V = weather.rushV, P = camera.position, dx = o.x - P.x, dz = o.z - P.z, d = Math.hypot(dx, dz) || 1, v = ((V.x - o.vx) * dx + (V.z - o.vz) * dz) / d; return clamp(1 + v / 260, 0.72, 1.4); };
const sideOf = o => { const e = camera.matrixWorld.elements, dx = o.x - e[12], dz = o.z - e[14]; return clamp((dx * e[0] + dz * e[2]) / Math.max(6, Math.hypot(dx, dz)), -1, 1) * 0.85; };
function shoot(mode, c, dt, o = {}) { // where a given camera wants to be, looking at car c
  cam.car = c; cam.mode = mode;
  const aspect = W / H, fxz = Math.sin(c.h), fzz = Math.cos(c.h), L = track.L;
  if (cam.snap) { cam.h = c.h; cam.y = c.y; } cam.h += wrap(c.h - cam.h) * (1 - Math.exp(-dt * (mode === 'heli' ? 1.8 : 5.5))); cam.y += (c.y - cam.y) * (1 - Math.exp(-dt * 9)); const hx = Math.sin(cam.h), hz = Math.cos(cam.h), p = Math.min(1, aspect);
  const R = cam.rush ||= { v: 0, a: 0, k: 0, b: 0, g: 0 }; if (cam.snap || R.c !== c) Object.assign(R, { v: c.speed, a: 0, b: 0, g: 0, k: Math.pow(clamp(c.speed / 70, 0, 1.2), 1.7), c }); // how fast it should feel: surge, stretch and lean, all eased
  { const e = q => 1 - Math.exp(-dt * q); R.a += (clamp((c.speed - R.v) / Math.max(dt, 0.004) / 40, -1.3, 1) - R.a) * e(4.5); R.v = c.speed; R.k += (Math.pow(clamp(c.speed / 70, 0, 1.2), 1.7) - R.k) * e(5); R.b += ((c.boosting ? 1 : 0) - R.b) * e(c.boosting ? 7 : 2.6); R.g += (clamp(c.w * c.speed / 60, -1, 1) - R.g) * e(4); }
  const buzz = inRace() && G.go && !c.air ? R.k * (0.55 + R.b) : 0, B1 = Math.sin(G.t * 71) * 0.6 + Math.sin(G.t * 113 + 1), B2 = Math.sin(G.t * 89 + 2) * 0.7 + Math.sin(G.t * 131);
  if (mode === 'chase') { // drops low and close as the lens stretches, hangs back when the car leaps forward, closes up under braking
    const b = (7.1 - R.k * 1.35 + R.a * 1.25 + R.b * 0.55) / Math.sqrt(p), hgt = 2.75 - R.k * 0.75 - R.b * 0.15, sx = B1 * 0.011 * buzz, sy = B2 * 0.012 * buzz; return { pos: V3(c.x - hx * b - hz * sx + hz * R.g * 0.35, cam.y + hgt + sy - c.slope * b * 0.9, c.z - hz * b + hx * sx - hx * R.g * 0.35), tgt: V3(c.x + hx * 7, cam.y + 1.05 + c.slope * 7, c.z + hz * 7), fov: 55 + R.k * 21 + R.b * 9, roll: R.g * 0.05 + B1 * 0.0009 * buzz, low: 1, hard: 1 }; }
  if (mode === 'onboard') { // the camera on top of the air intake, looking over the driver's helmet at the wheel
    const B = c.body; B.updateWorldMatrix(true, false); const at = (x, y, z) => V3(x, y, z).applyMatrix4(B.matrixWorld), e = at(0, 1.5, -0.47); return { pos: e, at: e, tgt: at(B1 * 0.02 * buzz, 1.5 - 2.2 + B2 * 0.022 * buzz, 11.5), fov: vfov(64 + R.k * 14 + R.b * 8, 62), roll: -c.roll * 0.55, low: 1, hard: 1, near: 0.12 }; }
  if (mode === 'immersive') { // inside the helmet: the head leans with the forces, looks into the bend and shakes over kerbs
    const I = cam.eye ||= { x: 0, y: 0, z: 0, yaw: 0, roll: 0, v: 0 }, k = 1 - Math.exp(-dt * 7), gl = clamp(c.w * c.speed / 60, -1, 1), al = clamp((c.speed - I.v) / Math.max(dt, 0.004) / 45, -1, 1); if (cam.snap) Object.assign(I, { x: 0, z: 0, yaw: 0, roll: 0, a: 0 }); I.v = c.speed; I.a = lerp(I.a || 0, al, k); const nar = clamp(W / H, 0.35, 1); I.x += (gl * 0.045 * nar - I.x) * k; I.z += (-I.a * 0.03 - I.z) * k; I.roll += (gl * 0.075 - I.roll) * k;
    const j = (c.sample + Math.round((9 + c.speed * 0.5) / L.step)) % L.n, look = clamp(wrap(Math.atan2(L.x[j] - c.x, L.z[j] - c.z) - c.h), -0.7, 0.7) * smooth(c.speed / 14); I.yaw += (look * 0.5 * nar - I.yaw) * (1 - Math.exp(-dt * 4.5));
    const r = (c.rough || 0), jy = (Math.sin(G.t * 83) + Math.sin(G.t * 57)) * 0.006 * r + B2 * 0.0011 * buzz, B = c.body; B.updateWorldMatrix(true, false); const at = (x, y, z) => V3(x, y, z).applyMatrix4(B.matrixWorld), s = Math.sin(I.yaw), q = Math.cos(I.yaw), e = at(I.x, 0.905 + jy, 0.03 + I.z), t = at(I.x + s * 12, 0.905 - 1.35 + jy * 30 - I.a * 0.25, 0.03 + q * 12);
    return { pos: e, at: e, tgt: t, fov: vfov(72 + R.k * 15 + R.b * 8, 64), roll: -I.roll - c.roll * 0.5 + (Math.sin(G.t * 67) * 0.004) * r, low: 1, hard: 1, near: 0.07 };
  }
  if (mode === 'heli') { const a = cam.h + (o.orbit ? G.t * 0.22 : Math.sin(G.t * 0.17) * 0.5), r = 25 / Math.sqrt(p); return { pos: V3(c.x - Math.sin(a) * r, cam.y + 16.5, c.z - Math.cos(a) * r), tgt: V3(c.x + hx * 8, cam.y + 0.5, c.z + hz * 8), fov: 42, low: 1, rate: 7 }; }
  if (mode === 'tv') {
    const n = L.n, gap = i => { let d = (i - c.sample - 6) % n; if (d > n / 2) d -= n; if (d < -n / 2) d += n; return d; }; let cut = false;
    if (!cam.tv || !track.cams.includes(cam.tv) || Math.abs(gap(cam.tv.i)) > 27) { const nx = track.cams.reduce((b, q) => Math.abs(gap(q.i) - 12) < Math.abs(gap(b.i) - 12) ? q : b); cut = nx !== cam.tv; cam.tv = nx; }
    const q = cam.tv, d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z); return { pos: V3(q.x, q.y, q.z), tgt: V3(c.x + c.vx * 0.1, c.y + 0.8, c.z + c.vz * 0.1), fov: clamp(2 * Math.atan(7.5 / Math.max(d, 6)) * 57.3, 11, 62), low: 1, rate: 9, cut };
  }
  let tilt = o.tilt ?? 0.56, yaw = o.yaw ?? 0, vh, tx, ty = cam.y, tz;
  if (mode === 'full') { tx = (L.minX + L.maxX) / 2; tz = (L.minZ + L.maxZ) / 2; ty = 4; tilt = 0.42; vh = Math.max((L.maxZ - L.minZ + 32), (L.maxX - L.minX + 48) / aspect) * 1.02; tz += vh * 0.02; }
  else { tx = c.x + c.vx * 0.4; tz = c.z + c.vz * 0.4; vh = ((o.base ?? 47) + Math.min(70, c.speed) * 0.36) * (aspect < 1 ? Math.min(1.7, 0.95 / aspect) : 1); if (o.pair) { const b = o.pair; tx = (c.x + b.x) / 2; tz = (c.z + b.z) / 2; vh = Math.max(76, Math.abs(c.x - b.x) / aspect + 40, Math.abs(c.z - b.z) + 45); } }
  const d = vh / 2 / Math.tan(16 * Math.PI / 180), s = Math.sin(tilt) * d; return { pos: V3(tx + Math.sin(yaw) * s, ty + Math.cos(tilt) * d, tz + Math.cos(yaw) * s), tgt: V3(tx, ty, tz), fov: 32, rate: 4.5, d };
}
function updateCamera(dt) {
  const S = save.settings.cam, me = G.humans[0], lead = () => cars.reduce((b, c) => c.dead <= 0 && (!b || c.progress > b.progress) ? c : b, null) || all[0]; let v, cut = cam.snap;
  if (G.state === 'home' || G.state === 'results') {
    v = director.update(dt, track, cars, (m, c, d, o = {}) => { if (o.snap) { cam.snap = true; cam.tv = null; } return shoot(m, c, d, o); }, W / H); cam.car = director.s.c; if (!['heli', 'trackside', 'chase', 'onboard'].includes(director.s.k)) cam.mode = director.s.k;
  } else if (G.state === 'grid') { // low sweep past the nose, then into your chosen view
    const k = smooth((G.stateT - 0.15) / 1.5), a = me.h + 0.75 - G.stateT * 0.25, r = 6.2 / Math.min(1, W / H), f = shoot(S === 'tv' ? 'chase' : S, me, dt), p0 = V3(me.x + Math.sin(a) * r, me.y + 1.25 + G.stateT * 0.5, me.z + Math.cos(a) * r), t0 = V3(me.x, me.y + 0.55, me.z);
    v = { ...f, pos: p0.lerp(f.pos, k), tgt: t0.lerp(f.tgt, k), fov: lerp(48, f.fov, k), hard: 1, low: f.low || k < 0.55 };
  } else if (G.state === 'finished') { const a = G.stateT * 0.5 + 0.6; v = { pos: V3(me.x + Math.sin(me.h + a) * 9, me.y + 3.2, me.z + Math.cos(me.h + a) * 9), tgt: V3(me.x, me.y + 0.8, me.z), fov: 50, low: 1, rate: 5 }; }
  else if (G.humans.length > 1) v = shoot('top', me, dt, { pair: G.humans[1] });
  else { if (me.dead > 0 && (S === 'onboard' || S === 'chase' || S === 'immersive')) { const a = G.t * 0.7; v = { pos: V3(me.x + Math.sin(a) * 11, me.y + 5, me.z + Math.cos(a) * 11), tgt: V3(me.x, me.y + 1, me.z), fov: 55, low: 1, rate: 4 }; } else v = shoot(S, me, dt); }
  cut = cut || v.cut; const k = cut || v.hard ? 1 : 1 - Math.exp(-dt * v.rate), ox = cam.tgt.x, oz = cam.tgt.z; cam.snap = false;
  if (cut || v.hard) { cam.pos.copy(v.pos); cam.tgt.copy(v.tgt); cam.fov = v.fov; } else { cam.pos.lerp(v.pos, k); cam.tgt.lerp(v.tgt, k); cam.fov += (v.fov - cam.fov) * k; }
  { // whoever is riding along gets the full cockpit; from anywhere outside, the car wears its own driver
    const c = cam.car, near = v.at ? cam.pos.distanceTo(v.at) : 0, two = G.humans.length > 1, mode = !c || two || c.dead > 0 || !c.group.visible ? 0 : cam.mode === 'immersive' && v.near && near < 0.3 ? 1 : cam.mode === 'onboard' && ENV.uVox.value < 0.5 && near < 0.5 ? 2 : 0;
    cockpit.show(c, mode); { const b = document.body.classList; b.toggle('visor', mode === 1); b.toggle('seat', mode > 0 && !!c.human); } if (mode) cockpit.update(c, dt, dash(c)); }
  const bump = inRace() && cam.car ? (cam.car.rough || 0) * { chase: 0.075, onboard: 0.05, immersive: 0.03, heli: 0.1, tv: 0, top: 0.42 }[cam.mode] || 0 : 0, sh = fx.shake * (v.low ? 0.22 : 1.7) + bump, dir = cam.tgt.clone().sub(cam.pos), D = dir.length(); dir.y = 0; dir.normalize();
  camera.position.set(cam.pos.x + (Math.random() - 0.5) * sh, cam.pos.y + (Math.random() - 0.5) * sh * 0.6, cam.pos.z + (Math.random() - 0.5) * sh); camera.lookAt(cam.tgt); if (v.roll) camera.rotateZ(v.roll);
  const nr = v.near || (v.low ? 0.25 : 4); if (camera.fov !== cam.fov || camera.near !== nr) { camera.fov = cam.fov; camera.near = nr; camera.updateProjectionMatrix(); }
  const tanH = Math.tan(cam.fov * Math.PI / 360), aspect = W / H, C = camState; C.x = cam.tgt.x; C.y = cam.tgt.y; C.z = cam.tgt.z; C.yaw = Math.atan2(cam.pos.x - cam.tgt.x, cam.pos.z - cam.tgt.z); C.low = !!v.low; C.d = D; C.eye = camera.position; C.flow = cam.mode === 'immersive' || cam.mode === 'onboard' ? 1 : v.low ? 0.45 : 0;
  if (v.low) { const n = Math.min(D, 16); C.sx = cam.pos.x + dir.x * (n + 56); C.sz = cam.pos.z + dir.z * (n + 56); C.gx = cam.pos.x + dir.x * (n + 38); C.gz = cam.pos.z + dir.z * (n + 38); C.span = 128; C.rx = cam.pos.x + dir.x * 16; C.rz = cam.pos.z + dir.z * 16; C.rw = 58; C.y = cam.pos.y - 2; } else { C.sx = C.gx = C.rx = C.x; C.sz = C.gz = C.rz = C.z; C.rw = 150; C.span = clamp(2 * D * tanH * Math.max(1, aspect) * 1.15, 110, 270); }
  const half = v.low ? 100 : Math.round(clamp(D * tanH * Math.max(1, aspect) * 1.34, 60, 280) / 20) * 20, sc = weather.sun.shadow.camera; if (sc.right !== half) { sc.left = sc.bottom = -half; sc.right = sc.top = half; sc.near = 1; sc.far = 480; sc.updateProjectionMatrix(); weather.sun.shadow.normalBias = half / 260; weather.sun.shadow.bias = -0.0002 - half * 2e-6; }
  { // whatever stands between a high camera and the car dissolves; tunnel roofs lift off for overhead views
    const c = cam.car, R = G.state === 'grid' && G.stateT < 1.2 ? 0 : { top: G.humans.length > 1 ? 24 : 13, heli: 9, tv: 5 }[cam.mode] || 0, t = track.L.tunnel, n = track.L.n, by = c && t && c.sample > t[0] - 30 && c.sample < t[1] + 12, inn = c && track.inTunnel(c.sample), ez = Math.min(1, dt * 6), snap = cut || G.stateT < 0.1;
    if (c) ENV.uCut.value.set(c.x, c.y + 0.6, c.z, R); const roof = cam.mode === 'full' || (by && (cam.mode === 'top' || cam.mode === 'heli')) ? 1 : 0, dark = inn && v.low && cam.mode !== 'heli' ? 1 : 0; ENV.uRoof.value = snap ? roof : ENV.uRoof.value + (roof - ENV.uRoof.value) * ez; G.tun = snap ? dark : (G.tun || 0) + (dark - (G.tun || 0)) * ez; heli.quiet = inn;
  }
  // feed the lens
  const cy = Math.cos(C.yaw), sy = Math.sin(C.yaw), vx = (cam.tgt.x - ox) / Math.max(dt, 0.001), vz = (cam.tgt.z - oz) / Math.max(dt, 0.001), span = 2 * tanH * D, U = post.u; if (v.low || cut) U.vel.value.set(0, 0); else U.vel.value.set(clamp((vx * cy - vz * sy) / span / aspect, -1.4, 1.4), clamp(-(vx * sy + vz * cy) / span, -1.4, 1.4)).multiplyScalar(0.05);
  U.zoom.value = v.low && v.hard && me && G.state === 'race' ? (clamp((me.speed - 22) / 46, 0, 1) ** 1.3 * 0.05 + (cam.rush?.b || 0) * 0.045) * (cam.mode === 'chase' ? 1 : 0.42) : 0; if (me && G.state === 'race' && !v.low) { const q = V3(me.x, me.y, me.z).project(camera); U.focus.value.set(clamp(q.x * 0.5 + 0.5, 0.25, 0.75), clamp(q.y * 0.5 + 0.5, 0.25, 0.75)); } else U.focus.value.set(0.5, 0.5);
  U.tilt.value = v.low ? 0 : 0.4;
  const ring = G.state === 'race' && (!v.low || S === 'heli'); G.humans.forEach(c => { c.ring.visible = ring && c.dead <= 0; const X = track.L.cross, u = X && Math.abs(c.sample - X[1]) < 14; c.ring.material.depthTest = !u; c.ring.renderOrder = u ? 9 : 0; });
}

function updateAudio() {
  if (!audio.ctx) return; if (G.paused) { audio.sequence(0); return; }
  const home = G.state === 'home' || G.state === 'results', ls = home ? [] : G.humans.filter(Boolean), me = ls[0], onb = save.settings.cam === 'onboard' || save.settings.cam === 'immersive', others = cars.filter(c => (home || !c.human) && c.dead <= 0).map(c => ({ c, n: near(c.x, c.z) })).sort((a, b) => b.n - a.n);
  const list = ls.map(c => ({ rpm: c.rpm, boost: c.boosting, vol: c.dead > 0 ? 0 : (0.085 + c.throttle * 0.04) * (onb ? 1.25 : 1), pan: ls.length > 1 ? (c.human === 1 ? -0.4 : 0.4) : 0 })); for (const o of others) { if (list.length >= 4) break; list.push({ rpm: o.c.rpm, vol: o.n * o.n * (demo.on ? 0.085 : home ? 0.03 : 0.075), dop: doppler(o.c), pan: camState.low ? sideOf(o.c) : (o.c.x - camState.x) / 50 }); }
  const hd = Math.hypot(heli.pos.x - camState.x, heli.pos.z - camState.z), st = track.stands?.length ? Math.min(...track.stands.filter((_, i) => i % 4 === 0).map(q => Math.hypot(q.x - camState.x, q.z - camState.z))) : 200;
  audio.frame(list, { tunnel: G.tun || 0, screech: me && me.dead <= 0 && G.go && me.air < 0.2 ? clamp((me.slip - 4) / 16, 0, 1) * 0.22 * (1 - weather.cur.wet * 0.6) + (me.brake > 0.7 && me.speed > 35 ? 0.06 : 0) : 0, kerb: me && G.go && me.dead <= 0 ? clamp(me.rk || 0, 0, 1) * clamp(me.speed / 30, 0, 1) : 0, grass: me && G.go && me.dead <= 0 ? clamp(me.rg || 0, 0, 1) * clamp(me.speed / 30, 0, 1) * 0.55 : 0, pace: me ? me.speed / 62 : 0, tow: me?.tow || 0, wind: me ? Math.pow(clamp(me.speed / 72, 0, 1.1), 1.8) * (onb ? 0.34 : 0.22) : 0, rain: weather.cur.rain, crowd: G.state === 'finished' ? 0.32 : demo.on ? 0.12 : home ? 0.03 : G.state === 'grid' ? 0.18 : 0.02 + Math.max(0, 1 - st / 90) * 0.17, heli: clamp(1 - hd / 90, 0, 1) * (home ? 0.05 : 0.09), music: demo.on ? 0.09 : home ? 0.17 : G.state === 'race' && G.cfg.laps < 90 && me?.lap === G.cfg.laps ? 0.075 : 0 });
}

// ---------------------------------------------------------------- main loop
let last = performance.now(), acc = 0, frameN = 0;
function tick(dt, render = true) {
  if (!track || !G.cfg) return; const real = dt; if (G.slow > 0 && !G.paused) { G.slow -= dt; dt *= 0.3; } G.t += dt;
  if (!G.paused) {
    G.stateT += dt; const T = G.stateT;
    if (G.state === 'grid') { // 1.5s sweep, three lights, go
      if (!G.flew && T > 0.1) { G.flew = true; if (weather.cur.dens < 0.003 && G.cfg.seed % 2) { sky.flypast(all[0].x, all[0].z, all[0].y); audio.sfx('jets'); } } if (T > 1.35) $('card').classList.remove('show');
      const n = T < 1.5 ? 0 : Math.min(3, Math.floor((T - 1.5) / 0.6) + 1); if (n !== G.lights) { G.lights = n; track.setLamps([0, 2, 4, 5][n]); audio.sfx('beep'); flash(String(4 - n), n === 3 ? (isTouch ? 'Tap boost on go' : 'Hit boost on go') : '', 560); }
      if (T > 3.3) { setState('race'); G.go = true; track.setLamps(5, true); audio.sfx('go'); flash('Go!', save.settings.autoGas || isTouch ? '' : 'Hold the up arrow or W to accelerate', 1300); voice.say('lead', 'go', 2, 0); G.humans.forEach(c => c.launched = false); G.gasEarly = keys.has('ArrowUp') || keys.has('KeyW'); }
    }
    if (G.state === 'race' && T > 2.5 && T - dt <= 2.5) track.setLamps(0);
    if (G.state === 'race' && G.cfg.then && !G.wxDone && G.humans[0] && G.humans[0].progress > track.L.n * G.cfg.laps * 0.38) { G.wxDone = true; weather.set(G.cfg.then); const w = WEATHER[G.cfg.then]; flash(w.label, 'The weather is changing', 2200); voice.talk([['lead', G.cfg.then === 'storm' ? 'storm' : w.rain ? 'rain' : w.snow ? 'snow' : G.cfg.then === 'fog' ? 'fog' : 'flying'], w.rain ? ['eng', 'grip'] : null], 2, 0); }
    if (G.state === 'finished' && T > 3) { showResults(); G.camT = 0; cam.shot = 0; snapCamera(); }
    if (G.state === 'race' && G.cfg.mode === 'elim' && (G.nextOut -= dt) <= 0) eliminate(); if (G.state === 'race' && G.cfg.mode === 'time' && G.humans[0]) ghostTick(G.humans[0]);
    acc += dt; while (acc >= 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    for (const c of cars) c.sync(dt, G.t); updateCamera(dt); updateEffects(dt); fx.update(dt, camera.position); weather.update(dt, G.t, camState, track, () => audio.sfx('thunder', 1)); track.update(dt, G.t, ENV.uNight.value);
    if (G.tun > 0.01) { weather.hemi.intensity *= 1 - 0.5 * G.tun; scene.environmentIntensity *= 1 - 0.55 * G.tun; } weather.rainMesh.visible = weather.snowMesh.visible = G.tun < 0.5;
    scene.fog.density = weather.cur.dens * (camState.low ? 1 : Math.min(1, 125 / camState.d)); const night = weather.cur.night, lights = night > 0.3; for (const c of cars) { c.beam.visible = lights && c.dead <= 0; c.beamMat.opacity = clamp((night - 0.3) * 0.45, 0, 0.32) * (camState.low ? 0.45 : 1); }
    sky.update(dt, G.t, camState, fx, weather.cur.rain < 0.3 && weather.cur.snow < 0.5 && night < 0.6); fx.smoke.light.value.setScalar(1 - clamp(night * 0.75 + (1 - weather.cur.sunI / 3) * 0.25, 0, 0.85) + weather.flick * 0.5);
    const q = G.humans[0] || cars[0] || all[0]; if (lamp.visible) { const a = Math.sin(q.h), b = Math.cos(q.h); lamp.intensity = q.dead > 0 ? 0 : clamp(night - 0.3, 0, 1) * 420; lamp.position.set(q.x - a * 1.5, q.y + 4, q.z - b * 1.5); lamp.target.position.set(q.x + a * 22, q.y + q.slope * 22, q.z + b * 22); }
    { const S = weather.sunDir, k = -0.11 / Math.max(0.3, S.y), dx = S.x * k, dz = S.z * k, o = clamp(weather.cur.sunI / 2.7, 0.25, 1) * (weather.cached ? 0.86 : 0.5); for (const c of cars) { const s = Math.sin(c.h), z = Math.cos(c.h), a = 1 + c.air; c.shade.position.set((dx * z - dz * s) * a, 0.045 - c.air, (dx * s + dz * z) * a); c.shadeMat.opacity = c.dead > 0 ? 0 : o / (1 + c.air); } }
    heli.update(dt, G.t, q.x, q.z, night, fx, q.y, q, camState.low); track.waterMat.uniforms.heli.value.set(heli.pos.x, heli.pos.z, 1); if (track.grassU) track.grassU.heli.value.set(heli.pos.x, heli.pos.z);
    if (inRace()) updateHud(dt); else demoTick(dt); updateAudio();
  }
  const n = weather.cur.night, U = post.u, me = G.humans[0], lava = track.theme.lava; U.bloomK.value = 0.1 + n * 0.16 + (lava ? 0.05 : 0); post.pre.uniforms.thr.value = lerp(1.9, 0.85, Math.max(n, lava ? 0.6 : 0)); U.expo.value = weather.cur.expo; U.time.value = G.t; U.warm.value = lava ? 0.1 : weather.key === 'sunset' ? 0.25 : 0; U.hurt.value = me && G.state === 'race' ? Math.max(0, me.damage - 65) / 35 * (0.7 + 0.3 * Math.sin(G.t * 7)) : 0;
  const ps = post.h / (2 * Math.tan(camera.fov * Math.PI / 360)); fx.smoke.mul.value = camState.low ? 0.9 : 1.1; fx.smoke.sunV.value.copy(weather.sunDir).transformDirection(camera.matrixWorldInverse); { const c = weather.cur.sun, m = Math.max(c.r, c.g, c.b, 0.01), k = clamp(weather.cur.sunI / 2.6, 0, 1); fx.smoke.warm.value.setRGB(lerp(0.8, c.r / m, k), lerp(0.84, c.g / m, k), lerp(0.9, c.b / m, k)); } fx.streaks.res.value.set(post.w, post.h); vapU.uT.value = G.t % 600; vapU.uCol.value.copy(weather.cur.fog).lerp(whiteC, 0.55); weather.rush = G.state === 'race' && G.humans[0] ? Math.max(cam.rush?.b || 0, (G.humans[0].tow || 0) * 0.7) : 0; weather.rainU.res.value.set(post.w, post.h); fx.fire.mul.value = camState.low ? 0.7 : 1; fx.lens = Math.sqrt(0.785 / camera.aspect) / (2 * Math.tan(camera.fov * Math.PI / 360)); { const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1; fx.fx = -e[8] / l; fx.fz = -e[10] / l; } fx.glow.scale.value = ps * (camState.low ? 0.24 : 1); frameN++; const L = level(); 
  if (render) { track.trim(camera, post.h); const z = Math.tan(camera.fov * Math.PI / 360) / 0.6 * ([1.2, 1.1, 1, 0.65, 0.4][LEVELS.indexOf(L)] || 1), p = camera.position; for (const c of cars) if (c.dead <= 0) c.detail(Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) * (c === cam.car && camState.low ? 0 : z)); }
  if (L.lens && !G.paused) { const q = cam.car, sp = q ? clamp(q.speed / 70, 0, 1) : 0, riding = camState.flow > 0.4; let r = weather.cur.rain * (1 - (G.tun || 0)) * (G.state === 'home' && !demo.on ? 0.5 : 1); if (riding && weather.cur.wet > 0.5 && q && G.go) for (const o of cars) { if (o === q || o.dead > 0 || o.speed < 20) continue; const dx = o.x - q.x, dz = o.z - q.z, f = dx * Math.sin(q.h) + dz * Math.cos(q.h), d = Math.hypot(dx, dz); if (f > 2 && d < 24 && Math.abs(dx * Math.cos(q.h) - dz * Math.sin(q.h)) < 3.5) r = Math.min(1.35, r + (1 - d / 24) * 0.7); } post.lens.update(Math.min(0.05, dt), r, riding ? sp : 0, camState.flow || 0); } // more on the glass when you follow somebody's spray
  if (render && cockpit.car && cockpit.glass) { // the mirrors, every few frames depending on quality
    const c = cockpit.car, e = L.mirror || 0, K = cockpit, live = e > 0; for (const g of K.glass) g.visible = live; if (live && (!K.live || frameN % e === 0)) { K.live = 1; const v = K.seen, m = c.group.matrixWorld; v.position.set(0, 1.12, -0.6).applyMatrix4(m); v.up.set(0, 1, 0); v.lookAt(T0.set(0, 0.75, -20).applyMatrix4(m)); v.updateMatrixWorld(); K.mirror.map = post.mirror(v, [c.group, fx.smoke.mesh, fx.fire.mesh, fx.glow.mesh, ...weather.weatherMeshes, ...all.map(o => o.ring), ...(track.crowd?.userData.parts || []), ...(track.grassU?.mesh ? [track.grassU.mesh] : [])]); if (!K.mirror.set) { K.mirror.set = 1; K.mirror.needsUpdate = true; } } } else if (cockpit.live) cockpit.live = 0;
  post.level = weather.cur.wet > 0.2 && cam.car ? cam.car.y : 0; if (render) post.render(real, [track.flat, fx.smoke.mesh, fx.fire.mesh, fx.glow.mesh, weather.sky, ...weather.weatherMeshes, ...all.map(c => c.ring), ...all.map(c => c.shade), ...(post.L.dryRefl ? [] : [...(track.crowd?.userData.parts || []), ...track.trees])], weather.cur.wet > 0.2 || (post.L.dryRefl && !lava));
}

function loop(now) {
  requestAnimationFrame(loop); if (testing || (handheld && now - last < 10 && now >= last)) return; // 120 Hz screens: a steady 60 keeps the device cool, and so fast
  const raw = now - last; last = now;
  const dt = Math.min(0.05, raw / 1000);
  const t0 = performance.now(); tick(dt); gov.js += (performance.now() - t0 - gov.js) * 0.06;
  governor(raw);
}
const regain = () => { if (gov.drop > 0 && gov.good > 15 && gov.scale > 0.96) { gov.drop--; gov.scale = 0.8; gov.ceil = 1; gov.good = 0; applyQuality(); saveGov(); } }; // things have been going well: try the fuller look again, between races
function saveGov() { save.settings.gov = { q: save.settings.q, scale: +gov.scale.toFixed(2), drop: gov.drop, v: 9 }; persist(); }
// how long this device really takes to draw a frame. Reading one pixel back makes the graphics chip finish first
const px1 = new Uint8Array(4); function clock(n = 4, render = true) { const gl = renderer.getContext(), l = []; for (let i = 0; i < n + 1; i++) { const t = performance.now(); tick(1 / 60, render); if (render) { renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px1); } if (i) l.push(performance.now() - t); } return l.sort((a, b) => a - b)[l.length >> 1]; }
const fits = ms => clamp(Math.sqrt(Math.max(0, 12.5 - ms * 0.35) / (ms * 0.65)), 0, 1); // about two thirds of the time goes on pixels
function firstTune() { // start each device at a size it can hold, instead of finding out during the first race
  if (!save.settings.hold60 || (save.settings.gov?.v === 9 && save.settings.gov.q === save.settings.q)) return; const t0 = performance.now(); for (let k = 0; k < 3 && performance.now() - t0 < 900; k++) { const s = fits(clock(3)); if (s >= (handheld ? 0.62 : 0.58)) { gov.scale = gov.ceil = Math.max(0.6, s); break; } if (gov.drop > 0 || save.settings.q < 2) { gov.scale = 0.6; break; } gov.drop++; gov.scale = 1; applyQuality(); } gov.ceil = 1; applyQuality(); saveGov();
}
let testing = false; async function speedTest(say) {
  if (testing) return; testing = true; const wait = () => new Promise(r => setTimeout(r, 60)), keep = { q: save.settings.q, cam: save.settings.cam }, T = []; let best = 1, res = '';
  try {
    gov.scale = gov.ceil = 1; gov.drop = 0; for (let q = 1; q <= 5; q++) { say(`Testing ${LEVELS[q - 1].name}, ${q} of 5`); save.settings.q = q; applyQuality(); await wait(); clock(2); await wait(); const ms = clock(6); T.push(ms); if (fits(ms) >= 0.8) best = q; if (ms > 60) break; await wait(); }
    save.settings.q = best; applyQuality(); clock(2); say('Finding what takes the time'); await wait(); const full = clock(6), game = clock(20, false); post.setScale(0.5); const half = clock(6); post.setScale(1); const vis = track.group.visible; track.group.visible = false; const bare = clock(5); track.group.visible = vis; const pixels = Math.max(0, (full - half) / 0.75);
    gov.scale = Math.max(0.6, fits(full)); applyQuality(); saveGov(); const f = v => v.toFixed(1); res = `<b>${LEVELS[best - 1].name} is the best setting for this device.</b> A frame takes ${f(full)} ms; anything under 16 holds 60 fps.<br>Pixels ${f(pixels)}, circuit ${f(Math.max(0, full - bare))}, game ${f(game)}.<br>All steps: ${T.map(f).join(', ')} ms. Screen ${W}×${H}, version ${VERSION}.`;
  } catch (e) { save.settings.q = keep.q; applyQuality(); res = 'The test could not finish. Nothing was changed.'; }
  save.settings.cam = keep.cam; persist(); syncQ(); testing = false; last = performance.now(); return res;
}
function governor(raw) {
  // governor: shed resolution first, then whole effect tiers; climb back slowly and remember what failed
  if (raw > 250) return;
  gov.avg += (raw - gov.avg) * 0.09; gov.t += raw / 1000; gov.fps += (1000 / raw - gov.fps) * 0.05; gov.ceilT += raw / 1000;
  if (save.settings.fps && gov.t % 0.5 < 0.02) $('fps').textContent = `${Math.round(gov.fps)} fps · ${LEVELS.indexOf(level()) + 1}/5 · ${post.w}×${post.h}`;
  $('fps').style.display = save.settings.fps ? 'block' : 'none';
  if (G.sheet === 'settings') { $('tilt-dot').style.left = 50 + tiltSteer() * 46 + '%'; if (tilt.state === 'on' && Math.floor(gov.t * 5) !== tilt.dbg) { tilt.dbg = Math.floor(gov.t * 5); $('tilt-dbg').textContent = `Sensor: turned ${Math.round(tilt.raw)}\u00b0, leaning ${Math.round(tilt.lean)}\u00b0, holding ${screenAngle()}\u00b0, browser says ${osAngle()}\u00b0.`; } } calTick(Math.min(0.1, raw / 1000)); if (tiltLive() && G.state === 'race') $('t-dot').style.transform = `translateX(${(tiltSteer() * 50).toFixed(1)}%)`;
  if (!save.settings.hold60 || document.hidden || gov.t < 0.3) return; const was = gov.scale, low = handheld ? 0.6 : 0.55, slow = gov.avg > 18.4, busy = gov.js > 11; gov.t = 0;
  if (slow) { // draw a little less of the picture, a small step at a time. If the picture is not what is slow, or it is as small as it should get, drop a whole step of effects
    gov.ceil = Math.min(gov.ceil, gov.scale - 0.03); gov.ceilT = 0; gov.good = 0; gov.bad = (gov.bad || 0) + 1;
    if (!busy && gov.scale > low) gov.scale = Math.max(low, gov.scale * clamp(Math.sqrt(16.4 / gov.avg), 0.86, 0.97));
    else if (gov.bad > 5 && save.settings.q - 1 - gov.drop > 0) { gov.drop++; gov.scale = busy ? gov.scale : 0.8; gov.ceil = 1; gov.bad = 0; applyQuality(true); saveGov(); return; }
    gov.avg += (17.2 - gov.avg) * 0.5;
  } else { gov.bad = 0; gov.good = (gov.good || 0) + 0.3; if (gov.ceilT > 25) { gov.ceil = Math.min(1, gov.ceil + 0.05); gov.ceilT = 10; } if (gov.avg < 17.3 && gov.good > 1.5 && gov.scale < gov.ceil) gov.scale = Math.min(gov.ceil, gov.scale + 0.012); }
  if (gov.scale !== was) { post.setScale(gov.scale); if ((gov.saveT = (gov.saveT || 0) + 1) % 20 === 0) saveGov(); }
}

async function boot() {
  const gm = save.settings.gov; if (gm?.v === 9 && gm.q === save.settings.q) { gov.scale = clamp(gm.scale, 0.6, 1); gov.drop = clamp(gm.drop | 0, 0, 4); }
  applyQuality(); const bar = k => { $('l-bar').style.transform = `scaleX(${k * 0.85})`; };
  await goHome(null, bar); tick(1 / 60, false);
  try { await Promise.race([renderer.compileAsync(scene, camera), new Promise(r => setTimeout(r, 5000))]); } catch {} // compile shaders off the main thread where supported
  setTimeout(() => { try { if (!cockpit.built) { cockpit.build(); cockpit.paint(all[0].mat); } renderer.initTexture(cockpit.ftex); renderer.compileAsync(cockpit.group, camera, scene); } catch {} }, 2500); // have the cockpit ready before anyone climbs in
  try { firstTune(); } catch {} bar(1.176); tick(1 / 60); $('loading').classList.add('gone'); setTimeout(() => $('loading').remove(), 500); last = performance.now(); requestAnimationFrame(loop); voice.load(); tiltSetup(); { const l = [MONACO, ...CLASSICS.map(c => c.id), ...Object.values(CUPS).flatMap(c => c.rounds.map(r => r.seed))], next = () => { const s = l.shift(); if (!s) return; if (!inRace()) generateLayout(s); setTimeout(next, inRace() ? 2000 : 60); if (inRace()) l.unshift(s); }; setTimeout(next, 1500); } /* maps are worked out ahead, one at a time, so menus open at once */
  window.apex = { cal, calStart, calTick, tiltCal, tiltCentre, tiltSetup, tiltArm, tiltNote, taps, heliPos: () => heli.pos, governor, thumb, reach, tilt, tiltOn, tiltSteer, G, all, get cars() { return cars; }, camera, cam, post, renderer, audio, voice, tick, startRace, goHome, openMenu, openSheet, weather, save, gov, applyQuality, sky, fx, camState, touch, get track() { return track; }, endlessCfg, dailyCfg, cupCfg, prepare, ENV, demo, wake, director, starLap, earnStar, showResults, quickCfg, cockpit, CUPS };
}
boot();
