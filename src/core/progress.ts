import type { IconName } from '../ui/icons';
import { BOT_LEVELS, type BotLevelId, type Color, type GameMode } from './types';

export type GameOutcome = 'win' | 'lose' | 'draw';
export type GameOverReasonId =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'material'
  | 'fifty'
  | 'draw'
  | 'resign'
  | 'timeout'
  | 'agreement';

export interface GameRecord {
  id: string;
  date: string;
  mode: GameMode;
  outcome: GameOutcome;
  reason: GameOverReasonId;
  detail: string;
  playerColor: Color;
  opponentLabel: string;
  botLevel?: BotLevelId;
  room?: string;
  timeControl?: string;
  moves: string[];
  pgn: string;
  playerMoves: number;
  totalMoves: number;
  durationSeconds: number;
  castled: boolean;
  promoted: boolean;
  lostPiece: boolean;
}

export interface ModeStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface ProgressStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
  playerMoves: number;
  castles: number;
  promotions: number;
  bot: ModeStats & { byLevel: Record<BotLevelId, ModeStats> };
  online: ModeStats;
}

export interface ProgressData {
  version: 1;
  stats: ProgressStats;
  achievements: Record<string, string>;
  games: GameRecord[];
  updatedAt: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  check: (progress: ProgressData, record: GameRecord) => boolean;
  progress?: (progress: ProgressData) => [number, number];
}

export const MAX_SAVED_GAMES = 50;
export const PROGRESS_STORAGE_KEY = 'magic-chess:progress:v1';

function emptyModeStats(): ModeStats {
  return { games: 0, wins: 0, draws: 0, losses: 0 };
}

function emptyByLevel(): Record<BotLevelId, ModeStats> {
  return {
    novice: emptyModeStats(),
    amateur: emptyModeStats(),
    master: emptyModeStats(),
    expert: emptyModeStats(),
  };
}

export function createEmptyStats(): ProgressStats {
  return {
    games: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    currentStreak: 0,
    bestStreak: 0,
    playerMoves: 0,
    castles: 0,
    promotions: 0,
    bot: { ...emptyModeStats(), byLevel: emptyByLevel() },
    online: emptyModeStats(),
  };
}

export function createEmptyProgress(): ProgressData {
  return {
    version: 1,
    stats: createEmptyStats(),
    achievements: {},
    games: [],
    updatedAt: new Date().toISOString(),
  };
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-steps',
    title: 'Первые шаги',
    description: 'Завершить первую партию',
    icon: 'flag',
    check: (progress) => progress.stats.games >= 1,
    progress: (progress) => [Math.min(progress.stats.games, 1), 1],
  },
  {
    id: 'first-win',
    title: 'Первая победа',
    description: 'Выиграть партию',
    icon: 'trophy',
    check: (progress) => progress.stats.wins >= 1,
    progress: (progress) => [Math.min(progress.stats.wins, 1), 1],
  },
  {
    id: 'checkmate-master',
    title: 'Чистый мат',
    description: 'Победить матом',
    icon: 'crown',
    check: (_progress, record) => record.outcome === 'win' && record.reason === 'checkmate',
  },
  {
    id: 'black-swan',
    title: 'Чёрный лебедь',
    description: 'Победить, играя чёрными',
    icon: 'sparkles',
    check: (_progress, record) => record.outcome === 'win' && record.playerColor === 'b',
  },
  {
    id: 'bot-slayer',
    title: 'Покоритель Мастера',
    description: 'Победить бота уровня «Мастер» или «Эксперт»',
    icon: 'bot',
    check: (_progress, record) =>
      record.outcome === 'win' &&
      record.mode === 'bot' &&
      (record.botLevel === 'master' || record.botLevel === 'expert'),
    progress: (progress) => [
      Math.min(progress.stats.bot.byLevel.master.wins + progress.stats.bot.byLevel.expert.wins, 1),
      1,
    ],
  },
  {
    id: 'streak-3',
    title: 'Хет-трик',
    description: 'Выиграть три партии подряд',
    icon: 'firework',
    check: (progress) => progress.stats.bestStreak >= 3,
    progress: (progress) => [Math.min(progress.stats.bestStreak, 3), 3],
  },
  {
    id: 'online-debut',
    title: 'Сетевой дебют',
    description: 'Сыграть партию с другом онлайн',
    icon: 'globe',
    check: (progress) => progress.stats.online.games >= 1,
    progress: (progress) => [Math.min(progress.stats.online.games, 1), 1],
  },
  {
    id: 'online-winner',
    title: 'Победитель сети',
    description: 'Выиграть онлайн-партию',
    icon: 'wifi',
    check: (_progress, record) => record.mode === 'online' && record.outcome === 'win',
  },
  {
    id: 'castling',
    title: 'Рокировочный манёвр',
    description: 'Сделать рокировку',
    icon: 'flip',
    check: (progress) => progress.stats.castles >= 1,
    progress: (progress) => [Math.min(progress.stats.castles, 1), 1],
  },
  {
    id: 'promotion',
    title: 'Новая фигура',
    description: 'Превратить пешку',
    icon: 'star',
    check: (progress) => progress.stats.promotions >= 1,
    progress: (progress) => [Math.min(progress.stats.promotions, 1), 1],
  },
  {
    id: 'flawless-win',
    title: 'Без потерь',
    description: 'Выиграть партию, не потеряв ни одной фигуры',
    icon: 'check',
    check: (_progress, record) =>
      record.outcome === 'win' && !record.lostPiece && record.playerMoves >= 6,
  },
  {
    id: 'ten-wins',
    title: 'Десятка побед',
    description: 'Выиграть десять партий',
    icon: 'medal',
    check: (progress) => progress.stats.wins >= 10,
    progress: (progress) => [Math.min(progress.stats.wins, 10), 10],
  },
  {
    id: 'veteran',
    title: 'Ветеран клуба',
    description: 'Завершить 25 партий',
    icon: 'swords',
    check: (progress) => progress.stats.games >= 25,
    progress: (progress) => [Math.min(progress.stats.games, 25), 25],
  },
  {
    id: 'hundred-moves',
    title: 'Сотня ходов',
    description: 'Сделать 100 ходов в завершённых партиях',
    icon: 'chart',
    check: (progress) => progress.stats.playerMoves >= 100,
    progress: (progress) => [Math.min(progress.stats.playerMoves, 100), 100],
  },
];

function bumpMode(stats: ModeStats, outcome: GameOutcome): void {
  stats.games++;
  stats[outcome === 'win' ? 'wins' : outcome === 'draw' ? 'draws' : 'losses']++;
}

/** Добавляет завершённую партию в статистику и возвращает новые достижения. */
export function recordGameInProgress(progress: ProgressData, record: GameRecord): AchievementDef[] {
  const stats = progress.stats;
  stats.games++;
  stats[record.outcome === 'win' ? 'wins' : record.outcome === 'draw' ? 'draws' : 'losses']++;
  if (record.outcome === 'win') {
    stats.currentStreak++;
    stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);
  } else {
    stats.currentStreak = 0;
  }
  stats.playerMoves += record.playerMoves;
  if (record.castled) stats.castles++;
  if (record.promoted) stats.promotions++;

  if (record.mode === 'bot') {
    bumpMode(stats.bot, record.outcome);
    const level = record.botLevel ?? 'amateur';
    bumpMode(stats.bot.byLevel[level], record.outcome);
  } else {
    bumpMode(stats.online, record.outcome);
  }

  progress.games.unshift(record);
  if (progress.games.length > MAX_SAVED_GAMES) {
    progress.games.length = MAX_SAVED_GAMES;
  }
  progress.updatedAt = new Date().toISOString();

  const unlocked = ACHIEVEMENTS.filter(
    (achievement) => !progress.achievements[achievement.id] && achievement.check(progress, record),
  );
  for (const achievement of unlocked) {
    progress.achievements[achievement.id] = record.date;
  }
  return unlocked;
}

export function winRate(mode: ModeStats): number {
  return mode.games > 0 ? Math.round((mode.wins / mode.games) * 100) : 0;
}

export function scoreRate(mode: ModeStats): number {
  return mode.games > 0 ? Math.round(((mode.wins + mode.draws * 0.5) / mode.games) * 100) : 0;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function normalizeMode(raw: unknown): ModeStats {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const stats: ModeStats = {
    games: asNumber(source.games),
    wins: asNumber(source.wins),
    draws: asNumber(source.draws),
    losses: asNumber(source.losses),
  };
  if (stats.games < stats.wins + stats.draws + stats.losses) {
    stats.games = stats.wins + stats.draws + stats.losses;
  }
  return stats;
}

function isOutcome(value: unknown): value is GameOutcome {
  return value === 'win' || value === 'lose' || value === 'draw';
}

function isColor(value: unknown): value is Color {
  return value === 'w' || value === 'b';
}

function normalizeRecord(raw: unknown): GameRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Record<string, unknown>;
  if (typeof source.id !== 'string' || typeof source.date !== 'string') return null;
  if (!isOutcome(source.outcome) || !isColor(source.playerColor)) return null;
  if (source.mode !== 'bot' && source.mode !== 'online') return null;
  if (typeof source.pgn !== 'string') return null;
  const moves = Array.isArray(source.moves)
    ? source.moves.filter((move): move is string => typeof move === 'string').slice(0, 2000)
    : [];
  const rawReason = source.reason;
  const reasons: GameOverReasonId[] = [
    'checkmate',
    'stalemate',
    'repetition',
    'material',
    'fifty',
    'draw',
    'resign',
    'timeout',
    'agreement',
  ];
  const reason = reasons.includes(rawReason as GameOverReasonId)
    ? (rawReason as GameOverReasonId)
    : 'draw';
  const botLevel =
    typeof source.botLevel === 'string' && BOT_LEVELS.some((level) => level.id === source.botLevel)
      ? (source.botLevel as BotLevelId)
      : undefined;
  return {
    id: source.id,
    date: source.date,
    mode: source.mode,
    outcome: source.outcome,
    reason,
    detail: typeof source.detail === 'string' ? source.detail : '',
    playerColor: source.playerColor,
    opponentLabel: typeof source.opponentLabel === 'string' ? source.opponentLabel : 'Соперник',
    botLevel,
    room: typeof source.room === 'string' ? source.room : undefined,
    timeControl: typeof source.timeControl === 'string' ? source.timeControl : undefined,
    moves,
    pgn: source.pgn.slice(0, 200_000),
    playerMoves: asNumber(source.playerMoves, moves.length),
    totalMoves: asNumber(source.totalMoves, moves.length),
    durationSeconds: asNumber(source.durationSeconds),
    castled: Boolean(source.castled),
    promoted: Boolean(source.promoted),
    lostPiece: Boolean(source.lostPiece),
  };
}

/** Приводит данные из localStorage, облака или файла к безопасному виду. */
export function normalizeProgress(raw: unknown): ProgressData {
  const base = createEmptyProgress();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Record<string, unknown>;
  const rawStats = source.stats && typeof source.stats === 'object' ? (source.stats as Record<string, unknown>) : {};
  const bot: Record<string, unknown> =
    rawStats.bot && typeof rawStats.bot === 'object' ? (rawStats.bot as Record<string, unknown>) : {};
  const byLevelSource =
    bot.byLevel && typeof bot.byLevel === 'object' ? (bot.byLevel as Record<string, unknown>) : {};
  const byLevel = emptyByLevel();
  for (const level of BOT_LEVELS) {
    byLevel[level.id] = normalizeMode(byLevelSource[level.id]);
  }
  const stats: ProgressStats = {
    games: asNumber(rawStats.games),
    wins: asNumber(rawStats.wins),
    draws: asNumber(rawStats.draws),
    losses: asNumber(rawStats.losses),
    currentStreak: asNumber(rawStats.currentStreak),
    bestStreak: asNumber(rawStats.bestStreak),
    playerMoves: asNumber(rawStats.playerMoves),
    castles: asNumber(rawStats.castles),
    promotions: asNumber(rawStats.promotions),
    bot: { ...normalizeMode(bot), byLevel },
    online: normalizeMode(rawStats.online),
  };
  if (stats.games < stats.wins + stats.draws + stats.losses) {
    stats.games = stats.wins + stats.draws + stats.losses;
  }
  stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);

  const rawAchievements =
    source.achievements && typeof source.achievements === 'object'
      ? (source.achievements as Record<string, unknown>)
      : {};
  const achievements: Record<string, string> = {};
  for (const achievement of ACHIEVEMENTS) {
    const value = rawAchievements[achievement.id];
    if (typeof value === 'string') achievements[achievement.id] = value;
  }

  const games = Array.isArray(source.games)
    ? source.games
        .map((item) => normalizeRecord(item))
        .filter((item): item is GameRecord => item !== null)
        .slice(0, MAX_SAVED_GAMES)
    : [];

  return {
    version: 1,
    stats,
    achievements,
    games,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : base.updatedAt,
  };
}

export function loadProgress(): ProgressData {
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(progress: ProgressData): void {
  try {
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Хранилище недоступно или переполнено — игра продолжает работать.
  }
}

export function createRecordId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}
