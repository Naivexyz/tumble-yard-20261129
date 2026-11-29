// audio.js — tiny synthesized sound effects, no audio files.
// WebAudio oscillators only, so the game ships zero media assets.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.muted = false;
  }
  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
      } catch { this.ctx = null; }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = 0) {
    if (!this.enabled || this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(slideTo, 1), ctx.currentTime + dur);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + dur);
  }
  pop() { this.tone(320, 0.08, 'triangle', 0.1, 520); }
  thud(strength = 1) { this.tone(90, 0.12, 'sine', 0.1 * strength, 45); }
  clack() { this.tone(1200, 0.05, 'square', 0.05, 700); }
  boom() {
    this.tone(70, 0.5, 'sawtooth', 0.22, 28);
    this.tone(48, 0.7, 'sine', 0.25, 24);
  }
  star() {
    this.tone(880, 0.12, 'sine', 0.12);
    setTimeout(() => this.tone(1318, 0.18, 'sine', 0.12), 90);
  }
  win() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.22, 'triangle', 0.13), i * 120));
  }
  click() { this.tone(600, 0.05, 'triangle', 0.07, 800); }
}
