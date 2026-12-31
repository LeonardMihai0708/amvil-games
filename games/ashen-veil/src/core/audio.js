class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.ambientNodes = [];
    this.cueLockUntil = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(mute) {
    this.muted = mute;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(mute ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  }

  stopAmbient() {
    const ctx = this.ctx;
    if (!ctx) {
      this.ambientNodes = [];
      return;
    }
    const now = ctx.currentTime;
    for (const node of this.ambientNodes) {
      try {
        if (node.gain) {
          node.gain.cancelScheduledValues(now);
          node.gain.setTargetAtTime(0.0001, now, 0.08);
        }
        if (typeof node.stop === 'function') node.stop(now + 0.2);
      } catch (_) {
        // Node may already be stopped.
      }
    }
    this.ambientNodes = [];
  }

  startAmbient() {
    this.playSceneCue('intro');
  }

  playSceneCue(kind) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    if (ctx.currentTime < this.cueLockUntil && kind !== 'victory' && kind !== 'defeat') return;

    this.stopAmbient();

    const beds = {
      intro: { freqs: [110, 164.8], duration: 2.4, vol: 0.07, noise: 0.03 },
      combat: { freqs: [98, 146.8], duration: 2.1, vol: 0.065, noise: 0.045 },
      story: { freqs: [146.8, 220], duration: 1.8, vol: 0.05, noise: 0.02 },
      camp: { freqs: [130.8, 196], duration: 2.2, vol: 0.05, noise: 0.025 },
      gate: { freqs: [123.5, 185], duration: 1.6, vol: 0.055, noise: 0.02 },
      victory: { freqs: [196, 246.9, 329.6], duration: 2.6, vol: 0.07, noise: 0.015 },
      defeat: { freqs: [82.4, 98], duration: 2.3, vol: 0.06, noise: 0.03 },
    };
    const cue = beds[kind] || beds.intro;
    const t = ctx.currentTime;
    this.cueLockUntil = t + Math.min(1.1, cue.duration * 0.45);

    const masterCue = ctx.createGain();
    masterCue.gain.setValueAtTime(0.0001, t);
    masterCue.gain.exponentialRampToValueAtTime(cue.vol, t + 0.28);
    masterCue.gain.exponentialRampToValueAtTime(0.0001, t + cue.duration);
    masterCue.connect(this.master);
    this.ambientNodes.push(masterCue);

    cue.freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.97, t + cue.duration);
      osc.connect(masterCue);
      osc.start(t);
      osc.stop(t + cue.duration + 0.05);
      this.ambientNodes.push(osc);
    });

    if (cue.noise > 0) {
      const sampleCount = Math.floor(ctx.sampleRate * cue.duration);
      const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = kind === 'combat' ? 280 : 420;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = cue.noise;
      src.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(masterCue);
      src.start(t);
      src.stop(t + cue.duration);
      this.ambientNodes.push(src);
    }
  }

  tone(freqStart, freqEnd, duration, type = 'sine', vol = 0.25, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noise(duration, filterFreq = 800, vol = 0.22, filterType = 'bandpass', delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + delay;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, t);

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  playSwordHit() {
    this.noise(0.11, 1700, 0.2, 'bandpass');
    this.tone(240, 80, 0.12, 'triangle', 0.22);
  }

  playHeavyBash() {
    this.noise(0.18, 500, 0.3, 'lowpass');
    this.tone(150, 42, 0.24, 'sawtooth', 0.32);
  }

  playDagger() {
    this.noise(0.08, 2800, 0.16, 'highpass');
    this.tone(540, 220, 0.08, 'sine', 0.14);
  }

  playBolt() {
    this.tone(520, 280, 0.14, 'triangle', 0.16);
  }

  playFireball() {
    this.noise(0.45, 360, 0.4, 'lowpass');
    this.tone(140, 38, 0.45, 'sawtooth', 0.28);
  }

  playFrost() {
    this.tone(980, 420, 0.26, 'sine', 0.18);
    this.tone(1480, 620, 0.22, 'triangle', 0.14, 0.04);
    this.noise(0.22, 3200, 0.15, 'highpass');
  }

  playHeal() {
    this.tone(440, 660, 0.28, 'sine', 0.16);
    this.tone(554, 880, 0.32, 'sine', 0.14, 0.07);
    this.tone(659, 987, 0.36, 'triangle', 0.12, 0.14);
  }

  playShadowStep() {
    this.noise(0.18, 1200, 0.2, 'bandpass');
    this.tone(360, 110, 0.18, 'sine', 0.18);
  }

  playCombo(type) {
    if (type === 'SHATTER') {
      this.tone(1200, 240, 0.35, 'triangle', 0.28);
      this.tone(1760, 520, 0.28, 'sine', 0.22, 0.03);
      this.noise(0.32, 2600, 0.34, 'highpass');
    } else if (type === 'INFERNO') {
      this.noise(0.55, 420, 0.45, 'lowpass');
      this.tone(180, 36, 0.5, 'sawtooth', 0.35);
      this.tone(360, 90, 0.4, 'square', 0.18, 0.04);
    } else {
      this.tone(660, 180, 0.25, 'sawtooth', 0.25);
      this.tone(990, 330, 0.25, 'triangle', 0.2, 0.05);
      this.noise(0.2, 2200, 0.24, 'bandpass');
    }
  }

  playPause(paused) {
    if (paused) {
      this.tone(380, 110, 0.28, 'sine', 0.22);
    } else {
      this.tone(220, 520, 0.2, 'triangle', 0.2);
    }
  }

  playDragonRoar() {
    this.tone(110, 42, 0.9, 'sawtooth', 0.38);
    this.tone(78, 34, 0.95, 'square', 0.22, 0.05);
    this.noise(0.85, 280, 0.35, 'lowpass');
  }

  playLyriumBoom() {
    this.tone(740, 140, 0.42, 'sine', 0.28);
    this.tone(1110, 280, 0.36, 'triangle', 0.2, 0.04);
    this.noise(0.35, 1900, 0.28, 'bandpass');
  }

  playClick() {
    this.tone(620, 420, 0.06, 'triangle', 0.12);
  }
}

export const audio = new SoundEngine();
