# Тикет 1797603549 — D-6: кнопка «Поддержать донатом» в модалках темы/языка

**Создан:** 18.12.2026 19:20 (unix 1797603549)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** вторая итерация, ответ 1.12/1.13 — кнопка доната в модалках не переводит на страницу донатов — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §5.1/§5.2 (D-6) от 16.12.2026.

## Цель

Кнопка «Поддержать донатом» в модалках «Больше тем» (сетка темы) и «Что это?» (сетка языка) переводит на `/#/donat`.

## Подзадачи

- [x] 1. Найти компонент модалки («Больше тем», «Что это?») и кнопку доната (`DonateHint` → `donateUrl()` из `packages/ui/src/components/ecosystem.ts`).
  - `packages/ui/src/components/DonateHint.tsx`; используется в `ThemePickerGrid.tsx:103` («Больше тем») и `LanguagePickerGrid.tsx:87` («Что это?»).
- [x] 2. Починить переход: закрыть модалку и перевести на `#/donat`.
  - **Причина:** окно рендерится порталом, а родительское меню закрывается по внешнему `mousedown` — модалка размонтировалась раньше, чем браузер выполнял переход по `click`. Исправление: `onMouseDown` с `stopPropagation` + собственный переход в `onClick` (`window.location.hash = '#/donat'` для хэша, `location.assign` для абсолютного URL на проде) + `onNavigate={onClose}` в обеих модалках.
- [x] 3. Проверить тест `ThemePickerGrid.test.tsx` (есть тест про донат — обновить/добавить проверку перехода).
  - Добавлен тест: клик по `donate-hint` → `window.location.hash === '#/donat'` и модалка закрыта.

## Критерии готовности
- [x] Тест: клик по кнопке доната закрывает модалку и меняет `window.location.hash` на `#/donat` (vitest 0 failed).
- [x] `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0; `vite build` exit 0.
- [~] Ручная проверка: из модалки темы и из модалки языка кнопка открывает `/#/donat` — приёмка владельца.

## Проблемы и решения
- Правка в `packages/ui` → при деплое требует пересборки и `web-nodes` (KODA.md §6).

## Результат
- `pnpm --filter @balloo/web exec vitest run src/__tests__/components/ThemePickerGrid.test.tsx src/__tests__/components/LanguagePickerGrid.test.tsx` → Test Files: 2 passed; Tests: 24 passed, 0 failed
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT=0; `pnpm --filter @balloo/web test` → 85 файлов / 678 тестов passed; `pnpm --filter @balloo/web build` → ✓ built (exit 0)

## Результат

—
> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток — только ручная браузерная приёмка. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1); перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
