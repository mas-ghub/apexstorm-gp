// One voice at a time, always. Lines are decoded before they are scheduled, so slow devices never overlap.
export const WHO = { lead: 'Commentary', place: 'Commentary', colour: 'Commentary', eng: 'Your engineer', steward: 'Race control' };
const FILES = [['lead'], ['place'], ['eng', 'colour'], ['kestrel', 'okafor', 'marlowe', 'ishida', 'varga', 'lindqvist', 'moreau', 'steward']];
export class Voice {
  constructor(audio) { this.a = audio; this.comm = true; this.radio = true; this.rude = false; this.lines = null; this.x = null; this.buf = {}; this.cur = null; this.next1 = null; this.last = {}; this.cool = {}; this.freeAt = 0; this.token = 0; this.onLine = this.onEnd = null; }
  async load() { // most-needed speakers first, in the background. A dropped connection is tried again
    const again = async (f, kind) => { for (let k = 0; ; k++) try { const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); return await r[kind](); } catch (e) { if (k > 3) throw e; await new Promise(d => setTimeout(d, 1500 * (k + 1))); } };
    try { this.lines = await again('voices/lines.json', 'json'); if (this.rude) this.loadRude(); for (const g of FILES) await Promise.all(g.map(async s => { this.buf[s] = await again(`voices/${s}.mp3`, 'arrayBuffer'); })); }
    catch (e) { console.warn('Voices unavailable, showing captions only:', e.message); }
  }
  async loadRude() { // strong language is a separate download that only happens once somebody asks for it. Kept for playing offline
    if (this.x || this.xBusy) return !!this.x; this.xBusy = true;
    try { const l = await (await fetch('voices/x.json')).json(), url = `voices/x.mp3?n=${l.size}`; let c = null, r = null; try { c = await caches.open('strong-language'); r = await c.match(url); } catch {} if (!r) { r = await fetch(url); if (!r.ok) throw new Error('x.mp3 ' + r.status); try { for (const k of await c.keys()) await c.delete(k); await c.put(url, r.clone()); } catch {} } this.buf.x = await r.arrayBuffer(); this.x = l.lines; } catch (e) { console.warn('Strong language unavailable:', e.message); }
    this.xBusy = false; return !!this.x;
  }
  allowed(s) { return s === 'lead' || s === 'colour' || s === 'place' ? this.comm : this.radio; }
  now() { return performance.now() / 1000; }
  has(s, c) { return !!(this.lines?.[s]?.[c] || (this.rude && this.x?.[s]?.[c])); }
  // p 0: colour, only when it has been quiet. 1: news, may wait briefly. 2: big moment, cuts in.
  say(s, c, p = 0, cool = 12) { return this.talk([[s, c]], p, cool); }
  talk(script, p = 1, cool = 12) {
    const t = this.now(), lines = script.filter(l => l && this.allowed(l[0]) && this.has(l[0], l[1])); if (!lines.length) return false;
    const k = lines[0].join('.'); if (cool && t < (this.cool[k] || 0)) return false;
    if (this.cur) { if (p === 2 && this.cur.p < 2) this.stop(); else if (p >= 1 && !this.next1) { this.next1 = { lines, p, t }; this.cool[k] = t + cool; return true; } else return false; }
    else if (t < this.freeAt + (p === 0 ? 1.4 : p === 1 ? 0.6 : 0)) return false;
    this.cool[k] = t + cool; this.run({ lines, p }); return true;
  }
  choose(s, c) { const X = this.rude && this.x?.[s]?.[c], N = this.lines?.[s]?.[c], x = X && (!N || Math.random() < 0.85), o = x ? X : N, k = s + c + (x ? 'x' : ''), was = this.last[k] ||= []; let i = Math.floor(Math.random() * o.length); while (was.includes(i) && was.length < o.length) i = (i + 1) % o.length; was.push(i); if (was.length >= o.length) this.last[k] = [i]; return [...o[i].slice(0, 4), x ? 'x' : s]; } // goes through all of them before repeating one
  async decode(l) { const c = this.a.ctx; if (!c || this.a.muted || !this.buf[l[4]]) return null; if (c.state !== 'running') { c.resume?.().catch?.(() => {}); return null; } try { return await Promise.race([c.decodeAudioData(this.buf[l[4]].slice(l[1], l[1] + l[2])), new Promise(r => setTimeout(r, 1500, null))]); } catch { return null; } }
  async run(item) {
    const me = ++this.token; this.cur = item; const alive = () => me === this.token;
    for (const [s, c] of item.lines) {
      const l = this.choose(s, c), b = await this.decode(l); if (!alive()) return;
      const radio = s !== 'lead' && s !== 'colour' && s !== 'place', dur = b ? b.duration : l[3]; this.speaker = s; this.onLine?.(s, l[0], dur);
      if (b) await new Promise(done => { const x = this.a.ctx, src = this.src = x.createBufferSource(); src.buffer = b; src.connect(this.a.voiceBus); this.a.duck(true); if (radio) this.a.radioClick(x.currentTime); src.onended = done; setTimeout(done, dur * 1000 + 900); /* a phone call or a locked screen can swallow the end of a line: never wait for ever */ src.playbackRate.value = 0.985 + Math.random() * 0.03; src.start(x.currentTime + (radio ? 0.08 : 0)); if (c === 'youwin' || c === 'takelead' || c === 'go' || c === 'champion') this.a.sfx('roar'); });
      else await new Promise(done => setTimeout(done, dur * 1000));
      if (!alive()) return; this.src = null; await new Promise(d => setTimeout(d, 60 + Math.random() * 190)); if (!alive()) return;
    }
    this.cur = this.src = this.speaker = null; this.freeAt = this.now(); this.a.duck(false); this.onEnd?.();
    const n = this.next1; this.next1 = null; if (n && this.now() - n.t < 3.5) this.run({ lines: n.lines, p: n.p });
  }
  stop() { this.token++; const s = this.src; this.cur = this.src = this.speaker = null; if (s) { s.onended = null; try { s.stop(); } catch {} } this.a.duck(false); this.onEnd?.(); }
  clear() { this.next1 = null; this.stop(); }
}
