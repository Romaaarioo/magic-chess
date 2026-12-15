import {
  AVATARS,
  BOARD_STYLES,
  BOT_LEVELS,
  DEFAULT_SETTINGS,
  PIECE_SETS,
  THEMES,
  TIME_CONTROLS,
  VICTORY_EFFECTS,
  type AvatarId,
  type BoardStyleId,
  type BotLevelId,
  type Color,
  type PieceSetChoice,
  type ThemeId,
  type ViewMode,
  type VictoryEffectId,
} from './types';
import { randomChoice } from './util';

export interface Settings {
  theme: ThemeId;
  sound: boolean;
  botLevel: BotLevelId;
  timeControl: string;
  playerColor: 'w' | 'b' | 'random';
  pieceSet: PieceSetChoice;
  boardStyle: BoardStyleId;
  avatar: AvatarId;
  victoryEffect: VictoryEffectId;
  viewMode: ViewMode;
  cloudCode: string;
}

const STORAGE_KEY = 'magic-chess:settings:v1';

export function normalizeSettings(raw: unknown, fallback: Settings): Settings {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const data = raw as Partial<Record<keyof Settings, unknown>>;
  const theme = THEMES.some((item) => item.id === data.theme) ? (data.theme as ThemeId) : fallback.theme;
  const botLevel = BOT_LEVELS.some((item) => item.id === data.botLevel)
    ? (data.botLevel as BotLevelId)
    : fallback.botLevel;
  const timeControl =
    typeof data.timeControl === 'string' && TIME_CONTROLS.some((item) => item.id === data.timeControl)
      ? data.timeControl
      : fallback.timeControl;
  const playerColor =
    data.playerColor === 'w' || data.playerColor === 'b' || data.playerColor === 'random'
      ? data.playerColor
      : fallback.playerColor;
  const pieceSet =
    data.pieceSet === 'auto' || PIECE_SETS.some((item) => item.id === data.pieceSet)
      ? (data.pieceSet as PieceSetChoice)
      : fallback.pieceSet;
  const boardStyle = BOARD_STYLES.some((item) => item.id === data.boardStyle)
    ? (data.boardStyle as BoardStyleId)
    : fallback.boardStyle;
  const avatar = AVATARS.some((item) => item.id === data.avatar)
    ? (data.avatar as AvatarId)
    : fallback.avatar;
  const victoryEffect = VICTORY_EFFECTS.some((item) => item.id === data.victoryEffect)
    ? (data.victoryEffect as VictoryEffectId)
    : fallback.victoryEffect;
  const viewMode = data.viewMode === '3d' || data.viewMode === '2d' ? data.viewMode : fallback.viewMode;
  const cloudCode =
    typeof data.cloudCode === 'string' && data.cloudCode.length <= 64
      ? data.cloudCode
      : fallback.cloudCode;
  return {
    theme,
    sound: typeof data.sound === 'boolean' ? data.sound : fallback.sound,
    botLevel,
    timeControl,
    playerColor,
    pieceSet,
    boardStyle,
    avatar,
    victoryEffect,
    viewMode,
    cloudCode,
  };
}

export function loadSettings(): Settings {
  const fallback: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    return normalizeSettings(JSON.parse(raw), fallback);
  } catch {
    return fallback;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Приватный режим или переполненное хранилище — просто продолжаем игру.
  }
}

export function resolvePlayerColor(preference: 'w' | 'b' | 'random'): Color {
  if (preference === 'random') return randomChoice(['w', 'b'] as const);
  return preference;
}
