// Plays the music and every sound effect. Browsers only allow sound after the first tap.
import { Band, LAPS, TRACKS, hertz, lapSeconds, note, record } from './music';

const KEY = 'number-factory.sound';
export type Effect = 'hole' | 'critical' | 'tap' | 'pick' | 'place' | 'turn' | 'swap' | 'remove' | 'no' | 'upgrade' | 'land' | 'knock' | 'hit' | 'treasure' | 'trick' | 'bank'
  | 'plantOn' | 'plantOff' | 'powerUp' | 'powerDown' | 'milestone' | 'era' | 'win';
const BUZZ: Partial<Record<Effect, number | number[]>> = { place: 12, turn: 8, swap: 12, remove: 15, knock: 20, treasure: [20, 40, 60], land: 25, powerDown: 80, milestone: [30, 40, 30], win: [60, 50, 60, 50, 200] };

class Sound {
  music = true;
  effects = true;
  private ctx?: AudioContext;
  private band?: Band;
  /** Recordings by era: this era's and the next one's. */
  private tapes = new Map<number, AudioBuffer[]>();
  private recording = false;
  private musicOut?: GainNode; private effectsOut?: GainNode;
  private era = 0; private lap = 0; private next = 0;

  constructor() {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); this.music = s.music !== false; this.effects = s.effects !== false; } catch { /* keep both on */ }
  }
  /** Call from a tap. */
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()), squash = c.createDynamicsCompressor();
    squash.threshold.value = -14; squash.ratio.value = 5;
    squash.connect(c.destination);
    this.musicOut = c.createGain(); this.musicOut.gain.value = this.music ? 0.75 : 0; this.musicOut.connect(squash);
    this.effectsOut = c.createGain(); this.effectsOut.gain.value = this.effects ? 1 : 0; this.effectsOut.connect(squash);
    this.band = new Band(c, this.effectsOut);
    this.start();
    // A timer, not the drawing loop, so slow frames never break the beat.
    setInterval(() => this.fill(), 200);
    document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else void c.resume(); });
  }
  private start() {
    const c = this.ctx!, out = c.createGain();
    out.gain.setValueAtTime(0.0001, c.currentTime); out.gain.linearRampToValueAtTime(1, c.currentTime + 0.4);
    out.connect(this.musicOut!);
    this.tail = out;
    this.lap = 0; this.next = c.currentTime + 0.1;
    this.fill();
  }
  private tail?: GainNode;
  /** Queue the next lap a little before it is due, and record whatever is still missing. */
  private fill() {
    const c = this.ctx, out = this.tail;
    if (!c || !out || c.state !== 'running' || !this.music) return;
    void this.tape();
    const tapes = this.tapes.get(this.era);
    if (!tapes?.[0] || this.next > c.currentTime + 0.9) return;
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05;
    const s = c.createBufferSource();
    s.buffer = tapes[LAPS[this.lap++ % LAPS.length]] ?? tapes[0];
    s.connect(out); s.start(this.next);
    this.next += lapSeconds(this.era);
  }
  private async tape() {
    if (this.recording) return;
    this.recording = true;
    try {
      for (const era of [this.era, this.era + 1]) for (const lap of [0, 1, 2]) {
        if (era >= TRACKS.length || this.tapes.get(era)?.[lap]) continue;
        const made = await record(era, lap);
        const list = this.tapes.get(era) ?? [];
        list[lap] = made; this.tapes.set(era, list);
        for (const old of this.tapes.keys()) if (old < this.era || old > this.era + 1) this.tapes.delete(old);
        return; // one at a time, then look again at what is wanted most
      }
    } finally { this.recording = false; }
  }
  set(what: 'music' | 'effects', on: boolean) {
    this[what] = on;
    localStorage.setItem(KEY, JSON.stringify({ music: this.music, effects: this.effects }));
    this.wake();
    const out = what === 'music' ? this.musicOut! : this.effectsOut!;
    out.gain.setTargetAtTime(on ? (what === 'music' ? 0.75 : 1) : 0, this.ctx!.currentTime, 0.05);
  }
  /** Switch track. With `grand`, the old one fades under a rising whoosh first. */
  setEra(era: number, grand = false) {
    if (era === this.era) return;
    this.era = era;
    const c = this.ctx, old = this.tail;
    if (!c) return;
    if (old) {
    old.gain.cancelScheduledValues(c.currentTime); old.gain.setTargetAtTime(0, c.currentTime, 0.25);
    setTimeout(() => old.disconnect(), 4000);
    }
    this.tail = undefined;
    if (grand) this.play('era');
    setTimeout(() => { if (this.era === era) this.start(); }, grand ? 1500 : 100);
  }
  /** A note that always fits the music: 0 is home, and higher numbers climb. */
  chime(i: number, loud = 0.05, after = 0) {
    if (!this.ready()) return;
    const k = TRACKS[this.era], step = [1, 2, 3, 5, 6][i % 5] + 7 * Math.floor(i / 5);
    this.band!.tone({ t: this.ctx!.currentTime + after, f: hertz(note(k, step)), loud, type: 'triangle', fade: 0.25 });
  }
  /** One more pulse of a critical. Each climbs a little, up to a top it stays near. */
  strike(nth: number) {
    if (!this.ready()) return;
    const up = nth <= 14 ? nth : 11 + ((nth - 11) % 4);
    this.chime(up, 0.09);
    this.band!.tone({ t: this.ctx!.currentTime, f: 200, to: 90, loud: 0.13, fade: 0.06 });
  }
  private ready() { return this.effects && this.band && this.ctx?.state === 'running'; }

  play(e: Effect) {
    if (!this.effects) return;
    const buzz = BUZZ[e];
    if (buzz && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(buzz);
    if (!this.ready()) return;
    const b = this.band!, t = this.ctx!.currentTime, k = TRACKS[this.era];
    const run = (steps: number[], gap: number, loud: number, long = 0.05, kind: 'box' | 'brass' | 'bell' = 'box', at = 0) =>
      steps.forEach((s, i) => b.lead(kind, t + at + i * gap, note(k, s), i === steps.length - 1 ? long * 4 : long, loud));
    switch (e) {
      case 'tap': b.tone({ t, f: 620, to: 820, loud: 0.07, fade: 0.05, wet: false }); break;
      case 'pick': b.tone({ t, f: 330, to: 620, loud: 0.12, fade: 0.1 }); break;
      case 'place': b.tone({ t, f: 240, to: 80, loud: 0.38, fade: 0.14 }); b.noise({ t, loud: 0.12, fade: 0.05, kind: 'lowpass', f: 1200 }); b.tone({ t: t + 0.05, f: hertz(note(k, 5)), loud: 0.1, fade: 0.2 }); break;
      case 'turn': b.tone({ t, f: 420, to: 700, loud: 0.13, type: 'triangle', fade: 0.09 }); b.noise({ t: t + 0.07, loud: 0.08, fade: 0.03, kind: 'highpass', f: 3000 }); break;
      case 'swap': b.tone({ t, f: 300, to: 600, loud: 0.13, fade: 0.12 }); b.tone({ t: t + 0.08, f: 600, to: 300, loud: 0.13, fade: 0.12 }); break;
      case 'remove': b.tone({ t, f: 520, to: 130, loud: 0.17, fade: 0.2 }); b.noise({ t, loud: 0.12, fade: 0.2, kind: 'bandpass', f: 1800, to: 400 }); break;
      case 'no': b.tone({ t, f: 190, long: 0.05, loud: 0.09, type: 'square', fade: 0.05, dull: 900 }); b.tone({ t: t + 0.11, f: 150, long: 0.07, loud: 0.09, type: 'square', fade: 0.07, dull: 900 }); break;
      case 'upgrade': run([1, 3, 5, 8, 10], 0.055, 0.19); b.noise({ t, loud: 0.04, fade: 0.5, kind: 'highpass', f: 3000, to: 9000, wet: true }); break;
      case 'land': b.drum(t, 0.4); run([1, 5, 8], 0.09, 0.17, 0.08, 'box', 0.06); break;
      case 'knock': b.tone({ t, f: 170, to: 95, loud: 0.35, fade: 0.1 }); b.tone({ t: t + 0.09, f: 200, to: 110, loud: 0.3, fade: 0.1 }); break;
      case 'hit': b.tone({ t, f: 210, to: 120, loud: 0.12, fade: 0.08 }); b.tone({ t: t + 0.03, f: 900, loud: 0.03, type: 'triangle', fade: 0.06 }); break;
      case 'treasure': run([1, 3, 5, 8, 10, 12, 15], 0.07, 0.2, 0.08, 'bell'); b.crash(t + 0.42, 0.07); break;
      case 'trick': run([8, 12], 0.06, 0.11); break;
      case 'critical': run([5, 8, 12, 15], 0.045, 0.14, 0.05, 'bell'); b.crash(t + 0.12, 0.05); break;
      case 'bank': b.tone({ t, f: hertz(note(k, 8)), loud: 0.08, fade: 0.22 }); b.tone({ t: t + 0.05, f: hertz(note(k, 12)), loud: 0.07, fade: 0.3 }); break;
      case 'plantOn': b.tone({ t, f: 70, to: 420, long: 0.35, loud: 0.13, type: 'sawtooth', fade: 0.25, dull: 1400 }); run([5, 8, 12], 0.09, 0.17, 0.06, 'box', 0.25); break;
      case 'plantOff': b.tone({ t, f: 300, to: 70, long: 0.25, loud: 0.09, type: 'sawtooth', fade: 0.2, dull: 900 }); break;
      case 'powerDown': b.tone({ t, f: 330, to: 38, long: 0.8, loud: 0.17, type: 'sawtooth', fade: 0.4, dull: 900 }); break;
      case 'hole': b.tone({ t, f: 520, to: 28, long: 1.3, loud: 0.2, type: 'sawtooth', fade: 0.6, dull: 1100 }); b.noise({ t, rise: 0.9, loud: 0.1, fade: 0.6, kind: 'bandpass', f: 4000, to: 120, wet: true }); b.drum(t + 0.95, 0.5); break;
      case 'powerUp': b.tone({ t, f: 55, to: 440, long: 0.5, loud: 0.13, type: 'sawtooth', fade: 0.25, dull: 1500 }); run([1, 5, 8], 0.08, 0.17, 0.06, 'box', 0.4); break;
      case 'milestone': run([1, 3, 5, 8], 0.11, 0.26, 0.1, 'brass'); b.crash(t + 0.33, 0.08); break;
      case 'era': b.noise({ t, rise: 1.4, loud: 0.13, fade: 0.25, kind: 'bandpass', f: 300, to: 7000, wet: true }); b.tone({ t, f: 80, to: 640, long: 1.4, rise: 1, loud: 0.09, type: 'sawtooth', fade: 0.2, dull: 1500 }); b.drum(t + 1.5, 0.5); b.crash(t + 1.5, 0.13); break;
      case 'win': run([1, 1, 1, 5, 3, 5, 8], 0.17, 0.3, 0.16, 'brass'); run([8, 10, 12, 15, 17, 19, 22], 0.08, 0.13, 0.1, 'bell', 1.1); for (const i of [0, 0.17, 0.34, 0.51, 1.02]) b.drum(t + i, 0.4); b.crash(t + 1.02, 0.14); break;
    }
  }
}
export const sound = new Sound();
