import type { Color } from './types';

/**
 * Простые шахматные часы: хранят остаток времени, активную сторону и инкремент.
 * Время идёт по performance.now(), поэтому троттлинг таймеров в фоне не «замораживает» часы.
 */
export class GameClock {
  enabled = false;
  initialMs = 0;
  incrementMs = 0;
  remaining: Record<Color, number> = { w: 0, b: 0 };
  active: Color | null = null;
  private last = 0;

  configure(initialMs: number, incrementMs: number, first: Color): void {
    this.enabled = initialMs > 0;
    this.initialMs = initialMs;
    this.incrementMs = incrementMs;
    this.remaining = { w: initialMs, b: initialMs };
    this.active = this.enabled ? first : null;
    this.last = performance.now();
  }

  sync(now = performance.now()): void {
    if (!this.enabled || !this.active) {
      this.last = now;
      return;
    }
    const elapsed = Math.max(0, now - this.last);
    this.remaining[this.active] = Math.max(0, this.remaining[this.active] - elapsed);
    this.last = now;
  }

  pause(): void {
    this.sync();
    this.active = null;
  }

  resume(color: Color): void {
    this.sync();
    if (!this.enabled) {
      this.active = null;
      return;
    }
    this.active = color;
    this.last = performance.now();
  }

  setActive(color: Color): void {
    this.sync();
    this.active = this.enabled ? color : null;
    this.last = performance.now();
  }

  addIncrement(color: Color): void {
    this.sync();
    if (this.enabled) this.remaining[color] += this.incrementMs;
    this.last = performance.now();
  }

  getRemaining(color: Color): number {
    this.sync();
    return this.remaining[color];
  }

  flagged(): Color | null {
    this.sync();
    if (this.enabled && this.active && this.remaining[this.active] <= 0) return this.active;
    return null;
  }

  isRunning(): boolean {
    return this.active !== null;
  }
}
