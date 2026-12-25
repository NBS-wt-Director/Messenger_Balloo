# Тикет 1798208484 — Логотип в меню, закреплённые чаты, модалка приглашений с QR

**Создан:** 25.12.2026 19:21 (unix 1798208484)
**Статус:** `[x]` код готов — перенесён в `Done/` 25.12.2026 по правилу
автопилота `1797841200` (остался только шаг владельца: деплой и браузерная
приёмка). Батчи деплоя и чек-лист приёмки — в
`with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел «Задачи владельцу — 25.12.2026
(тик. 1798208484 …)».
**Источник запроса:** владелец 25.12.2026 — три пункта: логотип в левом меню (п.4),
закреплённые чаты не отличаются (п.5), улучшить создание пригласительных ссылок (п.6).

## Цель

1. **Логотип — в ДВУХ местах** (уточнение владельца 25.12.2026):
   - **сайд-меню** (`packages/web/src/components/sidebar/Sidebar.tsx`, эмодзи 🎈) —
     заменить на `product-logo.png`; в свёрнутом рейле — только логотип, в
     раскрытом — логотип + «Balloo»;
   - **меню узлов** (`packages/ui/src/components/TopbarMenu.tsx`, `<div class="topbar__logo-icon">B</div>`) —
     заменить букву «B» на `product-logo.png`.
2. **Закреплённые чаты:** визуально отличать — градиентное затенение к правому
   верхнему углу. Разделители «Закреплённые» / «Остальные» — только если есть
   закреплённые.
3. **Права при запуске (новое требование владельца 25.12.2026):**
   - Если пользователь авторизован и у него нет прав, по которым он ранее не
     принимал решения (все права `granted`/`denied`) — **не показывать** окно
     запроса прав при запуске.
   - Каждая функция, требующая прав (микрофон, камера, уведомления и т.д.), при
     своём запуске, если прав не хватает — **вызывает форму** (общая модалка
     `PermissionRequestModal`), где недостающее право **выделяется рамкой**.
   - Причина: показывать одно и то же окно при каждом запуске — раздражает
     пользователей.
4. **Модалка приглашений с QR:**
   - Открывается из трёх мест: меню чата `⋮`, настройки группы, экран «Приглашения».
   - Две вкладки: текст (существующая форма создания — срок действия, «в контакты»,
     текст приглашения, выбор групп) и QR-код (генерируется из текстовой ссылки).
   - Выбор других групп: только группы, где я owner/admin (клиент); серверные
     проверки не меняем.
   - Текущая группа (из которой открыли) предвыбрана и чекбокс заблокирован.
   - Настройки QR хранятся на сервере (JSON-поле в `InviteLink`).
   - Цвет оформления — 4 базовые темы (`russian`, `dark`, `light`, `ural`) с градиентами.
   - Логотип — переключатель: нет / Balloo / маскот / аватарка группы.
   - Надписи — два поля: верх (по умолчанию название группы, или текст приглашения
     если групп несколько), низ («Мы есть в Balloo. Присоединяйся!»).
   - Рубленый стиль, прямые углы 90°.
   - Ориентация: портретная / альбомная.
   - Предпросмотр в реальном времени.
   - Кнопка скачивания → PDF A4.
   - Если у ссылки есть QR (сохранены настройки) — в списке кнопка «Просмотреть» и
     «Скачать».

## Подзадачи

- [x] 1. Логотип: `Sidebar.tsx` — `<img src="/assets/logos/product-logo.png">` вместо 🎈;
  в рейле только логотип, в раскрытом — логотип + «Balloo». Проверка: web tsc, тест Sidebar.
  **Сделано:** логотип также в `TopbarMenu.tsx` (меню узлов) — вместо буквы «B».
  Доказательство: `web tsc --noEmit` exit 0; `pnpm --filter @balloo/web test` —
  102 files / 797 tests passed (25.12.2026).
- [x] 2. Закреплённые: `ChatItem.tsx` — градиент к правому верхнему углу для `chat.pinned`;
  `ChatList.tsx` — разделители «Закреплённые» / «Остальные» при наличии закреплённых.
  Проверка: web tsc, тест ChatList.
  **Сделано:** `.list__item--pinned` (radial-gradient, переменная `--pinned-shade`
  в `themes.css`), `.list__section-title`; тесты в `ChatList.test.tsx`.
- [x] 2б. Права при запуске (цель 3): `PwaStartupGate` показывает окно только для
  нерешённых прав (`prompt`) и один раз (`balloo-permissions-shown` в localStorage);
  `PermissionListModal` + `PermissionRequestModal` + `permissionRequestStore`;
  `requestPermissionWithPrompt()` в `services/permissions.ts` — форма вызывается
  функцией при нехватке права, недостающее право выделяется рамкой. Точки вызова:
  `callEngine.ts`, `VoiceMessageModal.tsx`, `PairScanScreen.tsx`.
  Доказательство: web tsc 0; web тесты 797 passed (вкл. `PermissionRequestModal.test.tsx`,
  `PwaStartupGate.test.tsx`).
- [x] 3. Сервер: миграция `InviteLink.qrSettings Json?` (аддитивная), `inviteService.ts` —
  сохранение/чтение `qrSettings` в `createInvite`/`getInvites`/`updateInvite`.
  Проверка: server tsc, тесты invite.
  **Сделано:** `packages/shared/prisma/migrations/20261225190000_invite_qr_settings`
  (`ALTER TABLE invite_links ADD COLUMN qrSettings JSONB`); `inviteService.ts` —
  `qrSettings` в `createInvite`/`getInvites`/`updateInvite`; `PATCH /api/invites/:id`
  (`updateInviteCtrl`, только создатель — чужому 403). Локально миграция применена
  (`pnpm db:migrate`: 20261225190000_invite_qr_settings applied).
  Доказательство: `tsc --noEmit` server exit 0; `jest invites-link-flow` —
  10 passed (вкл. 2 новых теста qrSettings и 403).
- [x] 4. Клиент: компонент `InviteQrModal` — вкладки «Текст» / «QR», форма текста
  (существующая), QR-настройки (4 темы, 4 логотипа, 2 надписи, ориентация),
  предпросмотр в реальном времени. Проверка: web tsc, тест компонента.
  **Сделано:** `packages/web/src/components/invite/InviteQrModal.tsx`,
  `qrThemes.ts` (russian/dark/light/ural), `styles/invite-qr.css` (прямые углы 90°),
  `api.ts` — `InviteQrSettings`, `api.updateInvite`, `qrSettings` в `api.createInvite`.
  Доказательство: `tsc --noEmit` web exit 0; `vitest invite-qr-modal` — 5 passed.
- [x] 5. Клиент: генерация QR из ссылки (`qrcode` lib), рендер в canvas/SVG с логотипом
  и надписями, скачивание PDF A4 (jsPDF или html2canvas). Проверка: web tsc, тест.
  **Сделано:** `qrPoster.ts` (`renderQrPoster`: `qrcode` + логотип в центре,
  надписи, портрет 1080×1350 / альбом 1350×1080, таймаут загрузки картинок 3 с),
  `qrPdf.ts` (`downloadInviteQrPdf` → jsPDF A4, `balloo-invite.pdf`), добавлена
  зависимость `jspdf@^2.5.2` в `packages/web`.
  Доказательство: `vitest invite-qr-pdf` — 2 passed; `vite build` exit 0
  (чанк `InviteQrModal-BiAOxV0k.js`).
- [x] 6. Интеграция: меню чата `⋮` («Пригласить»), настройки группы (заменить инлайн),
  экран «Приглашения» (кнопка «Создать»). Проверка: web tsc, тесты.
  **Сделано:** `ChatHeader.tsx` — пункт «📨 Пригласить» (`onInvite`, группа/канал);
  `ChatViewScreen.tsx` — открытие модалки + список групп owner/admin;
  `GroupSettingsScreen.tsx` — инлайн-форма заменена кнопкой «📨 Пригласить
  (текст + QR)» (`group-invite-open`), `onSaved` заполняет поле ссылки;
  `InvitesScreen.tsx` — вкладка «Создать» → кнопка `invites-open-create`;
  в списке для ссылок с `qrSettings` — «👁 Просмотреть» и «⬇ Скачать»;
  клиентская фильтрация групп по роли owner/admin.
  Доказательство: `vitest` web — 104 files / 804 tests passed (обновлены
  2 теста `group-settings.test.tsx` под модалку).
- [x] 7. Финальные проверки: web tsc 0, server tsc 0, тесты (последовательно), vite build 0.
  **Доказательство (25.12.2026):** `tsc --noEmit` web exit 0; `tsc --noEmit`
  server exit 0; `vitest run` web — 104 files / 804 tests passed;
  `jest invites-link-flow` — 10 passed; `vite build` web — ✓ built in 13.50s.

## Критерии готовности

- Все подзадачи `[x]` с доказательствами.
- `tsc --noEmit` web и server = 0.
- Тесты (web, server) — 0 failed.
- `vite build` web = 0.

## Проблемы и решения

- Субагент на QR-модалку был остановлен watchdog через 30 мин, не успев ничего
  создать → компоненты (темы, постер, PDF, модалка, стили, тесты) сделаны
  основным агентом.
- `pnpm add jspdf` в `packages/web` дописал в `pnpm-workspace.yaml` строку
  `core-js: set this to true or false` → исправлено на `core-js: false`.
- `npx tsc` в `packages/web` подхватывал пакет-ловушку → использовать
  `./node_modules/.bin/tsc` (и `./node_modules/.bin/vitest`).
- jsdom без canvas: `HTMLCanvasElement.getContext` бросает not-implemented →
  в `qrPoster.loadImage` добавлен таймаут 3 с; в тестах canvas замокан.
- Тесты `group-settings.test.tsx` проверяли старую инлайн-форму ссылки →
  переписаны под модалку (`api.createInvite`).

## Результат

Все подзадачи `[x]`. Готово к деплою: миграция `20261225190000_invite_qr_settings`
(аддитивная, одна колонка `invite_links.qrSettings JSONB`), новая зависимость
`jspdf@^2.5.2` в `packages/web` (нужна пересборка `web-assets` и `web`).
Проверки: web tsc 0, server tsc 0, web тесты 804/804, server invites 10/10,
vite build 0.

**Не проверено вживую:** браузерная приёмка модалки/QR/PDF (нужен владелец
после деплоя) — до неё статус «не подтверждено».
