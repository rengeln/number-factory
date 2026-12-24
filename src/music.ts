// Nine tunes, one for each era, played by instruments made from scratch. Each era adds more players.

type Lead = 'box' | 'wood' | 'chip' | 'flute' | 'bell' | 'saw' | 'brass';
export interface Track {
  bpm: number;
  /** Note number of the home note (60 is middle C), and the steps of the scale above it. */
  root: number; scale: number[];
  /** One chord for each of the 8 bars, as a scale step. */
  chords: number[];
  /** 8 bars of 8 notes: a scale step, ' for higher, - to hold, . for silence. */
  tune: string;
  lead: Lead;
}
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10];
const THEME = "5 - 3 - 5 - 1' - | 7 - 5 - 2' - 7 - | 1' - 6 - 3 - 6 - | 4 - 6 - 1' - - - | 5 - 3 - 5 - 1' - | 2' - 7 - 5 - 7 - | 1' - 6 - 4 5 6 - | 5 - 3 - 1 - - -";
export const TRACKS: Track[] = [
  { bpm: 92, root: 60, scale: MAJOR, chords: [1, 5, 6, 4, 1, 5, 4, 1], lead: 'box', tune: THEME },
  { bpm: 106, root: 67, scale: MAJOR, chords: [1, 4, 1, 5, 1, 4, 5, 1], lead: 'wood', tune: "3 . 3 5 . 3 1 . | 4 . 4 6 . 1' 6 . | 5 . 3 5 1' . 5 . | 2 . 5 7 . 5 2 . | 3 . 3 5 . 3 1 . | 6 . 1' 6 . 4 6 . | 5 6 7 . 2' . 7 . | 1' - - . 5 . 1 ." },
  { bpm: 118, root: 65, scale: MAJOR, chords: [1, 6, 4, 5, 1, 6, 4, 5], lead: 'chip', tune: "5 5 . 5 3 . 5 . | 6 . 1' . 6 - 3 . | 4 4 . 6 1' . 6 . | 7 - 5 - 2 - - . | 1' 7 1' . 5 . 3 . | 1' . 6 . 3' - 1' . | 6 1' 6 . 4 . 6 . | 5 . 7 . 2' - 5 ." },
  { bpm: 110, root: 62, scale: DORIAN, chords: [1, 7, 4, 1, 3, 7, 4, 5], lead: 'flute', tune: "1 - 3 4 5 - - 3 | 4 - 2 - 4 - 7 - | 4 - 6 5 4 - 1' - | 5 - - 3 1 - - . | 5 - 7 - 3' - 2' 7 | 2' - 7 - 4 - 7 - | 6 - 4 - 1' - 6 4 | 5 - 2 - 5 - - ." },
  { bpm: 98, root: 64, scale: MINOR, chords: [1, 6, 3, 7, 1, 6, 4, 5], lead: 'bell', tune: "5 - - 3 5 - 1' - | 1' - 6 - 3 - - - | 5 - 7 - 3' - - 2' | 2' - 7 - 4 - - - | 5 - 1' - 3' - - 1' | 1' - 6 - 3 - 6 - | 4 - 6 - 1' - 6 - | 7 - 5 - 2' - - -" },
  { bpm: 124, root: 57, scale: MINOR, chords: [6, 7, 1, 1, 6, 7, 3, 5], lead: 'saw', tune: "3 . 3 6 . 6 1' . | 2' . 7 4 . 7 2' . | 3' - - 1' 5 . 1' . | 5 - 3 - 5 - - . | 1' . 1' 3' . 1' 6 . | 2' . 2' 4' . 2' 7 . | 3' - 5' - 3' - 7 - | 2' - 7 - 5 - - ." },
  { bpm: 132, root: 60, scale: MINOR, chords: [1, 6, 3, 7, 1, 6, 4, 5], lead: 'brass', tune: "1 - - 1 5 - - - | 6 - - 5 3 - - - | 3 - - 5 7 - - - | 2' - - 7 4 - 7 - | 1' - - 5 3' - - - | 3' - - 1' 6 - 1' - | 4' - 1' - 6 - 1' - | 2' - - 7 5 - 7 2'" },
  { bpm: 140, root: 57, scale: MINOR, chords: [1, 3, 7, 4, 6, 3, 7, 5], lead: 'brass', tune: "5 - 1' - 3' - - 1' | 7 - 3' - 5' - - 3' | 4' - 2' - 7 - 2' - | 1' - 4' - 6 - 1' - | 6 - 1' - 3' - - 1' | 5 - 7 - 3' - 5' - | 4' - - 2' 7 - 2' - | 2' - 5' - 7 - 2' -" },
  { bpm: 138, root: 62, scale: MAJOR, chords: [1, 5, 6, 4, 1, 5, 4, 1], lead: 'brass', tune: THEME }, // the first tune comes home
];

/** Scale step to note number; steps past 7 climb into the next octave. */
export const note = (t: Track, step: number) => { const i = step - 1; return t.root + t.scale[((i % 7) + 7) % 7] + 12 * Math.floor(i / 7); };
export const hertz = (n: number) => 440 * 2 ** ((n - 69) / 12);
/** The tune as notes: when each starts and how long it lasts, in eighth notes. */
export function readTune(tune: string): { at: number; long: number; step: number }[] {
  const out: { at: number; long: number; step: number }[] = [];
  tune.split('|').flatMap(b => b.trim().split(/\s+/)).forEach((s, at) => {
    if (s === '-') { const last = out.at(-1); if (last && last.at + last.long === at) last.long++; }
    else if (s !== '.') out.push({ at, long: 1, step: Number(s[0]) + (s.endsWith("'") ? 7 : 0) });
  });
  return out;
}

/** Plays notes into `out`, with a send to a shared echoey room. */
export class Band {
  private hiss: AudioBuffer;
  private room: ConvolverNode;
  constructor(private ctx: BaseAudioContext, private out: AudioNode) {
    const rate = ctx.sampleRate;
    this.hiss = ctx.createBuffer(1, rate, rate);
    const h = this.hiss.getChannelData(0);
    for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1;
    this.room = ctx.createConvolver();
    const echo = ctx.createBuffer(2, rate * 1.8, rate);
    for (let c = 0; c < 2; c++) { const d = echo.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
    this.room.buffer = echo;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    this.room.connect(wet).connect(out);
  }
  /** A gain that swells to `loud` over `rise`, holds, and is gone by the end of `fade`. */
  private shape(t: number, long: number, loud: number, rise: number, fade: number, wet: boolean) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(loud, t + rise);
    g.gain.setValueAtTime(loud, t + Math.max(rise, long));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(rise, long) + fade);
    g.connect(this.out); if (wet) g.connect(this.room);
    return g;
  }
  tone(o: { t: number; f: number; to?: number; long?: number; loud: number; type?: OscillatorType; rise?: number; fade?: number; wet?: boolean; dull?: number; shimmer?: number; wobble?: number }) {
    const { t, f, long = 0, rise = 0.004, fade = 0.2 } = o, end = t + Math.max(rise, long) + fade + 0.02;
    let into: AudioNode = this.shape(t, long, o.loud, rise, fade, o.wet ?? true);
    if (o.dull) { const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.dull * 2, t); lp.frequency.exponentialRampToValueAtTime(o.dull, t + 0.15); lp.connect(into); into = lp; }
    for (const cents of o.shimmer ? [-o.shimmer, o.shimmer] : [0]) {
      const v = this.ctx.createOscillator();
      v.type = o.type ?? 'sine'; v.detune.value = cents;
      v.frequency.setValueAtTime(f, t);
      if (o.to) v.frequency.exponentialRampToValueAtTime(o.to, t + Math.max(long, fade * 0.7));
      if (o.wobble) { const l = this.ctx.createOscillator(), d = this.ctx.createGain(); l.frequency.value = 5.2; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(o.wobble, t + 0.3); l.connect(d).connect(v.detune); l.start(t); l.stop(end); }
      v.connect(into); v.start(t); v.stop(end);
    }
  }
  noise(o: { t: number; long?: number; loud: number; fade: number; kind: BiquadFilterType; f: number; to?: number; rise?: number; wet?: boolean }) {
    const s = this.ctx.createBufferSource(), b = this.ctx.createBiquadFilter(), long = o.long ?? 0, rise = o.rise ?? 0.002;
    s.buffer = this.hiss; s.loop = true;
    b.type = o.kind; b.frequency.setValueAtTime(o.f, o.t); if (o.to) b.frequency.exponentialRampToValueAtTime(o.to, o.t + Math.max(rise, long) + o.fade);
    s.connect(b).connect(this.shape(o.t, long, o.loud, rise, o.fade, o.wet ?? false));
    s.start(o.t, Math.random() * 0.5); s.stop(o.t + Math.max(rise, long) + o.fade + 0.02);
  }
  kick(t: number, loud: number) { this.tone({ t, f: 130, to: 42, loud, fade: 0.28, wet: false }); }
  snare(t: number, loud: number) { this.noise({ t, loud, fade: 0.16, kind: 'highpass', f: 1500, wet: true }); this.tone({ t, f: 210, to: 140, loud: loud * 0.5, fade: 0.1, wet: false }); }
  hat(t: number, loud: number) { this.noise({ t, loud, fade: 0.045, kind: 'highpass', f: 7500 }); }
  drum(t: number, loud: number) { this.tone({ t, f: 105, to: 52, loud, fade: 0.55 }); this.noise({ t, loud: loud * 0.35, fade: 0.09, kind: 'lowpass', f: 700, wet: true }); }
  crash(t: number, loud: number) { this.noise({ t, loud, fade: 1.7, kind: 'highpass', f: 4200, wet: true }); }

  lead(kind: Lead, t: number, n: number, long: number, loud: number) {
    const f = hertz(n), l = long * 0.85;
    if (kind === 'box') { this.tone({ t, f, loud: loud * 0.9, fade: 0.9 }); this.tone({ t, f: f * 4, loud: loud * 0.16, fade: 0.25 }); }
    else if (kind === 'wood') { this.tone({ t, f, loud: loud * 1.1, fade: 0.32 }); this.tone({ t, f: f * 4, loud: loud * 0.3, fade: 0.06 }); }
    else if (kind === 'chip') this.tone({ t, f, long: l, loud: loud * 0.42, type: 'square', fade: 0.1, dull: 2600 });
    else if (kind === 'flute') { this.tone({ t, f, long: l, loud: loud * 0.85, type: 'triangle', rise: 0.05, fade: 0.2, wobble: 14 }); this.noise({ t, long: l, loud: loud * 0.05, fade: 0.1, kind: 'bandpass', f: f * 2, wet: true }); }
    else if (kind === 'bell') { this.tone({ t, f, loud: loud * 0.8, fade: 1.6 }); this.tone({ t, f: f * 2.76, loud: loud * 0.2, fade: 0.7 }); }
    else if (kind === 'saw') this.tone({ t, f, long: l, loud: loud * 0.34, type: 'sawtooth', rise: 0.01, fade: 0.16, dull: 2400, shimmer: 9, wobble: 9 });
    else { this.tone({ t, f, long: l, loud: loud * 0.36, type: 'sawtooth', rise: 0.035, fade: 0.2, dull: 1900, shimmer: 7, wobble: 7 }); this.tone({ t, f: f / 2, long: l, loud: loud * 0.2, type: 'sawtooth', rise: 0.04, fade: 0.2, dull: 1100 }); }
  }

  /** One bar of an era's track. Bars count up for ever; the tune rests now and then so it doesn't wear out. */
  bar(era: number, bar: number, t: number): number {
    const k = TRACKS[era], beat = 60 / k.bpm, half = beat / 2, b = bar % 8, lap = Math.floor(bar / 8) % 4, chord = k.chords[b];
    const tones = [chord, chord + 2, chord + 4], low = (s: number) => hertz(note(k, s) - 12);
    // The tune: alone, then with company, then a rest, then everybody.
    if (lap !== 2) for (const m of readTune(k.tune)) if (Math.floor(m.at / 8) === b) {
      const when = t + (m.at % 8) * half;
      this.lead(k.lead, when, note(k, m.step), m.long * half, 0.2);
      if (era >= 4 && lap % 2) this.lead(k.lead, when, note(k, m.step - 2), m.long * half, 0.1);
      if (era === 8) this.lead('bell', when, note(k, m.step) + 12, m.long * half, 0.07);
    }
    // Rippling chords, faster in later eras.
    const quick = era >= 5, steps = quick ? 16 : 8;
    for (let i = 0; i < steps; i++) {
      const up = [0, 1, 2, 3, 2, 1, 2, 1][i % 8], n = note(k, up === 3 ? chord + 7 : tones[up]) - (chord > 4 ? 12 : 0);
      if (era < 5) this.tone({ t: t + i * half, f: hertz(n), loud: lap === 2 ? 0.085 : 0.05, type: 'triangle', fade: 0.3 });
      else this.tone({ t: t + (i * half) / 2, f: hertz(n), loud: 0.028, type: 'square', fade: 0.1, dull: 1700 });
    }
    if (era >= 1) for (const s of tones) this.tone({ t, f: low(s), long: beat * 3.6, loud: 0.014 + 0.0015 * era, type: 'sawtooth', rise: 0.35, fade: 0.6, dull: 700 + era * 130, shimmer: 8 });
    if (era >= 1) for (let i = 0; i < 8; i++) {
      const play = era < 2 ? i % 4 === 0 : era < 5 ? i % 4 === 0 || i === 3 || i === 6 : true;
      if (play) this.tone({ t: t + i * half, f: low(chord) / (chord > 4 ? 4 : 2), long: half * 0.6, loud: 0.13, type: era < 5 ? 'triangle' : 'sawtooth', fade: 0.12, dull: era < 5 ? undefined : 420, wet: false });
    }
    if (era >= 1) for (let i = 0; i < steps; i++) this.hat(t + (i * beat * 4) / steps, (i % 2 ? 0.035 : 0.02) + (era > 4 ? 0.008 : 0));
    if (era >= 2) for (let i = 0; i < 4; i++) if (era >= 5 || i % 2 === 0) this.kick(t + i * beat, 0.24);
    if (era >= 3) for (const i of [1, 3]) this.snare(t + i * beat, 0.075);
    if (era >= 6) {
      for (const i of [0, 3, 6, 10, 12, 14]) this.drum(t + (i * half) / 2, i % 6 ? 0.11 : 0.19);
      for (const i of [0, 3]) for (const s of tones) this.tone({ t: t + i * half, f: low(s), long: half * (i ? 3 : 2), loud: 0.028, type: 'sawtooth', rise: 0.03, fade: 0.2, dull: 1300, shimmer: 6 });
    }
    if (era >= 7) for (const s of tones) this.tone({ t, f: low(s) * 2, long: beat * 3.5, loud: 0.03, type: 'triangle', rise: 0.5, fade: 0.7, shimmer: 14, wobble: 12 }); // a choir, more or less
    if (era >= 5 && b === 0) this.crash(t, 0.07);
    if (era >= 3 && b === 7) for (let i = 0; i < 4; i++) this.snare(t + beat * 3 + (i * beat) / 4, 0.03 + i * 0.015); // a roll into the next lap
    return beat * 4;
  }
}

/** How long one lap of a track lasts, in seconds. */
export const lapSeconds = (era: number) => (8 * 4 * 60) / TRACKS[era].bpm;
/** The tune alone, then with company, then resting, then with company again. */
export const LAPS = [0, 1, 2, 1];
/** Records one lap. Playing a recording is far lighter work for a tablet than playing every instrument live. */
export function record(era: number, lap: number): Promise<AudioBuffer> {
  const rate = 32000, c = new OfflineAudioContext(2, Math.ceil((lapSeconds(era) + 2) * rate), rate), band = new Band(c, c.destination);
  for (let i = 0, t = 0; i < 8; i++) t += band.bar(era, lap * 8 + i, t);
  return c.startRendering();
}
