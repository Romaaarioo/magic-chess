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

  private spawn(): Worker {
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
      if (this.worker === worker) {
        this.worker = null;
        worker.terminate();
        this.rejectAll(new Error('Ошибка движка'));
      }
    };
    this.worker = worker;
    return worker;
  }

  analyze(fen: string, options: EngineOptions): Promise<EngineResult> {
    // Воркер создаётся лениво: при первом ходе бота или запросе подсказки.
    const worker = this.worker ?? this.spawn();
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
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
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
