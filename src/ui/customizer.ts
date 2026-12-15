import type { Settings } from '../core/storage';
import {
  AVATARS,
  BOARD_STYLES,
  PIECE_SETS,
  VICTORY_EFFECTS,
  effectivePieceSet,
  getPieceSet,
  type AvatarId,
  type PieceSetId,
  type ThemeInfo,
} from '../core/types';
import { escapeHtml } from '../core/util';
import { icon } from './icons';
import { pieceUrl } from './pieces';

function piecePreview(set: PieceSetId): string {
  return (
    `<img src="${pieceUrl(set, 'w', 'n')}" alt="" draggable="false">` +
    `<img src="${pieceUrl(set, 'w', 'q')}" alt="" draggable="false">` +
    `<img src="${pieceUrl(set, 'b', 'k')}" alt="" draggable="false">` +
    `<img src="${pieceUrl(set, 'b', 'p')}" alt="" draggable="false">`
  );
}

export function avatarPreviewHtml(
  avatarId: AvatarId,
  color: 'w' | 'b',
  pieceSet: PieceSetId,
): string {
  const avatar = AVATARS.find((item) => item.id === avatarId) ?? AVATARS[0];
  if (avatar.piece) {
    return `<img class="avatar-piece-img" data-avatar-piece="${avatar.piece}" src="${pieceUrl(pieceSet, color, avatar.piece)}" alt="" draggable="false">`;
  }
  return icon(avatar.icon ?? 'user', 18);
}

export function customizerBodyHtml(settings: Settings, theme: ThemeInfo): string {
  const effective = effectivePieceSet(theme, settings.pieceSet);
  const pieceTiles: { id: string; label: string; sub: string; previewSet: PieceSetId }[] = [
    {
      id: 'auto',
      label: 'Как в теме',
      sub: `${getPieceSet(theme.pieceSet).label} · авто`,
      previewSet: theme.pieceSet,
    },
    ...PIECE_SETS.map((item) => ({
      id: item.id,
      label: item.label,
      sub: item.license,
      previewSet: item.id,
    })),
  ];

  const pieceHtml = pieceTiles
    .map((tile) => {
      const active = settings.pieceSet === tile.id;
      return `<button type="button" class="choice-tile piece-choice${active ? ' is-active' : ''}" data-custom="pieceSet" data-value="${tile.id}" aria-pressed="${active}">
        <span class="piece-choice-preview">${piecePreview(tile.previewSet)}</span>
        <span class="choice-label">${escapeHtml(tile.label)}</span>
        <span class="choice-sub">${escapeHtml(tile.sub)}</span>
      </button>`;
    })
    .join('');

  const boardHtml = BOARD_STYLES.map((board) => {
    const active = settings.boardStyle === board.id;
    const style = board.preview
      ? ` style="--pv-light:${board.preview[0]};--pv-dark:${board.preview[1]};--pv-frame:${board.preview[2]};--pv-accent:${board.preview[3]}"`
      : '';
    const previewClass = board.id === 'auto' ? ' board-preview-auto' : '';
    return `<button type="button" class="choice-tile board-choice${active ? ' is-active' : ''}" data-custom="boardStyle" data-value="${board.id}" aria-pressed="${active}">
      <span class="board-preview${previewClass}"${style}><i class="pv-light"></i><i class="pv-dark"></i><i class="pv-dark"></i><i class="pv-light"></i></span>
      <span class="choice-label">${escapeHtml(board.label)}</span>
      <span class="choice-sub">${escapeHtml(board.description)}</span>
    </button>`;
  }).join('');

  const avatarHtml = AVATARS.map((avatar) => {
    const active = settings.avatar === avatar.id;
    const isPiece = Boolean(avatar.piece);
    return `<button type="button" class="avatar-choice${active ? ' is-active' : ''}" data-custom="avatar" data-value="${avatar.id}" aria-pressed="${active}">
      <span class="avatar avatar-w${isPiece ? ' avatar-piece' : ''}">${avatarPreviewHtml(avatar.id, 'w', effective)}</span>
      <span class="choice-label">${escapeHtml(avatar.label)}</span>
    </button>`;
  }).join('');

  const effectHtml = VICTORY_EFFECTS.map((effect) => {
    const active = settings.victoryEffect === effect.id;
    return `<button type="button" class="choice-tile effect-choice${active ? ' is-active' : ''}" data-custom="victoryEffect" data-value="${effect.id}" aria-pressed="${active}">
      <span class="effect-icon">${icon(effect.icon, 22)}</span>
      <span class="choice-label">${escapeHtml(effect.label)}</span>
      <span class="choice-sub">${escapeHtml(effect.description)}</span>
    </button>`;
  }).join('');

  const viewModeHtml = ([
    {
      id: '2d',
      label: 'Классический 2D',
      sub: 'Привычная доска, фигуры и анимации',
      iconName: 'grid' as const,
    },
    {
      id: '3d',
      label: 'Волшебное 3D',
      sub: 'Объёмная доска, поворот камеры и разрубающие взятия',
      iconName: 'cube' as const,
    },
  ] as const)
    .map((view) => {
      const active = settings.viewMode === view.id;
      return `<button type="button" class="choice-tile view-choice${active ? ' is-active' : ''}" data-custom="viewMode" data-value="${view.id}" aria-pressed="${active}">
        <span class="view-choice-icon">${icon(view.iconName, 28)}</span>
        <span class="choice-label">${escapeHtml(view.label)}${view.id === '3d' ? ' <em class="tile-badge">NEW</em>' : ''}</span>
        <span class="choice-sub">${escapeHtml(view.sub)}</span>
      </button>`;
    })
    .join('');

  return `
    <div class="customizer">
      <section class="custom-section custom-view-section">
        <div class="custom-section-head">
          <h3>${icon('cube', 18)}<span>Вид партии</span></h3>
          <span class="hint">Можно переключать в любой момент</span>
        </div>
        <div class="choice-grid choice-grid-view">${viewModeHtml}</div>
      </section>
      <section class="custom-section">
        <div class="custom-section-head">
          <h3>${icon('crown', 18)}<span>Набор фигур</span></h3>
          <span class="hint">Независимо от темы</span>
        </div>
        <div class="choice-grid choice-grid-pieces">${pieceHtml}</div>
      </section>
      <section class="custom-section">
        <div class="custom-section-head">
          <h3>${icon('grid', 18)}<span>Доска</span></h3>
          <span class="hint">Цвет клеток и рамы</span>
        </div>
        <div class="choice-grid choice-grid-boards">${boardHtml}</div>
      </section>
      <section class="custom-section">
        <div class="custom-section-head">
          <h3>${icon('user', 18)}<span>Ваш аватар</span></h3>
          <span class="hint">Виден в вашем профиле партии</span>
        </div>
        <div class="avatar-grid">${avatarHtml}</div>
      </section>
      <section class="custom-section">
        <div class="custom-section-head">
          <h3>${icon('firework', 18)}<span>Эффект победы</span></h3>
          <span class="hint">При победе в партии</span>
        </div>
        <div class="choice-grid choice-grid-effects">${effectHtml}</div>
      </section>
      <p class="hint customizer-note">Изменения сохраняются сразу и применяются к текущей партии. Набор фигур можно менять и во время анимации взятия.</p>
    </div>
  `;
}

export function updateCustomizerSelections(
  root: ParentNode,
  settings: Settings,
  pieceSet: PieceSetId,
): void {
  const values: Record<string, string> = {
    viewMode: settings.viewMode,
    pieceSet: settings.pieceSet,
    boardStyle: settings.boardStyle,
    avatar: settings.avatar,
    victoryEffect: settings.victoryEffect,
  };
  root.querySelectorAll<HTMLElement>('[data-custom]').forEach((tile) => {
    const key = tile.dataset.custom ?? '';
    const active = values[key] === tile.dataset.value;
    tile.classList.toggle('is-active', active);
    tile.setAttribute('aria-pressed', String(active));
  });
  root.querySelectorAll<HTMLImageElement>('img[data-avatar-piece]').forEach((image) => {
    const piece = image.dataset.avatarPiece;
    if (piece === 'n' || piece === 'q' || piece === 'k') {
      image.src = pieceUrl(pieceSet, 'w', piece);
    }
  });
}
