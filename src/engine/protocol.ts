export type EnginePromotion = 'q' | 'r' | 'b' | 'n';

export interface EngineOptions {
  maxDepth: number;
  timeMs: number;
  margin: number;
}

export interface EngineMove {
  from: string;
  to: string;
  promotion?: EnginePromotion;
  san: string;
}

export interface EngineResult {
  best: EngineMove | null;
  score: number;
  depth: number;
  nodes: number;
}

export interface EngineRequest {
  id: number;
  fen: string;
  options: EngineOptions;
}

export interface EngineResponse extends EngineResult {
  id: number;
  error?: string;
}
