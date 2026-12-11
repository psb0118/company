import { BASE_DAY_MS } from './constants';
import type { GameEngine } from './engine';

export interface GameLoopCallbacks {
  onAdvanced: (days: number) => void;
  onAutoSave: () => void;
}

/**
 * Drives the simulation with a fixed, accumulated timestep.
 * Every game day is simulated exactly once; leftover time is kept in the
 * accumulator so no simulated time is lost. A per-frame cap prevents a long
 * pause from freezing the UI; the remaining time catches up on the next frame.
 */
export class GameLoop {
  private engine: GameEngine | null;
  private callbacks: GameLoopCallbacks;
  private frameHandle: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private autoSaveDay: number;

  constructor(engine: GameEngine, callbacks: GameLoopCallbacks) {
    this.engine = engine;
    this.callbacks = callbacks;
    this.autoSaveDay = engine.world.stats.lastAutoSaveDay ?? 0;
  }

  start(): void {
    if (this.frameHandle !== null) return;
    this.lastTimestamp = performance.now();
    const frame = (now: number) => {
      this.tick(now);
      this.frameHandle = requestAnimationFrame(frame);
    };
    this.frameHandle = requestAnimationFrame(frame);
  }

  stop(): void {
    if (this.frameHandle !== null) cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
  }

  setEngine(engine: GameEngine): void {
    this.engine = engine;
    this.accumulator = 0;
    this.autoSaveDay = engine.world.stats.lastAutoSaveDay ?? 0;
  }

  resetAccumulator(): void {
    this.accumulator = 0;
  }

  private tick(now: number): void {
    const engine = this.engine;
    if (!engine) return;
    const elapsed = Math.max(0, Math.min(500, now - this.lastTimestamp));
    this.lastTimestamp = now;
    const clock = engine.world.clock;
    if (clock.paused || clock.speed === 0) {
      this.accumulator = 0;
      return;
    }
    const dayMs = BASE_DAY_MS / clock.speed;
    this.accumulator += elapsed;
    let simulated = 0;
    const startDay = clock.day;
    while (this.accumulator >= dayMs && simulated < 180) {
      if (engine.isPlayerBankrupt()) {
        this.accumulator = 0;
        break;
      }
      engine.stepDay();
      this.accumulator -= dayMs;
      simulated += 1;
    }
    if (simulated > 0) {
      this.callbacks.onAdvanced(simulated);
      if (clock.day !== startDay) this.checkAutoSave(engine);
    }
  }

  private checkAutoSave(engine: GameEngine): void {
    const world = engine.world;
    if (!world.settings.autoSaveEnabled) return;
    if (world.clock.day - this.autoSaveDay < world.settings.autoSaveEveryDays) return;
    this.autoSaveDay = world.clock.day;
    world.stats.lastAutoSaveDay = world.clock.day;
    this.callbacks.onAutoSave();
  }
}
