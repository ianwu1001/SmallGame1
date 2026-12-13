import type { GameEventMap } from './types';

type EventHandler<T> = (payload: T) => void;

/**
 * 型別安全的事件匯流排（Event Bus）
 * 讓碰撞、計分、音效、手感特效與未來的爆改系統彼此完全解耦。
 */
export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<EventHandler<unknown>>>();

  on<K extends keyof GameEventMap>(
    event: K,
    handler: EventHandler<GameEventMap[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => this.off(event, handler);
  }

  off<K extends keyof GameEventMap>(
    event: K,
    handler: EventHandler<GameEventMap[K]>
  ): void {
    this.listeners.get(event)?.delete(handler as EventHandler<unknown>);
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      handler(payload);
    }
  }

  clear(): void {
    this.listeners.clear();
  }
}
