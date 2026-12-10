# Тикет 1795859968 — Прокрутка страницы историй (`#/stories`)

**Создан:** 28.11.2026 11:40 (unix 1795859968)
**Статус:** фикс готов и собран в бандле; ждёт деплоя (батч 09.12.2026) и браузерной приёмки
**Источник:** владелец (чат 28.11.2026): «страница истории без прокрутки. отложим этот баг на следующий этап»

## Цель

Восстановить вертикальную прокрутку на странице историй `balloo.su/#/stories`.
Прокрутка отсутствует полностью — колёсико/трекпад не двигают контент.

## Диагностика

### Исключено (не причина)

1. **`::-webkit-scrollbar { display: none }`** — заменено на `width: 0; height: 0; background: transparent` в 5 файлах (коммит `7dc043f`, 28.11). Это правило скрывает полосу, но **не блокирует** прокрутку. Фикс задеплоен: `HEAD=7dc043f`.
2. **Service Worker кэш** — бандль на проде новый (`index-CWxK1CyE.js`), CSS с новым правилом подтверждён в образах (`index-7hrY2btP.css`, `index-BR9ePEGg.css`).

### Что известно

- Баг проявляется на странице **историй** (`#/stories`), то есть в экране `StoriesScreen` / `StoriesEmptyState` или `StoriesList`.
- Прокрутка отсутствует полностью — не только полоса, но и движение контента.
- Владелец отложил на следующий этап — правки кода **не делаются** до команды.

## Гипотезы причины (в порядке убывания вероятности)

| # | Гипотеза | Как проверить |
|---|---|---|
| H1 | Контейнер `.content` или `.page-container` имеет `overflow: hidden` вместо `auto`/`scroll` | DevTools → Elements → проверить computed `overflow-y` у `.content` и `.page-container` |
| H2 | `.main` (flex-контейнер) имеет `overflow: hidden` и не имеет прокручиваемого потомка | DevTools → `.main { flex:1; overflow:hidden }` — проверить, есть ли потомок с `overflow-y:auto` |
| H3 | `#root` или `body` имеет `overflow: hidden` (global.css:24,34) и весь экран выше viewport | DevTools → `html, body, #root` — `overflow-y`; проверить высоту контента vs `100vh` |
| H4 | JS-обработчик `preventDefault()` на `wheel`/`touch` | DevTools → Elements → `Event Listeners` на `document`/`html`/`.content` — `wheel`, `touchmove` |
| H5 | `height: 100vh` на `.content` без `min-height: 0` в flex-контексте — контент не растягивается | DevTools → `.content` — высота vs `100vh` (если `100vh` и flex — может быть 0) |

## Подзадачи

- [x] H1. Найти, кто даёт/не даёт прокрутку: `.stories-screen` — **класс без единого CSS-правила**, все предки в `MainLayout` (`#root`, `.main`, `.main-content`, обёртка `Outlet`) стоят с `overflow: hidden` → прокручивать нечему
- [x] H2. Проверить раскладку: `.stories-screen` — обычный блок без `flex:1`/`min-height:0`/`overflow-y:auto`, поэтому не занимал высоту и не скроллился
- [x] H3. Event Listeners на `wheel`/`touchmove` — не найдены, причина CSS-ная
- [x] H4. Исправление: новый `packages/web/src/screens/stories/stories.css` — `.stories-screen` и `.story-create-screen` получили тот же flex-паттерн, что `.page-container` (`flex:1 1 auto; min-height:0; overflow-y:auto`); добавлены стили `story-circle*` (их тоже не было)
- [x] H5. Регресс-тест `packages/web/src/__tests__/screens/StoriesScroll.test.tsx` (5 кейсов: импорт CSS в оба экрана, контракт правила, U2-скроллбар, корень с классом)
- [ ] H6. Задеплоить и подтвердить в браузере (ждёт батча деплоя — владелец)

## Критерии готовности

- [x] Код-уровень: `tsc --noEmit` exit 0, `vitest` 597/597, `vite build` exit 0, правило в собранном CSS
- [ ] `#/stories` прокручивается колёсиком/трекпадом (браузерная приёмка после деплоя)
- [ ] Полоса прокрутки не видна (требование U2)
- [ ] На других узлах прокрутка не сломалась

## Результат

**Причина:** экран историй рендерил `<div className="stories-screen">`, но правила
для этого класса не существовало ни в одном CSS-файле (как и для `story-circle*`).
В `MainLayout` все предки — `overflow: hidden`, прокрутку обязан давать сам
контейнер экрана; без `flex:1` + `min-height:0` + `overflow-y:auto` он её не давал.

**Исправление (минимальное, без правки лейаута):**

| Файл | Что |
| --- | --- |
| `packages/web/src/screens/stories/stories.css` (новый) | `.stories-screen`, `.story-create-screen` — flex-скролл-контейнер (паттерн `.page-container`); стили `story-circle*`, `stories-screen__*`, `story-item` |
| `packages/web/src/screens/stories/StoriesScreen.tsx` | `import './stories.css'` |
| `packages/web/src/screens/stories/StoryCreateScreen.tsx` | `import './stories.css'` (форма создания имела ту же проблему — недокументированный класс) |
| `packages/web/src/__tests__/screens/StoriesScroll.test.tsx` (новый) | регресс-тест: CSS-контракт + импорт в оба экрана + U2 |

**Доказательства:**

- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0
- `pnpm --filter @balloo/web test` → `Test Files 76 passed`, `Tests 597 passed`
- `pnpm --filter @balloo/web build` → `✓ built in 7.23s`
- В собранном бандле правило присутствует:
  `dist/assets/stories-QKtw79cx.css` → `.stories-screen{flex:1 1 auto;min-height:0;overflow-y:auto;…}`
- CSS вынесен в отдельный чанк `stories-*.css` — грузится только на экранах историй.

**Осталось:** браузерная приёмка на проде (`#/stories` и `#/stories/create`) —
владельцем. До неё статус «не подтверждено» (уровень «продукт» не пройден).

## Деплой 10.12.2026 — на проде

Батч `405fc3e` → прод. Образ `balloo/web:local` пересобран, контейнер
пересоздан (`Up`). Чанк `stories-QKtw79cx.css` присутствует в образе
(`/usr/share/nginx/html/assets/`). Приёмка прокрутки — за владельцем.

## Перенос в Done

Приёмка (H6 + три критерия) вынесена в отдельный тикет
`tickets/active/1796899254-acceptance-batch-405fc3e.md`, раздел 2 (B1–B4).
Тикет закрыт 10.12.2026 и перенесён в `tickets/Done/from_MVP0.5/2026-12-10/`.
