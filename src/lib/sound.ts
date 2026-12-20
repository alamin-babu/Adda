'use client';

const SOUND_MUTE_STORAGE_KEY = 'talkp2p_sound_muted_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterInput: AudioNode | null = null;
  private muted = false;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private activeLoop: 'calling' | 'ringing' | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === 'true';
      } catch {
        this.muted = false;
      }
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();
      this.masterInput = null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.masterInput) {
      try {
        // Master warmth bus: lowpass filter -> soft dynamics compressor -> speakers
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 2600;
        filter.Q.value = 0.6;

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 4;
        comp.attack.value = 0.005;
        comp.release.value = 0.12;

        filter.connect(comp);
        comp.connect(this.ctx.destination);
        this.masterInput = filter;
      } catch {
        this.masterInput = this.ctx.destination;
      }
    }

    return this.ctx;
  }

  unlock(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(SOUND_MUTE_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage error
      }
    }
    if (next) {
      this.stopLoop();
    }
  }

  private playTone(opts: {
    freq: number;
    endFreq?: number;
    duration: number;
    delay?: number;
    attack?: number;
    type?: OscillatorType;
    gain?: number;
  }): void {
    if (this.muted) return;
    const ctx = this.getContext();
    if (!ctx || !this.masterInput) return;

    try {
      const startTime = ctx.currentTime + (opts.delay ?? 0);
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = opts.type ?? 'sine';
      osc.frequency.setValueAtTime(opts.freq, startTime);
      if (opts.endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, opts.endFreq),
          startTime + opts.duration
        );
      }

      const attack = opts.attack ?? 0.012;
      const peak = opts.gain ?? 0.08;
      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.linearRampToValueAtTime(peak, startTime + attack);
      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        startTime + opts.duration
      );

      osc.connect(gainNode);
      gainNode.connect(this.masterInput);

      osc.start(startTime);
      osc.stop(startTime + opts.duration + 0.018);
    } catch {
      // Ignore audio scheduling errors
    }
  }

  /** Outbound calling / searching sonar fifth (A4 -> E5, 2.8s calm loop) */
  playCallingOnce(): void {
    this.playTone({ freq: 440.0, duration: 0.24, delay: 0, attack: 0.016, type: 'sine', gain: 0.055 });
    this.playTone({ freq: 659.25, duration: 0.34, delay: 0.18, attack: 0.016, type: 'sine', gain: 0.05 });
  }

  startCallingLoop(): void {
    if (this.activeLoop === 'calling') return;
    this.stopLoop();
    this.activeLoop = 'calling';
    this.playCallingOnce();
    this.loopTimer = setInterval(() => {
      if (this.activeLoop === 'calling') {
        this.playCallingOnce();
      }
    }, 2800);
  }

  /** Incoming call marimba triad (E5 -> G5 -> C6, 2.6s loop) */
  playRingingOnce(): void {
    this.playTone({ freq: 659.25, duration: 0.16, delay: 0, attack: 0.008, type: 'sine', gain: 0.085 });
    this.playTone({ freq: 659.25, duration: 0.16, delay: 0, attack: 0.008, type: 'triangle', gain: 0.022 });
    this.playTone({ freq: 783.99, duration: 0.16, delay: 0.13, attack: 0.008, type: 'sine', gain: 0.085 });
    this.playTone({ freq: 1046.5, duration: 0.34, delay: 0.26, attack: 0.01, type: 'sine', gain: 0.08 });
    this.playTone({ freq: 1046.5, duration: 0.34, delay: 0.26, attack: 0.01, type: 'triangle', gain: 0.02 });
  }

  startRingingLoop(): void {
    if (this.activeLoop === 'ringing') return;
    this.stopLoop();
    this.activeLoop = 'ringing';
    this.playRingingOnce();
    this.loopTimer = setInterval(() => {
      if (this.activeLoop === 'ringing') {
        this.playRingingOnce();
      }
    }, 2600);
  }

  stopLoop(): void {
    this.activeLoop = null;
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  /** Signature Adda Cmaj9 bloom on initial connection */
  playConnected(): void {
    this.stopLoop();
    this.playTone({ freq: 523.25, duration: 0.15, delay: 0, attack: 0.01, type: 'sine', gain: 0.075 });
    this.playTone({ freq: 659.25, duration: 0.15, delay: 0.08, attack: 0.01, type: 'sine', gain: 0.075 });
    this.playTone({ freq: 783.99, duration: 0.2, delay: 0.16, attack: 0.01, type: 'sine', gain: 0.08 });
    this.playTone({ freq: 1174.66, duration: 0.32, delay: 0.24, attack: 0.014, type: 'sine', gain: 0.065 });
  }

  /** Crisp 3-note uplift when voice or video is allowed */
  playMediaUpgrade(): void {
    this.stopLoop();
    this.playTone({ freq: 783.99, duration: 0.12, delay: 0, attack: 0.008, type: 'sine', gain: 0.07 });
    this.playTone({ freq: 987.77, duration: 0.12, delay: 0.08, attack: 0.008, type: 'sine', gain: 0.07 });
    this.playTone({ freq: 1174.66, duration: 0.24, delay: 0.16, attack: 0.01, type: 'sine', gain: 0.065 });
  }

  /** Airy upward glide when sending a message */
  playMsgSent(): void {
    this.playTone({
      freq: 440,
      endFreq: 880,
      duration: 0.065,
      attack: 0.004,
      type: 'sine',
      gain: 0.065,
    });
  }

  /** Warm two-note bubble chime when receiving a message */
  playMsgReceived(): void {
    this.playTone({ freq: 783.99, duration: 0.1, delay: 0, attack: 0.006, type: 'sine', gain: 0.075 });
    this.playTone({ freq: 1046.5, duration: 0.18, delay: 0.07, attack: 0.008, type: 'sine', gain: 0.07 });
  }

  /** Feather-light reaction pop */
  playReaction(active: boolean): void {
    if (active) {
      this.playTone({ freq: 1046.5, endFreq: 1318.51, duration: 0.06, attack: 0.004, type: 'sine', gain: 0.04 });
    } else {
      this.playTone({ freq: 659.25, endFreq: 523.25, duration: 0.06, attack: 0.004, type: 'sine', gain: 0.03 });
    }
  }

  /** Mechanical-glass switch for mic/cam/screen toggles */
  playToggle(enabled: boolean): void {
    if (enabled) {
      this.playTone({ freq: 520, endFreq: 740, duration: 0.055, attack: 0.004, type: 'sine', gain: 0.045 });
    } else {
      this.playTone({ freq: 620, endFreq: 420, duration: 0.055, attack: 0.004, type: 'sine', gain: 0.045 });
    }
  }

  /** Subtle double-tick for Copy, Invite & Unlock */
  playSuccessTick(): void {
    this.playTone({ freq: 783.99, duration: 0.06, delay: 0, attack: 0.004, type: 'sine', gain: 0.045 });
    this.playTone({ freq: 1046.5, duration: 0.1, delay: 0.05, attack: 0.004, type: 'sine', gain: 0.045 });
  }

  /** Warm grounded octave drop when peer leaves/drops */
  playDrop(): void {
    this.stopLoop();
    this.playTone({ freq: 392.0, endFreq: 293.66, duration: 0.18, delay: 0, attack: 0.01, type: 'triangle', gain: 0.065 });
    this.playTone({ freq: 293.66, endFreq: 196.0, duration: 0.28, delay: 0.14, attack: 0.012, type: 'sine', gain: 0.07 });
  }

  /** Resolved call-end cadence */
  playCallEnd(): void {
    this.stopLoop();
    this.playTone({ freq: 783.99, duration: 0.14, delay: 0, attack: 0.01, type: 'sine', gain: 0.075 });
    this.playTone({ freq: 523.25, duration: 0.26, delay: 0.11, attack: 0.012, type: 'sine', gain: 0.07 });
  }

  /** Soft muted decline tap */
  playDecline(): void {
    this.stopLoop();
    this.playTone({ freq: 329.63, duration: 0.11, delay: 0, attack: 0.008, type: 'sine', gain: 0.065 });
    this.playTone({ freq: 246.94, duration: 0.2, delay: 0.1, attack: 0.01, type: 'sine', gain: 0.06 });
  }

  /** Ultra-subtle tactile UI tap */
  playTap(): void {
    this.playTone({ freq: 820, endFreq: 620, duration: 0.024, attack: 0.003, type: 'sine', gain: 0.022 });
  }
}

export const soundEngine = new SoundEngine();
