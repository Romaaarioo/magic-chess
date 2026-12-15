import { Chess, type Move } from 'chess.js';
import { SoundManager } from './audio/sound';
import { GameClock } from './core/clock';
import {
  loadSettings,
  normalizeSettings,
  resolvePlayerColor,
  saveSettings,
  type Settings,
} from './core/storage';
import {
  AVATARS,
  BOARD_STYLES,
  BOT_LEVELS,
  COLOR_NAMES,
  DEFAULT_TIME_CONTROL,
  HINT_OPTIONS,
  PIECE_SETS,
  PIECE_VALUES,
  PIECE_NAMES,
  THEMES,
  TIME_CONTROLS,
  VICTORY_EFFECTS,
  effectivePieceSet as resolveEffectivePieceSet,
  getBotLevel,
  getTheme,
  getTimeControl,
  timeControlExists,
  type AvatarId,
  type BoardStyleId,
  type BotLevelId,
  type Color,
  type GameMode,
  type PieceSetChoice,
  type PieceSetId,
  type PieceSymbol,
  type PromotionPiece,
  type Square,
  type ThemeId,
  type ThemeInfo,
  type ViewMode,
  type VictoryEffectId,
} from './core/types';
import {
  createEmptyProgress,
  createRecordId,
  loadProgress,
  normalizeProgress,
  recordGameInProgress,
  saveProgress,
  type AchievementDef,
  type GameOutcome as ProgressOutcome,
  type GameRecord,
  type ProgressData,
} from './core/progress';
import {
  delay,
  escapeHtml,
  formatClock,
  opposite,
  plural,
  randomChoice,
  safeShareUrl,
} from './core/util';
import { EngineClient } from './engine/client';
import { evaluate } from './engine/evaluate';
import type { PeerLeftReason } from './net/session';
import { OnlineSession } from './net/session';
import type { NetMessage } from './net/protocol';
import { normalizeRoomCode } from './net/protocol';
import { cloudLoad, cloudSave, formatCloudCode, generateCloudCode, normalizeCloudCode } from './net/cloud';
import { CaptureFx } from './ui/fx';
import { avatarPreviewHtml, customizerBodyHtml, updateCustomizerSelections } from './ui/customizer';
import { icon, type IconName } from './ui/icons';
import { pieceUrl, preloadPieceSet } from './ui/pieces';
import {
  cloudPanelHtml,
  formatDateTime,
  formatDuration,
  outcomeLabel,
  panelHtmlForTab,
  progressBodyHtml,
  savedGameById,
  type CloudUiState,
  type ProgressTab,
} from './ui/progress-ui';
import { helpBodyHtml, shellTemplate } from './ui/templates';
import type {
  Board3DHighlights,
  Board3DMoveInfo,
  Board3DPiece,
  Board3DStyle,
  Board3DView,
} from './ui/board3d';

type MoveSource = 'local' | 'bot' | 'remote';
type GameOutcome = 'win' | 'lose' | 'draw';
type GameOverReason =
  | 'checkmate'
  | 'stalemate'
  | 'repetition'
  | 'material'
  | 'fifty'
  | 'draw'
  | 'resign'
  | 'timeout'
  | 'agreement';

interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PromotionPiece;
}

interface GameResult {
  winner: Color | null;
  reason: GameOverReason;
  detail: string;
}

interface ModalAction {
  value: string;
  label: string;
  className?: string;
  icon?: IconName;
  autofocus?: boolean;
}

interface ModalOptions {
  title: string;
  eyebrow?: string;
  subtitle?: string;
  bodyHtml?: string;
  actions?: ModalAction[];
  className?: string;
  closable?: boolean;
  emblem?: { icon: IconName; variant?: 'win' | 'lose' | 'draw' | 'neutral' };
  onBodyClick?: (event: MouseEvent, finish: (value: string | null) => void) => void;
}

interface ConfirmOptions {
  title: string;
  text: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  icon?: IconName;
}

interface BeforeInstallPromptEvent extends Event {
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const PIECE_LABELS_RU: Record<PieceSymbol, Record<Color, string>> = {
  p: { w: 'белая пешка', b: 'чёрная пешка' },
  n: { w: 'белый конь', b: 'чёрный конь' },
  b: { w: 'белый слон', b: 'чёрный слон' },
  r: { w: 'белая ладья', b: 'чёрная ладья' },
  q: { w: 'белый ферзь', b: 'чёрный ферзь' },
  k: { w: 'белый король', b: 'чёрный король' },
};

const CONFETTI_COLORS: Record<ThemeId, string[]> = {
  magic: ['#ffd36e', '#ffe9b0', '#a77bff', '#7df2b5', '#ff9d5c', '#ffffff'],
  light: ['#0f9d8f', '#e3b25b', '#ffffff', '#7bd8cd', '#264653'],
  dark: ['#7dd3fc', '#b794ff', '#ffffff', '#f9a8d4', '#38bdf8'],
  classic: ['#d9a86c', '#8b5a33', '#f4dfbd', '#c68e55', '#7a4c2b'],
};

export class ChessApp {
  private readonly root: HTMLElement;
  private readonly engine: EngineClient;
  private readonly clock = new GameClock();
  private readonly sound = new SoundManager();
  private readonly fx: CaptureFx;

  private settings: Settings;
  private theme: ThemeInfo;
  private game: Chess = new Chess();
  private mode: GameMode = 'bot';
  private playerColor: Color = 'w';
  private localColor: Color = 'w';
  private orientation: Color = 'w';
  private selected: Square | null = null;
  private legalMoves: Move[] = [];
  private lastMove: Move | null = null;
  private result: GameResult | null = null;
  private botThinking = false;
  private hintLoading = false;
  private hintMove: { from: Square; to: Square } | null = null;
  private gameId = 0;
  private opChain: Promise<void> = Promise.resolve();
  private opPending = 0;
  private opEpoch = 0;
  private reducedMotion = false;
  private themeSwitchTimer: number | null = null;
  private progress: ProgressData = createEmptyProgress();
  private gameFlags = { castled: false, promoted: false, lostPiece: false };
  private gameStartedAt = Date.now();
  private activeTimeControlId = DEFAULT_TIME_CONTROL;
  private lastUnlockedAchievements: AchievementDef[] = [];
  private cloudPushTimer: number | null = null;
  private cloudQueue: Promise<void> = Promise.resolve();

  // Сетевая игра
  private session: OnlineSession | null = null;
  private onlineConnected = false;
  private onlineLost = false;
  private onlineRoom = '';
  private onlineHostColor: Color = 'w';
  private remoteAvatar: AvatarId | null = null;
  private onlineTimeControl = DEFAULT_TIME_CONTROL;
  private onlineRound = -1;
  private hostConfig: { hostColor: Color; timeControl: string } | null = null;
  private overlayOpen = false;
  private overlayBusy = false;
  private overlayPausedClock = false;
  private drawPending = false;
  private rematchPending = false;
  private bannerKind: 'draw' | 'rematch' | null = null;
  private rematchWaitTimer: number | null = null;

  // Модальные окна
  private activeModal: { finish: (value: string | null) => void } | null = null;
  private modalPauseActive = false;
  private modalReturnFocus: HTMLElement | null = null;

  // DOM-ссылки
  private boardEl!: HTMLDivElement;
  private squaresEl!: HTMLDivElement;
  private piecesEl!: HTMLDivElement;
  private boardFrameEl!: HTMLDivElement;
  private playerTopEl!: HTMLDivElement;
  private playerBottomEl!: HTMLDivElement;
  private statusDotEl!: HTMLSpanElement;
  private statusEyebrowEl!: HTMLSpanElement;
  private statusTitleEl!: HTMLHeadingElement;
  private statusSubEl!: HTMLParagraphElement;
  private onlineBadgeEl!: HTMLSpanElement;
  private modeBotBtn!: HTMLButtonElement;
  private modeOnlineBtn!: HTMLButtonElement;
  private settingsPanelEl!: HTMLElement;
  private actionGridEl!: HTMLDivElement;
  private movesBodyEl!: HTMLDivElement;
  private onlineBannerEl!: HTMLDivElement;
  private modalRootEl!: HTMLDivElement;
  private toastRootEl!: HTMLDivElement;
  private fxCanvasEl!: HTMLCanvasElement;
  private board3dEl!: HTMLDivElement;
  private board3dLoaderEl!: HTMLDivElement;
  private soundBtnEl!: HTMLButtonElement;
  private installBtnEl!: HTMLButtonElement;
  private overlayEl!: HTMLDivElement;
  private onlineErrorEl!: HTMLDivElement;
  private lobbyViewEl!: HTMLDivElement;
  private waitingViewEl!: HTMLDivElement;
  private joiningViewEl!: HTMLDivElement;
  private waitingCodeEl!: HTMLDivElement;
  private waitingLinkEl!: HTMLDivElement;
  private joiningEyebrowEl!: HTMLSpanElement;
  private joiningTitleEl!: HTMLHeadingElement;
  private joiningTextEl!: HTMLParagraphElement;
  private hostColorSelect!: HTMLSelectElement;
  private hostTimeSelect!: HTMLSelectElement;
  private joinCodeInput!: HTMLInputElement;
  private createRoomBtn!: HTMLButtonElement;
  private joinFormEl!: HTMLFormElement;

  // 3D-вид
  private board3d: Board3DView | null = null;
  private board3dInitPromise: Promise<boolean> | null = null;
  private viewModeRequestId = 0;
  private focused3dSquare: Square | null = null;

  private pieceEls = new Map<Square, HTMLDivElement>();
  private squareEls = new Map<Square, HTMLButtonElement>();
  private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
  private iosInstallMode = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.theme = getTheme(this.settings.theme);
    this.sound.setEnabled(this.settings.sound);
    this.sound.setTheme(this.settings.theme);
    this.engine = new EngineClient();
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    document.documentElement.dataset.theme = this.theme.id;
    this.updateMetaThemeColor();
    preloadPieceSet(this.effectivePieceSet());

    this.root.innerHTML = shellTemplate();
    this.cacheElements();
    this.fx = new CaptureFx(this.fxCanvasEl);
    this.bindEvents();
    this.applyBoardStyle();

    this.setupPwa();
    this.startBotGame(false);
    this.applyTheme(this.settings.theme, true);
    this.updateSoundButton();
    this.handleDeepLink();
    if (this.settings.viewMode === '3d') void this.setViewMode('3d');

    window.setInterval(() => this.tickClock(), 200);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionQuery.addEventListener?.('change', (event) => {
      this.reducedMotion = event.matches;
    });
  }

  private cacheElements(): void {
    const byId = <T extends HTMLElement>(id: string): T => {
      const element = this.root.querySelector<T>(`#${id}`);
      if (!element) throw new Error(`Не найден элемент #${id}`);
      return element;
    };
    this.boardEl = byId<HTMLDivElement>('board');
    this.squaresEl = byId<HTMLDivElement>('squares');
    this.piecesEl = byId<HTMLDivElement>('pieces');
    this.boardFrameEl = byId<HTMLDivElement>('board-frame');
    this.playerTopEl = byId<HTMLDivElement>('player-top');
    this.playerBottomEl = byId<HTMLDivElement>('player-bottom');
    this.statusDotEl = byId<HTMLSpanElement>('status-dot');
    this.statusEyebrowEl = byId<HTMLSpanElement>('status-eyebrow');
    this.statusTitleEl = byId<HTMLHeadingElement>('status-title');
    this.statusSubEl = byId<HTMLParagraphElement>('status-sub');
    this.onlineBadgeEl = byId<HTMLSpanElement>('online-badge');
    this.modeBotBtn = byId<HTMLButtonElement>('mode-bot');
    this.modeOnlineBtn = byId<HTMLButtonElement>('mode-online');
    this.settingsPanelEl = byId<HTMLElement>('settings-panel');
    this.actionGridEl = byId<HTMLDivElement>('action-grid');
    this.movesBodyEl = byId<HTMLDivElement>('moves-body');
    this.onlineBannerEl = byId<HTMLDivElement>('online-banner');
    this.modalRootEl = byId<HTMLDivElement>('modal-root');
    this.toastRootEl = byId<HTMLDivElement>('toast-root');
    this.fxCanvasEl = byId<HTMLCanvasElement>('fx-canvas');
    this.board3dEl = byId<HTMLDivElement>('board-3d');
    this.board3dLoaderEl = byId<HTMLDivElement>('board3d-loading');
    this.soundBtnEl = byId<HTMLButtonElement>('sound-btn');
    this.installBtnEl = byId<HTMLButtonElement>('install-btn');
    this.overlayEl = byId<HTMLDivElement>('online-overlay');
    this.onlineErrorEl = byId<HTMLDivElement>('online-error');
    this.lobbyViewEl = byId<HTMLDivElement>('online-view-lobby');
    this.waitingViewEl = byId<HTMLDivElement>('online-view-waiting');
    this.joiningViewEl = byId<HTMLDivElement>('online-view-joining');
    this.waitingCodeEl = byId<HTMLDivElement>('waiting-code');
    this.waitingLinkEl = byId<HTMLDivElement>('waiting-link');
    this.joiningEyebrowEl = byId<HTMLSpanElement>('joining-eyebrow');
    this.joiningTitleEl = byId<HTMLHeadingElement>('joining-title');
    this.joiningTextEl = byId<HTMLParagraphElement>('joining-text');
    this.hostColorSelect = byId<HTMLSelectElement>('host-color');
    this.hostTimeSelect = byId<HTMLSelectElement>('host-time');
    this.joinCodeInput = byId<HTMLInputElement>('join-code-input');
    this.createRoomBtn = byId<HTMLButtonElement>('create-room-btn');
    this.joinFormEl = byId<HTMLFormElement>('join-room-form');
  }

  private bindEvents(): void {
    this.root.addEventListener('click', this.onRootClick);
    this.root.addEventListener('change', this.onRootChange);
    this.overlayEl.addEventListener('click', this.onOverlayClick);
    this.joinFormEl.addEventListener('submit', this.onJoinSubmit);
    this.joinCodeInput.addEventListener('input', this.onJoinCodeInput);
    this.boardEl.addEventListener('click', this.onBoardClick);
    this.boardEl.addEventListener('keydown', this.onBoardKeydown);
    this.boardEl.addEventListener('focusin', this.onBoardFocusIn);
    this.board3dEl.addEventListener('keydown', this.onBoard3dKeydown);
    this.board3dEl.addEventListener('focusin', this.onBoard3dFocusIn);
    this.board3dEl.addEventListener('focusout', this.onBoard3dFocusOut);
    document.addEventListener('keydown', this.onGlobalKeydown);
    window.addEventListener('pointerdown', this.onFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', this.onFirstGesture, { capture: true });
  }

  private readonly onFirstGesture = (): void => {
    this.sound.unlock();
  };

  private readonly onRootClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    const themeButton = target.closest<HTMLElement>('[data-theme-btn]');
    if (themeButton) {
      const themeId = themeButton.dataset.themeBtn as ThemeId;
      if (THEMES.some((theme) => theme.id === themeId)) this.applyTheme(themeId);
      return;
    }
    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (!actionEl) return;
    if (actionEl.hasAttribute('disabled') || actionEl.getAttribute('aria-disabled') === 'true') return;
    this.handleAction(actionEl.dataset.action ?? '');
  };

  private readonly onRootChange = (event: Event): void => {
    const target = event.target as HTMLSelectElement | null;
    if (!target) return;
    if (target.id === 'bot-level') {
      const level = target.value as BotLevelId;
      if (!BOT_LEVELS.some((item) => item.id === level)) return;
      this.settings.botLevel = level;
      saveSettings(this.settings);
      this.renderPlayerBars();
      this.updateStatus();
      this.renderActions();
      return;
    }
    if (target.id === 'player-color') {
      const value = target.value;
      if (value === 'w' || value === 'b' || value === 'random') {
        this.settings.playerColor = value;
        saveSettings(this.settings);
        this.toast('Цвет применится в новой партии', 'info');
      }
      return;
    }
    if (target.id === 'time-control') {
      if (!timeControlExists(target.value)) return;
      this.settings.timeControl = target.value;
      saveSettings(this.settings);
      this.toast('Контроль времени применится в новой партии', 'info');
    }
  };

  private readonly onJoinCodeInput = (): void => {
    const cleaned = this.joinCodeInput.value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    if (this.joinCodeInput.value !== cleaned) this.joinCodeInput.value = cleaned;
  };

  private readonly onJoinSubmit = (event: SubmitEvent): void => {
    event.preventDefault();
    void this.startJoinFlow(this.joinCodeInput.value);
  };

  private readonly onOverlayClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    if (target === this.overlayEl) {
      this.cancelOnlineOverlay();
      return;
    }
    if (
      target.closest('#online-x') ||
      target.closest('#cancel-waiting-btn') ||
      target.closest('#cancel-joining-btn')
    ) {
      this.cancelOnlineOverlay();
      return;
    }
    if (target.closest('#create-room-btn')) {
      void this.startHostFlow();
      return;
    }
    if (target.closest('#copy-invite-btn')) {
      if (this.onlineRoom) {
        void this.copyText(this.inviteLink(this.onlineRoom), 'Ссылка-приглашение скопирована');
      }
      return;
    }
    if (target.closest('#share-invite-btn')) {
      void this.shareInvite();
    }
  };

  private readonly onGlobalKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.overlayOpen && !this.activeModal) {
      event.preventDefault();
      this.cancelOnlineOverlay();
    }
  };

  private handleAction(action: string): void {
    this.sound.unlock();
    switch (action) {
      case 'mode-bot':
        void this.switchToBot();
        break;
      case 'mode-online':
        if (this.mode === 'online') {
          if (!this.session) void this.handleAnotherOpponent();
        } else if (!this.overlayOpen) {
          this.openOnlineOverlay();
        }
        break;
      case 'sound':
        this.toggleSound();
        break;
      case 'help':
        void this.openHelp();
        break;
      case 'install':
        void this.installPwa();
        break;
      case 'customize':
        void this.openCustomizer();
        break;
      case 'progress':
        void this.openProgressModal('stats');
        break;
      case 'toggle-3d':
        void this.setViewMode(this.settings.viewMode === '3d' ? '2d' : '3d');
        break;
      case 'hint':
        void this.requestHint();
        break;
      case 'undo':
        this.undoMove();
        break;
      case 'flip':
        this.flipBoard();
        break;
      case 'draw':
        void this.handleDrawAction();
        break;
      case 'resign':
        void this.handleResignAction();
        break;
      case 'new-bot-game':
        void this.handleNewBotGame();
        break;
      case 'rematch':
        this.sendRematchOffer();
        break;
      case 'copy-link':
        if (this.onlineRoom && this.onlineConnected) {
          void this.copyText(this.inviteLink(this.onlineRoom), 'Ссылка на комнату скопирована');
        }
        break;
      case 'another-opponent':
        void this.handleAnotherOpponent();
        break;
      case 'banner-accept':
        this.handleBannerAccept();
        break;
      case 'banner-decline':
        this.handleBannerDecline();
        break;
      case 'pgn-download':
        this.downloadPgn();
        break;
      case 'pgn-copy':
        void this.copyText(this.pgnText(), 'PGN скопирован в буфер обмена');
        break;
      default:
        break;
    }
  }

  private setupPwa(): void {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    const userAgent = navigator.userAgent;
    const isIos =
      /iPad|iPhone|iPod/.test(userAgent) ||
      (userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
    if (isIos && standalone) document.documentElement.classList.add('ios-standalone');
    if (standalone) {
      this.installBtnEl.hidden = true;
    } else if (isIos) {
      this.iosInstallMode = true;
      this.installBtnEl.hidden = false;
    }
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      this.deferredInstallPrompt = event as BeforeInstallPromptEvent;
      this.installBtnEl.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      this.deferredInstallPrompt = null;
      this.installBtnEl.hidden = true;
      this.toast('Приложение установлено — можно играть с домашнего экрана', 'success');
    });
  }

  private async installPwa(): Promise<void> {
    const prompt = this.deferredInstallPrompt;
    if (!prompt) {
      if (this.iosInstallMode) await this.openInstallHelp();
      return;
    }
    this.deferredInstallPrompt = null;
    this.installBtnEl.hidden = true;
    await prompt.prompt();
    try {
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') this.toast('Устанавливаем приложение…', 'success');
    } catch {
      // Пользователь закрыл системное окно установки.
    }
  }

  private async openInstallHelp(): Promise<void> {
    await this.showModal({
      eyebrow: 'Установка приложения',
      title: 'Шахматы на iPhone',
      emblem: { icon: 'install', variant: 'neutral' },
      subtitle: 'Установите игру как PWA: она откроется на весь экран с иконки и сможет работать без интернета.',
      className: 'help-modal',
      bodyHtml: `
        <div class="help-content">
          <section>
            <h3>${icon('install', 18)}<span>Добавить на экран «Домой»</span></h3>
            <ul>
              <li>Откройте эту страницу в <strong>Safari</strong> (если открыто в другом браузере, сначала скопируйте ссылку в Safari).</li>
              <li>Нажмите кнопку <strong>«Поделиться»</strong> — квадрат со стрелкой вверх.</li>
              <li>Прокрутите меню и выберите <strong>«На экран „Домой“»</strong>, затем <strong>«Добавить»</strong>.</li>
              <li>Запускайте игру с новой иконки: она откроется без адресной строки, в полноэкранном режиме.</li>
            </ul>
          </section>
          <section>
            <h3>${icon('wifi', 18)}<span>Что работает без интернета</span></h3>
            <p>Игра с ботом, все темы оформления, звук, подсказки, отмена хода и PGN доступны офлайн после первого запуска. Для сетевой игры с другом интернет нужен обоим игрокам.</p>
          </section>
        </div>
      `,
      actions: [
        {
          value: 'close',
          label: 'Понятно',
          className: 'btn btn-primary',
          icon: 'check',
          autofocus: true,
        },
      ],
    });
  }

  private applyTheme(themeId: ThemeId, initial = false): void {
    const html = document.documentElement;
    if (!initial) html.classList.add('theme-switching');
    this.theme = getTheme(themeId);
    this.settings.theme = this.theme.id;
    html.dataset.theme = this.theme.id;
    this.updateMetaThemeColor();
    this.sound.setTheme(this.theme.id);
    preloadPieceSet(this.effectivePieceSet());
    this.updateThemeButtons();
    this.refreshPieceImages();
    if (!initial) saveSettings(this.settings);
    if (!initial) {
      this.sound.play('click');
    }
    this.renderPlayerBars();
    this.board3d?.updateAppearance(this.board3dStyle());
    if (!initial) {
      void html.offsetHeight;
      if (this.themeSwitchTimer !== null) window.clearTimeout(this.themeSwitchTimer);
      this.themeSwitchTimer = window.setTimeout(() => {
        this.themeSwitchTimer = null;
        html.classList.remove('theme-switching');
      }, 180);
    }
  }

  private updateThemeButtons(): void {
    this.root.querySelectorAll<HTMLElement>('[data-theme-btn]').forEach((button) => {
      const active = button.dataset.themeBtn === this.theme.id;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  private updateMetaThemeColor(): void {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', this.theme.metaThemeColor);
  }

  private refreshPieceImages(): void {
    const set = this.effectivePieceSet();
    for (const element of this.pieceEls.values()) {
      const image = element.querySelector<HTMLImageElement>('img');
      const color = element.dataset.color as Color | undefined;
      const type = element.dataset.type as PieceSymbol | undefined;
      if (image && color && type) {
        image.src = pieceUrl(set, color, type);
      }
    }
  }

  private effectivePieceSet(): PieceSetId {
    return resolveEffectivePieceSet(this.theme, this.settings.pieceSet);
  }

  private applyBoardStyle(): void {
    const style = this.settings.boardStyle;
    if (style === 'auto') {
      delete this.boardFrameEl.dataset.boardStyle;
    } else {
      this.boardFrameEl.dataset.boardStyle = style;
    }
  }

  private applyPieceSetChoice(choice: PieceSetChoice): void {
    this.settings.pieceSet = choice;
    saveSettings(this.settings);
    preloadPieceSet(this.effectivePieceSet());
    this.refreshPieceImages();
    this.renderPlayerBars();
    this.board3d?.updateAppearance(this.board3dStyle());
    this.sound.play('click');
  }

  private applyBoardStyleChoice(style: BoardStyleId): void {
    this.settings.boardStyle = style;
    saveSettings(this.settings);
    this.applyBoardStyle();
    this.board3d?.updateAppearance(this.board3dStyle());
    this.sound.play('click');
  }

  private applyAvatarChoice(avatarId: AvatarId): void {
    this.settings.avatar = avatarId;
    saveSettings(this.settings);
    this.renderPlayerBars();
    if (this.mode === 'online') {
      this.session?.send({ t: 'profile', avatar: avatarId });
    }
    this.sound.play('click');
  }

  private applyVictoryEffectChoice(effectId: VictoryEffectId): void {
    this.settings.victoryEffect = effectId;
    saveSettings(this.settings);
    this.sound.play('click');
  }

  private async openCustomizer(): Promise<void> {
    if (this.activeModal) return;
    const bodyHtml = customizerBodyHtml(this.settings, this.theme);
    await this.showModal({
      eyebrow: 'Оформление',
      title: 'Кастомизация',
      subtitle: 'Вид партии, набор фигур, доска, аватар и эффект победы. 3D-режим добавляет объёмную доску и разрубающие взятия.',
      bodyHtml,
      className: 'customizer-modal',
      closable: true,
      actions: [
        {
          value: 'close',
          label: 'Готово',
          className: 'btn btn-primary',
          icon: 'check',
          autofocus: true,
        },
      ],
      onBodyClick: (event) => this.handleCustomizerBodyClick(event),
    });
  }

  private handleCustomizerBodyClick(event: MouseEvent): void {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    const tile = target.closest<HTMLElement>('[data-custom]');
    if (!tile) return;
    const key = tile.dataset.custom;
    const value = tile.dataset.value;
    if (!value) return;
    if (key === 'viewMode' && (value === '2d' || value === '3d')) {
      void this.setViewMode(value as ViewMode);
    } else if (key === 'pieceSet' && (value === 'auto' || PIECE_SETS.some((set) => set.id === value))) {
      this.applyPieceSetChoice(value as PieceSetChoice);
    } else if (key === 'boardStyle' && BOARD_STYLES.some((board) => board.id === value)) {
      this.applyBoardStyleChoice(value as BoardStyleId);
    } else if (key === 'avatar' && AVATARS.some((avatar) => avatar.id === value)) {
      this.applyAvatarChoice(value as AvatarId);
    } else if (key === 'victoryEffect' && VICTORY_EFFECTS.some((effect) => effect.id === value)) {
      this.applyVictoryEffectChoice(value as VictoryEffectId);
    } else {
      return;
    }
    updateCustomizerSelections(this.modalRootEl, this.settings, this.effectivePieceSet());
  }

  private updateSoundButton(): void {
    const enabled = this.settings.sound;
    this.soundBtnEl.innerHTML = icon(enabled ? 'soundOn' : 'soundOff', 20);
    this.soundBtnEl.setAttribute('aria-pressed', String(enabled));
    this.soundBtnEl.setAttribute('aria-label', enabled ? 'Выключить звук' : 'Включить звук');
    this.soundBtnEl.title = enabled ? 'Выключить звук' : 'Включить звук';
  }

  private toggleSound(): void {
    this.settings.sound = !this.settings.sound;
    this.sound.setEnabled(this.settings.sound);
    saveSettings(this.settings);
    this.updateSoundButton();
    if (this.settings.sound) {
      this.sound.unlock();
      this.sound.play('click');
    }
  }

  // ---------------------------------------------------------------------------
  // Запуск партии и отрисовка интерфейса
  // ---------------------------------------------------------------------------

  private startBotGame(showStartSound: boolean): void {
    if (this.overlayOpen) {
      this.disposeSession(false);
      this.hideOnlineOverlay(false);
    }
    this.disposeSession(true);
    this.mode = 'bot';
    this.onlineConnected = false;
    this.onlineLost = false;
    this.onlineRoom = '';
    this.hostConfig = null;
    this.playerColor = resolvePlayerColor(this.settings.playerColor);
    this.localColor = this.playerColor;
    this.prepareNewGame(this.settings.timeControl, this.playerColor);
    if (showStartSound) this.sound.play('start');
    if (this.playerColor === 'b') this.scheduleBot(450);
  }

  private prepareNewGame(timeControlId: string, orientation: Color): void {
    this.clearRematchWait();
    this.gameId++;
    this.resetOps();
    this.engine.reset();
    this.fx.clear();
    this.clearVictoryEffects();
    this.closeActiveModalInternal(null);
    this.hideOnlineBanner();
    this.selected = null;
    this.legalMoves = [];
    this.lastMove = null;
    this.result = null;
    this.botThinking = false;
    this.hintLoading = false;
    this.hintMove = null;
    this.drawPending = false;
    this.rematchPending = false;
    this.overlayPausedClock = false;
    this.modalPauseActive = false;
    this.activeTimeControlId = timeControlId;
    this.gameFlags = { castled: false, promoted: false, lostPiece: false };
    this.gameStartedAt = Date.now();
    this.lastUnlockedAchievements = [];
    this.game = new Chess();
    const timeControl = getTimeControl(timeControlId);
    this.clock.configure(timeControl.minutes * 60_000, timeControl.increment * 1_000, 'w');
    this.orientation = orientation;
    this.rebuildBoard();
    this.renderSettingsPanel();
    this.renderAll();
  }

  private handleDeepLink(): void {
    const params = new URLSearchParams(window.location.search);
    const room = normalizeRoomCode(params.get('room') ?? '');
    if (room) this.openOnlineOverlay(room);
  }

  private getLocalColor(): Color {
    return this.mode === 'online' ? this.localColor : this.playerColor;
  }

  private visualSquares(): Square[] {
    const squares: Square[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const file = this.orientation === 'w' ? col : 7 - col;
        const rank = this.orientation === 'w' ? 8 - row : row + 1;
        squares.push(`${String.fromCharCode(97 + file)}${rank}` as Square);
      }
    }
    return squares;
  }

  private pieceCoords(square: Square): { x: number; y: number } {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    if (this.orientation === 'w') return { x: file, y: 8 - rank };
    return { x: 7 - file, y: rank - 1 };
  }

  private rebuildBoard(): void {
    const order = this.visualSquares();
    const html = order
      .map((square, index) => {
        const file = square.charCodeAt(0) - 97;
        const rank = Number(square[1]);
        const isLight = (file + rank) % 2 === 0;
        const row = Math.floor(index / 8);
        const col = index % 8;
        const labels =
          (col === 0 ? `<span class="coord coord-rank">${square[1]}</span>` : '') +
          (row === 7 ? `<span class="coord coord-file">${square[0]}</span>` : '');
        return `<button type="button" class="square ${isLight ? 'sq-light' : 'sq-dark'}" data-square="${square}" aria-label="${square}" tabindex="${index === 0 ? 0 : -1}">${labels}</button>`;
      })
      .join('');
    this.squaresEl.innerHTML = html;
    this.squareEls.clear();
    this.squaresEl.querySelectorAll<HTMLButtonElement>('.square').forEach((button) => {
      const square = button.dataset.square as Square;
      this.squareEls.set(square, button);
    });
    this.renderPositionInstant();
    this.refreshSquareLabels();
    this.updateHighlights();
    this.board3d?.setOrientation(this.orientation);
  }

  private renderPositionInstant(): void {
    this.piecesEl.innerHTML = '';
    this.pieceEls.clear();
    const board = this.game.board();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = board[row][col];
        if (!piece) continue;
        const square = `${String.fromCharCode(97 + col)}${8 - row}` as Square;
        this.createPieceElement(square, piece.color, piece.type);
      }
    }
    if (this.board3d) this.board3d.setPosition(this.board3dPieces());
  }

  private createPieceElement(square: Square, color: Color, type: PieceSymbol): HTMLDivElement {
    const element = document.createElement('div');
    element.className = `piece piece-${color}`;
    element.dataset.square = square;
    element.dataset.color = color;
    element.dataset.type = type;
    const inner = document.createElement('div');
    inner.className = 'piece-inner';
    const image = document.createElement('img');
    image.src = pieceUrl(this.effectivePieceSet(), color, type);
    image.alt = '';
    image.draggable = false;
    inner.appendChild(image);
    element.appendChild(inner);
    this.setPieceSquare(element, square);
    this.piecesEl.appendChild(element);
    this.pieceEls.set(square, element);
    return element;
  }

  private setPieceSquare(element: HTMLElement, square: Square): void {
    const { x, y } = this.pieceCoords(square);
    element.style.setProperty('--x', String(x));
    element.style.setProperty('--y', String(y));
    element.dataset.square = square;
  }

  private refreshSquareLabels(): void {
    for (const [square, element] of this.squareEls) {
      const piece = this.game.get(square);
      element.setAttribute(
        'aria-label',
        piece ? `${square}, ${PIECE_LABELS_RU[piece.type][piece.color]}` : `${square}, пусто`,
      );
    }
  }

  private renderAll(): void {
    this.renderPlayerBars();
    this.renderMoves();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();
    this.updateClocks();
    this.syncModeButtons();
  }

  private refreshInteractionUi(): void {
    this.updateStatus();
    this.renderActions();
    this.syncModeButtons();
  }

  private syncModeButtons(): void {
    const botActive = this.mode === 'bot';
    this.modeBotBtn.classList.toggle('is-active', botActive);
    this.modeBotBtn.setAttribute('aria-pressed', String(botActive));
    this.modeOnlineBtn.classList.toggle('is-active', !botActive);
    this.modeOnlineBtn.setAttribute('aria-pressed', String(!botActive));
  }

  private capturedBy(color: Color): { types: PieceSymbol[]; value: number } {
    const types: PieceSymbol[] = [];
    let value = 0;
    for (const move of this.game.history({ verbose: true }) as Move[]) {
      if (move.color === color && move.captured) {
        types.push(move.captured);
        value += PIECE_VALUES[move.captured];
      }
    }
    types.sort((a, b) => PIECE_VALUES[b] - PIECE_VALUES[a]);
    return { types, value };
  }

  private renderPlayerBars(): void {
    const topColor = opposite(this.orientation);
    const bottomColor = this.orientation;
    const renderBar = (element: HTMLDivElement, color: Color): void => {
      element.dataset.color = color;
      element.classList.toggle('is-active', !this.result && this.game.turn() === color);
      element.classList.toggle('is-self', color === this.getLocalColor());
      element.innerHTML = this.playerBarHtml(color);
    };
    renderBar(this.playerTopEl, topColor);
    renderBar(this.playerBottomEl, bottomColor);
    this.updateClocks();
  }

  private playerBarHtml(color: Color): string {
    const isLocal = color === this.getLocalColor();
    const isBot = this.mode === 'bot' && !isLocal;
    const colorWord = color === 'w' ? 'Белые' : 'Чёрные';
    let name: string;
    let meta: string;
    if (this.mode === 'bot') {
      if (isBot) {
        name = 'Бот';
        meta = `${getBotLevel(this.settings.botLevel).label} · ${COLOR_NAMES[color]}`;
      } else {
        name = 'Вы';
        meta = colorWord;
      }
    } else {
      name = isLocal ? 'Вы' : 'Соперник';
      meta = colorWord;
    }

    const captured = this.capturedBy(color);
    const opponentCaptured = this.capturedBy(opposite(color));
    const materialDiff = captured.value - opponentCaptured.value;
    const capturedImages = captured.types
      .map(
        (type) =>
      `<img src="${pieceUrl(this.effectivePieceSet(), opposite(color), type)}" alt="" draggable="false">`,
      )
      .join('');
    const material =
      materialDiff > 0 ? `<span class="material">+${materialDiff}</span>` : '';
    const capturedHtml = captured.types.length
      ? `<div class="captured" aria-label="Взятые фигуры: ${escapeHtml(
          captured.types.map((type) => PIECE_NAMES[type]).join(', '),
        )}">${capturedImages}${material}</div>`
      : `<div class="captured" aria-hidden="true">${material}</div>`;

    const clockText = this.clock.enabled ? formatClock(this.clock.remaining[color]) : '∞';
    return `
      <div class="player-main">
        ${this.playerAvatarHtml(color, isLocal, isBot)}
        <span class="player-text">
          <span class="player-name">${escapeHtml(name)}</span>
          <span class="player-meta">${escapeHtml(meta)}</span>
        </span>
      </div>
      ${capturedHtml}
      <div class="clock" aria-label="Часы игрока">${clockText}</div>
    `;
  }

  private playerAvatarHtml(color: Color, isLocal: boolean, isBot: boolean): string {
    if (isBot) {
      return `<span class="avatar avatar-${color} avatar-bot">${icon('bot', 18)}</span>`;
    }
    if (!isLocal) {
      if (this.remoteAvatar) {
        return this.avatarSpanHtml(color, this.remoteAvatar);
      }
      return `<span class="avatar avatar-${color}">${icon('user', 18)}</span>`;
    }
    return this.avatarSpanHtml(color, this.settings.avatar);
  }

  private avatarSpanHtml(color: Color, avatarId: AvatarId): string {
    const avatar = AVATARS.find((item) => item.id === avatarId) ?? AVATARS[0];
    const pieceClass = avatar.piece ? ' avatar-piece' : '';
    return `<span class="avatar avatar-${color}${pieceClass}">${avatarPreviewHtml(
      avatar.id,
      color,
      this.effectivePieceSet(),
    )}</span>`;
  }

  private updateClocks(): void {
    const updateBar = (element: HTMLDivElement, color: Color): void => {
      const clockElement = element.querySelector<HTMLElement>('.clock');
      if (!clockElement) return;
      if (!this.clock.enabled) {
        clockElement.textContent = '∞';
        clockElement.classList.remove('is-low', 'is-critical');
        clockElement.classList.add('is-casual');
        clockElement.setAttribute('aria-label', 'Без ограничения времени');
        return;
      }
      const remaining = this.clock.getRemaining(color);
      clockElement.classList.remove('is-casual');
      clockElement.classList.toggle('is-low', remaining <= 30_000);
      clockElement.classList.toggle('is-critical', remaining <= 10_000);
      clockElement.textContent = formatClock(remaining);
      clockElement.setAttribute('aria-label', `Осталось времени: ${formatClock(remaining)}`);
    };
    updateBar(this.playerTopEl, opposite(this.orientation));
    updateBar(this.playerBottomEl, this.orientation);
  }

  private tickClock(): void {
    if (this.result || !this.clock.enabled || !this.clock.active) return;
    const flagged = this.clock.flagged();
    if (flagged) {
      this.handleClockFlag(flagged);
    } else {
      this.updateClocks();
    }
  }

  private handleClockFlag(flagged: Color): void {
    if (this.result) return;
    this.clock.pause();
    const local = this.getLocalColor();
    const detail =
      flagged === local
        ? 'Ваше время вышло'
        : this.mode === 'bot'
          ? 'Время бота вышло'
          : 'Время соперника вышло';
    if (this.mode === 'online' && this.onlineConnected) {
      this.session?.send({ t: 'timeout', color: flagged });
    }
    this.finishGame({ winner: opposite(flagged), reason: 'timeout', detail });
  }

  private updateStatus(): void {
    const online = this.mode === 'online';
    const local = this.getLocalColor();
    this.statusEyebrowEl.textContent = online
      ? `Сетевая партия${this.onlineRoom ? ` · ${this.onlineRoom}` : ''}`
      : 'Партия с ботом';
    this.onlineBadgeEl.hidden = !online;
    if (online) {
      this.onlineBadgeEl.textContent = this.onlineConnected ? 'в сети' : 'не в сети';
      this.onlineBadgeEl.classList.toggle('is-off', !this.onlineConnected);
    }

    let title = 'Ваш ход';
    let sub = '';
    let dot = 'is-turn';

    if (this.result) {
      title = this.resultTitle(this.result);
      sub = `${this.result.detail} · ${this.movesLabel()}`;
      dot = 'is-over';
    } else if (online && !this.onlineConnected) {
      title = 'Связь потеряна';
      sub = 'Соперник больше не в сети. Начните новую игру или найдите другого соперника.';
      dot = 'is-off';
    } else if (online) {
      if (this.game.turn() === local) {
        title = this.game.inCheck() ? 'Вам шах!' : 'Ваш ход';
        dot = 'is-turn';
      } else {
        title = this.game.inCheck() ? 'Шах сопернику' : 'Ход соперника';
        dot = 'is-thinking';
      }
      sub = `Вы — ${COLOR_NAMES[local]} · Соперник — ${COLOR_NAMES[opposite(local)]}`;
    } else {
      if (this.game.turn() === this.playerColor) {
        title = this.game.inCheck() ? 'Вам шах!' : 'Ваш ход';
        dot = this.botThinking ? 'is-thinking' : 'is-turn';
      } else {
        title = this.botThinking ? 'Бот думает…' : 'Ход бота';
        dot = 'is-thinking';
      }
      sub = `Вы — ${COLOR_NAMES[this.playerColor]} · Бот: ${getBotLevel(this.settings.botLevel).label}`;
    }

    this.statusTitleEl.textContent = title;
    this.statusSubEl.textContent = sub;
    this.statusDotEl.className = `status-dot ${dot}`;
  }

  private resultTitle(result: GameResult): string {
    if (result.winner === null) return 'Ничья';
    return result.winner === this.getLocalColor() ? 'Победа!' : 'Поражение';
  }

  private movesLabel(): string {
    const moves = Math.ceil(this.game.history().length / 2);
    return `${moves} ${plural(moves, ['ход', 'хода', 'ходов'])}`;
  }

  private renderMoves(): void {
    const history = this.game.history({ verbose: true }) as Move[];
    if (history.length === 0) {
      this.movesBodyEl.innerHTML =
        '<p class="empty">Сделайте первый ход — партия начнётся.</p>';
      return;
    }
    let html = '';
    for (let i = 0; i < history.length; i += 2) {
      const white = history[i];
      const black = history[i + 1];
      const whiteCurrent = i === history.length - 1;
      const blackCurrent = i + 1 === history.length - 1;
      html += `<div class="move-row">
        <span class="move-no">${i / 2 + 1}.</span>
        <span class="move-cell${whiteCurrent ? ' is-current' : ''}">${escapeHtml(white.san)}</span>
        <span class="move-cell${blackCurrent ? ' is-current' : ''}">${black ? escapeHtml(black.san) : ''}</span>
      </div>`;
    }
    this.movesBodyEl.innerHTML = html;
    this.movesBodyEl.scrollTop = this.movesBodyEl.scrollHeight;
  }

  private hasPlayerMove(): boolean {
    return (this.game.history({ verbose: true }) as Move[]).some(
      (move) => move.color === this.playerColor,
    );
  }

  private renderActions(): void {
    const locked = this.opPending > 0;
    const botMode = this.mode === 'bot';
    const active = this.result === null;
    const localTurn = active && this.game.turn() === this.getLocalColor();
    const chips: { action: string; label: string; iconName: IconName; disabled: boolean; primary?: boolean; active?: boolean }[] = [];

    chips.push({
      action: 'toggle-3d',
      label: this.settings.viewMode === '3d' ? '2D-вид' : '3D-вид',
      iconName: 'cube',
      disabled: locked,
      active: this.settings.viewMode === '3d',
    });

    if (botMode) {
      const hintDisabled = !(
        active &&
        !this.botThinking &&
        !this.hintLoading &&
        !locked &&
        localTurn
      );
      chips.push({
        action: 'hint',
        label: this.hintLoading ? 'Ищу ход…' : 'Подсказка',
        iconName: 'hint',
        disabled: hintDisabled,
      });
      chips.push({
        action: 'undo',
        label: 'Отменить ход',
        iconName: 'undo',
        disabled: !(active && !this.botThinking && !this.hintLoading && !locked && this.hasPlayerMove()),
      });
      chips.push({ action: 'flip', label: 'Перевернуть', iconName: 'flip', disabled: locked });
      chips.push({
        action: 'draw',
        label: 'Ничья',
        iconName: 'draw',
        disabled: !(active && !this.botThinking && !locked && localTurn),
      });
      chips.push({ action: 'resign', label: 'Сдаться', iconName: 'flag', disabled: !active || locked });
      chips.push({ action: 'new-bot-game', label: 'Новая партия', iconName: 'plus', disabled: locked, primary: true });
    } else {
      chips.push({
        action: 'rematch',
        label: this.rematchPending ? 'Реванш отправлен…' : 'Реванш',
        iconName: 'rematch',
        disabled: !(this.onlineConnected && this.result && !this.rematchPending && !locked),
      });
      chips.push({ action: 'flip', label: 'Перевернуть', iconName: 'flip', disabled: locked });
      chips.push({
        action: 'draw',
        label: 'Ничья',
        iconName: 'draw',
        disabled: !(this.onlineConnected && active && !this.drawPending && !locked),
      });
      chips.push({
        action: 'resign',
        label: 'Сдаться',
        iconName: 'flag',
        disabled: !(this.onlineConnected && active && !locked),
      });
      chips.push({
        action: 'another-opponent',
        label: 'Другой соперник',
        iconName: 'users',
        disabled: locked,
      });
    }

    this.actionGridEl.innerHTML = chips
      .map(
        (chip) => `<button type="button" class="action-btn${chip.primary ? ' is-primary' : ''}${chip.active ? ' is-active' : ''}" data-action="${chip.action}"${chip.disabled ? ' disabled' : ''}>
          <span class="action-icon">${icon(chip.iconName, 18)}</span>
          <span class="action-label">${escapeHtml(chip.label)}</span>
        </button>`,
      )
      .join('');
  }

  private renderSettingsPanel(): void {
    if (this.mode === 'online') {
      this.settingsPanelEl.innerHTML = `
        <h3 class="panel-title">Сетевая партия</h3>
        <div class="online-room">
          <div class="online-room-row">
            <span class="mini-label">Комната</span>
            <strong class="room-code-text">${escapeHtml(this.onlineRoom || '—')}</strong>
          </div>
          <div class="conn-line${this.onlineConnected ? '' : ' is-off'}">
            ${icon('wifi', 15)}<span>${this.onlineConnected ? 'Соперник на связи' : 'Соперник не в сети'}</span>
          </div>
          ${
            this.onlineConnected
              ? `<button type="button" class="btn btn-secondary btn-small btn-block" data-action="copy-link">${icon('copy', 16)}<span>Скопировать ссылку</span></button>`
              : ''
          }
          <p class="hint">${
            this.onlineConnected
              ? 'Ходы синхронизируются автоматически. Реванш обменяет цвета игроков.'
              : 'Связь потеряна. Нажмите «Другой соперник», чтобы создать новую комнату.'
          }</p>
        </div>
      `;
      return;
    }

    const levelOptions = BOT_LEVELS.map(
      (level) =>
        `<option value="${level.id}"${level.id === this.settings.botLevel ? ' selected' : ''}>${escapeHtml(level.label)}</option>`,
    ).join('');
    const colorOptions = (
      [
        ['w', 'Белые'],
        ['b', 'Чёрные'],
        ['random', 'Случайно'],
      ] as const
    )
      .map(
        ([value, label]) =>
          `<option value="${value}"${value === this.settings.playerColor ? ' selected' : ''}>${label}</option>`,
      )
      .join('');
    const timeOptions = TIME_CONTROLS.map(
      (control) =>
        `<option value="${escapeHtml(control.id)}"${control.id === this.settings.timeControl ? ' selected' : ''} title="${escapeHtml(control.description)}">${escapeHtml(control.label)}</option>`,
    ).join('');

    this.settingsPanelEl.innerHTML = `
      <h3 class="panel-title">Настройки партии</h3>
      <div class="settings-grid">
        <label class="field">
          <span>Сложность бота</span>
          <select id="bot-level" class="select">${levelOptions}</select>
        </label>
        <label class="field">
          <span>Ваш цвет</span>
          <select id="player-color" class="select">${colorOptions}</select>
        </label>
        <label class="field field-wide">
          <span>Контроль времени</span>
          <select id="time-control" class="select">${timeOptions}</select>
        </label>
      </div>
      <p class="hint">Уровень бота меняется на лету. Цвет и время применятся в новой партии.</p>
    `;
  }

  private inviteLink(code: string): string {
    return safeShareUrl(code);
  }

  private async handleNewBotGame(): Promise<void> {
    if (this.opPending > 0) return;
    if (this.mode === 'bot' && !this.result && this.game.history().length > 0) {
      const confirmed = await this.askConfirm({
        title: 'Начать новую партию?',
        text: 'Текущая партия с ботом будет завершена.',
        confirmLabel: 'Начать заново',
        cancelLabel: 'Продолжить',
        icon: 'rematch',
      });
      if (!confirmed) return;
    }
    this.startBotGame(true);
  }

  private async openHelp(): Promise<void> {
    await this.showModal({
      eyebrow: 'Справка',
      title: 'Волшебные шахматы',
      subtitle: 'Правила, режимы и установка приложения',
      bodyHtml: helpBodyHtml(),
      className: 'help-modal',
      actions: [
        {
          value: 'close',
          label: 'Понятно',
          className: 'btn btn-primary',
          icon: 'check',
          autofocus: true,
        },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // Ходы, выбор фигур, анимации
  // ---------------------------------------------------------------------------

  private resetOps(): void {
    this.opEpoch++;
    this.opPending = 0;
    this.opChain = Promise.resolve();
  }

  private enqueueOp(task: () => Promise<void>): void {
    const epoch = this.opEpoch;
    const gameId = this.gameId;
    this.opPending++;
    this.refreshInteractionUi();
    this.opChain = this.opChain
      .then(async () => {
        if (epoch !== this.opEpoch || gameId !== this.gameId) return;
        try {
          await task();
        } catch (error) {
          console.error('Ошибка операции партии', error);
          if (epoch === this.opEpoch && gameId === this.gameId) {
            this.toast('Не удалось выполнить действие. Попробуйте ещё раз.', 'error');
          }
        }
      })
      .finally(() => {
        if (epoch !== this.opEpoch) return;
        this.opPending = Math.max(0, this.opPending - 1);
        if (this.opPending === 0 && gameId === this.gameId) this.refreshInteractionUi();
      });
  }

  private findKing(color: Color): Square | null {
    for (const square of this.squareEls.keys()) {
      const piece = this.game.get(square);
      if (piece && piece.type === 'k' && piece.color === color) return square;
    }
    return null;
  }

  private updateHighlights(): void {
    for (const [square, element] of this.squareEls) {
      element.classList.remove(
        'is-last',
        'is-selected',
        'can-move',
        'can-capture',
        'is-check',
        'hint-from',
        'hint-to',
      );
      void square;
    }
    if (this.lastMove) {
      this.squareEls.get(this.lastMove.from)?.classList.add('is-last');
      this.squareEls.get(this.lastMove.to)?.classList.add('is-last');
    }
    if (this.selected) {
      this.squareEls.get(this.selected)?.classList.add('is-selected');
      for (const move of this.legalMoves) {
        const target = this.squareEls.get(move.to);
        if (!target) continue;
        if (move.captured || move.flags.includes('e')) target.classList.add('can-capture');
        else target.classList.add('can-move');
      }
    }
    if (this.game.inCheck()) {
      const king = this.findKing(this.game.turn());
      if (king) this.squareEls.get(king)?.classList.add('is-check');
    }
    if (this.hintMove) {
      this.squareEls.get(this.hintMove.from)?.classList.add('hint-from');
      this.squareEls.get(this.hintMove.to)?.classList.add('hint-to');
    }
    this.updatePieceSelection();
    this.board3d?.setHighlights(this.board3dHighlights());
  }

  private updatePieceSelection(): void {
    const checkedKing = this.game.inCheck() ? this.findKing(this.game.turn()) : null;
    for (const [square, element] of this.pieceEls) {
      element.classList.toggle('is-selected', square === this.selected);
      element.classList.toggle('is-checked', square === checkedKing);
    }
  }

  private selectSquare(square: Square): void {
    if (!this.game.get(square)) return;
    this.selected = square;
    this.legalMoves = this.game.moves({ square, verbose: true }) as Move[];
    this.hintMove = null;
    this.sound.play('select');
    this.updateHighlights();
  }

  private clearSelection(): void {
    this.selected = null;
    this.legalMoves = [];
    this.updateHighlights();
  }

  private isInteractionBlocked(): boolean {
    return (
      this.opPending > 0 ||
      this.activeModal !== null ||
      this.overlayOpen ||
      this.result !== null
    );
  }

  private readonly onBoardClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    const button = target.closest<HTMLButtonElement>('.square');
    if (!button) return;
    const square = button.dataset.square as Square | undefined;
    if (square) this.handleSquareTap(square);
  };

  private handleSquareTap(square: Square): void {
    if (this.isInteractionBlocked()) return;
    if (this.mode === 'bot') {
      if (this.botThinking || this.game.turn() !== this.playerColor) return;
    } else {
      if (!this.onlineConnected || this.onlineLost || this.game.turn() !== this.localColor) return;
    }

    const piece = this.game.get(square);
    const target = this.legalMoves.find((move) => move.to === square);
    if (this.selected && target) {
      const from = this.selected;
      const promotionMoves = this.legalMoves.filter(
        (move) => move.to === square && Boolean(move.promotion),
      );
      if (promotionMoves.length > 0) {
        void this.handlePromotion(from, square);
        return;
      }
      this.submitLocalMove({ from, to: square });
      return;
    }
    if (piece && piece.color === this.game.turn()) {
      if (this.selected === square) {
        this.clearSelection();
        this.sound.play('click');
      } else {
        this.selectSquare(square);
      }
      return;
    }
    if (this.selected) this.clearSelection();
  }

  private submitLocalMove(input: MoveInput): void {
    if (this.opPending > 0 || this.result) return;
    this.selected = null;
    this.legalMoves = [];
    this.hintMove = null;
    this.updateHighlights();
    this.enqueueOp(async () => {
      if (this.mode === 'bot') {
        if (this.game.turn() !== this.playerColor) return;
      } else if (!this.onlineConnected || this.game.turn() !== this.localColor) {
        return;
      }
      await this.applyMove(input, 'local');
    });
  }

  private async handlePromotion(from: Square, to: Square): Promise<void> {
    const gameId = this.gameId;
    const fen = this.game.fen();
    const piece = this.game.get(from);
    if (!piece) return;
    const choice = await this.promptPromotion(piece.color);
    if (!choice) return;
    if (gameId !== this.gameId || this.result || this.game.fen() !== fen) return;
    this.submitLocalMove({ from, to, promotion: choice });
  }

  private readonly onBoardFocusIn = (event: FocusEvent): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    const button = target.closest<HTMLButtonElement>('.square');
    if (button) this.setRovingSquare(button);
  };

  private setRovingSquare(active: HTMLButtonElement): void {
    for (const button of this.squareEls.values()) {
      button.tabIndex = button === active ? 0 : -1;
    }
  }

  private readonly onBoardKeydown = (event: KeyboardEvent): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== 'function') return;
    const button = target.closest<HTMLButtonElement>('.square');
    if (!button) return;
    const key = event.key;
    if (!key.startsWith('Arrow')) return;
    event.preventDefault();

    const square = button.dataset.square as Square;
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square[1]);
    let col = file;
    let row = 8 - rank;
    if (this.orientation === 'b') {
      col = 7 - col;
      row = 7 - row;
    }
    if (key === 'ArrowLeft') col--;
    else if (key === 'ArrowRight') col++;
    else if (key === 'ArrowUp') row--;
    else if (key === 'ArrowDown') row++;
    else return;
    if (col < 0 || col > 7 || row < 0 || row > 7) return;
    if (this.orientation === 'b') {
      col = 7 - col;
      row = 7 - row;
    }
    const targetSquare = `${String.fromCharCode(97 + col)}${8 - row}` as Square;
    const targetButton = this.squareEls.get(targetSquare);
    if (!targetButton) return;
    this.setRovingSquare(targetButton);
    targetButton.focus();
  };

  private detectTerminal(): GameResult | null {
    if (!this.game.isGameOver()) return null;
    const turn = this.game.turn();
    if (this.game.isCheckmate()) {
      return { winner: opposite(turn), reason: 'checkmate', detail: 'Мат' };
    }
    if (this.game.isStalemate()) {
      return { winner: null, reason: 'stalemate', detail: 'Пат' };
    }
    if (this.game.isInsufficientMaterial()) {
      return { winner: null, reason: 'material', detail: 'Недостаточно материала' };
    }
    if (this.game.isThreefoldRepetition()) {
      return { winner: null, reason: 'repetition', detail: 'Троекратное повторение позиции' };
    }
    if (this.game.isDrawByFiftyMoves()) {
      return { winner: null, reason: 'fifty', detail: 'Правило 50 ходов' };
    }
    if (this.game.isDraw()) {
      return { winner: null, reason: 'draw', detail: 'Ничья' };
    }
    return null;
  }

  private pauseClockIfCovered(terminal: boolean): void {
    if (terminal || !this.clock.enabled || !this.clock.active) return;
    if (this.mode === 'bot' && (this.overlayOpen || this.activeModal)) {
      this.clock.pause();
      if (this.overlayOpen) this.overlayPausedClock = true;
      if (this.activeModal) this.modalPauseActive = true;
    }
  }

  private async applyMove(input: MoveInput, source: MoveSource): Promise<boolean> {
    if (this.result) return false;
    const gameId = this.gameId;
    let move: Move;
    try {
      move = this.game.move(input);
    } catch {
      return false;
    }
    if (!move) return false;

    this.selected = null;
    this.legalMoves = [];
    this.hintMove = null;
    this.lastMove = move;
    this.updateGameFlags(move);

    if (source === 'local' && this.mode === 'online') {
      this.session?.send({
        t: 'move',
        from: move.from,
        to: move.to,
        promotion: move.promotion as PromotionPiece | undefined,
      });
    }

    const terminal = this.detectTerminal();
    if (this.clock.enabled) {
      this.clock.sync();
      this.clock.addIncrement(move.color);
      if (terminal) this.clock.pause();
      else this.clock.setActive(this.game.turn());
      this.pauseClockIfCovered(Boolean(terminal));
    }

    this.renderPlayerBars();
    this.renderMoves();
    this.updateClocks();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();

    await this.animateMove(move, gameId);
    if (gameId !== this.gameId) return false;

    this.refreshSquareLabels();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();
    this.updateClocks();
    if (this.result) return true;
    if (terminal) {
      this.finishGame(terminal);
      return true;
    }
    if (this.game.inCheck()) this.sound.play('check');
    if (this.mode === 'bot' && this.game.turn() !== this.playerColor) this.scheduleBot();
    return true;
  }

  private async animateMove(move: Move, gameId: number): Promise<void> {
    const reduced = this.reducedMotion;
    const isEnPassant = move.flags.includes('e');
    const isCapture = Boolean(move.captured) || isEnPassant;
    const isCastle = move.flags.includes('k') || move.flags.includes('q');
    const attacker = this.pieceEls.get(move.from);
    const capturedSquare: Square | null = isEnPassant
      ? (`${move.to[0]}${move.from[1]}` as Square)
      : move.captured
        ? move.to
        : null;
    const victim = capturedSquare ? this.pieceEls.get(capturedSquare) : undefined;
    const victimImage = victim?.querySelector<HTMLImageElement>('img') ?? null;
    const slideMs = reduced ? 30 : isCapture ? 220 : 175;

    if (this.settings.viewMode === '3d' && this.board3d) {
      const info: Board3DMoveInfo = {
        from: move.from,
        to: move.to,
        color: move.color,
        piece: move.piece,
        captured: move.captured,
        promotion: move.promotion,
        flags: move.flags,
      };
      this.sound.play(isCastle ? 'castle' : 'move');
      await this.board3d.animateMove(info, {
        reducedMotion: reduced,
        onImpact: () => this.sound.play('capture'),
        onPromote: () => this.sound.play('promote'),
      });
      if (gameId !== this.gameId) return;
      return;
    }

    if (!attacker) {
      await delay(slideMs);
      if (gameId === this.gameId) this.renderPositionInstant();
      return;
    }

    if (victim) victim.classList.add('is-doomed');
    this.pieceEls.delete(move.from);
    this.pieceEls.set(move.to, attacker);
    attacker.style.zIndex = isCapture ? '8' : '5';
    attacker.style.transitionDuration = `${slideMs}ms`;
    this.setPieceSquare(attacker, move.to);

    if (isCastle) {
      const rank = move.color === 'w' ? '1' : '8';
      const rookFrom = (move.flags.includes('k') ? `h${rank}` : `a${rank}`) as Square;
      const rookTo = (move.flags.includes('k') ? `f${rank}` : `d${rank}`) as Square;
      const rook = this.pieceEls.get(rookFrom);
      if (rook) {
        this.pieceEls.delete(rookFrom);
        this.pieceEls.set(rookTo, rook);
        rook.style.zIndex = '4';
        rook.style.transitionDuration = `${slideMs}ms`;
        this.setPieceSquare(rook, rookTo);
      }
    }

    this.sound.play(isCastle ? 'castle' : 'move');
    await delay(slideMs);
    if (gameId !== this.gameId) return;

    if (isCapture) {
      const rect = this.squareEls.get(move.to)?.getBoundingClientRect();
      if (victim) victim.remove();
      if (capturedSquare && capturedSquare !== move.to) this.pieceEls.delete(capturedSquare);
      const inner = attacker.querySelector<HTMLElement>('.piece-inner');
      if (inner) {
        inner.classList.remove('is-striking');
        void inner.offsetWidth;
        inner.classList.add('is-striking');
        window.setTimeout(() => inner.classList.remove('is-striking'), 600);
      }
      if (rect) {
        this.fx.burst({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
          size: rect.width,
          image: victimImage,
          theme: this.theme.id,
          pieceColor: move.color === 'w' ? 'b' : 'w',
          pieceType: (move.captured ?? 'p') as PieceSymbol,
          reduced,
        });
        if (!reduced) this.shakeBoard();
      }
      this.sound.play('capture');
      await delay(reduced ? 80 : 360);
    } else {
      await delay(reduced ? 10 : 25);
    }
    if (gameId !== this.gameId) return;

    if (move.promotion) {
      const image = attacker.querySelector<HTMLImageElement>('img');
      if (image) image.src = pieceUrl(this.effectivePieceSet(), move.color, move.promotion);
      attacker.dataset.type = move.promotion;
      attacker.classList.remove('is-promoting');
      void attacker.offsetWidth;
      attacker.classList.add('is-promoting');
      window.setTimeout(() => attacker.classList.remove('is-promoting'), 750);
      this.sound.play('promote');
    }
    attacker.style.zIndex = '';
  }

  private shakeBoard(): void {
    this.boardFrameEl.classList.remove('fx-shake');
    void this.boardFrameEl.offsetWidth;
    this.boardFrameEl.classList.add('fx-shake');
    window.setTimeout(() => this.boardFrameEl.classList.remove('fx-shake'), 430);
  }

  private scheduleBot(delayMs = 340): void {
    const gameId = this.gameId;
    window.setTimeout(() => {
      if (gameId !== this.gameId || this.mode !== 'bot' || this.result) return;
      if (this.botThinking) return;
      if (this.game.turn() === this.playerColor) return;
      void this.performBotMove(gameId);
    }, delayMs);
  }

  private async performBotMove(gameId: number): Promise<void> {
    if (gameId !== this.gameId || this.mode !== 'bot' || this.result || this.botThinking) return;
    this.botThinking = true;
    this.hintMove = null;
    this.updateHighlights();
    this.refreshInteractionUi();
    const fen = this.game.fen();
    const level = getBotLevel(this.settings.botLevel);
    try {
      const result = await this.engine.analyze(fen, {
        maxDepth: level.maxDepth,
        timeMs: level.timeMs,
        margin: level.margin,
      });
      if (gameId !== this.gameId || this.mode !== 'bot' || this.result) return;
      if (!result.best) {
        this.botThinking = false;
        this.refreshInteractionUi();
        return;
      }
      if (this.game.turn() === this.playerColor || this.game.fen() !== fen) {
        this.botThinking = false;
        this.refreshInteractionUi();
        return;
      }
      this.botThinking = false;
      const best = result.best;
      this.enqueueOp(async () => {
        if (gameId !== this.gameId || this.mode !== 'bot' || this.result) return;
        if (this.game.turn() === this.playerColor || this.game.fen() !== fen) return;
        await this.applyMove(
          {
            from: best.from as Square,
            to: best.to as Square,
            promotion: best.promotion,
          },
          'bot',
        );
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'cancelled') return;
      if (gameId === this.gameId && this.mode === 'bot' && !this.result) {
        this.botThinking = false;
        this.toast('Бот не смог сделать ход. Начните новую партию.', 'error');
        this.refreshInteractionUi();
      }
    }
  }

  private async requestHint(): Promise<void> {
    if (this.mode !== 'bot' || this.result || this.opPending > 0 || this.botThinking) return;
    if (this.hintLoading || this.overlayOpen || this.activeModal) return;
    if (this.game.turn() !== this.playerColor) return;
    const gameId = this.gameId;
    const fen = this.game.fen();
    this.hintLoading = true;
    this.hintMove = null;
    this.updateHighlights();
    this.refreshInteractionUi();
    try {
      const result = await this.engine.analyze(fen, HINT_OPTIONS);
      if (gameId !== this.gameId || !result.best || this.result) return;
      if (this.game.fen() !== fen) return;
      this.hintMove = { from: result.best.from as Square, to: result.best.to as Square };
      this.updateHighlights();
      this.toast(`Подсказка: ${result.best.san}`, 'info');
    } catch (error) {
      if (
        gameId === this.gameId &&
        !this.result &&
        !(error instanceof Error && error.message === 'cancelled')
      ) {
        this.toast('Не удалось подсказать ход. Попробуйте ещё раз.', 'error');
      }
    } finally {
      if (gameId === this.gameId) {
        this.hintLoading = false;
        this.refreshInteractionUi();
      }
    }
  }

  private undoMove(): void {
    if (this.mode !== 'bot' || this.result || this.opPending > 0 || this.botThinking || this.hintLoading) {
      return;
    }
    const history = this.game.history({ verbose: true }) as Move[];
    if (!history.some((move) => move.color === this.playerColor)) return;
    const removeCount = Math.min(2, history.length);
    for (let i = 0; i < removeCount; i++) this.game.undo();
    this.recomputeGameFlags();
    this.selected = null;
    this.legalMoves = [];
    this.hintMove = null;
    const after = this.game.history({ verbose: true }) as Move[];
    this.lastMove = after.length > 0 ? after[after.length - 1] : null;
    if (this.clock.enabled) this.clock.setActive(this.game.turn());
    this.renderPositionInstant();
    this.refreshSquareLabels();
    this.renderPlayerBars();
    this.renderMoves();
    this.updateHighlights();
    this.refreshInteractionUi();
    this.updateClocks();
    this.sound.play('click');
    if (this.game.turn() !== this.playerColor) this.scheduleBot(250);
  }

  private flipBoard(): void {
    if (this.opPending > 0 || this.overlayOpen) return;
    this.orientation = opposite(this.orientation);
    this.rebuildBoard();
    this.renderPlayerBars();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();
    this.updateClocks();
    this.sound.play('click');
  }

  private updateGameFlags(move: Move): void {
    const local = this.getLocalColor();
    if (move.color === local) {
      if (move.flags.includes('k') || move.flags.includes('q')) this.gameFlags.castled = true;
      if (move.promotion) this.gameFlags.promoted = true;
    } else if (move.captured) {
      this.gameFlags.lostPiece = true;
    }
  }

  private recomputeGameFlags(): void {
    this.gameFlags = { castled: false, promoted: false, lostPiece: false };
    for (const move of this.game.history({ verbose: true }) as Move[]) {
      this.updateGameFlags(move);
    }
  }

  private recordFinishedGame(result: GameResult): void {
    const history = this.game.history({ verbose: true }) as Move[];
    const local = this.getLocalColor();
    const record: GameRecord = {
      id: createRecordId(),
      date: new Date().toISOString(),
      mode: this.mode,
      outcome: this.outcomeForResult(result) as ProgressOutcome,
      reason: result.reason,
      detail: result.detail,
      playerColor: local,
      opponentLabel:
        this.mode === 'bot' ? `Бот · ${getBotLevel(this.settings.botLevel).label}` : 'Соперник',
      botLevel: this.mode === 'bot' ? this.settings.botLevel : undefined,
      room: this.mode === 'online' ? this.onlineRoom : undefined,
      timeControl: getTimeControl(this.activeTimeControlId).label,
      moves: this.game.history(),
      pgn: this.pgnText(),
      playerMoves: history.filter((move) => move.color === local).length,
      totalMoves: history.length,
      durationSeconds: Math.max(0, Math.round((Date.now() - this.gameStartedAt) / 1000)),
      castled: this.gameFlags.castled,
      promoted: this.gameFlags.promoted,
      lostPiece: this.gameFlags.lostPiece,
    };
    this.lastUnlockedAchievements = recordGameInProgress(this.progress, record);
    saveProgress(this.progress);
    this.scheduleCloudPush();
  }

  private outcomeForResult(result: GameResult): GameOutcome {
    if (result.winner === null) return 'draw';
    return result.winner === this.getLocalColor() ? 'win' : 'lose';
  }

  private finishGame(result: GameResult): void {
    if (this.result) return;
    this.result = result;
    this.clock.pause();
    this.clearRematchWait();
    this.selected = null;
    this.legalMoves = [];
    this.hintMove = null;
    this.hintLoading = false;
    this.botThinking = false;
    this.drawPending = false;
    this.rematchPending = false;
    this.engine.reset();
    this.hideOnlineBanner();
    this.closeActiveModalInternal(null);
    this.refreshSquareLabels();
    this.renderPlayerBars();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();
    this.updateClocks();
    this.recordFinishedGame(result);
    const outcome = this.outcomeForResult(result);
    this.sound.play(outcome === 'win' ? 'win' : outcome === 'lose' ? 'lose' : 'draw');
    if (outcome === 'win') this.launchVictoryEffect();
    void this.openResultModal();
  }

  private async openResultModal(): Promise<void> {
    const result = this.result;
    if (!result) return;
    const outcome = this.outcomeForResult(result);
    const botMode = this.mode === 'bot';
    const moves = Math.ceil(this.game.history().length / 2);
    const colorWord = this.getLocalColor() === 'w' ? 'Белые' : 'Чёрные';
    const modeLine = botMode
      ? `Бот · ${getBotLevel(this.settings.botLevel).label}`
      : `Комната ${this.onlineRoom || '—'}`;
    const achievementsHtml =
      this.lastUnlockedAchievements.length > 0
        ? `<div class="result-achievements">
            <span class="result-ach-title">${icon('trophy', 15)} Новые достижения</span>
            <div class="result-ach-list">${this.lastUnlockedAchievements
              .map(
                (achievement) =>
                  `<span class="result-ach-chip">${icon(achievement.icon, 14)} ${escapeHtml(achievement.title)}</span>`,
              )
              .join('')}</div>
          </div>`
        : '';
    const bodyHtml = `
      <div class="result-stats">
        <div class="result-stat"><span>Ходов</span><strong>${moves}</strong></div>
        <div class="result-stat"><span>Ваш цвет</span><strong>${colorWord}</strong></div>
        <div class="result-stat"><span>${botMode ? 'Соперник' : 'Партия'}</span><strong>${escapeHtml(modeLine)}</strong></div>
      </div>
      ${achievementsHtml}
    `;
    const actions: ModalAction[] = botMode
      ? [
          {
            value: 'new',
            label: 'Новая партия',
            className: 'btn btn-primary',
            icon: 'plus',
            autofocus: true,
          },
          { value: 'close', label: 'Закрыть', className: 'btn btn-ghost' },
        ]
      : [
          {
            value: 'rematch',
            label: 'Реванш',
            className: 'btn btn-primary',
            icon: 'rematch',
            autofocus: true,
          },
          { value: 'close', label: 'Закрыть', className: 'btn btn-ghost' },
        ];
    const value = await this.showModal({
      eyebrow: botMode ? 'Партия с ботом' : 'Сетевая партия',
      title: this.resultTitle(result),
      subtitle: result.detail,
      bodyHtml,
      actions,
      className: 'result-modal',
      emblem: {
        icon: outcome === 'win' ? 'trophy' : outcome === 'lose' ? 'flag' : 'draw',
        variant: outcome,
      },
      closable: true,
    });
    if (value === 'new') {
      this.startBotGame(true);
    } else if (value === 'rematch') {
      this.sendRematchOffer();
    }
  }

  private clearVictoryEffects(): void {
    document
      .querySelectorAll('.confetti-piece, .firework, .victory-sparkle')
      .forEach((element) => element.remove());
  }

  private launchVictoryEffect(): void {
    if (this.reducedMotion) return;
    const effect = this.settings.victoryEffect;
    if (effect === 'none') return;
    const colors = CONFETTI_COLORS[this.settings.theme];
    if (effect === 'confetti') this.launchConfetti(colors);
    else if (effect === 'fireworks') this.launchFireworks(colors);
    else if (effect === 'sparkles') this.launchSparkles(colors);
  }

  private launchConfetti(colors: string[]): void {
    for (let i = 0; i < 46; i++) {
      const piece = document.createElement('i');
      piece.className = 'confetti-piece';
      piece.style.left = `${Math.random() * 100}vw`;
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.width = `${6 + Math.random() * 7}px`;
      piece.style.height = `${8 + Math.random() * 9}px`;
      piece.style.animationDelay = `${Math.random() * 0.35}s`;
      piece.style.animationDuration = `${1.7 + Math.random() * 1.3}s`;
      piece.style.setProperty('--drift', `${Math.random() * 180 - 90}px`);
      piece.style.setProperty('--rot', `${Math.random() * 900 - 450}deg`);
      document.body.appendChild(piece);
      window.setTimeout(() => piece.remove(), 3800);
    }
  }

  private launchFireworks(colors: string[]): void {
    const bursts = 5;
    for (let b = 0; b < bursts; b++) {
      const container = document.createElement('div');
      container.className = 'firework';
      const size = 170 + Math.random() * 100;
      container.style.left = `${Math.round(14 + Math.random() * 72)}vw`;
      container.style.top = `${Math.round(14 + Math.random() * 44)}vh`;
      container.style.setProperty('--fw-size', `${Math.round(size)}px`);
      container.style.setProperty('--delay', `${(b * 0.16).toFixed(2)}s`);
      const colorA = colors[(b + 1) % colors.length];
      const colorB = colors[(b + 2) % colors.length];
      container.style.setProperty('--fw-a', colorA);
      container.style.setProperty('--fw-b', colorB);
      const rays = 14;
      for (let i = 0; i < rays; i++) {
        const ray = document.createElement('i');
        ray.style.setProperty('--angle', `${Math.round((360 / rays) * i + (Math.random() * 14 - 7))}deg`);
        ray.style.setProperty('--dist', `${Math.round(size * (0.32 + Math.random() * 0.12))}px`);
        ray.style.setProperty('--len', `${Math.round(8 + Math.random() * 8)}px`);
        ray.style.setProperty('--ray-color', i % 2 === 0 ? colorA : colorB);
        container.appendChild(ray);
      }
      document.body.appendChild(container);
      window.setTimeout(() => container.remove(), 2800);
    }
  }

  private launchSparkles(colors: string[]): void {
    const glyphs = ['✦', '✧', '⟡', '✶', '✴', '⋆'];
    for (let i = 0; i < 32; i++) {
      const sparkle = document.createElement('span');
      sparkle.className = 'victory-sparkle';
      sparkle.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      sparkle.style.left = `${Math.round(12 + Math.random() * 76)}vw`;
      sparkle.style.top = `${Math.round(16 + Math.random() * 58)}vh`;
      sparkle.style.color = colors[Math.floor(Math.random() * colors.length)];
      sparkle.style.fontSize = `${Math.round(14 + Math.random() * 20)}px`;
      sparkle.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 150)}px`);
      sparkle.style.setProperty('--dy', `${Math.round(-40 - Math.random() * 120)}px`);
      sparkle.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 180)}deg`);
      sparkle.style.setProperty('--delay', `${(Math.random() * 0.7).toFixed(2)}s`);
      document.body.appendChild(sparkle);
      window.setTimeout(() => sparkle.remove(), 3200);
    }
  }

  private async handleDrawAction(): Promise<void> {
    if (this.opPending > 0 || this.result) return;
    if (this.mode === 'bot') {
      if (this.botThinking || this.game.turn() !== this.playerColor) return;
      const history = this.game.history();
      const accepted =
        this.game.isInsufficientMaterial() ||
        (history.length >= 30 && Math.abs(evaluate(this.game)) <= 80);
      if (accepted) {
        this.finishGame({ winner: null, reason: 'agreement', detail: 'Ничья по соглашению' });
      } else {
        this.sound.play('click');
        this.toast('Бот отклонил ничью: он не считает позицию равной', 'info');
      }
      return;
    }
    if (!this.onlineConnected || this.drawPending) return;
    this.drawPending = true;
    this.session?.send({ t: 'draw-offer' });
    this.toast('Предложение ничьей отправлено', 'info');
    this.refreshInteractionUi();
  }

  private async handleResignAction(): Promise<void> {
    if (this.opPending > 0 || this.result) return;
    if (this.mode === 'online' && (!this.onlineConnected || !this.session)) return;
    const confirmed = await this.askConfirm({
      title: 'Сдаться?',
      text:
        this.mode === 'online'
          ? 'Соперник получит победу, а сетевая партия завершится.'
          : 'Партия завершится вашим поражением.',
      confirmLabel: 'Сдаться',
      cancelLabel: 'Продолжить игру',
      danger: true,
      icon: 'flag',
    });
    if (!confirmed || this.result) return;
    const local = this.getLocalColor();
    if (this.mode === 'online') {
      if (!this.onlineConnected || !this.session) return;
      this.session.send({ t: 'resign' });
    }
    this.finishGame({ winner: opposite(local), reason: 'resign', detail: 'Вы сдались' });
  }

  // ---------------------------------------------------------------------------
  // Прогресс, достижения, облако и архив партий
  // ---------------------------------------------------------------------------

  private scheduleCloudPush(delayMs = 1000): void {
    const code = normalizeCloudCode(this.settings.cloudCode);
    if (!code) return;
    if (this.cloudPushTimer !== null) window.clearTimeout(this.cloudPushTimer);
    this.cloudPushTimer = window.setTimeout(() => {
      this.cloudPushTimer = null;
      void this.queueCloudUpload();
    }, delayMs);
  }

  private cancelCloudPush(): void {
    if (this.cloudPushTimer !== null) {
      window.clearTimeout(this.cloudPushTimer);
      this.cloudPushTimer = null;
    }
  }

  private queueCloudUpload(): Promise<boolean> {
    const run = this.cloudQueue.then(async () => {
      const code = normalizeCloudCode(this.settings.cloudCode);
      if (!code) throw new Error('cloud-disconnected');
      await cloudSave(code, this.progress);
    });
    this.cloudQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run.then(
      () => true,
      () => false,
    );
  }

  private hasLocalProgress(): boolean {
    return (
      this.progress.stats.games > 0 ||
      this.progress.games.length > 0 ||
      Object.keys(this.progress.achievements).length > 0
    );
  }

  private cloudNotice(
    message: string,
    messageKind: CloudUiState['messageKind'] = 'info',
  ): CloudUiState {
    return { busy: false, message, messageKind };
  }

  private cloudErrorMessage(error: unknown): string {
    if (error instanceof Error && error.message === 'cloud-corrupt') {
      return 'Облачное сохранение повреждено или несовместимо.';
    }
    return 'Не удалось связаться с облаком. Проверьте интернет и попробуйте ещё раз.';
  }

  private cloudConfirmText(remote: ProgressData): string {
    const unlocked = Object.keys(remote.achievements).length;
    const games = remote.stats.games;
    return `В облаке: ${games} ${plural(games, ['партия', 'партии', 'партий'])} и ${unlocked} ${plural(
      unlocked,
      ['достижение', 'достижения', 'достижений'],
    )}. Текущие статистика, достижения и архив партий на этом устройстве будут заменены.`;
  }

  private async cloudPullFlow(): Promise<void> {
    const code = normalizeCloudCode(this.settings.cloudCode);
    if (!code) {
      await this.openProgressModal('cloud', this.cloudNotice('Облако не подключено.', 'error'));
      return;
    }
    this.toast('Загружаем сохранение из облака…', 'info');
    let remote: ProgressData | null;
    try {
      remote = await cloudLoad(code);
    } catch (error) {
      await this.openProgressModal('cloud', this.cloudNotice(this.cloudErrorMessage(error), 'error'));
      return;
    }
    if (!remote) {
      await this.openProgressModal(
        'cloud',
        this.cloudNotice(
          'В облаке пока нет сохранения для этого кода. Нажмите «Синхронизировать», чтобы создать его.',
          'info',
        ),
      );
      return;
    }
    if (this.hasLocalProgress()) {
      const confirmed = await this.askConfirm({
        title: 'Загрузить сохранение из облака?',
        text: this.cloudConfirmText(remote),
        confirmLabel: 'Загрузить',
        cancelLabel: 'Отмена',
        danger: true,
        icon: 'cloud',
      });
      if (!confirmed) {
        await this.openProgressModal(
          'cloud',
          this.cloudNotice('Загрузка отменена. Данные на устройстве не изменены.', 'info'),
        );
        return;
      }
    }
    this.cancelCloudPush();
    this.progress = remote;
    saveProgress(this.progress);
    this.lastUnlockedAchievements = [];
    await this.openProgressModal(
      'cloud',
      this.cloudNotice('Данные загружены из облака.', 'success'),
    );
  }

  private async cloudConnectFlow(rawCode: string): Promise<void> {
    const code = normalizeCloudCode(rawCode);
    if (!code) {
      await this.openProgressModal(
        'cloud',
        this.cloudNotice(
          'Неверный код синхронизации. Нужно 20 символов: буквы и цифры без I, O, 0 и 1.',
          'error',
        ),
      );
      return;
    }
    this.toast('Подключаемся к облаку…', 'info');
    let remote: ProgressData | null;
    try {
      remote = await cloudLoad(code);
    } catch (error) {
      await this.openProgressModal('cloud', this.cloudNotice(this.cloudErrorMessage(error), 'error'));
      return;
    }
    if (!remote) {
      await this.openProgressModal(
        'cloud',
        this.cloudNotice(
          'Сохранение с таким кодом не найдено. Проверьте код и попробуйте снова.',
          'error',
        ),
      );
      return;
    }
    if (this.hasLocalProgress()) {
      const confirmed = await this.askConfirm({
        title: 'Подключиться к этому облаку?',
        text: this.cloudConfirmText(remote),
        confirmLabel: 'Подключиться',
        cancelLabel: 'Отмена',
        danger: true,
        icon: 'cloud',
      });
      if (!confirmed) {
        await this.openProgressModal(
          'cloud',
          this.cloudNotice('Подключение отменено. Локальные данные не изменены.', 'info'),
        );
        return;
      }
    }
    this.cancelCloudPush();
    this.settings.cloudCode = code;
    saveSettings(this.settings);
    this.progress = remote;
    saveProgress(this.progress);
    this.lastUnlockedAchievements = [];
    await this.openProgressModal(
      'cloud',
      this.cloudNotice('Облако подключено. Данные загружены на устройство.', 'success'),
    );
  }

  private async runCloudPanelAction(
    action: 'cloud-create' | 'cloud-sync' | 'cloud-disconnect',
    cloud: CloudUiState,
    refresh: () => void,
  ): Promise<void> {
    if (action === 'cloud-disconnect') {
      this.cancelCloudPush();
      this.settings.cloudCode = '';
      saveSettings(this.settings);
      cloud.busy = false;
      cloud.message = 'Облако отключено. Локальные данные остались на устройстве.';
      cloud.messageKind = 'info';
      refresh();
      return;
    }
    if (cloud.busy) return;
    if (action === 'cloud-create') {
      const code = normalizeCloudCode(generateCloudCode());
      if (!code) {
        cloud.message = 'Не удалось создать код синхронизации. Попробуйте ещё раз.';
        cloud.messageKind = 'error';
        refresh();
        return;
      }
      this.cancelCloudPush();
      this.settings.cloudCode = code;
      saveSettings(this.settings);
      cloud.busy = true;
      cloud.message = 'Создаём облачный код и сохраняем снимок…';
      cloud.messageKind = 'info';
      refresh();
      try {
        await cloudSave(code, this.progress);
        cloud.message = 'Облачный код создан. Прогресс, достижения и партии сохранены.';
        cloud.messageKind = 'success';
      } catch {
        cloud.message =
          'Код создан, но сохранить снимок не удалось. Проверьте интернет и нажмите «Синхронизировать».';
        cloud.messageKind = 'error';
      }
      cloud.busy = false;
      refresh();
      return;
    }
    const code = normalizeCloudCode(this.settings.cloudCode);
    if (!code) {
      cloud.message = 'Облако не подключено.';
      cloud.messageKind = 'error';
      refresh();
      return;
    }
    cloud.busy = true;
    cloud.message = 'Синхронизируем снимок с облаком…';
    cloud.messageKind = 'info';
    refresh();
    try {
      await cloudSave(code, this.progress);
      cloud.message = 'Прогресс, достижения и партии синхронизированы с облаком.';
      cloud.messageKind = 'success';
    } catch (error) {
      cloud.message = this.cloudErrorMessage(error);
      cloud.messageKind = 'error';
    }
    cloud.busy = false;
    refresh();
  }

  private async progressResetFlow(): Promise<void> {
    const cloudConnected = Boolean(normalizeCloudCode(this.settings.cloudCode));
    const confirmed = await this.askConfirm({
      title: 'Сбросить весь прогресс?',
      text: `Статистика, достижения и архив партий на этом устройстве будут удалены без возможности восстановления.${
        cloudConnected ? ' Облачный снимок тоже будет перезаписан.' : ''
      }`,
      confirmLabel: 'Сбросить',
      cancelLabel: 'Отмена',
      danger: true,
      icon: 'trash',
    });
    if (!confirmed) {
      await this.openProgressModal('cloud', this.cloudNotice('Сброс отменён.', 'info'));
      return;
    }
    this.cancelCloudPush();
    this.progress = createEmptyProgress();
    saveProgress(this.progress);
    this.lastUnlockedAchievements = [];
    this.scheduleCloudPush(200);
    this.toast('Прогресс сброшен', 'info');
    await this.openProgressModal('stats');
  }

  private async handleProgressClosedAction(action: string, payload: string): Promise<void> {
    switch (action) {
      case 'game-delete': {
        const record = savedGameById(this.progress, payload);
        if (!record) {
          await this.openProgressModal('games');
          return;
        }
        const confirmed = await this.askConfirm({
          title: 'Удалить партию из архива?',
          text: `${formatDateTime(record.date)} · ${outcomeLabel(record.outcome)}. Это действие нельзя отменить.`,
          confirmLabel: 'Удалить',
          cancelLabel: 'Оставить',
          danger: true,
          icon: 'trash',
        });
        if (confirmed) {
          this.progress.games = this.progress.games.filter((game) => game.id !== payload);
          this.progress.updatedAt = new Date().toISOString();
          saveProgress(this.progress);
          this.scheduleCloudPush();
          this.toast('Партия удалена из архива', 'success');
        }
        await this.openProgressModal('games');
        return;
      }
      case 'cloud-pull':
        await this.cloudPullFlow();
        return;
      case 'cloud-connect':
        await this.cloudConnectFlow(payload);
        return;
      case 'progress-reset':
        await this.progressResetFlow();
        return;
      default:
        await this.openProgressModal('stats');
        return;
    }
  }

  private fileStamp(date = new Date()): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
      date.getHours(),
    )}${pad(date.getMinutes())}`;
  }

  private recordFileName(record: GameRecord): string {
    const date = new Date(record.date);
    const stamp = Number.isNaN(date.getTime()) ? this.fileStamp() : this.fileStamp(date);
    return `magic-chess-${stamp}.pgn`;
  }

  private downloadTextFile(content: string, filename: string, mime: string): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  private exportBackup(): void {
    const backup = {
      format: 'magic-chess-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      progress: this.progress,
      settings: { ...this.settings, cloudCode: '' },
    };
    try {
      this.downloadTextFile(
        JSON.stringify(backup, null, 2),
        `magic-chess-backup-${this.fileStamp()}.json`,
        'application/json;charset=utf-8',
      );
      this.toast('Резервная копия скачана', 'success');
    } catch {
      this.toast('Не удалось скачать резервную копию', 'error');
    }
  }

  private pickBackupFile(): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.display = 'none';
    const cleanup = (): void => input.remove();
    input.addEventListener(
      'change',
      () => {
        const file = input.files?.[0];
        cleanup();
        if (file) void this.applyBackupFile(file);
      },
      { once: true },
    );
    input.addEventListener('cancel', cleanup, { once: true });
    document.body.appendChild(input);
    input.click();
    window.setTimeout(cleanup, 60_000);
  }

  private async applyBackupFile(file: File): Promise<void> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      this.toast('Не удалось прочитать JSON-файл', 'error');
      return;
    }
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { format?: unknown }).format !== 'magic-chess-backup'
    ) {
      this.toast('Файл не похож на резервную копию «Волшебных шахмат»', 'error');
      return;
    }
    const backup = parsed as {
      version?: unknown;
      progress?: unknown;
      settings?: unknown;
    };
    if (backup.version !== 1 || !backup.progress || typeof backup.progress !== 'object') {
      this.toast('Файл резервной копии повреждён или несовместим', 'error');
      return;
    }
    const importedProgress = normalizeProgress(backup.progress);
    const importedSettings = backup.settings
      ? normalizeSettings(backup.settings, {
          ...this.settings,
          cloudCode: this.settings.cloudCode,
        })
      : null;
    const cloudConnected = Boolean(normalizeCloudCode(this.settings.cloudCode));
    const games = importedProgress.games.length;
    const unlocked = Object.keys(importedProgress.achievements).length;
    const confirmed = await this.askConfirm({
      title: 'Импортировать резервную копию?',
      text: `В файле: ${games} ${plural(games, ['партия', 'партии', 'партий'])} в архиве и ${unlocked} ${plural(
        unlocked,
        ['достижение', 'достижения', 'достижений'],
      )}. Текущий прогресс будет заменён.${cloudConnected ? ' Облачный снимок тоже будет перезаписан.' : ''}`,
      confirmLabel: 'Импортировать',
      cancelLabel: 'Отмена',
      danger: true,
      icon: 'upload',
    });
    if (!confirmed) {
      await this.openProgressModal(
        'cloud',
        this.cloudNotice('Импорт отменён. Данные не изменены.', 'info'),
      );
      return;
    }
    this.cancelCloudPush();
    this.progress = importedProgress;
    saveProgress(this.progress);
    this.lastUnlockedAchievements = [];
    if (importedSettings) this.applyImportedSettings(importedSettings);
    this.scheduleCloudPush(200);
    this.toast('Резервная копия импортирована', 'success');
    await this.openProgressModal(
      'cloud',
      this.cloudNotice('Резервная копия импортирована. Прогресс и партии обновлены.', 'success'),
    );
  }

  private applyImportedSettings(settings: Settings): void {
    this.settings = { ...settings, cloudCode: this.settings.cloudCode };
    saveSettings(this.settings);
    this.cancelCloudPush();
    this.sound.setEnabled(this.settings.sound);
    this.applyTheme(this.settings.theme);
    this.applyBoardStyle();
    this.updateSoundButton();
    this.renderSettingsPanel();
    this.renderPlayerBars();
    void this.setViewMode(this.settings.viewMode);
  }

  // ---------------------------------------------------------------------------
  // Объёмный 3D-вид
  // ---------------------------------------------------------------------------

  private isView3DActive(): boolean {
    return this.settings.viewMode === '3d' && this.board3d !== null;
  }

  private board3dStyle(): Board3DStyle {
    return {
      themeId: this.theme.id,
      pieceSet: this.effectivePieceSet(),
      boardStyle: this.settings.boardStyle,
    };
  }

  private board3dPieces(): Board3DPiece[] {
    const pieces: Board3DPiece[] = [];
    const board = this.game.board();
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = board[row][col];
        if (!piece) continue;
        pieces.push({
          square: `${String.fromCharCode(97 + col)}${8 - row}` as Square,
          color: piece.color,
          type: piece.type,
        });
      }
    }
    return pieces;
  }

  private board3dHighlights(): Board3DHighlights {
    return {
      selected: this.selected,
      legalMoves: this.selected
        ? this.legalMoves.map((move) => ({
            to: move.to,
            captured: Boolean(move.captured) || move.flags.includes('e'),
            flags: move.flags,
          }))
        : [],
      lastMove: this.lastMove ? { from: this.lastMove.from, to: this.lastMove.to } : null,
      checkSquare: this.game.inCheck() ? this.findKing(this.game.turn()) : null,
      hint: this.hintMove,
      focusedSquare: this.focused3dSquare,
    };
  }

  private updateViewModeControls(): void {
    this.renderActions();
    updateCustomizerSelections(this.modalRootEl, this.settings, this.effectivePieceSet());
  }

  private showBoard3DLoader(): void {
    this.board3dLoaderEl.hidden = false;
  }

  private hideBoard3DLoader(): void {
    this.board3dLoaderEl.hidden = true;
  }

  private async setViewMode(mode: ViewMode): Promise<boolean> {
    if (mode !== '2d' && mode !== '3d') return false;
    if (this.opPending > 0) {
      this.toast('Дождитесь завершения хода или анимации', 'info');
      return false;
    }
    const requestId = ++this.viewModeRequestId;
    this.settings.viewMode = mode;
    saveSettings(this.settings);
    this.updateViewModeControls();

    if (mode === '2d') {
      this.hideBoard3DLoader();
      this.exit3DView();
      return true;
    }

    if (this.board3d) {
      this.enter3DView();
      return true;
    }

    this.showBoard3DLoader();
    const loaded = await this.ensureBoard3D();
    if (requestId !== this.viewModeRequestId) {
      return this.settings.viewMode === '3d' && loaded;
    }
    if (!loaded) {
      this.settings.viewMode = '2d';
      saveSettings(this.settings);
      this.hideBoard3DLoader();
      this.exit3DView();
      this.updateViewModeControls();
      this.toast('Не удалось запустить 3D-вид. Проверьте поддержку WebGL.', 'error');
      return false;
    }
    this.hideBoard3DLoader();
    this.enter3DView();
    this.updateViewModeControls();
    return true;
  }

  private async ensureBoard3D(): Promise<boolean> {
    if (this.board3d) return true;
    if (this.board3dInitPromise) return this.board3dInitPromise;
    this.board3dInitPromise = (async () => {
      try {
        const { Board3DView } = await import('./ui/board3d');
        const view = new Board3DView({
          container: this.board3dEl,
          onSquareClick: (square) => this.handleSquareTap(square),
          getPosition: () => this.board3dPieces(),
          style: this.board3dStyle(),
          orientation: this.orientation,
          reducedMotion: this.reducedMotion,
        });
        await view.init();
        this.board3d = view;
        return true;
      } catch (error) {
        console.error('Не удалось инициализировать 3D-вид', error);
        return false;
      } finally {
        this.board3dInitPromise = null;
      }
    })();
    return this.board3dInitPromise;
  }

  private enter3DView(): void {
    const view = this.board3d;
    if (!view) return;
    const wasBoardFocus =
      document.activeElement instanceof Element && this.boardEl.contains(document.activeElement);
    this.boardFrameEl.classList.add('is-3d');
    this.boardEl.classList.add('is-view-hidden');
    this.board3dEl.hidden = false;
    view.updateAppearance(this.board3dStyle());
    view.setOrientation(this.orientation);
    view.setPosition(this.board3dPieces());
    view.setHighlights(this.board3dHighlights());
    view.setActive(true);
    view.resize();
    if (wasBoardFocus) {
      this.focused3dSquare = this.visualSquares()[0] ?? null;
      this.board3dEl.focus({ preventScroll: true });
      view.setHighlights(this.board3dHighlights());
    }
  }

  private exit3DView(): void {
    const wasActive = this.boardFrameEl.classList.contains('is-3d');
    const was3DFocus =
      document.activeElement === this.board3dEl ||
      (document.activeElement instanceof Element && this.board3dEl.contains(document.activeElement));
    this.boardFrameEl.classList.remove('is-3d');
    this.boardEl.classList.remove('is-view-hidden');
    this.board3dEl.hidden = true;
    this.focused3dSquare = null;
    this.board3d?.setActive(false);
    if (wasActive) this.rebuildBoard();
    if (was3DFocus) {
      const first = this.visualSquares()[0];
      const button = this.squareEls.get(first);
      if (button) {
        this.setRovingSquare(button);
        button.focus({ preventScroll: true });
      }
    }
  }

  private readonly onBoard3dFocusIn = (): void => {
    if (!this.isView3DActive()) return;
    if (!this.focused3dSquare) this.focused3dSquare = this.visualSquares()[0] ?? null;
    this.board3d?.setHighlights(this.board3dHighlights());
    this.updateBoard3dAria();
  };

  private readonly onBoard3dFocusOut = (): void => {
    this.focused3dSquare = null;
    this.board3d?.setHighlights(this.board3dHighlights());
  };

  private readonly onBoard3dKeydown = (event: KeyboardEvent): void => {
    if (!this.isView3DActive()) return;
    if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      const square = this.focused3dSquare ?? this.visualSquares()[0];
      if (!square) return;
      const file = square.charCodeAt(0) - 97;
      const rank = Number(square[1]);
      let col = file;
      let row = 8 - rank;
      if (this.orientation === 'b') {
        col = 7 - col;
        row = 7 - row;
      }
      if (event.key === 'ArrowLeft') col--;
      else if (event.key === 'ArrowRight') col++;
      else if (event.key === 'ArrowUp') row--;
      else if (event.key === 'ArrowDown') row++;
      else return;
      if (col < 0 || col > 7 || row < 0 || row > 7) return;
      if (this.orientation === 'b') {
        col = 7 - col;
        row = 7 - row;
      }
      this.focused3dSquare = `${String.fromCharCode(97 + col)}${8 - row}` as Square;
      this.board3d?.setHighlights(this.board3dHighlights());
      this.updateBoard3dAria();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (this.focused3dSquare) this.handleSquareTap(this.focused3dSquare);
    }
  };

  private updateBoard3dAria(): void {
    const square = this.focused3dSquare;
    if (!square) return;
    const piece = this.game.get(square);
    const label = piece
      ? `${square}, ${PIECE_LABELS_RU[piece.type][piece.color]}`
      : `${square}, пусто`;
    this.board3dEl.setAttribute('aria-label', `Объёмная доска. Фокус на клетке ${label}.`);
  }

  private async openProgressModal(
    initialTab: ProgressTab = 'stats',
    initialCloud?: CloudUiState,
  ): Promise<void> {
    const cloud: CloudUiState = initialCloud ?? { busy: false, message: '', messageKind: 'info' };
    let activeTab: ProgressTab = initialTab;
    const refreshCloudPanel = (): void => {
      const panel = this.modalRootEl.querySelector<HTMLElement>('[data-progress-panel="cloud"]');
      if (panel) panel.innerHTML = cloudPanelHtml(this.progress, this.settings, cloud);
    };
    const showTab = (tab: ProgressTab): void => {
      activeTab = tab;
      this.modalRootEl.querySelectorAll<HTMLElement>('[data-progress-tab]').forEach((button) => {
        const active = button.dataset.progressTab === tab;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', String(active));
      });
      this.modalRootEl.querySelectorAll<HTMLElement>('[data-progress-panel]').forEach((panel) => {
        const active = panel.dataset.progressPanel === tab;
        panel.hidden = !active;
        if (active && !panel.innerHTML.trim()) {
          panel.innerHTML = panelHtmlForTab(tab, this.progress, this.settings, cloud);
        }
      });
    };
    const value = await this.showModal({
      eyebrow: 'Профиль и архив',
      title: 'Ваш прогресс',
      subtitle: 'Статистика, достижения, сохранённые партии и облачная синхронизация.',
      bodyHtml: progressBodyHtml(this.progress, activeTab, this.settings, cloud),
      className: 'progress-modal',
      closable: true,
      actions: [{ value: 'close', label: 'Закрыть', className: 'btn btn-ghost' }],
      onBodyClick: (event, finish) => {
        const target = event.target as Element | null;
        if (!target || typeof target.closest !== 'function') return;
        const tabButton = target.closest<HTMLElement>('[data-progress-tab]');
        if (tabButton) {
          const next = tabButton.dataset.progressTab as ProgressTab | undefined;
          if (next && next !== activeTab) showTab(next);
          return;
        }
        const actionButton = target.closest<HTMLElement>('[data-progress-action]');
        if (!actionButton || actionButton.hasAttribute('disabled')) return;
        const action = actionButton.dataset.progressAction ?? '';
        const gameId = actionButton.dataset.gameId ?? '';
        switch (action) {
          case 'game-pgn-copy': {
            const record = savedGameById(this.progress, gameId);
            if (record) void this.copyText(record.pgn, 'PGN скопирован в буфер обмена');
            return;
          }
          case 'game-pgn-download': {
            const record = savedGameById(this.progress, gameId);
            if (record) {
              this.downloadTextFile(
                `${record.pgn}\n`,
                this.recordFileName(record),
                'application/x-chess-pgn;charset=utf-8',
              );
              this.toast('PGN скачан', 'success');
            }
            return;
          }
          case 'cloud-copy': {
            const code = normalizeCloudCode(this.settings.cloudCode);
            if (code) void this.copyText(formatCloudCode(code), 'Код синхронизации скопирован');
            return;
          }
          case 'cloud-create':
          case 'cloud-sync':
          case 'cloud-disconnect':
            void this.runCloudPanelAction(action, cloud, refreshCloudPanel);
            return;
          case 'backup-export':
            this.exportBackup();
            return;
          case 'backup-import':
            this.pickBackupFile();
            return;
          case 'cloud-connect': {
            const input = this.modalRootEl.querySelector<HTMLInputElement>('#cloud-code-input');
            const code = normalizeCloudCode(input?.value ?? '');
            if (!code) {
              this.toast(
                'Код должен состоять из 20 символов: буквы и цифры без I, O, 0 и 1',
                'error',
              );
              input?.focus();
              return;
            }
            finish(`progress-action:cloud-connect:${code}`);
            return;
          }
          case 'replay':
            if (gameId) finish(`replay:${gameId}`);
            return;
          default:
            finish(`progress-action:${action}:${gameId}`);
        }
      },
    });
    if (!value) return;
    if (value.startsWith('replay:')) {
      await this.openReplayModal(value.slice('replay:'.length));
      return;
    }
    if (value.startsWith('progress-action:')) {
      const rest = value.slice('progress-action:'.length);
      const separator = rest.indexOf(':');
      const action = separator === -1 ? rest : rest.slice(0, separator);
      const payload = separator === -1 ? '' : rest.slice(separator + 1);
      await this.handleProgressClosedAction(action, payload);
    }
  }

  private replayBoardContentHtml(chess: Chess, bottomColor: Color): string {
    const squaresHtml: string[] = [];
    const piecesHtml: string[] = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const file = bottomColor === 'w' ? col : 7 - col;
        const rank = bottomColor === 'w' ? 8 - row : row + 1;
        const square = `${String.fromCharCode(97 + file)}${rank}` as Square;
        const isLight = (file + rank) % 2 === 0;
        const labels =
          (col === 0 ? `<span class="coord coord-rank">${rank}</span>` : '') +
          (row === 7 ? `<span class="coord coord-file">${square[0]}</span>` : '');
        squaresHtml.push(
          `<div class="square ${isLight ? 'sq-light' : 'sq-dark'}" data-square="${square}">${labels}</div>`,
        );
        const piece = chess.get(square);
        if (!piece) continue;
        const x = bottomColor === 'w' ? file : 7 - file;
        const y = bottomColor === 'w' ? 8 - rank : rank - 1;
        piecesHtml.push(
          `<div class="piece piece-${piece.color}" data-square="${square}" data-color="${piece.color}" data-type="${piece.type}" style="--x:${x};--y:${y}"><div class="piece-inner"><img src="${pieceUrl(
            this.effectivePieceSet(),
            piece.color,
            piece.type,
          )}" alt="" draggable="false"></div></div>`,
        );
      }
    }
    return `<div class="squares">${squaresHtml.join('')}</div><div class="pieces">${piecesHtml.join('')}</div>`;
  }

  private async openReplayModal(gameId: string): Promise<void> {
    const record = savedGameById(this.progress, gameId);
    if (!record) {
      await this.openProgressModal('games');
      return;
    }
    const moves = record.moves.slice();
    const total = moves.length;
    const chess = new Chess();
    const orientation = record.playerColor;
    let ply = 0;
    const boardStyleAttr =
      this.settings.boardStyle === 'auto' ? '' : ` data-board-style="${this.settings.boardStyle}"`;
    const where =
      record.mode === 'bot'
        ? record.opponentLabel
        : `Онлайн${record.room ? ` · комната ${record.room}` : ''}`;
    const fullMoves = Math.ceil(total / 2);
    const toplineMeta = `${where} · ${fullMoves} ${plural(fullMoves, ['ход', 'хода', 'ходов'])} · ${formatDuration(record.durationSeconds)}`;
    const bodyHtml = `<div class="replay-wrap">
      <div class="replay-topline">
        <span class="game-badge is-${record.outcome}">${escapeHtml(outcomeLabel(record.outcome))}</span>
        <span class="replay-meta">${escapeHtml(toplineMeta)}</span>
      </div>
      <div class="replay-board-frame board-frame"${boardStyleAttr}>
        <div class="board replay-board" role="img" aria-label="Просмотр сохранённой партии">${this.replayBoardContentHtml(
          chess,
          orientation,
        )}</div>
      </div>
      <div class="replay-controls">
        <button type="button" class="icon-btn" data-replay-nav="start" title="В начало" aria-label="В начало" disabled>${icon('skipBack', 18)}</button>
        <button type="button" class="icon-btn" data-replay-nav="prev" title="Назад" aria-label="Предыдущий ход" disabled>${icon('chevronLeft', 18)}</button>
        <span class="replay-status" data-replay-status aria-live="polite">Начальная позиция</span>
        <button type="button" class="icon-btn" data-replay-nav="next" title="Вперёд" aria-label="Следующий ход"${total === 0 ? ' disabled' : ''}>${icon('chevronRight', 18)}</button>
        <button type="button" class="icon-btn" data-replay-nav="end" title="В конец" aria-label="В конец"${total === 0 ? ' disabled' : ''}>${icon('skipForward', 18)}</button>
      </div>
      <div class="replay-extra">
        <span class="replay-counter" data-replay-counter>0 / ${total}</span>
        <div class="replay-extra-actions">
          <button type="button" class="btn btn-secondary btn-small" data-replay-action="copy-pgn">${icon('copy', 15)}<span>Копировать PGN</span></button>
          <button type="button" class="btn btn-secondary btn-small" data-replay-action="download-pgn">${icon('download', 15)}<span>Скачать PGN</span></button>
        </div>
      </div>
    </div>`;

    const updateView = (): void => {
      const board = this.modalRootEl.querySelector<HTMLElement>('.replay-board');
      if (board) board.innerHTML = this.replayBoardContentHtml(chess, orientation);
      const status = this.modalRootEl.querySelector<HTMLElement>('[data-replay-status]');
      if (status) {
        status.textContent =
          ply === 0 ? 'Начальная позиция' : `Ход ${Math.ceil(ply / 2)}: ${moves[ply - 1] ?? ''}`;
      }
      const counter = this.modalRootEl.querySelector<HTMLElement>('[data-replay-counter]');
      if (counter) counter.textContent = `${ply} / ${total}`;
      const atStart = ply === 0;
      const atEnd = ply >= total;
      this.modalRootEl.querySelectorAll<HTMLButtonElement>('[data-replay-nav]').forEach((button) => {
        const nav = button.dataset.replayNav;
        button.disabled = nav === 'start' || nav === 'prev' ? atStart : atEnd;
      });
    };
    const goTo = (target: number): void => {
      const clamped = Math.max(0, Math.min(total, target));
      chess.reset();
      for (let i = 0; i < clamped; i++) {
        try {
          chess.move(moves[i]);
        } catch {
          break;
        }
      }
      ply = chess.history().length;
      updateView();
    };

    const value = await this.showModal({
      eyebrow: `Сохранённая партия · ${formatDateTime(record.date)}`,
      title: outcomeLabel(record.outcome),
      subtitle: record.detail,
      bodyHtml,
      className: 'replay-modal',
      closable: true,
      emblem: {
        icon: record.outcome === 'win' ? 'trophy' : record.outcome === 'lose' ? 'flag' : 'draw',
        variant: record.outcome,
      },
      actions: [
        { value: 'progress', label: 'К прогрессу', className: 'btn btn-secondary', icon: 'chart' },
        {
          value: 'close',
          label: 'Закрыть',
          className: 'btn btn-primary',
          icon: 'check',
          autofocus: true,
        },
      ],
      onBodyClick: (event) => {
        const target = event.target as Element | null;
        if (!target || typeof target.closest !== 'function') return;
        const navButton = target.closest<HTMLButtonElement>('[data-replay-nav]');
        if (navButton) {
          const nav = navButton.dataset.replayNav;
          if (nav === 'start') goTo(0);
          else if (nav === 'prev') goTo(ply - 1);
          else if (nav === 'next') goTo(ply + 1);
          else if (nav === 'end') goTo(total);
          return;
        }
        const actionButton = target.closest<HTMLElement>('[data-replay-action]');
        if (!actionButton) return;
        const action = actionButton.dataset.replayAction;
        if (action === 'copy-pgn') {
          void this.copyText(record.pgn, 'PGN скопирован в буфер обмена');
        } else if (action === 'download-pgn') {
          this.downloadTextFile(
            `${record.pgn}\n`,
            this.recordFileName(record),
            'application/x-chess-pgn;charset=utf-8',
          );
          this.toast('PGN скачан', 'success');
        }
      },
    });
    if (value === 'progress') await this.openProgressModal('games');
  }

  // ---------------------------------------------------------------------------
  // Сетевая игра: лобби, подключение, обмен сообщениями
  // ---------------------------------------------------------------------------

  private pauseForModal(): void {
    if (this.modalPauseActive) return;
    if (this.mode === 'bot' && !this.result && this.clock.enabled && this.clock.active) {
      this.clock.pause();
      this.modalPauseActive = true;
    }
  }

  private resumeAfterModal(): void {
    if (!this.modalPauseActive) return;
    this.modalPauseActive = false;
    if (
      this.mode === 'bot' &&
      !this.result &&
      !this.overlayOpen &&
      this.clock.enabled &&
      !this.clock.active
    ) {
      this.clock.setActive(this.game.turn());
      this.updateClocks();
    }
  }

  private pauseForOverlay(): void {
    if (this.overlayPausedClock) return;
    if (this.mode === 'bot' && !this.result && this.clock.enabled && this.clock.active) {
      this.clock.pause();
      this.overlayPausedClock = true;
    }
  }

  private hideOnlineOverlay(resumeBotClock: boolean): void {
    this.overlayEl.hidden = true;
    this.overlayOpen = false;
    this.overlayBusy = false;
    const shouldResume = this.overlayPausedClock;
    this.overlayPausedClock = false;
    if (resumeBotClock && shouldResume && this.mode === 'bot' && !this.result) {
      this.clock.setActive(this.game.turn());
      this.updateClocks();
    }
    this.syncScrollLock();
  }

  private syncScrollLock(): void {
    const locked = this.overlayOpen || this.activeModal !== null;
    document.documentElement.classList.toggle('no-scroll', locked);
    document.body.classList.toggle('no-scroll', locked);
  }

  private openOnlineOverlay(autoRoom = ''): void {
    if (this.overlayOpen || this.opPending > 0 || this.mode === 'online') return;
    if (this.activeModal) this.closeActiveModalInternal(null);
    const room = autoRoom ? normalizeRoomCode(autoRoom) : '';
    this.overlayOpen = true;
    this.overlayBusy = false;
    this.hostConfig = null;
    this.overlayEl.hidden = false;
    this.hideOnlineError();
    this.setOnlineView('lobby');
    this.hostColorSelect.value =
      this.settings.playerColor === 'random' ? 'random' : this.settings.playerColor;
    this.hostTimeSelect.value = timeControlExists(this.settings.timeControl)
      ? this.settings.timeControl
      : DEFAULT_TIME_CONTROL;
    this.joinCodeInput.value = room;
    this.pauseForOverlay();
    this.syncScrollLock();
    requestAnimationFrame(() => {
      if (!this.overlayOpen) return;
      if (room) this.joinCodeInput.focus();
      else this.createRoomBtn.focus();
    });
    if (room) void this.startJoinFlow(room);
  }

  private cancelOnlineOverlay(): void {
    if (!this.overlayOpen) return;
    this.overlayBusy = false;
    this.hostConfig = null;
    this.disposeSession(false);
    this.hideOnlineOverlay(true);
  }

  private setOnlineView(view: 'lobby' | 'waiting' | 'joining'): void {
    this.lobbyViewEl.hidden = view !== 'lobby';
    this.waitingViewEl.hidden = view !== 'waiting';
    this.joiningViewEl.hidden = view !== 'joining';
  }

  private hideOnlineError(): void {
    this.onlineErrorEl.hidden = true;
    this.onlineErrorEl.textContent = '';
  }

  private showLobbyWithError(message: string): void {
    this.overlayBusy = false;
    this.onlineErrorEl.textContent = message;
    this.onlineErrorEl.hidden = false;
    this.setOnlineView('lobby');
    requestAnimationFrame(() => {
      if (this.overlayOpen) this.joinCodeInput.focus();
    });
  }

  private showJoiningView(eyebrow: string, title: string, text: string): void {
    this.joiningEyebrowEl.textContent = eyebrow;
    this.joiningTitleEl.textContent = title;
    this.joiningTextEl.textContent = text;
    this.hideOnlineError();
    this.setOnlineView('joining');
  }

  private showWaitingView(code: string): void {
    this.waitingCodeEl.textContent = code;
    const link = this.inviteLink(code);
    this.waitingLinkEl.textContent = link;
    this.waitingLinkEl.title = link;
    this.hideOnlineError();
    this.setOnlineView('waiting');
    this.overlayBusy = false;
  }

  private makeSession(role: 'host' | 'guest', roomCode = ''): OnlineSession {
    this.remoteAvatar = null;
    let session: OnlineSession;
    session = new OnlineSession(
      role,
      {
        onPeerJoined: () => {
          if (this.session === session) this.handleHostPeerJoined();
        },
        onMessage: (message) => {
          if (this.session === session) this.handleOnlineMessage(message);
        },
        onPeerLeft: (reason) => {
          if (this.session === session) void this.handleOnlinePeerLeft(reason);
        },
        onError: (message) => {
          if (this.session === session) this.handleSessionError(message);
        },
      },
      roomCode,
    );
    return session;
  }

  private async startHostFlow(): Promise<void> {
    if (!this.overlayOpen || this.overlayBusy) return;
    const timeControl = this.hostTimeSelect.value;
    if (!timeControlExists(timeControl)) return;
    const colorPreference = this.hostColorSelect.value;
    const hostColor: Color =
      colorPreference === 'b' ? 'b' : colorPreference === 'w' ? 'w' : randomChoice(['w', 'b'] as const);
    this.overlayBusy = true;
    this.onlineRound = -1;
    this.onlineRoom = '';
    this.showJoiningView('Создаём комнату', 'Подключаемся…', 'Соединяемся с сервером комнат.');
    let session: OnlineSession;
    try {
      session = this.makeSession('host');
    } catch {
      this.overlayBusy = false;
      this.showLobbyWithError('Не удалось создать комнату. Попробуйте ещё раз.');
      return;
    }
    this.session = session;
    this.hostConfig = { hostColor, timeControl };
    try {
      const code = await session.startHost();
      if (this.session !== session) return;
      this.onlineRoom = code;
      this.showWaitingView(code);
      requestAnimationFrame(() => {
        const copyButton = this.overlayEl.querySelector<HTMLButtonElement>('#copy-invite-btn');
        if (this.overlayOpen && copyButton) copyButton.focus();
      });
    } catch {
      if (this.session !== session) return;
      this.disposeSession(false);
      this.hostConfig = null;
      this.overlayBusy = false;
      this.showLobbyWithError(
        'Не удалось подключиться к серверу комнат. Проверьте интернет и попробуйте ещё раз.',
      );
    }
  }

  private async startJoinFlow(rawCode: string): Promise<void> {
    if (!this.overlayOpen || this.overlayBusy) return;
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      this.overlayBusy = false;
      this.onlineErrorEl.textContent =
        'Введите код комнаты из 6 символов: буквы A–Z (без I и O) и цифры 2–9.';
      this.onlineErrorEl.hidden = false;
      this.setOnlineView('lobby');
      this.joinCodeInput.focus();
      return;
    }
    this.overlayBusy = true;
    this.onlineRound = -1;
    this.onlineRoom = code;
    this.joinCodeInput.value = code;
    this.showJoiningView('Подключение', 'Входим в комнату', `Комната ${code}. Соединяемся с соперником…`);
    let session: OnlineSession;
    try {
      session = this.makeSession('guest', code);
    } catch {
      this.overlayBusy = false;
      this.showLobbyWithError('Некорректный код комнаты. Проверьте код и попробуйте снова.');
      return;
    }
    this.session = session;
    try {
      await session.startGuest();
      if (this.session !== session) return;
      this.overlayBusy = false;
    } catch {
      if (this.session !== session) return;
      this.disposeSession(false);
      this.overlayBusy = false;
      this.showLobbyWithError(
        'Не удалось подключиться к серверу комнат. Проверьте интернет и попробуйте ещё раз.',
      );
    }
  }

  private disposeSession(notify: boolean): void {
    const session = this.session;
    if (!session) return;
    this.session = null;
    this.clearRematchWait();
    try {
      session.close({ notify });
    } catch {
      // ignore
    }
  }

  private handleSessionError(message: string): void {
    this.overlayBusy = false;
    this.hostConfig = null;
    this.disposeSession(false);
    if (this.overlayOpen) {
      this.showLobbyWithError(message);
    } else {
      this.toast(message, 'error');
    }
  }

  private handleHostPeerJoined(): void {
    const session = this.session;
    const config = this.hostConfig;
    if (!session || session.role !== 'host' || !config) return;
    this.onlineHostColor = config.hostColor;
    this.onlineTimeControl = config.timeControl;
    this.onlineRound = 0;
    this.onlineRoom = session.roomCode;
    session.send(
      {
        t: 'init',
        hostColor: this.onlineHostColor,
        timeControl: this.onlineTimeControl,
        round: this.onlineRound,
      },
      1,
    );
    this.enterOnlineGame();
  }

  private enterOnlineGame(): void {
    const session = this.session;
    if (!session) return;
    this.clearRematchWait();
    this.mode = 'online';
    this.onlineConnected = true;
    this.onlineLost = false;
    this.hostConfig = null;
    this.localColor = session.role === 'host' ? this.onlineHostColor : opposite(this.onlineHostColor);
    this.hideOnlineOverlay(false);
    this.prepareNewGame(this.onlineTimeControl, this.localColor);
    if (session.role === 'guest') {
      session.send({ t: 'profile', avatar: this.settings.avatar });
    }
    this.sound.play('start');
  }

  private handleOnlineMessage(message: NetMessage): void {
    if (!this.session) return;
    switch (message.t) {
      case 'init': {
        if (this.session.role !== 'guest') return;
        if (message.round <= this.onlineRound) return;
        this.onlineRound = message.round;
        this.onlineHostColor = message.hostColor;
        this.onlineTimeControl = message.timeControl;
        this.onlineRoom = this.session.roomCode;
        this.enterOnlineGame();
        break;
      }
      case 'profile': {
        this.remoteAvatar = message.avatar;
        this.renderPlayerBars();
        if (this.session.role === 'host') {
          this.session.send({ t: 'profile', avatar: this.settings.avatar });
        }
        break;
      }
      case 'move': {
        if (this.mode !== 'online') return;
        const move: MoveInput = {
          from: message.from,
          to: message.to,
          promotion: message.promotion,
        };
        this.enqueueOp(async () => {
          if (this.mode !== 'online' || !this.onlineConnected || this.result) return;
          if (this.game.turn() === this.localColor) return;
          const applied = await this.applyMove(move, 'remote');
          if (!applied && !this.result) {
            this.toast(
              'Не удалось применить ход соперника. Возможно, партия рассинхронизирована.',
              'error',
            );
          }
        });
        break;
      }
      case 'resign':
        this.finishGame({ winner: this.localColor, reason: 'resign', detail: 'Соперник сдался' });
        break;
      case 'timeout':
        this.finishGame({
          winner: opposite(message.color),
          reason: 'timeout',
          detail: message.color === this.localColor ? 'Ваше время вышло' : 'Время соперника вышло',
        });
        break;
      case 'draw-offer':
        this.handleIncomingDrawOffer();
        break;
      case 'draw-accept':
        if (this.result) return;
        this.drawPending = false;
        this.finishGame({ winner: null, reason: 'agreement', detail: 'Ничья по соглашению' });
        break;
      case 'draw-decline':
        this.drawPending = false;
        this.toast('Соперник отклонил предложение ничьей', 'info');
        this.refreshInteractionUi();
        break;
      case 'rematch-offer':
        this.handleIncomingRematchOffer();
        break;
      case 'rematch-accept':
        this.handleRematchAccept();
        break;
      case 'rematch-decline':
        this.rematchPending = false;
        this.clearRematchWait();
        this.toast('Соперник отклонил реванш', 'info');
        this.refreshInteractionUi();
        break;
    }
  }

  private handleIncomingDrawOffer(): void {
    if (this.mode !== 'online' || this.result) return;
    if (this.drawPending) {
      this.drawPending = false;
      this.session?.send({ t: 'draw-accept' });
      this.finishGame({ winner: null, reason: 'agreement', detail: 'Ничья по соглашению' });
      return;
    }
    this.closeActiveModalInternal(null);
    this.showOnlineBanner('draw');
  }

  private handleIncomingRematchOffer(): void {
    const session = this.session;
    if (this.mode !== 'online' || !session) return;
    if (!this.result) {
      if (this.opPending > 0) {
        // Последний ход ещё анимируется: дождёмся его завершения и только потом
        // решим, предлагает ли соперник реванш по уже завершённой партии.
        this.enqueueOp(async () => {
          if (this.mode !== 'online' || this.session !== session) return;
          if (this.result) {
            this.closeActiveModalInternal(null);
            this.showOnlineBanner('rematch');
          } else {
            session.send({ t: 'rematch-decline' });
          }
        });
      } else {
        session.send({ t: 'rematch-decline' });
      }
      return;
    }
    if (this.rematchPending) {
      if (session.role === 'host') this.startRematchAsHost();
      return;
    }
    this.closeActiveModalInternal(null);
    this.showOnlineBanner('rematch');
  }

  private handleRematchAccept(): void {
    const session = this.session;
    if (this.mode !== 'online' || !session) return;
    if (session.role === 'host') {
      this.startRematchAsHost();
    } else {
      this.rematchPending = true;
      this.waitForRematchInit();
      this.refreshInteractionUi();
    }
  }

  private sendRematchOffer(): void {
    if (
      this.mode !== 'online' ||
      !this.session ||
      !this.onlineConnected ||
      !this.result ||
      this.rematchPending
    ) {
      return;
    }
    this.rematchPending = true;
    this.session.send({ t: 'rematch-offer' });
    this.toast('Предложение реванша отправлено', 'info');
    this.refreshInteractionUi();
  }

  private startRematchAsHost(): void {
    const session = this.session;
    if (
      this.mode !== 'online' ||
      !session ||
      session.role !== 'host' ||
      !this.onlineConnected ||
      !this.result
    ) {
      return;
    }
    const round = this.onlineRound + 1;
    const hostColor = opposite(this.onlineHostColor);
    this.onlineRound = round;
    this.onlineHostColor = hostColor;
    this.rematchPending = false;
    this.drawPending = false;
    session.send(
      {
        t: 'init',
        hostColor,
        timeControl: this.onlineTimeControl,
        round,
      },
      1,
    );
    this.enterOnlineGame();
  }

  private waitForRematchInit(): void {
    this.clearRematchWait();
    this.rematchWaitTimer = window.setTimeout(() => {
      this.rematchWaitTimer = null;
      if (this.mode === 'online' && this.rematchPending) {
        this.rematchPending = false;
        this.toast('Не удалось начать реванш. Попробуйте ещё раз.', 'error');
        this.refreshInteractionUi();
      }
    }, 9000);
  }

  private clearRematchWait(): void {
    if (this.rematchWaitTimer !== null) {
      window.clearTimeout(this.rematchWaitTimer);
      this.rematchWaitTimer = null;
    }
  }

  private showOnlineBanner(kind: 'draw' | 'rematch'): void {
    this.bannerKind = kind;
    const isDraw = kind === 'draw';
    this.onlineBannerEl.innerHTML = `
      <div class="banner-copy">
        <strong>${isDraw ? 'Соперник предлагает ничью' : 'Соперник предлагает реванш'}</strong>
        <span>${isDraw ? 'Принять предложение или продолжить партию?' : 'Сыграть ещё одну партию с обменом цветами?'}</span>
      </div>
      <div class="banner-actions">
        <button type="button" class="btn btn-primary btn-small" data-action="banner-accept">Принять</button>
        <button type="button" class="btn btn-ghost btn-small" data-action="banner-decline">Отклонить</button>
      </div>
    `;
    this.onlineBannerEl.hidden = false;
    this.sound.play('notify');
  }

  private hideOnlineBanner(): void {
    this.bannerKind = null;
    this.onlineBannerEl.hidden = true;
    this.onlineBannerEl.innerHTML = '';
  }

  private handleBannerAccept(): void {
    const kind = this.bannerKind;
    const session = this.session;
    if (!kind || this.mode !== 'online' || !session || !this.onlineConnected) return;
    this.hideOnlineBanner();
    if (kind === 'draw') {
      if (this.result) return;
      this.drawPending = false;
      session.send({ t: 'draw-accept' });
      this.finishGame({ winner: null, reason: 'agreement', detail: 'Ничья по соглашению' });
      return;
    }
    if (!this.result) {
      session.send({ t: 'rematch-decline' });
      return;
    }
    if (session.role === 'host') {
      this.rematchPending = true;
      session.send({ t: 'rematch-accept' });
      this.startRematchAsHost();
    } else {
      this.rematchPending = true;
      session.send({ t: 'rematch-accept' });
      this.waitForRematchInit();
      this.toast('Ожидаем начала реванша…', 'info');
      this.refreshInteractionUi();
    }
  }

  private handleBannerDecline(): void {
    const kind = this.bannerKind;
    const session = this.session;
    if (!kind || this.mode !== 'online' || !session) return;
    this.hideOnlineBanner();
    if (kind === 'draw') {
      session.send({ t: 'draw-decline' });
    } else {
      this.rematchPending = false;
      session.send({ t: 'rematch-decline' });
    }
    this.refreshInteractionUi();
  }

  private async handleOnlinePeerLeft(reason: PeerLeftReason): Promise<void> {
    const hadResult = this.result !== null;
    this.disposeSession(false);
    if (this.mode !== 'online') return;
    this.onlineConnected = false;
    this.onlineLost = !hadResult;
    this.rematchPending = false;
    this.drawPending = false;
    this.clearRematchWait();
    this.hideOnlineBanner();
    this.closeActiveModalInternal(null);
    this.clock.pause();
    this.botThinking = false;
    this.hintLoading = false;
    this.refreshSquareLabels();
    this.renderPlayerBars();
    this.updateHighlights();
    this.updateStatus();
    this.renderActions();
    this.updateClocks();
    this.renderSettingsPanel();
    this.syncModeButtons();
    if (hadResult) {
      this.toast(
        reason === 'leave' ? 'Соперник вышел из игры' : 'Соперник отключился',
        'info',
      );
      return;
    }
    const title =
      reason === 'leave'
        ? 'Соперник вышел'
        : reason === 'disconnect'
          ? 'Соперник отключился'
          : 'Связь потеряна';
    const text =
      reason === 'connection'
        ? 'Соединение с сервером комнат прервалось. Партия не завершена.'
        : 'Партия прервана: соперник больше не в сети.';
    const value = await this.showModal({
      eyebrow: 'Сетевая партия',
      title,
      subtitle: text,
      emblem: { icon: 'wifi', variant: 'neutral' },
      className: 'lost-modal',
      closable: true,
      actions: [
        {
          value: 'another',
          label: 'Другой соперник',
          className: 'btn btn-primary',
          icon: 'users',
          autofocus: true,
        },
        { value: 'bot', label: 'Играть с ботом', className: 'btn btn-secondary', icon: 'bot' },
      ],
    });
    if (value === 'another') {
      void this.handleAnotherOpponent();
    } else if (value === 'bot') {
      void this.switchToBot();
    }
  }

  private async switchToBot(): Promise<void> {
    if (this.mode === 'bot' || this.opPending > 0) return;
    if (this.session && !this.result) {
      const confirmed = await this.askConfirm({
        title: 'Перейти к игре с ботом?',
        text: 'Сетевая партия будет прервана, а соперник получит уведомление о выходе.',
        confirmLabel: 'Выйти к боту',
        cancelLabel: 'Остаться',
        danger: true,
        icon: 'bot',
      });
      if (!confirmed) return;
    }
    if (this.opPending > 0) return;
    this.disposeSession(true);
    this.startBotGame(true);
  }

  private async handleAnotherOpponent(): Promise<void> {
    if (this.opPending > 0) return;
    if (this.mode === 'online' && this.session && !this.result) {
      const confirmed = await this.askConfirm({
        title: 'Найти другого соперника?',
        text: 'Текущая сетевая партия будет прервана.',
        confirmLabel: 'Найти соперника',
        cancelLabel: 'Остаться',
        danger: true,
        icon: 'users',
      });
      if (!confirmed) return;
      if (this.opPending > 0) return;
    }
    this.disposeSession(true);
    if (this.mode === 'online') this.startBotGame(false);
    if (!this.overlayOpen) this.openOnlineOverlay();
  }

  private async copyText(text: string, successMessage: string): Promise<boolean> {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-1000px';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, text.length);
        copied = document.execCommand('copy');
        textarea.remove();
      } catch {
        copied = false;
      }
    }
    this.toast(
      copied ? successMessage : 'Не удалось скопировать. Выделите текст вручную.',
      copied ? 'success' : 'error',
    );
    return copied;
  }

  private async shareInvite(): Promise<void> {
    if (!this.onlineRoom) return;
    const url = this.inviteLink(this.onlineRoom);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Волшебные шахматы',
          text: `Сыграем партию? Код комнаты: ${this.onlineRoom}`,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    await this.copyText(url, 'Ссылка-приглашение скопирована');
  }

  private downloadPgn(): void {
    try {
      const pgn = `${this.pgnText()}\n`;
      const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      link.href = url;
      link.download = `magic-chess-${stamp}.pgn`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.toast('PGN-файл сохраняется', 'success');
    } catch {
      this.toast('Не удалось сохранить PGN', 'error');
    }
  }

  private pgnText(): string {
    const now = new Date();
    const pad = (value: number): string => String(value).padStart(2, '0');
    const date = `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
    const local = this.getLocalColor();
    const isOnline = this.mode === 'online';
    let white: string;
    let black: string;
    if (isOnline) {
      white = local === 'w' ? 'Вы' : 'Соперник';
      black = local === 'b' ? 'Вы' : 'Соперник';
    } else {
      const bot = `Бот (${getBotLevel(this.settings.botLevel).label})`;
      white = local === 'w' ? 'Вы' : bot;
      black = local === 'b' ? 'Вы' : bot;
    }
    let result = '*';
    if (this.result) {
      result =
        this.result.winner === null
          ? '1/2-1/2'
          : this.result.winner === 'w'
            ? '1-0'
            : '0-1';
    }
    this.game.setHeader('Event', 'Волшебные шахматы');
    this.game.setHeader('Site', 'magic-chess');
    this.game.setHeader('Date', date);
    this.game.setHeader('Round', '-');
    this.game.setHeader('White', white);
    this.game.setHeader('Black', black);
    this.game.setHeader('Result', result);
    return this.game.pgn();
  }

  // ---------------------------------------------------------------------------
  // Модальные окна и уведомления
  // ---------------------------------------------------------------------------

  private closeActiveModalInternal(value: string | null): void {
    const active = this.activeModal;
    if (active) active.finish(value);
  }

  private showModal(options: ModalOptions): Promise<string | null> {
    this.closeActiveModalInternal(null);
    this.pauseForModal();
    this.modalReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modalRoot = this.modalRootEl;

    return new Promise<string | null>((resolve) => {
      let finished = false;
      let onKeydown: (event: KeyboardEvent) => void = () => undefined;

      const finish = (value: string | null): void => {
        if (finished) return;
        finished = true;
        document.removeEventListener('keydown', onKeydown, true);
        modalRoot.onclick = null;
        modalRoot.innerHTML = '';
        modalRoot.classList.remove('is-open');
        if (this.activeModal && this.activeModal.finish === finish) this.activeModal = null;
        this.resumeAfterModal();
        this.syncScrollLock();
        resolve(value);
        const returnFocus = this.modalReturnFocus;
        this.modalReturnFocus = null;
        if (
          returnFocus &&
          returnFocus.isConnected &&
          returnFocus !== document.body &&
          !this.overlayOpen
        ) {
          returnFocus.focus({ preventScroll: true });
        }
      };

      this.activeModal = { finish };

      const emblem = options.emblem
        ? `<div class="modal-emblem is-${options.emblem.variant ?? 'neutral'}">${icon(options.emblem.icon, 34)}</div>`
        : '';
      const closeButton =
        options.closable !== false
          ? `<button type="button" class="modal-x" data-modal-close aria-label="Закрыть">${icon('close', 20)}</button>`
          : '';
      const actionsHtml =
        options.actions && options.actions.length > 0
          ? `<div class="modal-actions">${options.actions
              .map((action) => {
                const classes = action.className ?? 'btn btn-secondary';
                const iconHtml = action.icon ? icon(action.icon, 18) : '';
                return `<button type="button" class="${classes}" data-modal-action="${escapeHtml(action.value)}"${action.autofocus ? ' data-autofocus' : ''}>${iconHtml}<span>${escapeHtml(action.label)}</span></button>`;
              })
              .join('')}</div>`
          : '';
      const eyebrow = options.eyebrow
        ? `<span class="eyebrow">${escapeHtml(options.eyebrow)}</span>`
        : '';
      const subtitle = options.subtitle
        ? `<p class="modal-sub">${escapeHtml(options.subtitle)}</p>`
        : '';
      const body = options.bodyHtml ? `<div class="modal-body">${options.bodyHtml}</div>` : '';

      modalRoot.innerHTML = `
        <div class="modal-backdrop" data-modal-backdrop>
          <div class="modal${options.className ? ` ${options.className}` : ''}" role="dialog" aria-modal="true" aria-labelledby="app-modal-title">
            ${closeButton}
            <div class="modal-head">
              ${emblem}
              ${eyebrow}
              <h2 id="app-modal-title">${escapeHtml(options.title)}</h2>
              ${subtitle}
            </div>
            ${body}
            ${actionsHtml}
          </div>
        </div>
      `;
      modalRoot.classList.add('is-open');
      this.syncScrollLock();

      const modalElement = modalRoot.querySelector<HTMLElement>('.modal');

      modalRoot.onclick = (event: MouseEvent): void => {
        const target = event.target as Element | null;
        if (!target || typeof target.closest !== 'function') return;
        if (target.matches('[data-modal-backdrop]')) {
          if (options.closable !== false) finish(null);
          return;
        }
        if (target.closest('[data-modal-close]')) {
          if (options.closable !== false) finish(null);
          return;
        }
        const actionButton = target.closest<HTMLElement>('[data-modal-action]');
        if (actionButton) {
          finish(actionButton.dataset.modalAction ?? null);
          return;
        }
        options.onBodyClick?.(event, finish);
      };

      onKeydown = (event: KeyboardEvent): void => {
        if (event.key === 'Escape') {
          if (options.closable !== false) {
            event.preventDefault();
            event.stopPropagation();
            finish(null);
          }
          return;
        }
        if (event.key === 'Tab' && modalElement) {
          const focusable = Array.from(
            modalElement.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((element) => !element.hasAttribute('hidden'));
          if (focusable.length === 0) {
            event.preventDefault();
            return;
          }
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === modalElement)) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      };
      document.addEventListener('keydown', onKeydown, true);

      requestAnimationFrame(() => {
        if (finished || !modalElement) return;
        const autofocusValue = options.actions?.find((action) => action.autofocus)?.value;
        const actionFocus =
          autofocusValue !== undefined
            ? Array.from(modalElement.querySelectorAll<HTMLElement>('[data-modal-action]')).find(
                (element) => element.dataset.modalAction === autofocusValue,
              )
            : undefined;
        const focusTarget =
          actionFocus ??
          modalElement.querySelector<HTMLElement>('[data-autofocus]') ??
          modalElement.querySelector<HTMLElement>('button:not([disabled])') ??
          modalElement;
        if (focusTarget === modalElement) modalElement.tabIndex = -1;
        focusTarget.focus({ preventScroll: true });
      });
    });
  }

  private async askConfirm(options: ConfirmOptions): Promise<boolean> {
    const value = await this.showModal({
      title: options.title,
      subtitle: options.text,
      emblem: { icon: options.icon ?? 'info', variant: options.danger ? 'lose' : 'neutral' },
      className: 'confirm-modal',
      closable: true,
      actions: [
        {
          value: 'cancel',
          label: options.cancelLabel ?? 'Отмена',
          className: 'btn btn-ghost',
          autofocus: true,
        },
        {
          value: 'confirm',
          label: options.confirmLabel,
          className: options.danger ? 'btn btn-danger' : 'btn btn-primary',
          icon: options.danger ? 'flag' : 'check',
        },
      ],
    });
    return value === 'confirm';
  }

  private async promptPromotion(color: Color): Promise<PromotionPiece | null> {
    const labels: Record<PromotionPiece, string> = {
      q: 'Ферзь',
      r: 'Ладья',
      b: 'Слон',
      n: 'Конь',
    };
    const order: PromotionPiece[] = ['q', 'r', 'b', 'n'];
    const bodyHtml = `
      <div class="promotion-grid">
        ${order
          .map(
            (piece, index) => `
              <button type="button" class="promotion-choice" data-promo="${piece}"${index === 0 ? ' data-autofocus' : ''}>
                <img src="${pieceUrl(this.effectivePieceSet(), color, piece)}" alt="" draggable="false">
                <span>${labels[piece]}</span>
              </button>`,
          )
          .join('')}
      </div>
      <p class="hint promotion-hint">Нажмите на фигуру или закройте окно, чтобы отменить превращение.</p>
    `;
    const value = await this.showModal({
      eyebrow: 'Превращение пешки',
      title: 'Выберите фигуру',
      bodyHtml,
      className: 'promotion-modal',
      closable: true,
      onBodyClick: (event, finish) => {
        const target = event.target as Element | null;
        if (!target || typeof target.closest !== 'function') return;
        const button = target.closest<HTMLElement>('[data-promo]');
        if (!button) return;
        const promo = button.dataset.promo;
        if (promo === 'q' || promo === 'r' || promo === 'b' || promo === 'n') finish(promo);
      },
    });
    if (value === 'q' || value === 'r' || value === 'b' || value === 'n') return value;
    return null;
  }

  private toast(message: string, kind: 'info' | 'success' | 'error' = 'info'): void {
    const node = document.createElement('div');
    node.className = `toast toast-${kind}`;
    const iconName: IconName = kind === 'success' ? 'check' : kind === 'error' ? 'info' : 'info';
    node.innerHTML = `${icon(iconName, 16)}<span></span>`;
    const text = node.querySelector('span');
    if (text) text.textContent = message;
    this.toastRootEl.appendChild(node);
    requestAnimationFrame(() => node.classList.add('is-visible'));
    window.setTimeout(() => {
      node.classList.remove('is-visible');
      window.setTimeout(() => node.remove(), 280);
    }, 3300);
    while (this.toastRootEl.children.length > 3) {
      this.toastRootEl.firstElementChild?.remove();
    }
  }

}
