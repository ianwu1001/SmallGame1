import type { EventBus } from '../core/EventBus';

/**
 * Web Audio API 程式合成音效系統（無需任何外部 mp3/wav 檔案）
 * 採用五聲音階（Pentatonic）讓連擊時音高如木琴／玻璃鍵般和諧上升。
 */
export class AudioSystem {
  public muted = false;
  private ctx: AudioContext | null = null;
  private lastBrickSoundMs = 0; // 多球狂炸時節流，避免爆音

  // C 大調五聲音階頻率表 (C5 ~ E6)
  private readonly pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  constructor(bus: EventBus) {
    bus.on('BALL_LAUNCHED', () => this.playTone(392, 523.25, 0.09, 'sine', 0.1));
    bus.on('PADDLE_HIT', ({ hitRatio }) => {
      const pitch = 280 + Math.abs(hitRatio) * 90;
      this.playTone(pitch, pitch * 1.12, 0.075, 'triangle', 0.14);
    });
    bus.on('WALL_HIT', () => this.playTone(210, 180, 0.045, 'sine', 0.07));
    bus.on('BRICK_HIT', ({ brick }) => {
      if (brick.indestructible) {
        // 不可破壞鋼牆：清脆高音金屬撞擊聲
        this.playTone(940, 760, 0.06, 'triangle', 0.11);
      } else {
        this.playTone(320, 260, 0.07, 'triangle', 0.12);
      }
    });
    bus.on('BOMB_EXPLODED', () => {
      this.playTone(150, 48, 0.24, 'sawtooth', 0.16);
      this.playTone(280, 90, 0.16, 'triangle', 0.11);
    });
    bus.on('PORTAL_WARPED', () => {
      this.playTone(440, 880, 0.11, 'sine', 0.1);
    });
    bus.on('SHIELD_BRICK_ACTIVATED', () => {
      this.playTone(540, 860, 0.14, 'triangle', 0.12);
    });
    bus.on('BLACKHOLE_ACTIVATED', () => {
      this.playTone(180, 58, 0.28, 'sawtooth', 0.15);
    });
    bus.on('BLACKHOLE_SWALLOWED', () => {
      this.playTone(320, 65, 0.22, 'sine', 0.16);
    });
    bus.on('SACRIFICE_REVIVED', () => {
      this.playArpeggio([330, 392, 494, 587], 0.055);
    });
    bus.on('WARDEN_CAST', () => {
      this.playTone(620, 740, 0.12, 'sine', 0.07);
    });
    bus.on('WARD_BLOCKED', () => {
      this.playTone(840, 680, 0.06, 'sine', 0.1);
    });
    bus.on('BALL_EXPIRED', () => {
      this.playTone(260, 140, 0.09, 'sine', 0.08);
    });
    bus.on('GHOST_ACTIVATED', () => {
      this.playTone(520, 780, 0.16, 'sine', 0.1);
    });
    bus.on('BRICK_ASSASSINATED', () => {
      this.playTone(980, 190, 0.14, 'sawtooth', 0.14);
    });
    bus.on('BRICK_SILENCED', () => {
      this.playTone(640, 320, 0.15, 'triangle', 0.12);
    });
    bus.on('SHIELD_HIT', () => {
      this.playTone(680, 520, 0.065, 'triangle', 0.1);
    });
    bus.on('WALL_PRESSED', () => {
      this.playTone(130, 88, 0.14, 'triangle', 0.12);
    });
    bus.on('WALL_BREACHED', () => {
      this.playArpeggio([260, 200, 140], 0.08);
    });
    bus.on('BRICK_BROKEN', ({ combo }) => {
      const nowMs = performance.now();
      if (nowMs - this.lastBrickSoundMs < 32) return;
      this.lastBrickSoundMs = nowMs;

      const idx = Math.min(this.pentatonic.length - 1, Math.max(0, combo - 1));
      const freq = this.pentatonic[idx];
      this.playTone(freq, freq * 1.04, 0.12, 'sine', 0.13);
      this.playTone(freq * 2, freq * 2.02, 0.06, 'sine', 0.04);
    });
    bus.on('LIFE_LOST', () => {
      this.playTone(260, 120, 0.28, 'triangle', 0.18);
    });
    bus.on('POWERUP_COLLECTED', ({ type }) => {
      if (type === 'skill') {
        this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.05);
      } else {
        this.playArpeggio([587.33, 880.0, 1174.66], 0.055);
      }
    });
    bus.on('STAGE_CLEARED', () => this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.08));
    bus.on('GAME_VICTORY', () => this.playArpeggio([523.25, 659.25, 783.99, 1046.5, 1318.51], 0.09));
    bus.on('GAME_OVER', () => this.playArpeggio([392.0, 329.63, 261.63], 0.12));
  }

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  private playArpeggio(notes: number[], stepSec: number): void {
    notes.forEach((freq, i) => {
      this.playTone(freq, freq * 1.01, 0.22, 'sine', 0.12, i * stepSec);
    });
  }
}
