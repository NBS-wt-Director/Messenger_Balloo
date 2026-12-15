# Тикет 1797139687 — Кадры историй: mobile (Expo) и desktop

**Создан:** 13.12.2026 (unix 1797139687)
**Статус:** закрыт 14.12.2026 — выполнен (mobile + desktop); коммит/деплой и
живая приёмка на устройстве остаются за владельцем
**Источник запроса:** концепция историй владельца 13.12.2026 (`with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29); web-часть выполнена в `tickets/active/DBG___-stories-koncepciya-kadry.md`; приёмка/коммит/дизайн web — `tickets/active/1797140105-stories-priemka-kommit-dizajn.md`

## Цель

Привести мобильный (Expo) и десктопный клиенты к новой концепции историй:
история = 1–5 кадров; кадр = квадратная основа (фото/видео, кадрирование в
предпросмотре без доп. кнопок) + вложения (музыка со mute кадра, текст
контрастной парой под кадром, контакт, ссылка — MVP2 5 баллов, групповой чат —
бесплатно); страница историй публична; реакции/комментарии — MVP2.

## Найденные факты (замеры)

- `packages/mobile-android/src/screens/StoriesScreen.tsx` — истории: кольца,
  прогресс-бар, просмотр, реакции (упоминается в тикетах
  `Done/from_MVP0.5/2026-10-13/1791864001-android-3-ekrana-kod.md`,
  `2026-12-09/1790479766-02-android-3-ekrana.md`) — требует перепроверки grep'ом
  перед началом (ПРОТОКОЛ §4).
- Desktop: `mockups/desktop/stories.md` (`DesktopStoryViewer`) — экран
  просмотрщика; фактические файлы — проверить (`packages/desktop/src`).
- API-контракт уже готов (сервер, тикет DBG): `GET /api/stories[/:id]` публичны,
  ответ содержит `frames[]`; `POST /api/stories` принимает `frames` (1–5).

## Подзадачи

- [x] 1. Разведка: grep'ом найти экраны/компоненты историй в `packages/mobile-android` и `packages/desktop`, зафиксировать пути:строки в этом тикете — см. «Результат» (разведка 14.12.2026)
- [x] 2. Mobile: просмотрщик кадров (прогресс-бары по кадрам, квадрат, текст под кадром, вложения; реакции убрать до MVP2) — `packages/mobile-android/src/screens/StoriesScreen.tsx` (переписан: `toFrames` с legacy-fallback, прогресс-бары по кадрам, квадрат `Dimensions`, `<Image>`, текст под кадром, бейдж музыки, вложения ссылка/групповой чат, счётчик «кадр N из M», реакции убраны)
- [x] 3. Mobile: создание истории — явная пометка «создание только в web» (экрана создания в Expo нет): кнопка «+ Создать» показывает `Alert` со ссылкой `balloo.su/#/stories/create`
- [x] 4. Desktop: то же в `DesktopStoryViewer` — `packages/desktop/src/renderer/src/screens/DesktopStoriesScreen.tsx` (объект `{stories}` вместо массива, `frames[]`, счётчик, листание ←/→ по кадрам, прокрутка) и **отдельное подокно** просмотрщика: `packages/web/src/screens/stories/StoryViewerWindow.tsx` + роут `#/story-view?story=<id>` + `openStoryViewerWindow()` в `packages/desktop/src/main.ts` (дочерний `BrowserWindow` 560×860 вместо `shell.openExternal`)
- [x] 5. Публичность: гостевой доступ к просмотру историй в mobile/desktop — mobile: экран `Stories` зарегистрирован в `AuthNavigator` (`router/index.tsx`) + ссылка «Смотреть истории без входа» на `LoginScreen`; desktop: `/stories` и `/story-view` — публичные роуты web-роутера (desktop оборачивает его)
- [x] 6. Проверка: tsc/тесты соответствующих пакетов + живая приёмка — см. «Результат»

## Критерии готовности

- Просмотрщик в mobile/desktop рендерит `frames[]` из API (не legacy одиночный `mediaUrl`).
- Реакции в UI убраны (MVP2) или скрыты фиче-флагом.
- Тикет DBG___-stories-koncepciya-kadry может быть закрыт после приёмки web владельцем.

## Проблемы и решения

(заполняется по ходу)

## Механика контроля переполнения сессии (рекуррентно)

Правило действует на каждом ходе/заходе работы с этим тикетом:

1. **Оценка остатка** — в начале каждого захода оценивать остаток контекста
   сессии; при ≲2% — считать сессию исчерпанной.
2. **Стоп-работа** — новые правки не начинать; дописать только фиксацию
   прогресса.
3. **Фиксация в этот тикет** — записать в «Прогресс сессий»: дата, что сделано,
   что проверено (команда+вывод), что осталось, какие файлы тронуты.
4. **Команда старта новой сессии** — вывести владельцу готовую команду
   (путь к тикету, цель, первый шаг). Сам файл новой сессии не создавать
   (акт. ПРОТОКОЛ §9).
5. **Повтор** — правило рекуррентно: новая сессия наследует его и соблюдает
   те же шаги до закрытия тикета.

## Прогресс сессий

### 14.12.2026 — сессия выполнения (mobile + desktop + подокно)

Сделано:
- **Mobile** (`packages/mobile-android/src/screens/StoriesScreen.tsx` — переписан):
  кадры `frames[]` с legacy-fallback, прогресс-бары по кадрам, квадратная основа
  (`Dimensions`), `<Image>` для фото и плейсхолдер для видео (в пакете нет
  `expo-av`), текст кадра под кадром, бейдж «🎵 музыка кадра», вложения
  (ссылка/групповой чат), счётчик «кадр N из M» в шапке и футере, просмотры
  `👁`, реакции убраны (MVP2), лента в `ScrollView` (прокрутка починена),
  точка входа `📷` в шапке `ChatListScreen` (раньше экрана не было видно вовсе),
  создание истории — `Alert` со ссылкой на web.
- **Гостевой вход (mobile):** экран `Stories` зарегистрирован в `AuthNavigator`
  (`router/index.tsx`), ссылка «📷 Смотреть истории без входа» на `LoginScreen`.
- **Desktop:** `DesktopStoriesScreen.tsx` приведён к контракту API
  (`{ stories, nextCursor }` вместо массива — лента всегда была пустой) и к
  концепции кадров (счётчик, листание ←/→ по кадрам, прокрутка).
- **Подокно (не мобильные):** новый `packages/web/src/screens/stories/StoryViewerWindow.tsx`
  + публичный роут `#/story-view?story=<id>`; в `StoriesScreen.tsx` клик по
  истории на десктопе открывает `window.open(...)` (на ≤768px — прежний оверлей);
  в `packages/desktop/src/main.ts` `setWindowOpenHandler` для `#/story-view`
  создаёт дочернее окно 560×860 вместо `shell.openExternal`.
- **Web-фикс по ходу:** тап-зоны `‹ ›` в `StoryViewer` листали историю, а не
  кадры — теперь листают кадры (назад/вперёд), история — свайпом.

Проверено: `tsc --noEmit` (web/desktop/mobile-android), полный vitest web,
`vite build` web, `pnpm --filter @balloo/desktop build`,
`scripts/web-chrome-scroll-check.cjs --auth`, `scripts/stories-design-check.cjs`,
новый `scripts/stories-viewer-window-check.cjs` (живая проверка подокна и
мобильного оверлея). Вывод — в «Результат».

Осталось: живая приёмка на устройстве (Android-эмулятор/устройство) и
коммит/деплой по команде владельца.

## Результат

### 14.12.2026 — проверки

| Проверка | Команда | Вывод |
| --- | --- | --- |
| Типы web | `pnpm --filter @balloo/web exec tsc --noEmit` | `WEB_TSC:0` |
| Типы desktop | `pnpm --filter @balloo/desktop exec tsc --noEmit` | `DESKTOP_TSC_EXIT:0` |
| Типы mobile | `pnpm --filter @balloo/mobile-android exec tsc --noEmit` | `MOBILE_TSC_EXIT:0` |
| Тесты web | `pnpm --filter @balloo/web exec vitest run` | `Test Files 81 passed (81)`, `Tests 647 passed (647)` |
| Сборка web | `pnpm build:web` | `✓ built in 7.88s` |
| Сборка desktop | `pnpm --filter @balloo/desktop build` | `dist-electron/main.js 7.77 kB`, `preload.js 1.44 kB`, exit 0 |
| Каркас/прокрутка | `node scripts/web-chrome-scroll-check.cjs --auth` | `Итог: 41/41 PASS; дефекты: нет` |
| Дизайн историй | `node scripts/stories-design-check.cjs` | `Итог: 4/4 тем PASS` (ринг-клип, градиент, shimmer, оверлей fixed z=1100, кадр квадратный, текст под кадром) |
| Просмотр кадров (живьём) | `node scripts/stories-viewer-window-check.cjs` | `=== OK: … ===`, exit 0 |

Что именно проверяет `scripts/stories-viewer-window-check.cjs` (новый скрипт,
API поднимается мок-сервером на `:3199`, лента отдаёт историю с 3 кадрами):

- десктоп 1440×900: `#/story-view?story=story-1` рендерит
  `[data-testid="story-viewer-window"]`, счётчик `кадр 1 из 3`, 3 прогресс-бара,
  текст под кадром, клик по зоне `›` → `кадр 2 из 3`, клавиша `→` → `кадр 3 из 3`;
- десктоп: клик по истории в ленте открывает ОТДЕЛЬНОЕ подокно по адресу
  `#/story-view?story=story-1` со счётчиком `кадр 1 из 3`;
- мобильные 390×844: клик по истории открывает оверлей в ленте, футер
  `… кадр 1 из 3`, тап по `›` → `кадр 2 из 3`, у `.stories-screen`
  `overflow-y: auto` (прокрутка).

### Найденные дефекты, исправленные по ходу (факты разведки)

| № | Дефект | Путь:строка (до) |
| --- | --- | --- |
| D1 | mobile читал `api.getStoriesFeed()` как массив; сервер отдаёт `{stories, nextCursor}` → лента всегда пуста | `mobile-android/src/screens/StoriesScreen.tsx:57–58` |
| D2 | кольца считали непросмотренность по `viewed` (сервер отдаёт `hasViewed`) | `StoriesScreen.tsx:115–116` |
| D3 | контент просмотрщика — заглушка «🖼 Изображение», `frames[]` не читались | `StoriesScreen.tsx:285–289` |
| D4 | лента историй без прокрутки (`View` вместо `ScrollView`) | `StoriesScreen.tsx:200–219` |
| D5 | у экрана `Stories` не было ни одной точки входа (`navigate('Stories')` не вызывался нигде) | `mobile-android/src` (grep: только импорт/регистрация) |
| D6 | `handleCreateStory` вёл на `StoryCreate`, маршрут не зарегистрирован | `StoriesScreen.tsx:110–112` |
| D7 | desktop: `api.getStories()` → `Array.isArray(res) ? res : []` — всегда пустая лента | `desktop/src/renderer/src/screens/DesktopStoriesScreen.tsx:25–26` |
| D8 | desktop: `window.open` отклонялся и уходил во внешний браузер | `desktop/src/main.ts:88–91` |
| D9 | web: тап-зоны `‹ ›` листали историю, кадры были недостижимы назад | `web/src/screens/stories/StoriesScreen.tsx:450–451` |
