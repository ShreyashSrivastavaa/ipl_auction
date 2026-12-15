import type { EngineCommand, EngineEvent } from '@ipl/engine';
import { env } from './config.js';

export interface LiveFeedAdapter {
  readonly name: string;
  start(): Promise<void>;
  stop(): Promise<void>;
  onEvent(cb: (event: EngineEvent) => void): () => void;
  health(): { ok: boolean; mode: string; killSwitchActive: boolean };
}

export class ManualAdapter implements LiveFeedAdapter {
  readonly name = 'ManualAdapter';
  private listeners = new Set<(event: EngineEvent) => void>();
  private started = false;

  async start(): Promise<void> {
    this.started = true;
  }

  async stop(): Promise<void> {
    this.started = false;
    this.listeners.clear();
  }

  emit(event: EngineEvent): void {
    if (env.LIVE_FEED_KILL_SWITCH || !this.started) return;
    for (const cb of this.listeners) {
      cb(event);
    }
  }

  onEvent(cb: (event: EngineEvent) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  health() {
    return {
      ok: this.started && !env.LIVE_FEED_KILL_SWITCH,
      mode: 'MANUAL',
      killSwitchActive: env.LIVE_FEED_KILL_SWITCH,
    };
  }
}

export type LiveCommand = EngineCommand;
