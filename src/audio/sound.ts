import type { ThemeId } from '../core/types';

export type SoundName =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'win'
  | 'lose'
  | 'draw'
  | 'select'
  | 'click'
  | 'notify'
  | 'error'
  | 'start';

type SoundProfile = 'magic' | 'classic' | 'modern';

interface ToneOptions {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  dur: number;
  gain: number;
  delay?: number;
  attack?: number;
}

interface NoiseOptions {
  dur: number;
  gain: number;
  filter?: BiquadFilterType;
  freq?: number;
  endFreq?: number;
  q?: number;
  delay?: number;
}

/**
 * Все звуки синтезируются через Web Audio API: никаких внешних файлов,
 * поэтому звук работает и в офлайн-PWA. Тембр зависит от темы оформления.
 */
export class SoundManager {
  enabled = true;
  private theme: ThemeId = 'magic';
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setTheme(theme: ThemeId): void {
    this.theme = theme;
  }

  /** Вызывается из жеста пользователя: разблокирует звук на iOS/Safari. */
  unlock(): void {
    if (!this.ctx) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  private init(): void {
    if (this.ctx) return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  private get profile(): SoundProfile {
    if (this.theme === 'magic') return 'magic';
    if (this.theme === 'classic') return 'classic';
    return 'modern';
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    if (!this.ctx) this.init();
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);

    try {
      switch (name) {
        case 'select':
          this.playSelect();
          break;
        case 'move':
          this.playMove();
          break;
        case 'capture':
          this.playCapture();
          break;
        case 'castle':
          this.playCastle();
          break;
        case 'check':
          this.playCheck();
          break;
        case 'promote':
          this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.065, 0.24, 0.045);
          break;
        case 'win':
          this.playWin();
          break;
        case 'lose':
          this.playLose();
          break;
        case 'draw':
          this.playDraw();
          break;
        case 'click':
          this.tone({ freq: 540, endFreq: 480, type: 'sine', dur: 0.035, gain: 0.016 });
          break;
        case 'notify':
          this.tone({ freq: 880, type: 'sine', dur: 0.1, gain: 0.04 });
          this.tone({ freq: 1174.66, type: 'sine', dur: 0.14, gain: 0.035, delay: 0.09 });
          break;
        case 'error':
          this.tone({ freq: 220, endFreq: 160, type: 'triangle', dur: 0.16, gain: 0.08 });
          break;
        case 'start':
          this.tone({ freq: 523.25, type: 'sine', dur: 0.12, gain: 0.035 });
          this.tone({ freq: 783.99, type: 'sine', dur: 0.16, gain: 0.035, delay: 0.09 });
          break;
      }
    } catch {
      // Звук — необязательная часть игры: ошибки Web Audio не должны ломать партию.
    }
  }

  private playSelect(): void {
    if (this.profile === 'magic') {
      this.tone({ freq: 1318.5, type: 'sine', dur: 0.06, gain: 0.018 });
    } else if (this.profile === 'classic') {
      this.tone({ freq: 320, endFreq: 270, type: 'triangle', dur: 0.035, gain: 0.04 });
    } else {
      this.tone({ freq: 620, endFreq: 540, type: 'sine', dur: 0.035, gain: 0.02 });
    }
  }

  private playMove(): void {
    if (this.profile === 'magic') {
      this.tone({ freq: 987.77, type: 'sine', dur: 0.11, gain: 0.026 });
      this.tone({ freq: 659.25, type: 'sine', dur: 0.16, gain: 0.03, delay: 0.012 });
      this.noise({ dur: 0.09, gain: 0.018, filter: 'highpass', freq: 2800 });
    } else if (this.profile === 'classic') {
      this.tone({ freq: 195, endFreq: 115, type: 'triangle', dur: 0.06, gain: 0.11 });
      this.noise({ dur: 0.045, gain: 0.065, filter: 'bandpass', freq: 850, q: 1.1 });
    } else {
      this.tone({ freq: 430, endFreq: 300, type: 'sine', dur: 0.055, gain: 0.06 });
      this.noise({ dur: 0.028, gain: 0.028, filter: 'highpass', freq: 900 });
    }
  }

  private playCapture(): void {
    if (this.profile === 'magic') {
      // Низкий удар, звон разлетающегося камня и колокольчики.
      this.tone({ freq: 86, endFreq: 38, type: 'sine', dur: 0.46, gain: 0.42 });
      this.tone({ freq: 150, endFreq: 55, type: 'triangle', dur: 0.22, gain: 0.16 });
      this.noise({ dur: 0.34, gain: 0.22, filter: 'lowpass', freq: 1600, endFreq: 260 });
      this.noise({ dur: 0.26, gain: 0.1, filter: 'highpass', freq: 3200 });
      this.tone({ freq: 1174.66, type: 'sine', dur: 0.45, gain: 0.045, delay: 0.03 });
      this.tone({ freq: 1567.98, type: 'sine', dur: 0.52, gain: 0.038, delay: 0.09 });
      this.tone({ freq: 1975.53, type: 'sine', dur: 0.58, gain: 0.03, delay: 0.16 });
    } else if (this.profile === 'classic') {
      this.tone({ freq: 115, endFreq: 58, type: 'triangle', dur: 0.16, gain: 0.32 });
      this.noise({ dur: 0.13, gain: 0.2, filter: 'bandpass', freq: 700, q: 1 });
      this.noise({ dur: 0.06, gain: 0.075, filter: 'highpass', freq: 2100, delay: 0.025 });
    } else {
      this.tone({ freq: 180, endFreq: 68, type: 'sine', dur: 0.14, gain: 0.24 });
      this.noise({ dur: 0.1, gain: 0.11, filter: 'highpass', freq: 2600 });
      this.tone({ freq: 1480, type: 'sine', dur: 0.18, gain: 0.03, delay: 0.02 });
      this.tone({ freq: 2093, type: 'sine', dur: 0.2, gain: 0.022, delay: 0.06 });
    }
  }

  private playCastle(): void {
    if (this.profile === 'magic') {
      this.tone({ freq: 659.25, type: 'sine', dur: 0.13, gain: 0.035 });
      this.tone({ freq: 880, type: 'sine', dur: 0.16, gain: 0.03, delay: 0.1 });
    } else if (this.profile === 'classic') {
      this.tone({ freq: 185, endFreq: 115, type: 'triangle', dur: 0.055, gain: 0.1 });
      this.tone({ freq: 175, endFreq: 110, type: 'triangle', dur: 0.055, gain: 0.1, delay: 0.085 });
      this.noise({ dur: 0.04, gain: 0.06, filter: 'bandpass', freq: 800, delay: 0.085 });
    } else {
      this.tone({ freq: 410, endFreq: 300, type: 'sine', dur: 0.05, gain: 0.055 });
      this.tone({ freq: 380, endFreq: 280, type: 'sine', dur: 0.05, gain: 0.05, delay: 0.085 });
    }
  }

  private playCheck(): void {
    if (this.profile === 'magic') {
      this.tone({ freq: 880, type: 'sine', dur: 0.2, gain: 0.055 });
      this.tone({ freq: 1108.73, type: 'sine', dur: 0.3, gain: 0.05, delay: 0.11 });
    } else if (this.profile === 'classic') {
      this.tone({ freq: 294, endFreq: 240, type: 'triangle', dur: 0.09, gain: 0.09 });
      this.tone({ freq: 349.23, type: 'triangle', dur: 0.16, gain: 0.08, delay: 0.1 });
    } else {
      this.tone({ freq: 660, type: 'triangle', dur: 0.12, gain: 0.055 });
      this.tone({ freq: 880, type: 'triangle', dur: 0.18, gain: 0.05, delay: 0.1 });
    }
  }

  private playArpeggio(freqs: number[], step: number, lastDur: number, gain: number): void {
    freqs.forEach((freq, index) => {
      const isLast = index === freqs.length - 1;
      this.tone({
        freq,
        type: this.profile === 'classic' ? 'triangle' : 'sine',
        dur: isLast ? lastDur : Math.max(0.09, step * 1.8),
        gain,
        delay: index * step,
      });
    });
  }

  private playWin(): void {
    if (this.profile === 'classic') {
      this.playArpeggio([392, 523.25, 659.25, 783.99], 0.1, 0.5, 0.06);
      this.tone({ freq: 523.25, type: 'triangle', dur: 0.7, gain: 0.04, delay: 0.42 });
      this.tone({ freq: 659.25, type: 'triangle', dur: 0.7, gain: 0.04, delay: 0.42 });
      this.tone({ freq: 783.99, type: 'triangle', dur: 0.7, gain: 0.04, delay: 0.42 });
    } else if (this.profile === 'magic') {
      this.playArpeggio([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.085, 0.7, 0.048);
      this.noise({ dur: 0.6, gain: 0.018, filter: 'highpass', freq: 5000, delay: 0.25 });
    } else {
      this.playArpeggio([392, 523.25, 659.25, 783.99], 0.075, 0.45, 0.05);
      this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.075, 0.45, 0.028);
    }
  }

  private playLose(): void {
    const notes = [392, 349.23, 293.66, 220];
    notes.forEach((freq, index) => {
      this.tone({
        freq,
        type: this.profile === 'magic' ? 'sine' : 'triangle',
        dur: index === notes.length - 1 ? 0.55 : 0.2,
        gain: 0.05,
        delay: index * 0.13,
      });
    });
  }

  private playDraw(): void {
    this.tone({ freq: 440, type: 'sine', dur: 0.2, gain: 0.045 });
    this.tone({ freq: 523.25, type: 'sine', dur: 0.22, gain: 0.04, delay: 0.14 });
    this.tone({ freq: 440, type: 'sine', dur: 0.38, gain: 0.04, delay: 0.32 });
  }

  private tone(options: ToneOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const { freq, endFreq, type = 'sine', dur, gain, delay = 0, attack = 0.006 } = options;
    const t0 = ctx.currentTime + delay;
    const oscillator = ctx.createOscillator();
    const envelope = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, t0);
    if (endFreq) {
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    }
    envelope.gain.setValueAtTime(0.0001, t0);
    envelope.gain.linearRampToValueAtTime(Math.max(0.0001, gain), t0 + Math.min(attack, dur / 2));
    envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(t0);
    oscillator.stop(t0 + dur + 0.04);
  }

  private noise(options: NoiseOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const { dur, gain, filter = 'lowpass', freq = 1200, endFreq, q = 0.8, delay = 0 } = options;
    if (!this.noiseBuffer) {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.2), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    const t0 = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter;
    biquad.frequency.setValueAtTime(freq, t0);
    biquad.Q.value = q;
    if (endFreq) {
      biquad.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, t0);
    envelope.gain.linearRampToValueAtTime(Math.max(0.0001, gain), t0 + 0.008);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    source.connect(biquad);
    biquad.connect(envelope);
    envelope.connect(master);
    source.start(t0, Math.random() * 0.2, dur + 0.02);
    source.stop(t0 + dur + 0.04);
  }
}
