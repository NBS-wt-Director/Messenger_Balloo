# Тикет 1797603571 — Страницы ошибок: маршруты /403 и /500, ErrorBoundary, «← Назад» на 404

**Создан:** 19.12.2026 12:05 (unix 1797603571)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответы 71–73 (19.12.2026) — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §8; находки аудита C-1/C-2. C-1 и C-2 подтверждены владельцем 19.12.2026 (ответы 22–23 «чиним», §9).

## Цель

Страницы ошибок работают при реальных ошибках:
- маршруты `/403` и `/500` добавлены, экраны `ForbiddenPage`/`ServerErrorPage` остаются компонентами (ответ 71 «в»);
- `ErrorBoundary` показывает `/500` вместо своей заглушки (ответ 72 «а»);
- на 404 есть кнопка «← Назад» (ответ 73 «а», находка C-2).

## Подзадачи

- [x] 1. `packages/web/src/router/index.tsx`: добавить маршруты `/403` → `ForbiddenPage`, `/500` → `ServerErrorPage` (существующие экраны).
  - Lazy-импорты `@/pages/ForbiddenPage` и `@/pages/ServerErrorPage` + маршруты перед 404-fallback.
- [x] 2. `ErrorBoundary`: заменить заглушку на редирект/рендер `/500`.
  - `componentDidCatch`: если своего `fallback` нет и мы ещё не на `#/500` — `window.location.hash = '#/500'` + `setState({ redirected: true })`; при `redirected` boundary рендерит `null` (экран рисует маршрут). Petля исключена: на `#/500` старая заглушка остаётся.
- [x] 3. 404-страница: кнопка «← Назад» (`history.back()`).
  - `screens/shared/NotFoundScreen.tsx`: кнопка `data-testid="notfound-back"` рядом с «На главную».
- [x] 4. Тесты: маршруты достижимы; ErrorBoundary рендерит `/500`.
  - `__tests__/ErrorBoundary.test.tsx` — переписаны 2 теста под новое поведение (переход на `#/500`, рендер `null`); `__tests__/screens/NotFoundScreen.test.tsx` — добавлен тест кнопки «← Назад».

## Критерии готовности
- [x] `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0; `pnpm --filter @balloo/web test` — 0 failed (85 файлов / 678 тестов).
- [x] `pnpm --filter @balloo/web build` — exit 0.
- [~] Ручная проверка: `/#/403` и `/#/500` открываются; искусственная ошибка показывает `/500`; на 404 есть «← Назад» — приёмка владельца.

## Проблемы и решения
- `getDerivedStateFromError` возвращает `Partial<State>`, чтобы не затирать поле `redirected` (иначе TS2741).

## Результат
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web exec vitest run src/__tests__/ErrorBoundary.test.tsx` → 5 passed, 0 failed
- `pnpm --filter @balloo/web test` → Test Files: 85 passed; Tests: 678 passed
- `pnpm --filter @balloo/web build` → `✓ built in 9.25s`, `dist/assets/index-BpVQtByB.js`

## Результат

—
> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток — только ручная браузерная приёмка. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1); перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
