import type { Color, PieceSymbol, Square } from 'chess.js';

export type { Color, PieceSymbol, Square };

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type ThemeId = 'light' | 'dark' | 'classic' | 'magic';
export type PieceSetId = 'modern' | 'classic' | 'magic';
export type BotLevelId = 'novice' | 'amateur' | 'master' | 'expert';
export type GameMode = 'bot' | 'online';

export interface ThemeInfo {
  id: ThemeId;
  label: string;
  description: string;
  pieceSet: PieceSetId;
  metaThemeColor: string;
}

export const THEMES: ThemeInfo[] = [
  {
    id: 'magic',
    label: 'Магия',
    description: 'Волшебные шахматы: камень, бархат и золото',
    pieceSet: 'magic',
    metaThemeColor: '#150f1e',
  },
  {
    id: 'light',
    label: 'Светлая',
    description: 'Светлая современная тема',
    pieceSet: 'modern',
    metaThemeColor: '#f3f0e8',
  },
  {
    id: 'dark',
    label: 'Тёмная',
    description: 'Тёмная современная тема',
    pieceSet: 'modern',
    metaThemeColor: '#0c1120',
  },
  {
    id: 'classic',
    label: 'Классика',
    description: 'Классические шахматы: дерево и пергамент',
    pieceSet: 'classic',
    metaThemeColor: '#f3e8d3',
  },
];

export function getTheme(id: ThemeId): ThemeInfo {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

export interface BotLevelInfo {
  id: BotLevelId;
  label: string;
  description: string;
  maxDepth: number;
  timeMs: number;
  margin: number;
}

export const BOT_LEVELS: BotLevelInfo[] = [
  {
    id: 'novice',
    label: 'Новичок',
    description: 'Ошибается, даёт шанс потренироваться',
    maxDepth: 1,
    timeMs: 180,
    margin: 180,
  },
  {
    id: 'amateur',
    label: 'Любитель',
    description: 'Уверенно играет в любительскую силу',
    maxDepth: 2,
    timeMs: 550,
    margin: 45,
  },
  {
    id: 'master',
    label: 'Мастер',
    description: 'Считает на несколько ходов вперёд',
    maxDepth: 4,
    timeMs: 1000,
    margin: 0,
  },
  {
    id: 'expert',
    label: 'Эксперт',
    description: 'Сильный соперник — думает дольше',
    maxDepth: 7,
    timeMs: 2200,
    margin: 0,
  },
];

export function getBotLevel(id: BotLevelId): BotLevelInfo {
  return BOT_LEVELS.find((level) => level.id === id) ?? BOT_LEVELS[1];
}

/** Параметры подсказки: ищем сильный ход, но быстро. */
export const HINT_OPTIONS = { maxDepth: 4, timeMs: 950, margin: 0 };

export interface TimeControlInfo {
  id: string;
  label: string;
  minutes: number;
  increment: number;
  description: string;
}

export const TIME_CONTROLS: TimeControlInfo[] = [
  { id: 'none', label: 'Без часов', minutes: 0, increment: 0, description: 'Спокойная партия без ограничения времени' },
  { id: '3+0', label: '3 + 0', minutes: 3, increment: 0, description: 'Блиц: 3 минуты, без добавления' },
  { id: '5+0', label: '5 + 0', minutes: 5, increment: 0, description: 'Блиц: 5 минут, без добавления' },
  { id: '10+0', label: '10 + 0', minutes: 10, increment: 0, description: 'Рапид: 10 минут, без добавления' },
  { id: '15+10', label: '15 + 10', minutes: 15, increment: 10, description: 'Рапид: 15 минут + 10 секунд за ход' },
];

export const DEFAULT_TIME_CONTROL = '10+0';

export function getTimeControl(id: string): TimeControlInfo {
  return TIME_CONTROLS.find((control) => control.id === id) ?? TIME_CONTROLS[3];
}

export function timeControlExists(id: string): boolean {
  return TIME_CONTROLS.some((control) => control.id === id);
}

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'пешка',
  n: 'конь',
  b: 'слон',
  r: 'ладья',
  q: 'ферзь',
  k: 'король',
};

export const COLOR_NAMES: Record<Color, string> = {
  w: 'белые',
  b: 'чёрные',
};

export const DEFAULT_SETTINGS = {
  theme: 'magic' as ThemeId,
  sound: true,
  botLevel: 'amateur' as BotLevelId,
  timeControl: DEFAULT_TIME_CONTROL,
  playerColor: 'w' as 'w' | 'b' | 'random',
};
