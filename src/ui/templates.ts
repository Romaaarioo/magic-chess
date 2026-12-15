import { THEMES, TIME_CONTROLS } from '../core/types';
import { escapeHtml } from '../core/util';
import { icon } from './icons';
import { pieceUrl } from './pieces';

function timeOptionsHtml(): string {
  return TIME_CONTROLS.map(
    (control) => `<option value="${escapeHtml(control.id)}">${escapeHtml(control.label)}</option>`,
  ).join('');
}

export function shellTemplate(): string {
  const themeButtons = THEMES.map(
    (theme) => `
      <button type="button" class="theme-btn" data-theme-btn="${theme.id}" aria-pressed="false" title="${escapeHtml(theme.label)} — ${escapeHtml(theme.description)}">
        <span class="theme-swatch theme-swatch-${theme.id}" aria-hidden="true"></span>
        <span class="theme-name">${escapeHtml(theme.label)}</span>
      </button>`,
  ).join('');

  const motes = Array.from({ length: 26 }, () => {
    const x = (Math.random() * 100).toFixed(2);
    const delay = (Math.random() * 16).toFixed(2);
    const duration = (11 + Math.random() * 15).toFixed(2);
    const size = (2 + Math.random() * 4).toFixed(1);
    const drift = (Math.random() * 90 - 45).toFixed(0);
    const opacity = (0.25 + Math.random() * 0.55).toFixed(2);
    return `<span class="mote" style="--x:${x}%;--delay:-${delay}s;--dur:${duration}s;--size:${size}px;--drift:${drift}px;--o:${opacity}"></span>`;
  }).join('');

  return `
  <div class="ambient" aria-hidden="true">
    <span class="orb orb-one"></span>
    <span class="orb orb-two"></span>
    <span class="orb orb-three"></span>
    <div class="candle candle-left"><span class="candle-wax"></span><span class="candle-flame"></span></div>
    <div class="candle candle-right"><span class="candle-wax"></span><span class="candle-flame"></span></div>
    <div class="motes">${motes}</div>
  </div>

  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="brand-mark"><img src="${pieceUrl('magic', 'w', 'n')}" alt=""></span>
        <span class="brand-text">
          <span class="brand-title"><span class="brand-title-long">Волшебные шахматы</span><span class="brand-title-short">Шахматы</span></span>
          <span class="brand-sub">магия, стратегия и немного волшебства</span>
        </span>
      </div>
      <div class="topbar-actions">
        <div class="theme-switch" role="group" aria-label="Оформление">
          ${themeButtons}
        </div>
        <button type="button" class="icon-btn" data-action="customize" id="customize-btn" aria-label="Кастомизация" title="Кастомизация">${icon('palette', 20)}</button>
        <button type="button" class="icon-btn" data-action="progress" id="progress-btn" aria-label="Прогресс и достижения" title="Прогресс и достижения">${icon('chart', 20)}</button>
        <button type="button" class="icon-btn" data-action="sound" id="sound-btn" aria-label="Звук" aria-pressed="true" title="Звук"></button>
        <button type="button" class="icon-btn" data-action="install" id="install-btn" aria-label="Установить приложение" title="Установить приложение" hidden>${icon('install', 20)}</button>
        <button type="button" class="icon-btn" data-action="help" id="help-btn" aria-label="Правила и справка" title="Правила и справка">${icon('help', 20)}</button>
      </div>
    </div>
  </header>

  <main class="game-layout">
    <section class="board-column" aria-label="Шахматная партия">
      <div class="play-area">
        <div class="player-bar" id="player-top" data-color="b"></div>
        <div class="board-shell" id="board-shell">
          <div class="board-frame" id="board-frame">
            <div class="board" id="board" role="group" aria-label="Шахматная доска. Выберите фигуру, чтобы увидеть возможные ходы. Стрелки перемещают фокус по клеткам.">
              <div class="squares" id="squares" role="presentation"></div>
              <div class="pieces" id="pieces" aria-hidden="true"></div>
            </div>
            <div class="board-3d" id="board-3d" tabindex="0" role="application" aria-label="Объёмная шахматная доска. Кликните фигуру или клетку, чтобы выбрать ход. Стрелки перемещают фокус, Enter или пробел выбирают клетку. Потяните доску, чтобы повернуть камеру." hidden></div>
            <div class="board3d-loader" id="board3d-loading" hidden><span class="spinner"></span><span>Собираем 3D-доску…</span></div>
          </div>
        </div>
        <div class="player-bar" id="player-bottom" data-color="w"></div>
      </div>
    </section>

    <aside class="side-panel" aria-label="Управление партией">
      <section class="panel status-panel" aria-label="Статус партии">
        <div class="status-head">
          <span class="status-dot is-turn" id="status-dot"></span>
          <span class="eyebrow" id="status-eyebrow">Партия с ботом</span>
          <span class="online-badge" id="online-badge" hidden></span>
        </div>
        <h2 class="status-title" id="status-title" aria-live="polite">Ваш ход</h2>
        <p class="status-sub" id="status-sub"></p>
      </section>

      <nav class="mode-switch" aria-label="Режим игры">
        <button type="button" class="mode-btn" data-action="mode-bot" id="mode-bot" aria-pressed="true">${icon('bot', 18)}<span>С ботом</span></button>
        <button type="button" class="mode-btn" data-action="mode-online" id="mode-online" aria-pressed="false">${icon('globe', 18)}<span>С другом</span></button>
      </nav>

      <div class="online-banner" id="online-banner" hidden></div>

      <section class="panel settings-panel" id="settings-panel" aria-label="Настройки партии"></section>

      <section class="panel actions-panel" aria-label="Управление партией">
        <h3 class="panel-title">Управление</h3>
        <div class="action-grid" id="action-grid"></div>
      </section>

      <section class="panel moves-panel" aria-label="История ходов">
        <div class="panel-head">
          <h3 class="panel-title">Ходы</h3>
          <div class="panel-tools">
            <button type="button" class="mini-btn" data-action="pgn-download" id="pgn-download-btn" title="Скачать PGN" aria-label="Скачать партию в формате PGN">${icon('download', 16)}</button>
            <button type="button" class="mini-btn" data-action="pgn-copy" id="pgn-copy-btn" title="Скопировать PGN" aria-label="Скопировать партию в формате PGN">${icon('copy', 16)}</button>
          </div>
        </div>
        <div class="moves-body" id="moves-body">
          <p class="empty">Сделайте первый ход — партия начнётся.</p>
        </div>
      </section>
    </aside>
  </main>

  <footer class="app-footer">
    <span>Волшебные шахматы</span>
    <span class="footer-dot">·</span>
    <span>PWA: работает офлайн</span>
    <span class="footer-dot">·</span>
    <a href="https://github.com/Romaaarioo/magic-chess" target="_blank" rel="noopener">GitHub</a>
  </footer>

  <canvas id="fx-canvas" class="fx-canvas" aria-hidden="true"></canvas>
  <div class="toast-root" id="toast-root" role="status" aria-live="polite"></div>
  <div class="modal-root" id="modal-root"></div>
  ${onlineOverlayTemplate()}
  `;
}

export function onlineOverlayTemplate(): string {
  return `
  <div class="online-overlay" id="online-overlay" hidden>
    <div class="online-modal" role="dialog" aria-modal="true" aria-label="Сетевая игра">
      <button type="button" class="modal-x" id="online-x" aria-label="Закрыть">${icon('close', 20)}</button>

      <div class="online-view" id="online-view-lobby">
        <div class="online-head">
          <span class="eyebrow">${icon('globe', 14)} Сетевая игра</span>
          <h2>Игра с другом</h2>
          <p class="modal-sub">Создайте комнату и отправьте другу ссылку или код. Партия начнётся, как только он войдёт.</p>
        </div>
        <div class="online-cards">
          <section class="online-card">
            <h3>${icon('share', 18)}<span>Пригласить друга</span></h3>
            <label class="field">
              <span>Ваш цвет</span>
              <select id="host-color" class="select">
                <option value="w">Белые</option>
                <option value="b">Чёрные</option>
                <option value="random">Случайно</option>
              </select>
            </label>
            <label class="field">
              <span>Контроль времени</span>
              <select id="host-time" class="select">${timeOptionsHtml()}</select>
            </label>
            <button type="button" class="btn btn-primary btn-block" id="create-room-btn">
              ${icon('plus', 18)}<span>Создать комнату</span>
            </button>
          </section>
          <section class="online-card">
            <h3>${icon('login', 18)}<span>Войти по коду</span></h3>
            <p class="hint">Друг уже создал комнату? Введите его код из 6 символов.</p>
            <form class="join-form" id="join-room-form" autocomplete="off">
              <input id="join-code-input" class="code-input" inputmode="text" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="6" placeholder="ABC123" aria-label="Код комнаты" />
              <button class="btn btn-secondary" type="submit">${icon('login', 18)}<span>Войти</span></button>
            </form>
            <p class="hint">Буквы A–Z (кроме I и O) и цифры 2–9.</p>
          </section>
        </div>
        <div class="online-error" id="online-error" role="alert" hidden></div>
        <p class="online-note">${icon('info', 14)}<span>Онлайн-игра идёт через публичный MQTT-сервер (EMQX, резерв — HiveMQ). Нужен интернет у обоих игроков; не передавайте личные данные.</span></p>
      </div>

      <div class="online-view" id="online-view-waiting" hidden>
        <div class="online-head">
          <span class="eyebrow">Комната создана</span>
          <h2>Пригласите друга</h2>
          <p class="modal-sub">Отправьте ссылку или код. Партия начнётся автоматически, когда друг войдёт в комнату.</p>
        </div>
        <div class="invite-code" id="waiting-code" aria-label="Код комнаты">ABC123</div>
        <div class="invite-link" id="waiting-link"></div>
        <div class="invite-actions">
          <button type="button" class="btn btn-primary" id="copy-invite-btn">${icon('copy', 18)}<span>Скопировать ссылку</span></button>
          <button type="button" class="btn btn-secondary" id="share-invite-btn">${icon('share', 18)}<span>Поделиться</span></button>
        </div>
        <div class="waiting-indicator"><span class="spinner"></span><span>Ожидаем соперника…</span></div>
        <button type="button" class="btn btn-ghost btn-block" id="cancel-waiting-btn">Отменить</button>
      </div>

      <div class="online-view" id="online-view-joining" hidden>
        <div class="online-head">
          <span class="eyebrow" id="joining-eyebrow">Подключение</span>
          <h2 id="joining-title">Входим в комнату</h2>
          <p class="modal-sub" id="joining-text"></p>
        </div>
        <div class="waiting-indicator"><span class="spinner"></span><span>Соединяемся с соперником…</span></div>
        <button type="button" class="btn btn-ghost btn-block" id="cancel-joining-btn">Отменить</button>
      </div>
    </div>
  </div>
  `;
}

export function helpBodyHtml(): string {
  return `
    <div class="help-content">
      <section>
        <h3>${icon('sparkles', 18)}<span>Как играть</span></h3>
        <ul>
          <li>Нажмите на свою фигуру — точка покажет свободные поля, кольцо покажет поле для взятия.</li>
          <li>Нажмите на подсвеченное поле, чтобы сделать ход. Пешка на последней горизонтали превращается в выбранную фигуру.</li>
          <li>Шах подсвечивается красным вокруг короля, последний ход — золотистым. Взятые фигуры видны рядом с часами.</li>
        </ul>
      </section>
      <section>
        <h3>${icon('swords', 18)}<span>Волшебное взятие</span></h3>
        <p>При взятии фигура атакует цель, а затем разлетается настоящими осколками: в теме «Магия» добавляются вспышка, ударная волна, искры, молнии и рунные звёзды. В классической теме летят щепки, в светлой и тёмной — стеклянные осколки. Сила эффекта зависит от темы и настроек устройства.</p>
      </section>
      <section>
        <h3>${icon('cube', 18)}<span>Объёмный 3D-вид</span></h3>
        <p>В «Кастомизации» выберите «Волшебное 3D». Доска и фигуры станут объёмными. Камеру можно повернуть, потянув доску, и приблизить колесом мыши или щипком. При взятии фигуру рассекает светящийся удар: она распадается на две половины и разлетается искрами. Вернуться к классическому 2D-виду можно там же или кнопкой «2D-вид» в панели действий.</p>
      </section>
      <section>
        <h3>${icon('bot', 18)}<span>Игра с ботом</span></h3>
        <p>Четыре уровня сложности: «Новичок», «Любитель», «Мастер» и «Эксперт». В партии с ботом доступны подсказка, отмена хода и ничья: бот принимает её, только если позиция действительно близка к равной. Часы можно отключить или выбрать контроль времени.</p>
      </section>
      <section>
        <h3>${icon('globe', 18)}<span>Игра с другом онлайн</span></h3>
        <p>Создайте комнату и отправьте другу ссылку или код из 6 символов. Когда друг войдёт, партия начнётся автоматически. Доступны реванш с обменом цветами, предложение ничьей, сдача и часы. Ходы передаются через публичный MQTT-сервер (EMQX, резерв — HiveMQ), поэтому обоим игрокам нужен интернет.</p>
      </section>
      <section>
        <h3>${icon('install', 18)}<span>Установка на iPhone и ПК</span></h3>
        <p><strong>iPhone / iPad (Safari):</strong> нажмите «Поделиться» → «На экран „Домой“» → «Добавить» (или кнопку со смартфоном в шапке). Приложение откроется на весь экран как PWA и сможет работать без интернета для игры с ботом.</p>
        <p><strong>Компьютер (Chrome / Edge):</strong> нажмите значок установки в адресной строке или кнопку со смартфоном в шапке. В браузере Safari на Mac: «Файл» → «Добавить в Dock».</p>
      </section>
      <section>
        <h3>${icon('clock', 18)}<span>Клавиатура и мелочи</span></h3>
        <ul>
          <li>Стрелки — переход по клеткам, Enter или пробел — выбор клетки, Esc — закрыть окно.</li>
          <li>Кнопка со звуком и выбор темы сохраняются в браузере. PGN можно скачать или скопировать из панели «Ходы».</li>
          <li>Оформление: «Светлая», «Тёмная», «Классика» и «Магия». Каждая тема меняет доску, фигуры, интерфейс, звуки и эффекты взятия.</li>
        </ul>
      </section>
      <section>
        <h3>${icon('palette', 18)}<span>Кастомизация и прогресс</span></h3>
        <p>В шапке есть кнопки «Кастомизация» (палитра) и «Прогресс» (график). В кастомизации выбираются вид партии (2D или 3D), наборы фигур, доски, аватар и эффект победы. В прогрессе — статистика, достижения, архив партий с просмотром по ходам, облачный код синхронизации и резервная копия JSON.</p>
      </section>
      <section>
        <h3>${icon('crown', 18)}<span>Благодарности</span></h3>
        <p>Наборы фигур: Kiwen-Suwi (neverRare, CC BY 4.0), Chessnut (Alexis Luengas, Apache 2.0), Fantasy и Celtic (Maurizio Monge, MIT), Firi (James Faure, CC BY 4.0), RhosGFX (CC0). Шрифты: Manrope и Playfair Display (SIL OFL). Игра вдохновлена волшебными шахматами, но использует только собственные и открытые материалы. <a href="https://github.com/Romaaarioo/magic-chess/blob/main/LICENSES.md" target="_blank" rel="noopener">Лицензии</a>.</p>
      </section>
    </div>
  `;
}
