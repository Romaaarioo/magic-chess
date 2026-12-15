import {
  AVATARS,
  timeControlExists,
  type AvatarId,
  type Color,
  type PromotionPiece,
  type Square,
} from '../core/types';

export type NetMessage =
  | { t: 'init'; hostColor: Color; timeControl: string; round: number }
  | { t: 'move'; from: Square; to: Square; promotion?: PromotionPiece }
  | { t: 'resign' }
  | { t: 'draw-offer' }
  | { t: 'draw-accept' }
  | { t: 'draw-decline' }
  | { t: 'rematch-offer' }
  | { t: 'rematch-accept' }
  | { t: 'rematch-decline' }
  | { t: 'timeout'; color: Color }
  | { t: 'profile'; avatar: AvatarId };

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

function randomIndexes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

export function generateRoomCode(length = ROOM_CODE_LENGTH): string {
  const bytes = randomIndexes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length !== ROOM_CODE_LENGTH) return '';
  for (const char of cleaned) {
    if (!ROOM_ALPHABET.includes(char)) return '';
  }
  return cleaned;
}

function isColor(value: unknown): value is Color {
  return value === 'w' || value === 'b';
}

function isPromotion(value: unknown): value is PromotionPiece {
  return value === 'q' || value === 'r' || value === 'b' || value === 'n';
}

/** Проверяет и нормализует сообщение, пришедшее из сети. */
export function parseNetMessage(raw: unknown): NetMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const message = raw as Record<string, unknown>;
  switch (message.t) {
    case 'init': {
      if (!isColor(message.hostColor)) return null;
      if (typeof message.timeControl !== 'string' || !timeControlExists(message.timeControl)) return null;
      if (
        typeof message.round !== 'number' ||
        !Number.isInteger(message.round) ||
        message.round < 0 ||
        message.round > 100_000
      ) {
        return null;
      }
      return {
        t: 'init',
        hostColor: message.hostColor,
        timeControl: message.timeControl,
        round: message.round,
      };
    }
    case 'move': {
      if (typeof message.from !== 'string' || !/^[a-h][1-8]$/.test(message.from)) return null;
      if (typeof message.to !== 'string' || !/^[a-h][1-8]$/.test(message.to)) return null;
      if (message.promotion !== undefined && !isPromotion(message.promotion)) return null;
      const result: NetMessage = {
        t: 'move',
        from: message.from as Square,
        to: message.to as Square,
      };
      if (message.promotion !== undefined) result.promotion = message.promotion;
      return result;
    }
    case 'timeout':
      if (!isColor(message.color)) return null;
      return { t: 'timeout', color: message.color };
    case 'profile':
      if (
        typeof message.avatar !== 'string' ||
        !AVATARS.some((avatar) => avatar.id === message.avatar)
      ) {
        return null;
      }
      return { t: 'profile', avatar: message.avatar as AvatarId };
    case 'resign':
    case 'draw-offer':
    case 'draw-accept':
    case 'draw-decline':
    case 'rematch-offer':
    case 'rematch-accept':
    case 'rematch-decline':
      return { t: message.t };
    default:
      return null;
  }
}
