Тип: ДЕБАГ

# Дебаг-тикет DBG___-stories-koncepciya-kadry — Истории: неверно понята концепция (кадры, вложения, публичность)

**Создан:** 13.12.2026 (unix 1797138563)
**Статус:** закрыт 15.12.2026 — все подзадачи 1–9 выполнены; перенесён в
`tickets/Done/2026-12-15/`
**Источник запроса:** сообщение владельца в чате 13.12.2026; запись решения — `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29 (дословный текст источника там же)

## Цель

Исправить реализацию историй под верную концепцию владельца:

1. **История = несколько кадров** (базово 1–5). В MVP2 — платное добавление
   кадров: **3 балла за кадр**.
2. **Каждый кадр:**
   - **основа**: фото ИЛИ видео, **квадрат**; съёмка с камеры или загрузка;
     если загружено неквадратное — **кадрирование в предпросмотре кадра,
     БЕЗ дополнительных кнопок**;
   - опциональные вложения к кадру:
     - **музыка** (звук самого кадра при этом отключается);
     - **текст** с выбранным цветом и фоном (только контрастные пары цветов;
       отображается **под кадром**);
     - **контакт**;
     - **ссылка** (в MVP2 стоимость — 5 баллов);
     - **ссылка на групповой чат Балло** (всегда бесплатна).
3. **Страница истории/историй — общедоступная, без авторизации.**
4. **MVP2**: реакции на истории и комментарии к ним.

Дизайн правится после исправления концепции (решение владельца).

## Найденные факты (замеры, 13.12.2026, HEAD `839773a`)

| № | Факт | Путь:строка |
|---|---|---|
| F1 | Модель `Story` — ОДИН медиафайл на историю (`type` image/video, `mediaUrl`), кадров/музыки/текста/ссылок в модели нет | `packages/shared/prisma/schema.prisma:655-675` |
| F2 | `StoryAudience`/`StoryView`/`StoryReaction` — отдельные модели; реакции уже реализованы (по концепции — MVP2) | `packages/shared/prisma/schema.prisma:678-721` |
| F3 | `storyService.createStory` принимает один `mediaUrl`, без кадров | `packages/server/src/services/storyService.ts:43-107` |
| F4 | ВСЕ маршруты `/api/stories` под `authRequired` — чтение историй гостю закрыто (концепция: общедоступная страница) | `packages/server/src/routes/stories.ts:16-17` |
| F5 | Веб-роуты `stories` и `stories/create` лежат внутри `ProtectedRoute` (гость → /login) | `packages/web/src/router/index.tsx:479-485, 567-575` |
| F6 | `StoryViewer` в web не рендерит медиа вообще — заглушки «🖼️ Изображение»/«🎥 Видео» | `packages/web/src/screens/stories/StoriesScreen.tsx:366-397` |
| F7 | Реакции в UI уже показаны (❤️-кнопка в просмотрщике) — по концепции это MVP2 | `packages/web/src/screens/stories/StoriesScreen.tsx:414-430, 446` |
| F8 | Демо-истории — 3 одиночных видео (taiga/ural/spb), не соответствуют концепции кадров | `packages/web/src/screens/stories/demoStories.ts` |
| F9 | Макеты описывают старую концепцию (один фото/видео, стикеры, градиенты, TTL 24ч, Yandex Disk) | `mockups/balloo-su/stories.md`, `mockups/balloo-su/story-create.md` |

## Подзадачи

- [x] 1. Записать решение владельца (концепция дословно) в `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29 — доказательство: файл, раздел 29, 13.12.2026
- [x] 2. Обновить макеты-источники правды под концепцию: `mockups/balloo-su/stories.md`, `mockups/balloo-su/story-create.md`, `mockups/components/stories/stories.md` (кадры 1–5, квадрат+кадрирование, музыка/текст/контакт/ссылка/групповой чат, публичность, MVP2-метки) — доказательство: diff трёх файлов, 13.12.2026
- [x] 3. Модель данных (аддитивная миграция): `StoryFrame` (storyId, order, type photo/video, mediaUrl, thumbnail, musicUrl, textColor, bgColor, contactUserId, linkUrl, groupChatId) + связь `Story.frames`; лимит кадров 1–5 (в коде) — доказательство: `schema.prisma` (модель StoryFrame), `migrations/20261213000000_story_frames/migration.sql`, `prisma validate` → «schema is valid 🚀», `prisma generate` OK
- [x] 4. Сервер: `storyService`/`storyController`/`routes` — создание истории с кадрами (1–5, legacy type+mediaUrl обёрнут в кадр), отдача кадров; **чтение (`GET /api/stories`, `/feed`, `/:id`) — `optionalAuth`, без авторизации**, запись под `authRequired`; реакции в UI не выводятся (бэкенд не удалён, MVP2) — доказательство: `pnpm --filter @balloo/server exec tsc --noEmit` → EXIT:0 (13.12.2026)
- [x] 5. Web: перенести `/stories` (и просмотр истории) из `ProtectedRoute` в публичную зону роутера; просмотрщик кадров (листание кадров внутри истории, прогресс-бары по кадрам) — доказательство: `packages/web/src/router/index.tsx` (публичный роут `/stories` перед «--- Protected routes ---», в protected-зоне остался только `stories/create`); `StoriesScreen.tsx` — `StoryViewer` с `frameIndex`, прогресс-бары по кадрам
- [x] 6. Web: экран создания — кадры 1–5, основа фото/видео квадрат, кадрирование неквадратного в предпросмотре кадра (без доп. кнопок: drag + колесом), вложения кадра: музыка (звук кадра mute), текст (контрастные пары `contrastPairs.ts`, под кадром), контакт, ссылка (пометка MVP2 — 5 баллов), ссылка на групповой чат (бесплатно) — доказательство: `StoryCreateScreen.tsx` (пересоздан), `tsc --noEmit` web → EXIT 0
- [x] 7. Пересоздать истории-примеры (демо) под новую концепцию: мультитрековые примеры с текстом/ссылкой; обновить `demoStories.ts` и `StoriesEmptyState` — доказательство: `demoStories.ts` (3 демо, 2–3 кадра, контрастные пары, пример ссылки), `StoriesEmptyState.tsx` (квадрат 1:1, первый кадр), vitest «показывает три демо-истории (первый кадр)» ✓
- [x] 8. Проверка: `tsc --noEmit` (server/web) + jest `stories.test` + vitest web + `vite build` web — доказательство: см. раздел «Результат» (13.12.2026)
- [x] 9. Мобильный/десктоп клиенты (Expo StoriesScreen, desktop) — вне этого тикета; хвостовой тикет создан: `tickets/active/1797139687-stories-kadry-mobile-desktop.md` — закрыт 14.12.2026 (`Done/2026-12-14/`), коммит `c9e2172`, задеплоен `e7c2747`

## Критерии готовности

1. `git diff` макетов содержит новую концепцию (кадры, вложения, публичность).
2. Аддитивная миграция `StoryFrame` создана; `prisma migrate deploy`/`db push` локально проходит; `tsc --noEmit` — exit 0 (shared, server, web).
3. `GET /api/stories` и `GET /api/stories/:id` отвечают 200 **без** JWT (тест jest).
4. Веб-страница `/#/stories` открывается гостю без редиректа на /login (тест/скриншот).
5. Создание истории: 1–5 кадров, квадратный предпросмотр с кадрированием неквадратного медиа без доп. кнопок.
6. Демо-истории мультитрековые и открываются в просмотрщике.
7. Тесты: `pnpm --filter @balloo/server exec jest stories` — 0 failed; web vitest — 0 failed.

## Проблемы и решения

- Реакции уже реализованы (F2, F7), но по концепции — MVP2. Решение: бэкенд и
  модель `StoryReaction` НЕ удалять (аддитивность, миграции только вперёд),
  в новый web-UI реакции не выводить до MVP2.
- «Баллы» (3 за кадр в MVP2, 5 за ссылку в MVP2) — платёжный контур MVP2;
  в текущей реализации кадры 1–5 и ссылки бесплатны, цена фиксируется в
  макетах как MVP2-требование.

## Механика контроля переполнения сессии (рекуррентно)

Правило действует на каждом ходе/заходе работы с этим тикетом и его хвостами
(см. также `1797139687-stories-kadry-mobile-desktop.md`):

1. **Оценка остатка** — в начале каждого захода оценивать остаток контекста
   сессии; при ≲2% — считать сессию исчерпанной.
2. **Стоп-работа** — новые правки не начинать; дописать только фиксацию
   прогресса.
3. **Фиксация в тикет** — записать в «Прогресс сессий»: дата, что сделано,
   что проверено (команда+вывод), что осталось, какие файлы тронуты.
4. **Команда старта новой сессии** — вывести владельцу готовую команду
   (путь к тикету, цель, первый шаг). Сам файл новой сессии не создавать
   (акт. ПРОТОКОЛ §9).
5. **Повтор** — правило рекуррентно: новая сессия наследует его и соблюдает
   те же шаги до закрытия тикета.

## Прогресс сессий

### 13.12.2026 — сессия 1 (концепция + web-часть)

- Сделано: решение владельца записано (§29 РЕШЕНИЯ_ВЛАДЕЛЬЦА); макеты
  stories/story-create/components обновлены; миграция `story_frames`
  (применена `pnpm db:migrate`); сервер — кадры + публичные GET; web —
  `/stories` публичный, просмотрщик кадров, пересозданный экран создания
  (кадрирование без доп. кнопок), мультитрековые демо-истории.
- Проверено: server tsc EXIT 0; jest stories 24/24; web tsc EXIT 0;
  vitest 629/629; vite build ✓ 7.93s.
- Осталось: браузерная приёмка владельцем; коммит (по команде); mobile/desktop
  — хвостовой тикет `1797139687-stories-kadry-mobile-desktop.md`.
- 13.12.2026 (сессия 2, тикет `1797140105`): код web-концепции закоммичен и
  запушен по команде владельца — **`a964b92`**
  `fix(stories): кадры 1-5, публичный просмотр, вложения кадра — web-часть
  концепции (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29)`; перепроверка зелёная (server tsc 0,
  jest stories 24/24, web tsc 0, vitest 629/629, vite build ✓).
- Изменённые файлы (теперь в коммите `a964b92`): `packages/shared/prisma/schema.prisma`,
  `packages/shared/prisma/migrations/20261213000000_story_frames/`,
  `packages/server/src/{services/storyService,services/uploadService,controllers/storyController,routes/stories}.ts`,
  `packages/server/src/__tests__/stories.test.ts`,
  `packages/web/src/router/index.tsx`,
  `packages/web/src/screens/stories/{StoriesScreen,StoryCreateScreen,StoriesEmptyState,demoStories,contrastPairs}.ts(x)`,
  `packages/web/src/__tests__/screens/StoriesEmptyState.test.tsx`,
  `mockups/balloo-su/{stories,story-create}.md`,
  `mockups/components/stories/stories.md`,
  `tickets/active/with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md`.

## Результат

(13.12.2026, HEAD на начало сессии `839773a`; изменения не закоммичены — ждём команды)

**Модель и миграция:**
- `packages/shared/prisma/schema.prisma` — модель `StoryFrame` + `Story.frames` + `User.storyFrames`
- `packages/shared/prisma/migrations/20261213000000_story_frames/migration.sql` — аддитивная
- `pnpm db:migrate` → «Applying migration 20261213000000_story_frames … All migrations have been successfully applied»
- `prisma validate` → «The schema at prisma/schema.prisma is valid 🚀»

**Сервер:**
- `storyService.ts`: создание с `frames` (1–5, legacy type+mediaUrl → 1 кадр), отдача `frames[]` в getStories/getStory
- `routes/stories.ts`: GET `/`, `/feed`, `/:id` — `optionalAuth` (публично); POST/DELETE и `/:id/views` — `authRequired`
- `uploadService.ts`: `/api/upload/story` принимает также аудио (музыка кадра, ≤20 МБ)
- `pnpm --filter @balloo/server exec tsc --noEmit` → EXIT 0
- `pnpm --filter @balloo/server exec jest stories --runInBand` → **24 passed, 0 failed** (включая 5 новых тестов концепции: кадры с вложениями, публичный GET, >5 кадров → 400, без кадров → 400, legacy → 1 кадр)

**Web:**
- `router/index.tsx`: `/stories` — публичный роут (вне ProtectedRoute); `stories/create` — под авторизацией
- `StoriesScreen.tsx`: просмотрщик кадров (прогресс-бары по кадрам, квадрат, текст под кадром, контакт/ссылка/групповой чат, musicUrl → video muted); реакции из UI убраны (MVP2)
- `StoryCreateScreen.tsx`: пересоздан — лента кадров 1–5, квадратный предпросмотр с кадрированием drag+колесо (без доп. кнопок), вложения (музыка/текст+контрастные пары/контакт/ссылка/групповой чат), загрузка через `/api/upload/story`, публикация `POST /api/stories {frames}`
- `contrastPairs.ts` — закрытая палитра контрастных пар
- `demoStories.ts` + `StoriesEmptyState.tsx` — демо-истории пересозданы мультитрековыми (2–3 кадра, текст, пример ссылки)
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT 0
- `pnpm --filter @balloo/web exec vitest run` → **79 файлов, 629 passed, 0 failed**
- `pnpm --filter @balloo/web exec vite build` → «✓ built in 7.93s»

**Документы:**
- `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29 (концепция дословно)
- `mockups/balloo-su/stories.md`, `mockups/balloo-su/story-create.md`, `mockups/components/stories/stories.md` — переписаны под концепцию

**Осталось (вне этого тикета):**
- Мобильный/десктоп — хвостовой тикет `1797139687-stories-kadry-mobile-desktop.md`
  (закрыт 14.12.2026)
- Браузерная приёмка владельцем (публичная страница гостем, создание мультитрековой истории) — уровень «продукт»
- Коммит — по команде владельца

### Закрытие (15.12.2026)

- Web-часть концепции закоммичена (`a964b92`) и задеплоена; дизайн — `c9e2172`
  и деплой `e7c2747` (батчи C–G подтверждены выводом сервера, тикет `1797271200`).
- Браузерная приёмка владельца 15.12.2026 — тикет `1797314243` (дефекты приёмки
  не по разделу историй; баги закрыты, баг 8 → `1797324754`).
- Хвост mobile/desktop (`1797139687`) закрыт 14.12.2026 (`Done/2026-12-14/`).
- Тикет перенесён в `tickets/Done/2026-12-15/`.