import type { EngineOptions, EngineRequest, EngineResponse, EngineResult } from './protocol';

interface PendingRequest {
  resolve: (result: EngineResult) => void;
  reject: (error: Error) => void;
}

/** Обёртка над Web Worker: движок не блокирует интерфейс и поддерживает отмену. */
export class EngineClient {
  private worker: Worker | null = null;
  private pending = new Map<number, PendingRequest>();
  private seq = 0;

  constructor() {
    this.spawn();
  }

  private spawn(): void {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<EngineResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) return;
      this.pending.delete(response.id);
      if (response.error) {
        pending.reject(new Error(response.error));
      } else {
        pending.resolve({
          best: response.best,
          score: response.score,
          depth: response.depth,
          nodes: response.nodes,
        });
      }
    };
    worker.onerror = () => {
      this.rejectAll(new Error('Ошибка движка'));
      worker.terminate();
      if (this.worker === worker) this.spawn();
    };
    this.worker = worker;
  }

  analyze(fen: string, options: EngineOptions): Promise<EngineResult> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error('Движок недоступен'));
    const id = ++this.seq;
    const request: EngineRequest = { id, fen, options };
    return new Promise<EngineResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(request);
    });
  }

  /** Прерывает все текущие расчёты (например, при старте новой партии). */
  reset(): void {
    this.rejectAll(new Error('cancelled'));
    this.worker?.terminate();
    this.worker = null;
    this.spawn();
  }

  dispose(): void {
    this.rejectAll(new Error('cancelled'));
    this.worker?.terminate();
    this.worker = null;
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }
}
