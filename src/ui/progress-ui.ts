import {
  ACHIEVEMENTS,
  scoreRate,
  winRate,
  type GameOutcome,
  type GameRecord,
  type ModeStats,
  type ProgressData,
} from '../core/progress';
import type { Settings } from '../core/storage';
import { BOT_LEVELS, getBotLevel, type BotLevelId } from '../core/types';
import { escapeHtml, plural } from '../core/util';
import { formatCloudCode, normalizeCloudCode } from '../net/cloud';
import { icon, type IconName } from './icons';

export type ProgressTab = 'stats' | 'achievements' | 'games' | 'cloud';

export interface CloudUiState {
  busy: boolean;
  message: string;
  messageKind: 'info' | 'error' | 'success';
}

function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${padNumber(date.getDate())}.${padNumber(date.getMonth() + 1)}.${date.getFullYear()}, ${padNumber(date.getHours())}:${padNumber(date.getMinutes())}`;
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${padNumber(date.getDate())}.${padNumber(date.getMonth() + 1)}.${date.getFullYear()}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `${safe} с`;
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  if (minutes < 60) return `${minutes}:${padNumber(rest)}`;
  return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}

export function outcomeLabel(outcome: GameOutcome): string {
  return outcome === 'win' ? 'Победа' : outcome === 'lose' ? 'Поражение' : 'Ничья';
}

function modeStatsFromTotals(progress: ProgressData): ModeStats {
  return {
    games: progress.stats.games,
    wins: progress.stats.wins,
    draws: progress.stats.draws,
    losses: progress.stats.losses,
  };
}

function statCard(iconName: IconName, label: string, value: string, sub = ''): string {
  return `<div class="pstat-card">
    <span class="pstat-icon">${icon(iconName, 18)}</span>
    <span class="pstat-value">${escapeHtml(value)}</span>
    <span class="pstat-label">${escapeHtml(label)}</span>
    ${sub ? `<span class="pstat-sub">${escapeHtml(sub)}</span>` : ''}
  </div>`;
}

function levelRow(levelId: BotLevelId, stats: ModeStats): string {
  const level = getBotLevel(levelId);
  const rate = winRate(stats);
  return `<div class="level-row">
    <span class="level-name">${escapeHtml(level.label)}</span>
    <span class="level-bar"><i style="width:${rate}%"></i></span>
    <span class="level-numbers"><strong>${stats.wins}</strong>/${stats.games} · ${rate}%</span>
  </div>`;
}

function statsPanelHtml(progress: ProgressData): string {
  const s = progress.stats;
  const total = modeStatsFromTotals(progress);
  const cards = [
    statCard('chart', 'Партий', String(s.games)),
    statCard('trophy', 'Побед', String(s.wins)),
    statCard('draw', 'Ничьих', String(s.draws)),
    statCard('flag', 'Поражений', String(s.losses)),
    statCard('stars', 'Винрейт', `${winRate(total)}%`, `Очки: ${scoreRate(total)}%`),
    statCard('firework', 'Серия побед', String(s.currentStreak), `рекорд ${s.bestStreak}`),
  ].join('');

  const modeCard = (title: string, iconName: IconName, stats: ModeStats, cls: string): string => `
    <div class="pmode-card ${cls}">
      <div class="pmode-head"><span class="pmode-icon">${icon(iconName, 18)}</span><strong>${title}</strong></div>
      <div class="pmode-main"><strong>${stats.games}</strong><span>${plural(stats.games, ['партия', 'партии', 'партий'])}</span></div>
      <div class="pmode-meta"><span>${icon('trophy', 13)} ${stats.wins}</span><span>${icon('draw', 13)} ${stats.draws}</span><span>${icon('flag', 13)} ${stats.losses}</span><span>${winRate(stats)}%</span></div>
    </div>`;

  const levels = BOT_LEVELS.map((level) => levelRow(level.id, s.bot.byLevel[level.id])).join('');

  return `
    <div class="pstats-note${s.games === 0 ? ' is-empty' : ''}">
      ${icon(s.games === 0 ? 'sparkles' : 'chart', 18)}
      <span>${s.games === 0 ? 'Сыграйте первую партию — статистика и достижения появятся здесь автоматически.' : 'Статистика обновляется после каждой завершённой партии и сохраняется в браузере. Подключите облако, чтобы перенести её на другое устройство.'}</span>
    </div>
    <div class="pstats-grid">${cards}</div>
    <h4 class="psection-title">По режимам</h4>
    <div class="pmodes-grid">
      ${modeCard('С ботом', 'bot', s.bot, 'is-bot')}
      ${modeCard('Онлайн с другом', 'globe', s.online, 'is-online')}
    </div>
    <h4 class="psection-title">Против бота по уровням</h4>
    <div class="plevels">${levels}</div>
    <div class="pactivity">
      <span class="pactivity-chip">${icon('flip', 14)} Рокировок: <strong>${s.castles}</strong></span>
      <span class="pactivity-chip">${icon('star', 14)} Превращений: <strong>${s.promotions}</strong></span>
      <span class="pactivity-chip">${icon('chart', 14)} Ваших ходов: <strong>${s.playerMoves}</strong></span>
    </div>
  `;
}

function achievementsPanelHtml(progress: ProgressData): string {
  const unlockedCount = ACHIEVEMENTS.filter((achievement) => progress.achievements[achievement.id]).length;
  const percent = Math.round((unlockedCount / ACHIEVEMENTS.length) * 100);
  const cards = ACHIEVEMENTS.map((achievement) => {
    const unlockedAt = progress.achievements[achievement.id];
    let footer = '';
    if (unlockedAt) {
      footer = `<span class="ach-state is-unlocked">${icon('check', 13)} Получено ${escapeHtml(formatDateShort(unlockedAt))}</span>`;
    } else if (achievement.progress) {
      const [current, target] = achievement.progress(progress);
      const width = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
      footer = `<span class="ach-progress"><span class="ach-bar"><i style="width:${width}%"></i></span><span>${current}/${target}</span></span>`;
    } else {
      footer = `<span class="ach-state">Пока не получено</span>`;
    }
    return `<div class="ach-card${unlockedAt ? ' is-unlocked' : ' is-locked'}">
      <span class="ach-icon">${icon(achievement.icon, 20)}</span>
      <div class="ach-info">
        <strong>${escapeHtml(achievement.title)}</strong>
        <span>${escapeHtml(achievement.description)}</span>
        ${footer}
      </div>
    </div>`;
  }).join('');

  return `
    <div class="ach-summary">
      <div class="ach-summary-head">
        <span class="ach-summary-icon">${icon('trophy', 24)}</span>
        <div>
          <strong>${unlockedCount} из ${ACHIEVEMENTS.length}</strong>
          <span>достижений открыто</span>
        </div>
        <span class="ach-summary-percent">${percent}%</span>
      </div>
      <div class="ach-summary-bar"><i style="width:${percent}%"></i></div>
    </div>
    <div class="ach-grid">${cards}</div>
  `;
}

function gamesPanelHtml(progress: ProgressData): string {
  if (progress.games.length === 0) {
    return `<div class="pempty">
      <span class="pempty-icon">${icon('play', 28)}</span>
      <strong>Сохранённых партий пока нет</strong>
      <p>Каждая завершённая партия с ботом или другом попадёт в архив. Здесь можно будет открыть её, посмотреть по ходам, скопировать или скачать PGN.</p>
    </div>`;
  }
  const rows = progress.games
    .map((record) => {
      const label = outcomeLabel(record.outcome);
      const where =
        record.mode === 'bot'
          ? record.opponentLabel
          : `Онлайн${record.room ? ` · комната ${record.room}` : ''}`;
      const fullMoves = Math.ceil(record.totalMoves / 2);
      const meta = `${formatDateTime(record.date)} · ${where} · ${fullMoves} ${plural(fullMoves, ['ход', 'хода', 'ходов'])} · ${formatDuration(record.durationSeconds)}`;
      const id = escapeHtml(record.id);
      return `<div class="game-row">
        <span class="game-badge is-${record.outcome}">${label}</span>
        <div class="game-info">
          <strong>${escapeHtml(record.detail || label)}</strong>
          <span>${escapeHtml(meta)}</span>
        </div>
        <div class="game-actions">
          <button type="button" class="btn btn-secondary btn-small game-watch" data-progress-action="replay" data-game-id="${id}" aria-label="Посмотреть партию">${icon('play', 15)}<span>Смотреть</span></button>
          <button type="button" class="icon-btn game-icon-btn" data-progress-action="game-pgn-copy" data-game-id="${id}" title="Скопировать PGN" aria-label="Скопировать PGN">${icon('copy', 16)}</button>
          <button type="button" class="icon-btn game-icon-btn" data-progress-action="game-pgn-download" data-game-id="${id}" title="Скачать PGN" aria-label="Скачать PGN">${icon('download', 16)}</button>
          <button type="button" class="icon-btn game-icon-btn is-danger" data-progress-action="game-delete" data-game-id="${id}" title="Удалить партию" aria-label="Удалить партию">${icon('trash', 16)}</button>
        </div>
      </div>`;
    })
    .join('');
  return `<div class="games-list">${rows}</div>`;
}

export function cloudPanelHtml(
  progress: ProgressData,
  settings: Settings,
  state: CloudUiState,
): string {
  const connected = Boolean(normalizeCloudCode(settings.cloudCode));
  const code = connected ? formatCloudCode(settings.cloudCode) : '';
  const disabled = state.busy ? ' disabled' : '';
  const message = state.message
    ? `<div class="cloud-message is-${state.messageKind}" role="status">${icon(state.messageKind === 'error' ? 'info' : state.messageKind === 'success' ? 'check' : 'info', 16)}<span>${escapeHtml(state.message)}</span></div>`
    : '';
  const cloudCard = connected
    ? `<div class="cloud-card is-connected">
        <div class="cloud-card-head">
          <span class="cloud-state">${icon('cloud', 20)}<strong>Облако подключено</strong></span>
          ${state.busy ? '<span class="spinner"></span>' : ''}
        </div>
        <div class="cloud-code-row">
          <code class="cloud-code">${escapeHtml(code)}</code>
          <button type="button" class="icon-btn" data-progress-action="cloud-copy" title="Скопировать код" aria-label="Скопировать код синхронизации">${icon('copy', 17)}</button>
        </div>
        <p class="hint">Код — единственный ключ к облачному сохранению. Храните его в надёжном месте. Данные обновлены: ${escapeHtml(formatDateTime(progress.updatedAt))}.</p>
        <div class="cloud-actions">
          <button type="button" class="btn btn-primary" data-progress-action="cloud-sync"${disabled}>${icon('rematch', 18)}<span>Синхронизировать</span></button>
          <button type="button" class="btn btn-secondary" data-progress-action="cloud-pull"${disabled}>${icon('download', 18)}<span>Загрузить из облака</span></button>
          <button type="button" class="btn btn-ghost" data-progress-action="cloud-disconnect"${disabled}>${icon('close', 18)}<span>Отключить</span></button>
        </div>
      </div>`
    : `<div class="cloud-card">
        <div class="cloud-card-head">
          <span class="cloud-state">${icon('cloud', 20)}<strong>Облачное сохранение</strong></span>
          ${state.busy ? '<span class="spinner"></span>' : ''}
        </div>
        <p class="hint">Создайте код — статистика, достижения и партии зашифруются и сохранятся в облаке. На другом устройстве введите тот же код, чтобы продолжить с того же места.</p>
        <button type="button" class="btn btn-primary btn-block" data-progress-action="cloud-create"${disabled}>${icon('plus', 18)}<span>Создать облачный код</span></button>
        <div class="cloud-connect">
          <label class="field" for="cloud-code-input"><span>Уже есть код?</span></label>
          <div class="cloud-connect-row">
            <input id="cloud-code-input" class="code-input cloud-code-input" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="29" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" aria-label="Код синхронизации">
            <button type="button" class="btn btn-secondary" data-progress-action="cloud-connect"${disabled}>${icon('login', 18)}<span>Подключиться</span></button>
          </div>
        </div>
      </div>`;

  return `
    ${message}
    ${cloudCard}
    <div class="cloud-note">
      ${icon('info', 15)}
      <span>Облако — это зашифрованный снимок в публичном MQTT-брокере HiveMQ. Брокер может очистить данные, поэтому периодически скачивайте резервную копию. Код синхронизации не передаётся на сервер в открытом виде.</span>
    </div>
    <div class="cloud-backup">
      <div class="cloud-card-head"><span class="cloud-state">${icon('download', 19)}<strong>Резервная копия</strong></span></div>
      <p class="hint">JSON-файл со статистикой, достижениями, партиями и настройками оформления. Можно импортировать на другом устройстве.</p>
      <div class="cloud-actions">
        <button type="button" class="btn btn-secondary" data-progress-action="backup-export">${icon('download', 18)}<span>Скачать JSON</span></button>
        <button type="button" class="btn btn-secondary" data-progress-action="backup-import">${icon('upload', 18)}<span>Импорт из JSON</span></button>
      </div>
      <div class="cloud-danger">
        <p class="hint">Сброс удалит локальную статистику, достижения и архив партий. Если облако подключено, его снимок тоже будет перезаписан.</p>
        <div class="cloud-actions">
          <button type="button" class="btn btn-danger btn-small" data-progress-action="progress-reset">${icon('trash', 16)}<span>Сбросить прогресс</span></button>
        </div>
      </div>
    </div>
  `;
}

export function progressBodyHtml(
  progress: ProgressData,
  activeTab: ProgressTab,
  settings: Settings,
  cloud: CloudUiState,
): string {
  const unlockedCount = ACHIEVEMENTS.filter((achievement) => progress.achievements[achievement.id]).length;
  const tabs: { id: ProgressTab; label: string; badge?: string; iconName: IconName }[] = [
    { id: 'stats', label: 'Статистика', iconName: 'chart' },
    { id: 'achievements', label: 'Достижения', badge: `${unlockedCount}/${ACHIEVEMENTS.length}`, iconName: 'trophy' },
    { id: 'games', label: 'Партии', badge: String(progress.games.length), iconName: 'play' },
    { id: 'cloud', label: 'Облако', iconName: 'cloud' },
  ];
  const tabButtons = tabs
    .map(
      (tab) => `<button type="button" class="ptab${tab.id === activeTab ? ' is-active' : ''}" role="tab" aria-selected="${tab.id === activeTab}" data-progress-tab="${tab.id}"${tab.id === activeTab ? ' data-autofocus' : ''}>
        ${icon(tab.iconName, 15)}<span>${tab.label}</span>${tab.badge !== undefined ? `<em>${tab.badge}</em>` : ''}
      </button>`,
    )
    .join('');
  return `
    <div class="progress-tabs" role="tablist" aria-label="Разделы прогресса">${tabButtons}</div>
    <section class="ppanel" data-progress-panel="stats" role="tabpanel"${activeTab === 'stats' ? '' : ' hidden'}>
      ${activeTab === 'stats' ? statsPanelHtml(progress) : ''}
    </section>
    <section class="ppanel" data-progress-panel="achievements" role="tabpanel"${activeTab === 'achievements' ? '' : ' hidden'}>
      ${activeTab === 'achievements' ? achievementsPanelHtml(progress) : ''}
    </section>
    <section class="ppanel" data-progress-panel="games" role="tabpanel"${activeTab === 'games' ? '' : ' hidden'}>
      ${activeTab === 'games' ? gamesPanelHtml(progress) : ''}
    </section>
    <section class="ppanel" data-progress-panel="cloud" role="tabpanel"${activeTab === 'cloud' ? '' : ' hidden'}>
      ${activeTab === 'cloud' ? cloudPanelHtml(progress, settings, cloud) : ''}
    </section>
  `;
}

/** Перерисовывает содержимое одной вкладки при переключении. */
export function panelHtmlForTab(
  tab: ProgressTab,
  progress: ProgressData,
  settings: Settings,
  cloud: CloudUiState,
): string {
  switch (tab) {
    case 'stats':
      return statsPanelHtml(progress);
    case 'achievements':
      return achievementsPanelHtml(progress);
    case 'games':
      return gamesPanelHtml(progress);
    case 'cloud':
      return cloudPanelHtml(progress, settings, cloud);
  }
}

export function savedGameById(progress: ProgressData, id: string): GameRecord | undefined {
  return progress.games.find((game) => game.id === id);
}
