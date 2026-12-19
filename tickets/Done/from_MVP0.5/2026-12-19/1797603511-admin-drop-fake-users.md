# Тикет 1797603511 — Админка: убрать fallback с фейковыми пользователями

**Создан:** 18.12.2026 19:20 (unix 1797603511)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 21 «а» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

При ошибке API админка НЕ показывает выдуманных пользователей — только ошибка и кнопка «Повторить».

## Подзадачи

- [x] 1. `packages/web-admin/src/screens/UsersScreen.tsx` — `mockUsers` fallback убран: ошибка → пустой список + `setError(...)` + кнопка «Повторить» (`fetchUsers`).
- [x] 2. Почищены аналогичные fallback'и: `ReportsScreen` (моки жалоб), `BansScreen` (моки банов/апеллаций/запросов), `UserDetailScreen` (моковый профиль). Остались только моки экранов-заглушек без API (`AnalyticsScreen`, `BlogCategoriesScreen`, `DownloadsScreen`, `VersionsScreen`, `AnnouncementsScreen`, `FeatureFlagsScreen`, `AuditLogsScreen`) — их пункты скрыты из меню (тик. `1797603519`), сами экраны не трогаем (ответ 20 «моки — позже»).
- [x] 3. Единый паттерн: новый компонент `packages/web-admin/src/components/ApiErrorState.tsx` (сообщение + `data-testid="api-error-retry"`), используется в 4 экранах.

## Критерии готовности

- [x] `grep -rn "mockUsers\|Fallback mock" packages/web-admin/src/screens/` — 0 совпадений.
- [x] `pnpm --filter @balloo/web-admin build` — exit 0.
- [~] Ручная проверка (остановленный API / невалидный токен → ошибка + «Повторить») — приёмка владельца.

## Проблемы и решения

—

## Результат
- `grep -rn "mockUsers\|Fallback mock" packages/web-admin/src/screens/` → 0 совпадений
- `pnpm --filter @balloo/web-admin exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web-admin test` → Test Files: 5 passed; Tests: 40 passed, 0 failed
- `pnpm --filter @balloo/web-admin build` → `✓ built in 2.87s`, `dist/assets/index-DzmWH0TC.js`

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток —
> только ручная приёмка в браузере. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1);
> перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
