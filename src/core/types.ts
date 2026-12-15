import type { Color, PieceSymbol, Square } from 'chess.js';
import type { IconName } from '../ui/icons';

export type { Color, PieceSymbol, Square };

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type ThemeId = 'light' | 'dark' | 'classic' | 'magic';
export type PieceSetId = 'modern' | 'classic' | 'magic' | 'celtic' | 'firi' | 'rhosgfx';
export type PieceSetChoice = 'auto' | PieceSetId;
export type BoardStyleId = 'auto' | 'emerald' | 'wood' | 'ocean' | 'royal' | 'marble';
export type AvatarId = 'person' | 'knight' | 'queen' | 'king' | 'wizard' | 'crown' | 'sparkles';
export type VictoryEffectId = 'confetti' | 'fireworks' | 'sparkles' | 'none';
export type ViewMode = '2d' | '3d';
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

export interface PieceSetInfo {
  id: PieceSetId;
  label: string;
  license: string;
}

export const PIECE_SETS: PieceSetInfo[] = [
  { id: 'modern', label: 'Модерн', license: 'Kiwen-Suwi · CC BY 4.0' },
  { id: 'classic', label: 'Классика', license: 'Chessnut · Apache 2.0' },
  { id: 'magic', label: 'Фэнтези', license: 'Fantasy · MIT' },
  { id: 'celtic', label: 'Кельтские', license: 'Celtic · MIT' },
  { id: 'firi', label: 'Золотые', license: 'Firi · CC BY 4.0' },
  { id: 'rhosgfx', label: 'Тёплое дерево', license: 'RhosGFX · CC0' },
];

export function getPieceSet(id: PieceSetId): PieceSetInfo {
  return PIECE_SETS.find((item) => item.id === id) ?? PIECE_SETS[0];
}

export interface BoardStyleInfo {
  id: BoardStyleId;
  label: string;
  description: string;
  preview: [string, string, string, string] | null;
}

export const BOARD_STYLES: BoardStyleInfo[] = [
  {
    id: 'auto',
    label: 'Как в теме',
    description: 'Доска меняется вместе с оформлением',
    preview: null,
  },
  {
    id: 'emerald',
    label: 'Изумруд',
    description: 'Зелёное сукно и тёмный орех',
    preview: ['#f3ecd9', '#5f9a7a', '#2f4a3a', '#e6b85c'],
  },
  {
    id: 'wood',
    label: 'Орех',
    description: 'Тёплое дерево турнирной доски',
    preview: ['#f0d9b5', '#b58863', '#5a3a22', '#e6b85c'],
  },
  {
    id: 'ocean',
    label: 'Океан',
    description: 'Прохладные синие клетки',
    preview: ['#dce9f2', '#4c7fa1', '#1f3b52', '#9adcf5'],
  },
  {
    id: 'royal',
    label: 'Королевский',
    description: 'Пурпур и золото',
    preview: ['#e6d6b5', '#523271', '#2a1b31', '#f0c36a'],
  },
  {
    id: 'marble',
    label: 'Мрамор',
    description: 'Светлый камень и графит',
    preview: ['#eeebe6', '#7e7987', '#26242b', '#c6b0ff'],
  },
];

export interface AvatarInfo {
  id: AvatarId;
  label: string;
  icon?: IconName;
  piece?: 'n' | 'q' | 'k';
}

export const AVATARS: AvatarInfo[] = [
  { id: 'person', label: 'Странник', icon: 'user' },
  { id: 'knight', label: 'Рыцарь', piece: 'n' },
  { id: 'queen', label: 'Королева', piece: 'q' },
  { id: 'king', label: 'Король', piece: 'k' },
  { id: 'wizard', label: 'Волшебник', icon: 'hat' },
  { id: 'crown', label: 'Монарх', icon: 'crown' },
  { id: 'sparkles', label: 'Звезда', icon: 'sparkles' },
];

export interface VictoryEffectInfo {
  id: VictoryEffectId;
  label: string;
  description: string;
  icon: IconName;
}

export const VICTORY_EFFECTS: VictoryEffectInfo[] = [
  { id: 'confetti', label: 'Конфетти', description: 'Разноцветные ленточки', icon: 'sparkles' },
  { id: 'fireworks', label: 'Фейерверк', description: 'Залпы искр над экраном', icon: 'firework' },
  { id: 'sparkles', label: 'Золотые искры', description: 'Мягкое волшебное сияние', icon: 'stars' },
  { id: 'none', label: 'Без эффекта', description: 'Только звук и окно результата', icon: 'close' },
];

export function effectivePieceSet(theme: ThemeInfo, choice: PieceSetChoice): PieceSetId {
  return choice === 'auto' ? theme.pieceSet : choice;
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
  pieceSet: 'auto' as PieceSetChoice,
  boardStyle: 'auto' as BoardStyleId,
  avatar: 'person' as AvatarId,
  victoryEffect: 'confetti' as VictoryEffectId,
  viewMode: '2d' as ViewMode,
  cloudCode: '',
};
