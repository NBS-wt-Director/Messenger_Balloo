# Тикет 1797663653 — B-4: лента историй (StoriesTray) над списком чатов

**Создан:** 19.12.2026 12:20 (unix 1797663653)
**Статус:** реализовано, ожидает браузерной приёмки владельцем
**Источник запроса:** ответ 14 (B-4 «чиним») — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §9 от 19.12.2026.

## Цель

Над списком чатов на главном экране `balloo.su` отображается лента историй (`StoriesTray`) — истории видны сразу.

## Подзадачи

- [x] 1. Найти макет `StoriesTray` (`mockups/`) — источник правды.
  - `mockups/balloo-su/stories.html:318` — «Stories Tray (above chat list)»:
    `.stories-tray` (горизонтальная прокрутка, `border-bottom`), элементы
    `.story-item` = `.story-avatar` (октагон `--octagon-clip-stories`, 64×64) +
    `.story-name`; непросмотренные — переливающийся градиент-ринг,
    просмотренные — `.story-avatar--viewed` (opacity 0.6); первым идёт
    «Моя сторис» (+) → `story-create.html`.
  - Описание компонента — `mockups/components/stories/stories.md`
    («Непрочитано — зелёное кольцо», «Прочитано — opacity 0.5»).
- [x] 2. Реализовать компонент ленты (аватары, индикатор «не просматрено», переход в просмотр).
  - `packages/web/src/components/stories/StoriesTray.tsx` — данные с
    существующего `GET /api/stories` (тот же эндпоинт, что у `StoriesScreen`
    и `storiesStore`), группировка по авторам (`groupTrayStories`),
    индикатор = ринг (`--unviewed` градиент / `--viewed` серый), клик →
    `#/story-view?story=<id>` (существующий `StoryViewerWindow`): на десктопе
    подокно, при блокировке — та же вкладка. Пустая лента не рендерится.
- [x] 3. Встроить над списком чатов в главном экране.
  - Главный экран со списком чатов = `layouts/MainLayout.tsx` +
    `components/chat/ChatList.tsx` (отдельного `ChatsScreen` нет).
    Лента добавлена в `MainLayout` над `ChatList` (колонка
    `.main__chat-column`), стили — `styles/chat.css`.

## Критерии готовности

- `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0; тесты web 0 failed.
- Ручная проверка: на главном экране видна лента историй; клик открывает просмотр.

## Проблемы и решения

- **Куда встраивать.** Отдельного `ChatsScreen`/`HomeScreen` нет: главный
  экран — `layouts/MainLayout.tsx`, колонка списка чатов —
  `components/chat/ChatList.tsx`. Ленту встроил в `MainLayout` над `ChatList`
  (обёртка `.main__chat-column`), а не внутрь `ChatList`: тест
  `__tests__/components/ChatList.fetch.test.tsx` мокает `@/services/api`
  только методом `getChats`, и запрос ленты внутри `ChatList` ломал бы его.
  Заодно это ближе к макету (трей стоит над колонками, а не внутри списка).
- **Имена CSS-классов.** В макете элемент ленты — `.story-item`, но это имя
  уже занято карточками списка в `screens/stories/stories.css`
  (`.story-item { border-radius: 0 }`): общие правила превратили бы карточки
  экрана историй в flex-колонку. Классы ленты — `.stories-tray__*`.
- **Анимация ринга.** `@keyframes story-shimmer` объявлен в
  `screens/stories/stories.css` (ленивый чанк экрана историй), на главном
  экране его нет — для ленты заведён локальный `stories-tray-shimmer`.
- **`createdAt` в секундах.** `storyService.getStories` отдаёт время в
  секундах (эпоха), поэтому в ленте время не показывается (в `StoriesScreen`
  оно форматируется как ms — отдельный дефект, вне рамок тикета).

## Результат

Сделано: лента историй (`StoriesTray`) над списком чатов на главном экране —
аватарки авторов (октагон `--octagon-clip-stories`), индикатор «не
просматрено» (переливающийся градиент-ринг у непросмотренных, серый
приглушённый у просмотренных), кнопка «Моя история» → создание, клик по
аватарке → просмотр истории существующим роутом `#/story-view?story=<id>`
(`StoryViewerWindow`; на десктопе — отдельное подокно, как в `StoriesScreen`,
при блокировке pop-up — та же вкладка). Данные — существующий публичный
`GET /api/stories`, сервер и `shared` не тронуты. Пустая лента не рендерится.

### Файлы

- `packages/web/src/components/stories/StoriesTray.tsx` — новый (компонент +
  `groupTrayStories`).
- `packages/web/src/components/stories/index.ts` — новый (реэкспорт).
- `packages/web/src/layouts/MainLayout.tsx` — `<StoriesTray />` над
  `<ChatList />` в колонке `.main__chat-column`.
- `packages/web/src/styles/chat.css` — `.main__chat-column`, `.stories-tray*`,
  `@keyframes stories-tray-shimmer`.
- `packages/web/src/__tests__/components/StoriesTray.test.tsx` — новый,
  4 теста (группировка + индикаторы, пустой ответ, клик → просмотр самой
  свежей истории, «Моя история» → создание).

### Проверки (последовательно, всё зелёное)

```bash
$ pnpm --filter @balloo/web exec tsc --noEmit
(без вывода, exit 0)

$ pnpm --filter @balloo/web test
 Test Files  89 passed (89)
      Tests  701 passed (701)
   Duration  31.57s

$ pnpm --filter @balloo/web build
✓ built in 10.11s
```

### Осталось владельцу

Браузерная приёмка (прод/локальный `pnpm dev:web`): на `balloo.su` над списком
чатов видна лента историй; непросмотренные — с градиентным рингом; клик по
аватарке открывает просмотр (на десктопе — подокном); при отсутствии историй
лента не занимает места. Визуальную ширину колонки и поведение на мобиле
(≤768px) приёмкой не проверял — только кодом и тестами.
