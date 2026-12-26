// Engines, crowd, weather and music are synthesised here. Speech lives in voice.js.
import { clamp } from './util.js';

export class Audio {
  constructor() { this.ctx = null; this.muted = false; this.musicOn = true; }

  // sound must never be the reason a button does nothing
  unlock() { try { this.start(); } catch (e) { console.warn('audio', e); } }
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      this.out = ctx.createGain(); this.out.gain.value = this.master.gain.value; this.master.gain.value = 1;
      this.out.connect(comp).connect(ctx.destination);
      this.world = this.master; this.world.connect(this.out);
      const rl = ctx.sampleRate * 1.3 | 0, ir = ctx.createBuffer(2, rl, ctx.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < rl; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / rl, 2.6) * (i < 400 ? 0 : 1); } // tunnel echo
      const cv = ctx.createConvolver(); cv.buffer = ir; this.echo = ctx.createGain(); this.echo.gain.value = 0; this.world.connect(this.echo).connect(cv).connect(this.out);
      this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = 1.5; this.voiceBus.connect(this.out);
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} // iPad: play even with the silent switch on
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.engines = [0, 1, 2, 3].map(() => this.engine());
      this.screech = this.loop('bandpass', 1700, 5);
      this.wind = this.loop('lowpass', 500, 0.5);
      this.rain = this.loop('highpass', 2600, 0.3);
      this.crowd = this.loop('bandpass', 750, 0.8);
      this.heli = this.loop('lowpass', 210, 1); this.grass = this.loop('lowpass', 190, 1.4);
      { const c = ctx, o = c.createOscillator(), f = c.createBiquadFilter(), amp = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 40; f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 2.5; amp.gain.value = 0; o.connect(f).connect(amp).connect(this.master); o.start(); this.kerb = { o, amp }; }
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.type = 'sawtooth'; lfo.frequency.value = 13; depth.gain.value = 0; lfo.connect(depth).connect(this.heli.amp.gain); lfo.start();
      this.heliDepth = depth;
      this.music = ctx.createGain(); this.music.gain.value = 0; this.music.connect(this.master);
      this.step = 0; this.nextNote = ctx.currentTime;
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  engine() {
    const c = this.ctx;
    const amp = c.createGain(); amp.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 3;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3.2); }
    shaper.curve = curve;
    const oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.32], ['sawtooth', 1.505, 0.22], ['triangle', 2.01, 0.28]].map(([type, mul, g]) => {
      const o = c.createOscillator(), gg = c.createGain(); o.type = type; gg.gain.value = g; o.frequency.value = 80 * mul; o.connect(gg).connect(shaper); o.start();
      return { o, mul };
    });
    shaper.connect(lp).connect(amp).connect(pan).connect(this.master);
    return { amp, lp, pan, oscs };
  }

  loop(type, freq, q) {
    const c = this.ctx, src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const amp = c.createGain(); amp.gain.value = 0;
    src.connect(f).connect(amp).connect(this.master); src.start(0, Math.random());
    return { f, amp };
  }

  set(param, v, tc = 0.05) { param.setTargetAtTime(v, this.ctx.currentTime, tc); }

  // list: [{rpm, vol, pan, boost}]
  frame(list, s) {
    if (!this.ctx) return;
    this.engines.forEach((e, i) => {
      const c = list[i];
      if (!c) { this.set(e.amp.gain, 0, 0.08); return; }
      const f = (46 + Math.pow(c.rpm, 1.25) * 235 + (c.boost ? 26 : 0)) * (c.dop || 1);
      e.oscs.forEach(o => this.set(o.o.frequency, f * o.mul * (1 + i * 0.013), 0.035));
      this.set(e.lp.frequency, 500 + c.rpm * 2300 + (c.boost ? 1300 : 0));
      this.set(e.amp.gain, c.vol);
      if (e.pan.pan) this.set(e.pan.pan, clamp(c.pan, -1, 1));
    });
    this.set(this.echo.gain, (s.tunnel || 0) * 0.55, 0.12);
    this.set(this.screech.amp.gain, s.screech);
    this.set(this.screech.f.frequency, 1400 + s.screech * 1500);
    this.set(this.wind.amp.gain, s.wind * (1 + 0.16 * Math.sin(this.ctx.currentTime * 7.3) * Math.sin(this.ctx.currentTime * 3.1))); this.set(this.wind.f.frequency, 320 + 1500 * Math.pow(clamp(s.pace || 0, 0, 1.3), 2) - (s.tow || 0) * 420, 0.1); this.set(this.kerb.amp.gain, (s.kerb || 0) * 0.2, 0.025); this.set(this.kerb.o.frequency, 24 + (s.pace || 0) * 62, 0.03); this.set(this.grass.amp.gain, (s.grass || 0) * (0.42 + 0.3 * Math.sin(this.ctx.currentTime * 41)), 0.03);
    this.set(this.rain.amp.gain, s.rain * 0.14, 0.3);
    this.set(this.crowd.amp.gain, s.crowd * (0.85 + Math.sin(this.ctx.currentTime * 2.3) * 0.15), 0.25);
    this.set(this.heli.amp.gain, s.heli, 0.2);
    this.set(this.heliDepth.gain, s.heli * 0.95, 0.2);
    this.sequence(s.music);
  }
  silence() {
    if (!this.ctx) return;
    for (const e of this.engines) this.set(e.amp.gain, 0);
    for (const k of ['screech', 'wind', 'rain', 'crowd', 'heli', 'grass', 'kerb']) this.set(this[k].amp.gain, 0);
    this.set(this.heliDepth.gain, 0);
  }

  // original synth loop for menus and attract mode
  sequence(level) {
    const c = this.ctx;
    this.set(this.music.gain, this.musicOn ? level : 0, 0.4);
    if (!this.musicOn || level <= 0) { this.nextNote = c.currentTime; return; }
    const spb = 60 / 132 / 4;
    while (this.nextNote < c.currentTime + 0.15) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 4;
      const root = [45, 41, 48, 43][bar], t = this.nextNote;
      const hz = n => 440 * Math.pow(2, (n - 69) / 12);
      if (s % 4 === 0) this.tone(150, 40, t, 0.18, 'sine', 0.9, this.music);
      if (s % 4 === 2) this.burst(t, 0.05, 7000, 0.18, 'highpass', this.music);
      if (s === 4 || s === 12) this.burst(t, 0.14, 1800, 0.35, 'bandpass', this.music);
      if (s % 2 === 0) this.tone(hz(root - 12 + (s % 8 === 6 ? 12 : 0)), 0, t, spb * 1.7, 'sawtooth', 0.22, this.music);
      const arp = [0, 7, 12, 15, 19, 15, 12, 7][(s + bar * 2) % 8];
      this.tone(hz(root + 12 + (bar === 0 ? arp : arp === 15 ? 16 : arp)), 0, t, spb * 0.9, 'square', 0.07, this.music);
      this.step++; this.nextNote += spb;
    }
  }

  // a car going by at close quarters: a rush of air that crosses from one ear to the other, falling as it goes
  whoosh(pan, k = 1) {
    const c = this.ctx; if (!c) return; try { const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.(); s.buffer = this.noiseBuf; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(1500, t); f.frequency.exponentialRampToValueAtTime(330, t + 0.42);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * k, t + 0.09); g.gain.exponentialRampToValueAtTime(0.001, t + 0.46); s.connect(f).connect(g); if (p) { p.pan.setValueAtTime(clamp(pan, -1, 1), t); g.connect(p).connect(this.master); } else g.connect(this.master); s.start(t, Math.random()); s.stop(t + 0.5); } catch {}
  }
  tone(f0, f1, t, dur, type = 'sine', vol = 0.3, out) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out || this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  burst(t, dur, freq, vol, type = 'lowpass', out, f1) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.setValueAtTime(freq, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(out || this.master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  sfx(name, k = 1) { try { this.play(name, k); } catch (e) { console.warn('audio', e); } }
  play(name, k) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (name === 'crash') { this.burst(t, 0.28, 2200, 0.55 * k, 'lowpass', null, 200); this.tone(130, 45, t, 0.2, 'square', 0.25 * k); this.burst(t + 0.02, 0.12, 4500, 0.2 * k, 'bandpass'); }
    if (name === 'boom') { this.burst(t, 1.9, 3000, 1.1 * k, 'lowpass', null, 60); this.tone(90, 25, t, 1.2, 'sine', 1 * k); for (let i = 0; i < 8; i++) this.burst(t + 0.15 + Math.random() * 0.8, 0.07, 3500, 0.25 * k, 'bandpass'); }
    if (name === 'beep') this.tone(520, 0, t, 0.22, 'square', 0.22);
    if (name === 'go') { this.tone(1040, 0, t, 0.7, 'square', 0.25); this.tone(1560, 0, t, 0.7, 'sine', 0.2); }
    if (name === 'pickup') [660, 880, 1320].forEach((f, i) => this.tone(f, 0, t + i * 0.06, 0.18, 'triangle', 0.3));
    if (name === 'boost') this.burst(t, 0.6, 400, 0.3, 'bandpass', null, 4000);
    if (name === 'shift') { this.burst(t, 0.06, 1500, 0.2 * k, 'bandpass'); this.tone(210, 70, t, 0.07, 'square', 0.12 * k); }
    if (name === 'jets') { this.burst(t, 4.5, 260, 0.8, 'lowpass', null, 1500); this.burst(t + 1.2, 3, 3000, 0.18, 'bandpass', null, 500); }
    if (name === 'firework') { this.tone(500, 1700, t, 0.5, 'sine', 0.05); this.burst(t + 0.5, 0.9, 1600, 0.4, 'lowpass', null, 120); }
    if (name === 'roar') { this.burst(t, 2.6, 700, 0.5, 'bandpass', this.voiceBus, 1050); this.burst(t + 0.15, 2.2, 1900, 0.16, 'bandpass', this.voiceBus, 1200); }
    if (name === 'land') { this.burst(t, 0.16, 420, 0.7 * k, 'lowpass'); this.tone(85, 40, t, 0.16, 'sine', 0.6 * k); }
    if (name === 'scrape') { this.burst(t, 0.16 + 0.1 * k, 5200, 0.13 * k, 'bandpass', null, 3000); this.burst(t, 0.12, 900, 0.1 * k, 'lowpass'); }
    if (name === 'cheer') this.burst(t, 2.4, 900, 0.35, 'bandpass', null, 700);
    if (name === 'style') this.tone(880, 1760, t, 0.12, 'triangle', 0.13);
    if (name === 'ui') this.tone(740, 1100, t, 0.08, 'triangle', 0.2);
    if (name === 'thunder') this.burst(t + 0.4, 3, 500, 0.9, 'lowpass', null, 50);
    if (name === 'fanfare') [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { this.tone(f, 0, t + i * 0.14, i === 5 ? 0.9 : 0.2, 'sawtooth', 0.14); this.tone(f * 1.005, 0, t + i * 0.14, i === 5 ? 0.9 : 0.2, 'square', 0.07); });
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.set(this.out.gain, m ? 0 : 0.8);
  }
  duck(on) { if (this.ctx) this.set(this.world.gain, on ? 0.5 : 1, on ? 0.06 : 0.3); }
  radioClick(t) { this.burst(t, 0.07, 2600, 0.16, 'bandpass', this.voiceBus); this.tone(1250, 0, t, 0.05, 'sine', 0.05, this.voiceBus); }
}
