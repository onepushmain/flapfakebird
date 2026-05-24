/**
 * Synthesized sound effects via the Web Audio API — no audio files, so the
 * static build stays byte-light and deploys anywhere. Every sound is built
 * from oscillators and gain envelopes created on demand.
 *
 * Browsers block audio until a user gesture, so the AudioContext is created
 * lazily on the first play() call (which only ever happens from a tap / click /
 * keypress) and resumed if the browser left it suspended.
 */

const MUTE_STORAGE_KEY = 'flapfakebird:muted';

type Sound = 'flap' | 'score' | 'hit' | 'die';

export class Audio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean;

  constructor() {
    this.muted = readMutedPreference();
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Toggle mute, persist the choice, and return the new state. */
  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Private mode / disabled storage: keep the in-memory preference only.
    }
    return this.muted;
  }

  /** Play a named effect. No-op while muted or if Web Audio is unavailable. */
  play(sound: Sound): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    // Some browsers leave the context suspended until the first gesture.
    if (ctx.state === 'suspended') void ctx.resume();

    const t = ctx.currentTime;
    switch (sound) {
      case 'flap':
        // Short upward whoosh — the wing beat.
        this.blip(t, 'triangle', 540, 760, 0.09, 0.22);
        break;
      case 'score':
        // Bright two-note ding — a small reward.
        this.blip(t, 'square', 880, 880, 0.07, 0.16);
        this.blip(t + 0.08, 'square', 1320, 1320, 0.1, 0.16);
        break;
      case 'hit':
        // Hard, low thunk — the impact.
        this.blip(t, 'square', 220, 90, 0.16, 0.32);
        this.noiseBurst(t, 0.12, 0.18);
        break;
      case 'die':
        // Descending swoop — the fall after the hit.
        this.blip(t, 'sawtooth', 480, 110, 0.5, 0.22);
        break;
    }
  }

  /** One enveloped oscillator tone that optionally glides in pitch. */
  private blip(
    start: number,
    type: OscillatorType,
    fromHz: number,
    toHz: number,
    duration: number,
    peakGain: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fromHz, start);
    if (toHz !== fromHz) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, toHz), start + duration);
    }

    // Fast attack, exponential decay — a percussive, arcade-y envelope.
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /** A short filtered noise burst, layered into the hit for grit. */
  private noiseBurst(start: number, duration: number, peakGain: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;

    const frames = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter).connect(gain).connect(this.master);
    src.start(start);
    src.stop(start + duration);
  }

  /** Create (once) the AudioContext + master gain. Returns null if unsupported. */
  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;

    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5; // headroom so layered sounds don't clip
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }
}

function readMutedPreference(): boolean {
  try {
    return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}
