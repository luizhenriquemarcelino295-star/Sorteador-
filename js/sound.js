// Efeitos sonoros sintetizados com Web Audio (sem arquivos externos).
class SoundFX {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.7;
    this.lastTick = 0;
    this._noise = null;
  }

  configure({ enabled, volume }) {
    if (enabled !== undefined) this.enabled = !!enabled;
    if (volume !== undefined) this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume * 0.8;
  }

  /** Deve ser chamado a partir de um gesto do usuário (clique) para liberar o áudio. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume * 0.8;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  get ready() { return this.enabled && this.ctx && this.ctx.state === 'running'; }

  noiseBuffer() {
    if (this._noise) return this._noise;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return (this._noise = buf);
  }

  tone({ freq = 440, type = 'sine', dur = 0.2, gain = 0.3, attack = 0.005, at = 0, slideTo, detune = 0, dest }) {
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur = 0.3, gain = 0.2, at = 0, filter = 'bandpass', freq = 2000, freqTo, q = 1 }) {
    const t = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.02, dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  /** Clique da roleta — tom levemente variável conforme a velocidade. */
  tick(speed = 1) {
    if (!this.ready) return;
    const now = performance.now();
    if (now - this.lastTick < 38) return;
    this.lastTick = now;
    const base = 1500 + Math.min(1, speed) * 700;
    this.tone({ freq: base, type: 'triangle', dur: 0.045, gain: 0.16 });
    this.noise({ dur: 0.03, gain: 0.06, freq: 4500, q: 2 });
  }

  whoosh() {
    if (!this.ready) return;
    this.noise({ dur: 0.9, gain: 0.22, filter: 'bandpass', freq: 300, freqTo: 3500, q: 0.8 });
  }

  beep(final = false) {
    if (!this.ready) return;
    const f = final ? 1046.5 : 659.25;
    this.tone({ freq: f, type: 'sine', dur: final ? 0.6 : 0.28, gain: 0.32 });
    this.tone({ freq: f * 2, type: 'sine', dur: final ? 0.4 : 0.18, gain: 0.08 });
    this.tone({ freq: 70, type: 'sine', dur: 0.25, gain: 0.35, slideTo: 40 });
  }

  /** Rufar de tambores crescente para o momento de suspense. */
  drumroll(seconds = 2) {
    if (!this.ready) return;
    const hits = Math.floor(seconds * 22);
    for (let i = 0; i < hits; i++) {
      const p = i / hits;
      this.noise({ at: i / 22, dur: 0.07, gain: 0.05 + p * 0.22, filter: 'bandpass', freq: 900 + p * 400, q: 0.7 });
      if (i % 2 === 0) this.tone({ at: i / 22, freq: 120, type: 'sine', dur: 0.08, gain: 0.05 + p * 0.12, slideTo: 80 });
    }
    // Riser
    this.tone({ freq: 180, type: 'sawtooth', dur: seconds, gain: 0.025, slideTo: 720, attack: seconds * 0.8 });
  }

  /** Fanfarra de revelação: impacto + acorde maior + brilho. */
  reveal() {
    if (!this.ready) return;
    this.tone({ freq: 60, type: 'sine', dur: 0.9, gain: 0.6, slideTo: 32 });
    this.noise({ dur: 1.8, gain: 0.25, filter: 'highpass', freq: 5000, q: 0.5 });
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this.tone({ freq: f, type: 'sawtooth', dur: 2.2, gain: 0.045, at: 0.05 + i * 0.07, detune: -6, attack: 0.04 });
      this.tone({ freq: f, type: 'triangle', dur: 2.4, gain: 0.09, at: 0.05 + i * 0.07, detune: 6, attack: 0.03 });
    });
    [1568, 2093, 2637, 3136, 4186].forEach((f, i) => this.tone({ freq: f, type: 'sine', dur: 0.9, gain: 0.05, at: 0.35 + i * 0.09 }));
  }

  ding() {
    if (!this.ready) return;
    this.tone({ freq: 880, dur: 0.5, gain: 0.2 });
    this.tone({ freq: 1318.5, dur: 0.6, gain: 0.14, at: 0.09 });
  }

  pop() {
    if (!this.ready) return;
    this.tone({ freq: 520, type: 'sine', dur: 0.12, gain: 0.14, slideTo: 980 });
  }

  test() { this.unlock(); setTimeout(() => this.reveal(), 60); }
}

export const sfx = new SoundFX();
