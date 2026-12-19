# Тикет 1797603541 — P-3: ссылка «Документация API» ведёт на /docs, не /doc

**Создан:** 18.12.2026 19:20 (unix 1797603541)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** вторая итерация, ответ P-3 «Починить» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §5.1 от 16.12.2026.

## Цель

Ссылка «Документация API» ведёт на рабочий `/docs` (сейчас — на `/doc`, 404).

## Подзадачи

- [x] 1. `packages/web/src/screens/download/DownloadScreen.tsx:484` — `https://api.balloo.su/doc` → `/docs` (ссылка и подпись).
- [x] 2. `packages/web/src/screens/download/DownloadProgressScreen.tsx:180` — то же.
- [x] 3. Проверить `packages/web/src/router/index.tsx:795` (`path: '/doc'`) — оставить редирект/убрать, чтобы не было мёртвого маршрута.
  - `/doc` в SPA **не мёртвый**: маршрут рендерит `DocsScreen`. Оставлен как есть + добавлен алиас `/docs` (тик. `1797603571` использует те же экраны ошибок рядом).

## Критерии готовности
- [x] `grep -rn "api.balloo.su/doc[\"']" packages/*/src` — 0 совпадений (в `packages/desktop/dist-renderer` остались только устаревшие собранные артефакты — пересоберутся при сборке desktop).
- [x] `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0; тесты web 0 failed (85 файлов / 678 тестов).
- [~] Ручная проверка: клик «Документация API» открывает рабочую документацию — приёмка владельца.

## Проблемы и решения
—

## Результат
- `grep -rn "api.balloo.su/doc['\"]" packages/web/src packages/ui/src packages/server/src` → 0 совпадений
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web test` → Test Files: 85 passed; Tests: 678 passed
- `pnpm --filter @balloo/web build` → `✓ built in 9.25s`, `dist/assets/index-BpVQtByB.js`

## Результат

—
> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток — только ручная браузерная приёмка. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1); перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
