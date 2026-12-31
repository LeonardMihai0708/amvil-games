export class DustAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    this.ctx = new Ctx();
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
  }

  tone(freq, dur, type = "square", gain = 0.05, slide = 0) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume();
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), ctx.currentTime + dur);
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  shoot(kind) {
    if (kind === "awp") this.tone(90, 0.16, "sawtooth", 0.08, -40);
    else if (kind === "rifle") this.tone(180, 0.07, "square", 0.045, -80);
    else if (kind === "pistol") this.tone(240, 0.06, "square", 0.04, -90);
    else this.tone(420, 0.04, "triangle", 0.03);
  }

  hit() {
    this.tone(520, 0.04, "triangle", 0.03);
  }

  reload() {
    this.tone(160, 0.08, "triangle", 0.03);
    setTimeout(() => this.tone(220, 0.08, "triangle", 0.03), 90);
  }

  bomb() {
    this.tone(880, 0.08, "square", 0.04);
  }

  win() {
    this.tone(392, 0.12, "triangle", 0.05);
    setTimeout(() => this.tone(523, 0.16, "triangle", 0.05), 120);
  }

  lose() {
    this.tone(196, 0.22, "sawtooth", 0.04, -40);
  }

  buy() {
    this.tone(640, 0.06, "triangle", 0.03);
  }
}

export const audio = new DustAudio();
