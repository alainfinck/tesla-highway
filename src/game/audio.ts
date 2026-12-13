class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  // Continuous EV drivetrain & road acoustics
  private engineStarted = false;
  private masterEngineGain: GainNode | null = null;
  private motorOscA: OscillatorNode | null = null;
  private motorOscB: OscillatorNode | null = null;
  private motorFilter: BiquadFilterNode | null = null;
  private motorGain: GainNode | null = null;
  private roadNoiseSource: AudioBufferSourceNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private roadGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastCautionTime = 0;

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (mute && this.masterEngineGain && this.ctx) {
      try {
        this.masterEngineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      } catch {
        // Ignore
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.ctx && !this.noiseBuffer) {
        this.noiseBuffer = this.createPinkNoiseBuffer(this.ctx);
      }
      if (this.ctx && !this.engineStarted) {
        this.initContinuousEngine();
      }
    } catch {
      // Safe fallback in restricted browsers
    }
  }

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private initContinuousEngine(): void {
    if (!this.ctx || this.engineStarted) return;
    try {
      const now = this.ctx.currentTime;

      this.masterEngineGain = this.ctx.createGain();
      this.masterEngineGain.gain.setValueAtTime(0, now);
      this.masterEngineGain.connect(this.ctx.destination);

      // Dual-motor EV inverter hum (smooth fundamental + turbine overtone)
      this.motorFilter = this.ctx.createBiquadFilter();
      this.motorFilter.type = 'bandpass';
      this.motorFilter.frequency.setValueAtTime(280, now);
      this.motorFilter.Q.setValueAtTime(2.4, now);

      this.motorGain = this.ctx.createGain();
      this.motorGain.gain.setValueAtTime(0.035, now);

      this.motorOscA = this.ctx.createOscillator();
      this.motorOscA.type = 'triangle';
      this.motorOscA.frequency.setValueAtTime(140, now);

      this.motorOscB = this.ctx.createOscillator();
      this.motorOscB.type = 'sine';
      this.motorOscB.frequency.setValueAtTime(281.5, now);

      this.motorOscA.connect(this.motorFilter);
      this.motorOscB.connect(this.motorFilter);
      this.motorFilter.connect(this.motorGain);
      this.motorGain.connect(this.masterEngineGain);

      this.motorOscA.start(now);
      this.motorOscB.start(now);

      // Road & aerodynamic wind noise loop
      if (this.noiseBuffer) {
        this.roadNoiseSource = this.ctx.createBufferSource();
        this.roadNoiseSource.buffer = this.noiseBuffer;
        this.roadNoiseSource.loop = true;

        this.roadFilter = this.ctx.createBiquadFilter();
        this.roadFilter.type = 'lowpass';
        this.roadFilter.frequency.setValueAtTime(340, now);
        this.roadFilter.Q.setValueAtTime(0.7, now);

        this.roadGain = this.ctx.createGain();
        this.roadGain.gain.setValueAtTime(0.14, now);

        this.roadNoiseSource.connect(this.roadFilter);
        this.roadFilter.connect(this.roadGain);
        this.roadGain.connect(this.masterEngineGain);
        this.roadNoiseSource.start(now);
      }

      this.engineStarted = true;
    } catch {
      // Ignore if AudioContext fails
    }
  }

  public updateEngine(speedKmh: number, isBoosting: boolean, active: boolean): void {
    if (!this.ctx || !this.engineStarted || !this.masterEngineGain) return;
    try {
      const now = this.ctx.currentTime;
      if (this.muted || !active) {
        this.masterEngineGain.gain.setTargetAtTime(0, now, 0.08);
        return;
      }

      const normSpeed = Math.max(0, Math.min(1.4, (speedKmh - 60) / 220));
      const targetMaster = 0.35 + normSpeed * 0.28 + (isBoosting ? 0.14 : 0);
      this.masterEngineGain.gain.setTargetAtTime(targetMaster, now, 0.08);

      // Inverter pitch climbs smoothly with speed and turbine whine on Plaid boost
      const baseFreq = 125 + normSpeed * 220 + (isBoosting ? 95 : 0);
      if (this.motorOscA && this.motorOscB && this.motorFilter && this.motorGain) {
        this.motorOscA.frequency.setTargetAtTime(baseFreq, now, 0.09);
        this.motorOscB.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.09);
        this.motorFilter.frequency.setTargetAtTime(baseFreq * 1.8, now, 0.1);
        this.motorGain.gain.setTargetAtTime(isBoosting ? 0.085 : 0.032 + normSpeed * 0.025, now, 0.08);
      }

      // Wind & tire roar opens up at higher velocity
      if (this.roadFilter && this.roadGain) {
        this.roadFilter.frequency.setTargetAtTime(260 + normSpeed * 780 + (isBoosting ? 320 : 0), now, 0.1);
        this.roadGain.gain.setTargetAtTime(0.1 + normSpeed * 0.16, now, 0.1);
      }
    } catch {
      // Safe fallback
    }
  }

  private playHarmonicTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0
  ): void {
    if (this.muted) return;
    try {
      if (!this.ctx) this.unlock();
      if (!this.ctx) return;

      const now = this.ctx.currentTime + delaySec;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.03);
    } catch {
      // Safe fallback
    }
  }

  public playOrb(): void {
    // Clean electric crystal chime (fundamental + soft 5th shimmer)
    this.playHarmonicTone(659.25, 880, 0.14, 'sine', 0.07, 0);
    this.playHarmonicTone(1318.5, 1760, 0.12, 'sine', 0.03, 0.02);
  }

  public playSupercharge(): void {
    // Deep V4 capacitor surge + harmonic lock-in chord
    this.playHarmonicTone(220, 440, 0.18, 'triangle', 0.07, 0);
    this.playHarmonicTone(523.25, 523.25, 0.16, 'sine', 0.08, 0.06);
    this.playHarmonicTone(783.99, 783.99, 0.24, 'sine', 0.07, 0.14);
  }

  public playAutopilot(): void {
    // Authentic dual-tone Tesla Autopilot engagement chime
    this.playHarmonicTone(587.33, 587.33, 0.14, 'sine', 0.09, 0);
    this.playHarmonicTone(1174.66, 1174.66, 0.14, 'sine', 0.025, 0);
    this.playHarmonicTone(880, 880, 0.26, 'sine', 0.09, 0.11);
    this.playHarmonicTone(1760, 1760, 0.24, 'sine', 0.025, 0.11);
  }

  public playCautionPing(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCautionTime < 900) return;
    this.lastCautionTime = nowMs;
    this.playHarmonicTone(740, 698, 0.09, 'sine', 0.04, 0);
  }

  public playNearMissWhoosh(): void {
    if (this.muted) return;
    try {
      if (!this.ctx) this.unlock();
      if (!this.ctx || !this.noiseBuffer) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.24);
      filter.Q.setValueAtTime(1.6, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      src.start(now);
      src.stop(now + 0.27);
    } catch {
      // Safe fallback
    }
  }

  public playBoost(): void {
    // Dual-motor Plaid turbine spool-up
    this.playHarmonicTone(165, 560, 0.28, 'sawtooth', 0.032, 0);
    this.playHarmonicTone(330, 920, 0.28, 'sine', 0.05, 0);
  }

  public playRainbowEgg(): void {
    // Classic playful cowbell + rainbow chord shimmer
    this.playHarmonicTone(540, 540, 0.12, 'square', 0.035, 0);
    this.playHarmonicTone(800, 800, 0.12, 'triangle', 0.05, 0);
    this.playHarmonicTone(523.25, 659.25, 0.14, 'sine', 0.07, 0.06);
    this.playHarmonicTone(783.99, 1046.5, 0.24, 'sine', 0.08, 0.14);
  }

  public playHit(): void {
    if (this.muted) return;
    try {
      if (!this.ctx) this.unlock();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;

      // 1. Sub-bass physical chassis thud
      this.playHarmonicTone(120, 34, 0.28, 'sine', 0.22, 0);

      // 2. Metallic crunch noise burst
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(680, now);
        filter.frequency.exponentialRampToValueAtTime(140, now + 0.32);
        filter.Q.setValueAtTime(0.9, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        src.start(now);
        src.stop(now + 0.36);
      }

      // 3. Cabin warning tone
      this.playHarmonicTone(440, 392, 0.16, 'triangle', 0.06, 0.06);
    } catch {
      // Safe fallback
    }
  }

  public playGameOver(): void {
    this.updateEngine(0, false, false);
    this.playHarmonicTone(392, 349.23, 0.22, 'sine', 0.08, 0);
    this.playHarmonicTone(311.13, 261.63, 0.38, 'sine', 0.08, 0.18);
  }
}

export const soundEngine = new SoundEngine();
