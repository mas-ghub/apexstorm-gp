// One voice at a time, always. Lines are decoded before they are scheduled, so slow devices never overlap.
export const WHO = { lead: 'Commentary', place: 'Commentary', colour: 'Commentary', eng: 'Your engineer', steward: 'Race control' };
const FILES = [['lead'], ['place'], ['eng', 'colour'], ['kestrel', 'okafor', 'marlowe', 'ishida', 'varga', 'lindqvist', 'moreau', 'steward']];
export class Voice {
  constructor(audio) { this.a = audio; this.on = true; this.lines = null; this.buf = {}; this.cur = null; this.next1 = null; this.last = {}; this.cool = {}; this.freeAt = 0; this.token = 0; this.onLine = this.onEnd = null; }
  async load() { // most-needed speakers first, in the background
    try { this.lines = await (await fetch('voices/lines.json')).json(); for (const g of FILES) await Promise.all(g.map(async s => { this.buf[s] = await (await fetch(`voices/${s}.mp3`)).arrayBuffer(); })); }
    catch (e) { console.warn('Voices unavailable, showing captions only:', e.message); }
  }
  now() { return performance.now() / 1000; }
  has(s, c) { return !!this.lines?.[s]?.[c]; }
  // p 0: colour, only when it has been quiet. 1: news, may wait briefly. 2: big moment, cuts in.
  say(s, c, p = 0, cool = 12) { return this.talk([[s, c]], p, cool); }
  talk(script, p = 1, cool = 12) {
    const t = this.now(), lines = script.filter(l => l && this.has(l[0], l[1])); if (!lines.length) return false;
    const k = lines[0].join('.'); if (cool && t < (this.cool[k] || 0)) return false;
    if (this.cur) { if (p === 2 && this.cur.p < 2) this.stop(); else if (p >= 1 && !this.next1) { this.next1 = { lines, p, t }; this.cool[k] = t + cool; return true; } else return false; }
    else if (t < this.freeAt + (p === 0 ? 4 : p === 1 ? 1.6 : 0)) return false;
    this.cool[k] = t + cool; this.run({ lines, p }); return true;
  }
  choose(s, c) { const o = this.lines[s][c], k = s + c; let i = Math.floor(Math.random() * o.length); if (o.length > 1 && i === this.last[k]) i = (i + 1) % o.length; this.last[k] = i; return o[i]; }
  async decode(s, l) { const c = this.a.ctx; if (!c || !this.on || this.a.muted || c.state !== 'running' || !this.buf[s]) return null; try { return await c.decodeAudioData(this.buf[s].slice(l[1], l[1] + l[2])); } catch { return null; } }
  async run(item) {
    const me = ++this.token; this.cur = item; const alive = () => me === this.token;
    for (const [s, c] of item.lines) {
      const l = this.choose(s, c), b = await this.decode(s, l); if (!alive()) return;
      const radio = s !== 'lead' && s !== 'colour' && s !== 'place', dur = b ? b.duration : l[3]; this.speaker = s; this.onLine?.(s, l[0], dur);
      if (b) await new Promise(done => { const x = this.a.ctx, src = this.src = x.createBufferSource(); src.buffer = b; src.connect(this.a.voiceBus); this.a.duck(true); if (radio) this.a.radioClick(x.currentTime); src.onended = done; src.start(x.currentTime + (radio ? 0.08 : 0)); if (c === 'youwin' || c === 'takelead' || c === 'go' || c === 'champion') this.a.sfx('roar'); });
      else await new Promise(done => setTimeout(done, dur * 1000));
      if (!alive()) return; this.src = null; await new Promise(d => setTimeout(d, 110)); if (!alive()) return;
    }
    this.cur = this.src = this.speaker = null; this.freeAt = this.now(); this.a.duck(false); this.onEnd?.();
    const n = this.next1; this.next1 = null; if (n && this.now() - n.t < 3.5) this.run({ lines: n.lines, p: n.p });
  }
  stop() { this.token++; const s = this.src; this.cur = this.src = this.speaker = null; if (s) { s.onended = null; try { s.stop(); } catch {} } this.a.duck(false); this.onEnd?.(); }
  clear() { this.next1 = null; this.stop(); }
}
