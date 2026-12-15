# Лицензии и благодарности

Проект использует собственный код и открытые материалы. Ниже перечислены
сторонние компоненты, их авторы и лицензии.

## Код проекта

Исходный код приложения распространяется по лицензии **MIT** — см. [LICENSE](LICENSE).
Лицензии на сторонние наборы фигур, шрифты и библиотеки сохраняются за их авторами.

## Наборы шахматных фигур

Файлы наборов лежат в `src/assets/pieces/` без изменений.

| Набор | Где используется | Автор | Лицензия | Источник |
| --- | --- | --- | --- | --- |
| **Kiwen-Suwi** | «Модерн» (по умолчанию в темах «Светлая» и «Тёмная») | neverRare | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece/kiwen-suwi) |
| **Chessnut** | «Классика» (по умолчанию в теме «Классика») | Alexis Luengas | [Apache License 2.0](licenses/Apache-2.0-Chessnut.txt) | [LexLuengas/chessnut-pieces](https://github.com/LexLuengas/chessnut-pieces) |
| **Fantasy** | «Фэнтези» (по умолчанию в теме «Магия») | Maurizio Monge | [MIT](licenses/MIT-Fantasy.txt) | [maurimo/chess-art](https://github.com/maurimo/chess-art) |
| **Celtic** | «Кельтские» | Maurizio Monge | [MIT](licenses/MIT-Celtic.txt) | [lichess-org/lila](https://github.com/lichess-org/lila/tree/master/public/piece/celtic) |
| **Firi** | «Золотые» | James Faure | [CC BY 4.0](licenses/CC-BY-4.0-Firi.txt) | [jfaure/Firi-pieceset](https://github.com/jfaure/Firi-pieceset) |
| **RhosGFX** | «Тёплое дерево» | RhosGFX | [CC0 1.0](licenses/CC0-1.0-Rhosgfx.txt) | [rhosgfx.itch.io](https://rhosgfx.itch.io/) |

Атрибуция Kiwen-Suwi: `licenses/CC-BY-4.0-Kiwen-Suwi.txt`. Наборы можно выбирать
независимо от темы в разделе «Кастомизация». Цветовые схемы досок созданы средствами
проекта и не используют сторонние изображения.

## Шрифты

Шрифты подключены локально через `@fontsource-variable`, поэтому работают офлайн.

| Шрифт | Автор | Лицензия | Текст лицензии |
| --- | --- | --- | --- |
| **Manrope** | The Manrope Project Authors | SIL Open Font License 1.1 | [OFL-Manrope.txt](licenses/OFL-Manrope.txt) |
| **Playfair Display** | Claus Eggers Sørensen / The Playfair Project Authors | SIL Open Font License 1.1 | [OFL-PlayfairDisplay.txt](licenses/OFL-PlayfairDisplay.txt) |

## Библиотеки

Эти библиотеки включены в собранный бандл (минифицированы сборщиком):

- [chess.js](https://github.com/jhlywa/chess.js) — правила шахмат, BSD-2-Clause.
- [MQTT.js](https://github.com/mqttjs/MQTT.js) — MQTT-клиент для браузера, MIT.
- [three.js](https://github.com/mrdoob/three.js) — WebGL-рендер 3D-доски и фигур, MIT.
- [Workbox](https://github.com/GoogleChrome/workbox) / [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) — офлайн-кэш и service worker, MIT.

Инструменты разработки (Vite, TypeScript, sharp, playwright-core, gh-pages) распространяются
по своим лицензиям и в готовом приложении не используются.

## Сетевая инфраструктура

Сетевая игра использует публичные MQTT-брокеры EMQX (`broker.emqx.io`) и HiveMQ
(`broker.hivemq.com`) как резервный. Авторы проекта не связаны с этими сервисами.
Не отправляйте через игру конфиденциальные данные: сообщения проходят через публичный
брокер и защищены только случайным кодом комнаты.

Облачное сохранение прогресса и партий работает через публичный брокер HiveMQ:
снимок шифруется AES-GCM ключом, выведенным из кода синхронизации, и публикуется
как retained-сообщение. В топик попадает только хэш кода. Брокер может удалить
retained-сообщения, а сам механизм не заменяет аккаунт и базу данных; в приложении
есть резервное копирование и импорт JSON. Ответственность за сохранность кода
синхронизации лежит на пользователе.

## Вдохновение

Тема «Магия» и анимация взятия вдохновлены волшебными шахматами из популярной культуры.
Игра не использует логотипы, кадры, музыку, названия или иные материалы кинофраншиз;
все визуальные эффекты и звуки созданы средствами браузера (CSS, Canvas, Web Audio),
а фигуры взяты из наборов с открытыми лицензиями.
