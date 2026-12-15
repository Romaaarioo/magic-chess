/// <reference lib="webworker" />

import { Chess, type Move } from 'chess.js';
import { evaluateForSideToMove, INF, MATE, PIECE_VALUE } from './evaluate';
import type { EnginePromotion, EngineRequest, EngineResponse, EngineResult } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;

interface SearchContext {
  deadline: number;
  nodes: number;
}

interface RootScore {
  move: Move;
  score: number;
}

class SearchTimeout extends Error {}

function checkDeadline(ctx: SearchContext): void {
  if ((ctx.nodes & 511) === 0 && performance.now() > ctx.deadline) {
    throw new SearchTimeout();
  }
}

function moveOrderScore(move: Move): number {
  let score = 0;
  if (move.captured) {
    score += 10_000 + PIECE_VALUE[move.captured] * 10 - PIECE_VALUE[move.piece];
  }
  if (move.promotion) {
    score += 8_000 + PIECE_VALUE[move.promotion];
  }
  if (move.flags.includes('k') || move.flags.includes('q')) score += 50;
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
}

/** Поиск взятий (и всех защит от шаха) в конце основного поиска. */
function quiescence(
  game: Chess,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  checkDeadline(ctx);

  const inCheck = game.isCheck();
  let best = -INF;

  if (!inCheck) {
    const standPat = evaluateForSideToMove(game);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    best = standPat;
  }

  const allMoves = game.moves({ verbose: true }) as Move[];
  const moves = inCheck
    ? allMoves
    : allMoves.filter((move) => Boolean(move.captured) || Boolean(move.promotion));

  if (moves.length === 0) {
    return inCheck ? -(MATE - ply) : alpha;
  }

  orderMoves(moves);
  for (const move of moves) {
    game.move(move);
    const score = -quiescence(game, -beta, -alpha, ply + 1, ctx);
    game.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function negamax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  checkDeadline(ctx);

  if (depth <= 0) return quiescence(game, alpha, beta, ply, ctx);

  const moves = game.moves({ verbose: true }) as Move[];
  if (moves.length === 0) {
    return game.isCheck() ? -(MATE - ply) : 0;
  }
  if (game.isDraw()) return 0;

  orderMoves(moves);
  let best = -INF;
  for (const move of moves) {
    game.move(move);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, ctx);
    game.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

function fallbackResult(game: Chess, nodes: number): EngineResult {
  const moves = game.moves({ verbose: true }) as Move[];
  if (moves.length === 0) return { best: null, score: 0, depth: 0, nodes };
  const move = moves[Math.floor(Math.random() * moves.length)];
  return {
    best: {
      from: move.from,
      to: move.to,
      promotion: move.promotion as EnginePromotion | undefined,
      san: move.san,
    },
    score: 0,
    depth: 0,
    nodes,
  };
}

function analyze(request: EngineRequest): EngineResult {
  const game = new Chess(request.fen);
  const rootMoves = game.moves({ verbose: true }) as Move[];
  if (rootMoves.length === 0) return { best: null, score: 0, depth: 0, nodes: 0 };

  const { maxDepth, timeMs, margin } = request.options;
  const ctx: SearchContext = {
    deadline: performance.now() + Math.max(80, timeMs),
    nodes: 0,
  };
  // Для уровней с «разбросом» (margin > 0) нужны точные оценки всех корневых ходов,
  // чтобы честно выбирать среди нескольких близких. Для сильных уровней и подсказки
  // достаточно обычного alpha-beta на корне — так поиск успевает глубже.
  const exactRootScores = margin > 0;
  let ordered = rootMoves.slice();
  let completed: RootScore[] | null = null;
  let completedDepth = 0;

  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      const results: RootScore[] = [];
      let alpha = -INF;
      for (const move of ordered) {
        game.move(move);
        const score = -negamax(
          game,
          depth - 1,
          -INF,
          exactRootScores ? INF : -alpha,
          1,
          ctx,
        );
        game.undo();
        results.push({ move, score });
        if (score > alpha) alpha = score;
      }
      results.sort((a, b) => b.score - a.score);
      completed = results;
      completedDepth = depth;
      ordered = results.map((entry) => entry.move);

      // Найден форсированный мат — углубляться больше не нужно.
      if (results[0].score > MATE - 500) break;
      if (performance.now() > ctx.deadline) break;
    } catch (error) {
      if (error instanceof SearchTimeout) break;
      throw error;
    }
  }

  if (!completed) return fallbackResult(game, ctx.nodes);

  let chosen = completed[0];
  if (margin > 0 && completed.length > 1) {
    const bestScore = completed[0].score;
    if (bestScore < MATE - 500) {
      const closeEnough = completed.filter(
        (entry) => entry.score >= bestScore - margin && entry.score < MATE - 500,
      );
      if (closeEnough.length > 0) {
        chosen = closeEnough[Math.floor(Math.random() * closeEnough.length)];
      }
    }
  }

  return {
    best: {
      from: chosen.move.from,
      to: chosen.move.to,
      promotion: chosen.move.promotion as EnginePromotion | undefined,
      san: chosen.move.san,
    },
    score: chosen.score,
    depth: completedDepth,
    nodes: ctx.nodes,
  };
}

scope.onmessage = (event: MessageEvent<EngineRequest>) => {
  const request = event.data;
  try {
    const result = analyze(request);
    const response: EngineResponse = { id: request.id, ...result };
    scope.postMessage(response);
  } catch (error) {
    const response: EngineResponse = {
      id: request.id,
      best: null,
      score: 0,
      depth: 0,
      nodes: 0,
      error: error instanceof Error ? error.message : 'Ошибка движка',
    };
    scope.postMessage(response);
  }
};
