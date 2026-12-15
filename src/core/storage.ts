import {
  BOT_LEVELS,
  DEFAULT_SETTINGS,
  THEMES,
  TIME_CONTROLS,
  type BotLevelId,
  type Color,
  type ThemeId,
} from './types';
import { randomChoice } from './util';

export interface Settings {
  theme: ThemeId;
  sound: boolean;
  botLevel: BotLevelId;
  timeControl: string;
  playerColor: 'w' | 'b' | 'random';
}

const STORAGE_KEY = 'magic-chess:settings:v1';

export function loadSettings(): Settings {
  const fallback: Settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const data = JSON.parse(raw) as Partial<Record<keyof Settings, unknown>>;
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
    return {
      theme,
      sound: typeof data.sound === 'boolean' ? data.sound : fallback.sound,
      botLevel,
      timeControl,
      playerColor,
    };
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
