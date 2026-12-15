import type { Color, PieceSetId, PieceSymbol } from '../core/types';

const modules = import.meta.glob('../assets/pieces/*/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const PIECE_URLS: Record<string, string> = {};

for (const [path, url] of Object.entries(modules)) {
  const match = path.match(/pieces\/([^/]+)\/([wb])([kqrbnp])\.svg$/i);
  if (match) {
    PIECE_URLS[`${match[1].toLowerCase()}-${match[2].toLowerCase()}${match[3].toLowerCase()}`] = url;
  }
}

export function pieceUrl(set: PieceSetId, color: Color, type: PieceSymbol | 'q' | 'r' | 'b' | 'n'): string {
  return PIECE_URLS[`${set}-${color}${type}`] ?? PIECE_URLS[`modern-${color}${type}`] ?? '';
}

const preloaded = new Set<PieceSetId>();
const ALL_TYPES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

/** Заранее загружаем SVG текущего набора, чтобы анимации и превращение не мигали. */
export function preloadPieceSet(set: PieceSetId): void {
  if (preloaded.has(set)) return;
  preloaded.add(set);
  for (const color of ['w', 'b'] as const) {
    for (const type of ALL_TYPES) {
      const image = new Image();
      image.src = pieceUrl(set, color, type);
    }
  }
}
