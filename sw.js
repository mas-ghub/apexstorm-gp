// Keeps a complete copy of the game on the device, so it starts at once and plays with no connection.
// Each launch uses one whole copy. A newer version is fetched in the background and used from the next launch,
// so a push is all it takes. js/version.js only holds the number shown on screen: raise it with every push. Add any new file to FILES.
const FILES = [
  './', 'style.css', 'fonts.css', 'manifest.webmanifest',
  'js/app.js', 'js/main.js', 'js/kit.js', 'js/props.js', 'js/track.js', 'js/monaco.js', 'js/circuits.js', 'js/survey.js', 'js/venues.js', 'js/landmarks.js', 'js/cockpit.js', 'js/driver.js', 'js/lens.js', 'js/director.js', 'js/cars.js', 'js/fx.js', 'js/audio.js', 'js/voice.js', 'js/post.js', 'js/util.js', 'js/version.js', 'js/three.js',
  'fonts/anybody.woff2', 'fonts/instrument-sans.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'voices/lines.json', 'voices/x.json', ...['lead', 'place', 'colour', 'eng', 'steward', 'kestrel', 'okafor', 'marlowe', 'ishida', 'varga', 'lindqvist', 'moreau'].map(v => `voices/${v}.mp3`),
];
const PRE = 'apexstorm-', META = PRE + 'meta'; // other sites can share this address, so only touch caches with this prefix
const read = async k => { const r = await (await caches.open(META)).match('./?' + k); return r ? r.text() : null; };
const write = async (k, v) => { const m = await caches.open(META); return v ? m.put('./?' + k, new Response(v)) : m.delete('./?' + k); };

const get = async (f, cache, tag = '') => { const r = await fetch(tag ? f + '?' + tag : f, { cache }); if (!r.ok) throw new Error(f + ' ' + r.status); return [f, r, await r.clone().arrayBuffer()]; };
async function download() { // every file or nothing, straight from the source: a fresh address each time, so no cache on the way can mix an old file with new ones
  const tag = 'v' + Date.now(), a = await get('js/version.js', 'no-store', tag + 'a'), files = await Promise.all(FILES.map(f => get(f, 'no-store', tag))), b = await get('js/version.js', 'no-store', tag + 'b');
  if (!same(a[2], b[2])) throw new Error('a new version arrived half way through'); return files; // the next launch tries again
}
async function store(files) {
  const name = PRE + Date.now(), c = await caches.open(name);
  await Promise.all(files.map(([f, r]) => c.put(f, r))); await write('next', name);
}
const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };

let busy = null;
async function refresh() {
  const name = await read('next') || await read('current'); if (!name) return store(await download());
  const old = await caches.open(name); // a cheap look first: unchanged files are not sent again
  for (const [f, , body] of await Promise.all(FILES.map(f => get(f, 'no-cache')))) { const was = await old.match(f); if (!was || !same(body, await was.arrayBuffer())) return store(await download()); }
}
async function promote() { // at a launch: switch to the newest complete copy and drop older ones
  let next = await read('next'); if (next) { if (await (await caches.open(next)).match('./')) await write('current', next); else next = null; await write('next', null); }
  const cur = next || await read('current');
  if (cur) for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== META && k < cur) await caches.delete(k);
  return cur;
}

let live = null; // name of the copy this launch is using
self.addEventListener('install', e => e.waitUntil((async () => store(await download()))()));
self.addEventListener('message', e => { if (e.data === 'refresh') e.waitUntil(busy ||= refresh().catch(() => {}).finally(() => { busy = null; })); });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin) return;
  const page = q.mode === 'navigate';
  e.respondWith((async () => {
    try {
      if (page) live = await promote(); else live ||= await read('current');
      if (live) { const hit = await (await caches.open(live)).match(page ? './' : q, { ignoreSearch: true }); if (hit) return hit; }
    } catch {}
    return fetch(q);
  })());
});
