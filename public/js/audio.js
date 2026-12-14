class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.lastBreathAt = 0;
  }

  setMuted(m) {
    this.muted = Boolean(m);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.master = this.ctx.createDynamicsCompressor();
        this.master.threshold.value = -14;
        this.master.knee.value = 18;
        this.master.ratio.value = 6;
        this.master.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  _canPlay() {
    return !this.muted && this.ctx && this.ctx.state === "running";
  }

  _noiseBuffer(dur) {
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playClick() {
    this.unlock();
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.03);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playShot(ammoType = "bullet") {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    if (ammoType === "plasma") {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(1150, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(gain).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.18);
      return;
    }

    // Punchy low-end chamber thump
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = "triangle";
    const startHz = ammoType === "rail" ? 240 : ammoType === "explosive" ? 160 : ammoType === "buckshot" ? 210 : 190;
    const thumpDur = ammoType === "rail" ? 0.18 : ammoType === "explosive" ? 0.25 : 0.09;
    bodyOsc.frequency.setValueAtTime(startHz, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(38, now + thumpDur);
    bodyGain.gain.setValueAtTime(ammoType === "rail" ? 0.34 : 0.22, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + thumpDur);
    bodyOsc.connect(bodyGain).connect(this.master);
    bodyOsc.start(now);
    bodyOsc.stop(now + thumpDur + 0.01);

    // Supersonic crack + mechanical bolt noise
    const crackDur = ammoType === "rail" ? 0.34 : ammoType === "buckshot" ? 0.22 : ammoType === "explosive" ? 0.3 : 0.11;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this._noiseBuffer(crackDur);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(ammoType === "explosive" ? 750 : 2100, now);
    bp.Q.value = 0.7;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(ammoType === "rail" ? 0.32 : ammoType === "buckshot" ? 0.28 : 0.19, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + crackDur);
    noise.connect(bp).connect(ng).connect(this.master);
    noise.start(now);

    // Metallic bolt clack 40ms later
    if (ammoType === "bullet" || ammoType === "buckshot") {
      const bolt = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      bolt.type = "square";
      bolt.frequency.setValueAtTime(1650, now + 0.045);
      bolt.frequency.exponentialRampToValueAtTime(720, now + 0.07);
      bg.gain.setValueAtTime(0.03, now + 0.045);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      bolt.connect(bg).connect(this.master);
      bolt.start(now + 0.045);
      bolt.stop(now + 0.08);
    }
  }

  playTowerImpact(ammoType = "bullet", biome = "yellow_stone") {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const isMetallic = ["battleship", "harbor", "neon_city", "launch_pad", "cloud_fleet", "stratosphere", "lunar_orbit"].includes(biome);

    if (ammoType === "explosive") {
      // Heavy warhead explosion: sub drop + cracking shrapnel roar
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(125, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 0.55);
      sg.gain.setValueAtTime(0.45, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      sub.connect(sg).connect(this.master);
      sub.start(now);
      sub.stop(now + 0.6);

      const blast = this.ctx.createBufferSource();
      blast.buffer = this._noiseBuffer(0.65);
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1200, now);
      lp.frequency.exponentialRampToValueAtTime(180, now + 0.62);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.35, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      blast.connect(lp).connect(bg).connect(this.master);
      blast.start(now);
      return;
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isMetallic ? "triangle" : "sine";
    osc.frequency.setValueAtTime(isMetallic ? 820 + Math.random() * 240 : 190 + Math.random() * 55, now);
    osc.frequency.exponentialRampToValueAtTime(isMetallic ? 260 : 58, now + 0.09);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playAirStrikeCall() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;

    // Radio squelch click
    const sq = this.ctx.createBufferSource();
    sq.buffer = this._noiseBuffer(0.14);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2400, now);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.15, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    sq.connect(bp).connect(sg).connect(this.master);
    sq.start(now);

    // Fighter jet Doppler flyby roar
    const jet = this.ctx.createBufferSource();
    jet.buffer = this._noiseBuffer(1.65);
    const jf = this.ctx.createBiquadFilter();
    jf.type = "bandpass";
    jf.Q.value = 1.6;
    jf.frequency.setValueAtTime(320, now + 0.1);
    jf.frequency.exponentialRampToValueAtTime(1400, now + 0.8);
    jf.frequency.exponentialRampToValueAtTime(180, now + 1.65);
    const jg = this.ctx.createGain();
    jg.gain.setValueAtTime(0.01, now + 0.1);
    jg.gain.linearRampToValueAtTime(0.28, now + 0.78);
    jg.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    jet.connect(jf).connect(jg).connect(this.master);
    jet.start(now + 0.08);
  }

  playBombWhistle() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.34);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  playGasHiss() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.75);
    const hp = this.ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.setValueAtTime(2200, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
    src.connect(hp).connect(g).connect(this.master);
    src.start(now);
  }

  playHit() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.08);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playSpiral() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.14);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playFootstep(biome = "yellow_stone") {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const isMetal = ["battleship", "harbor", "neon_city", "launch_pad", "cloud_fleet", "stratosphere", "lunar_orbit"].includes(biome);
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.06);
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(isMetal ? 950 : 420, now);
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(now);
  }

  playKO() {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.38);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.41);
  }

  playBreath(intensity = 0.5) {
    if (!this._canPlay()) return;
    const nowMs = performance.now();
    const interval = intensity > 0.7 ? 740 : 1220;
    if (nowMs - this.lastBreathAt < interval) return;
    this.lastBreathAt = nowMs;

    const now = this.ctx.currentTime;
    const dur = 0.22;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(dur);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(580, now);
    bp.frequency.linearRampToValueAtTime(420, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.035 * intensity, now + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(gain).connect(this.master);
    src.start(now);
  }

  playVictory() {
    if (!this._canPlay()) return;
    [392.0, 523.25, 659.25, 783.99].forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  }
}

export const sound = new SoundEngine();
