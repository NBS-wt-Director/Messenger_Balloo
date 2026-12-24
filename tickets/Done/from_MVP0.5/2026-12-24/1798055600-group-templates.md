# Тикет 1798055600 — Шаблоны сообщений группы (MVP1)

**Создан:** 24.12.2026 (выделен из подзадачи 12 тикета `1798026591`)
**Статус:** `[x]` — выполнено 24.12.2026 полностью (сервер + вкладка «Шаблоны» + кнопка 📝 в панели ввода, ячейка 14)
**Источник:** решение владельца 23.12.2026 (`РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31, п.9): «Шаблоны… — всё реализуем в настройках и в использовании; создаём API и таблицы (MVP1)».

## Цель

Шаблоны сообщений группы: быстрые стандартные сообщения (приветствие, правила,
инфо) — создание/редактирование/удаление в настройках группы, использование при
отправке, счётчик использований.

## Макет-источник

`mockups/balloo-su/group-settings.html` Tab 3 «Шаблоны сообщений» (список +
статистика «Всего / Использовано (7д) / Категории» + модалки создания/редактирования),
MD: `mockups/balloo-su/group-settings.md` (API-секция templates),
`mockups/components/group-settings/group-settings.md`.

## Проект

### Функция
- Админ/модератор создаёт шаблон (категория: Приветствие/Правила/Инфо/своя,
  текст, опционально вложение).
- Участник при отправке сообщения видит кнопку «Шаблоны» → выбирает → текст
  подставляется в поле ввода (или отправляется сразу).
- Счётчик использований (за 7 дней — для статистики).

### Данные (только аддитивная миграция)
- `ChatTemplate`: id, chatId (FK cascade), title, category (`greeting|rules|info|custom`),
  content (Text), usageCount (Int default 0), createdBy, createdAt, updatedAt.
  `@@index([chatId])`, `@@map("chat_templates")`.

### Эндпоинты (канон `/api/v1/groups/*`, дубль на `/api/chats/*`)
- `GET /:id/templates` — список (любой участник);
- `POST /:id/templates` — создать (owner/admin/moderator);
- `PATCH /:id/templates/:templateId` — обновить;
- `DELETE /:id/templates/:templateId` — удалить;
- `POST /:id/templates/:templateId/use` — инкремент usageCount (при отправке).

### WS
- `group:template_created` (уже объявлен в `mockups/balloo-su/group-settings.md`),
  `group:template_updated`, `group:template_deleted`.

### UI
- `GroupSettingsScreen` вкладка «Шаблоны» (сейчас заглушка «Шаблоны пока не
  созданы»): список + модалка создания/редактирования + счётчики.
- Кнопка «Шаблоны» в области ввода чата группы (меню/поповер со списком).

## Подзадачи

- [x] 1. Модель `ChatTemplate` + миграция (аддитивная) + `pnpm db:migrate`.
  Миграция `20261224120000_chat_templates` применена (`_prisma_migrations`, таблица
  `chat_templates` проверена через `\d`).
- [x] 2. Сервис + эндпоинты `/api/v1/groups/:id/templates*` + `scripts/server_routes.txt`.
  Сервис — `chatService.ts` (`listChatTemplates`/`createChatTemplate`/`updateChatTemplate`/
  `deleteChatTemplate`/`useChatTemplate`); контроллеры — `chatController.ts`; пути
  продублированы на `/api/chats/:id/templates*`. `server_routes.txt` перегенерирован
  тестом `dump-routes`.
- [x] 3. WS-события `group:template_*` (`ws/types.ts` + рассылка): добавлены
  `WsGroupTemplateUpdated`/`WsGroupTemplateDeleted` (+ в union), рассылка из сервиса.
- [x] 4. UI: вкладка «Шаблоны» в GroupSettingsScreen (список, CRUD-модалки,
  статистика «Всего / Использовано / Категории» по макету Tab 3).
- [x] 5. UI: выбор шаблона при отправке сообщения в группе — **сделано 24.12.2026**
  (решение владельца §34.1/§34.2): кнопка 📝 занимает свободную ячейку **14** (конец
  очереди по правилу §34.1); одинарный клик — всплывающее окно со списком шаблонов,
  двойной — быстрый выпадающий список; выбор подставляет текст в поле и вызывает
  `POST …/templates/:id/use`; кнопка активна только в группе (вне группы — «скоро»).
  Макеты обновлены: `mockups/balloo-su/chats.html`, `mockups/desktop/chat.html`,
  `mockups/mobile/chat.html` + MD-описания `mockups/desktop/chat.md`, `mockups/mobile/chat.md`.
  Правило §34.1 внесено в `AGENTS.md` (таблица «Решения владельца», п.9).
- [x] 6. Тесты: CRUD, права (не-админ → 403, модератор → 201), usageCount, валидация,
  межгрупповая изоляция (404) — `src/__tests__/group-templates.test.ts`, 5 тестов.

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: создание шаблона в настройках → он виден в списке и при отправке.

## Результат (24.12.2026)

Выполнено: пп. 1–4, 6 (сервер + вкладка «Шаблоны»). П.5 — заблокирован макетом
панели ввода (см. выше).

Доказательства:

- `pnpm db:migrate` → `20261224120000_chat_templates` применена; `\d chat_templates` —
  таблица с колонками/индексами/FK на `chats(id)` (вывод в сессии 24.12.2026).
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest --runInBand src/__tests__/group-templates.test.ts`
  → **5 passed, 0 failed**.
- Полный прогон `pnpm --filter @balloo/server exec jest --runInBand` →
  **82 suites / 1094 tests passed, 0 failed**.
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0; `vitest run` →
  **96 files / 759 tests passed**; `vite build` → exit 0.
- `scripts/server_routes.txt` перегенерирован тестом `dump-routes` (новые маршруты
  `templates`).

### П.5 — кнопка «Шаблоны» в панели ввода (24.12.2026)

- `packages/web/src/components/chat/MessageInput.tsx`: `INPUT_PAD_CELLS` — ячейка 14
  `templates`; пропсы `templates`/`onTemplateUse`; одинарный клик (таймер 250 мс) →
  окно `template-panel--window`, двойной → `template-panel--quick`; выбор подставляет
  текст в поле, закрывает панель, вызывает `onTemplateUse`.
- `packages/web/src/screens/chat/ChatViewScreen.tsx`: загрузка
  `api.listTemplates(chatId)` для группы, `handleTemplateUse` → `api.useTemplate` +
  локальный инкремент счётчика.
- i18n (`packages/shared/src/i18n/translations.ts`): `input.templates`,
  `input.templatesQuick`, `templates.title`, `templates.quickTitle`, `templates.empty`.
- Тесты: `packages/web/src/__tests__/components/MessageInputTemplates.test.tsx` — 7 тестов
  (ячейка 14, только группа, одинарный/двойной клик, закрытие, подстановка текста,
  пустое состояние, порядок очереди свободных ячеек).
- Доказательства: `tsc --noEmit` (web, shared) exit 0; `vitest run` →
  **97 files / 766 tests passed**; `vite build` → exit 0.
