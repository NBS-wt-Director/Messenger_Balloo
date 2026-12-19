# Тикет 1797663656 — C-3: Ban-appeal и 555 — данные из API

**Создан:** 19.12.2026 12:20 (unix 1797663656)
**Статус:** закрыт 20.12.2026 (автопилот `1797663801`; остаток владельцу — ручная приёмка, строка 3 раздела «20.12.2026» в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`)
**Источник запроса:** ответ 24 (C-3 «чиним») — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §9 от 19.12.2026.

## Цель

Экраны Ban-appeal (обжалование бана) и 555 (аккаунт заблокирован) получают данные из API, а не из статики.

## Подзадачи

- [x] 1. Сервер: эндпоинт статуса бана пользователя (причина, срок, админ).
  `GET /api/bans/me` → `{ ban: BanStatusDto | null }` — `packages/server/src/routes/bans.ts`
  + `controllers/banController.ts`. Активный бан = последний по `createdAt` с
  `expiresAt IS NULL` или `expiresAt > now`; BigInt → number; эффективный
  `appealDeadline` (из БД или `createdAt + 72ч`).
- [x] 2. Сервер: эндпоинт подачи апелляции (бан-апелл).
  `POST /api/bans/appeal` (body `{ text }`, ≤2000) → 201 `{ appeal }`;
  `GET /api/bans/appeal/status` → `{ appeal: BanAppealStatusDto | null }`.
  Ошибки: `APPEAL_TEXT_REQUIRED`/`APPEAL_TEXT_TOO_LONG` (400), `NO_ACTIVE_BAN`/
  `APPEAL_WINDOW_EXPIRED` (403), `APPEAL_ALREADY_PENDING`/`APPEAL_RETRY_LATER` (409,
  кулдаун 30 дней после отказа).
- [x] 3. UI: экран 555 и оверлей апелляции — данные из API, отправка апелляции.
  `Error555Screen` (причина/дата/тип/остаток окна — из API, блок «Информация о бане»
  только при реальных данных), `BanAppealScreen` (моки удалены, отправка через
  `useBanAppeal`), хук `packages/web/src/hooks/useBanAppeal.ts`, методы в `api.ts`,
  контракты/нормализаторы — `@balloo/shared` (`components/banAppeal.ts`, тик. `1797663657`).

## Критерии готовности

- `pnpm --filter @balloo/server exec tsc --noEmit` — exit 0; тесты server 0 failed.
- `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0.
- Ручная проверка: забаненный пользователь видит причину и срок; апелляция отправляется.

## Проблемы и решения

- Админская часть рецензирования апелляций (выставление `BanAppeal.decision`,
  инкремент `confirmations` 0/4 → 4/4, запись `UserBan.appealDeadline` при выдаче
  бана, WS-события `ban:appeal:*`) — ВНЕ рамок этого тикета (подзадачи 1–3 только
  про статус/подачу/UI). До появления админского решения апелляции висят в
  `decision = null` («на рассмотрении»). Отмечено в отчёте автопилота как кандидат
  в отдельный тикет админки.

## Результат

**Выполнено 20.12.2026 (автопилот `1797663801`).**

Доказательства:

```text
$ pnpm --filter @balloo/server exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/server exec jest --runInBand src/__tests__/ban-appeal.test.ts
  → 14 passed, 0 failed (401/403/400/409/404-код, окно 72ч, кулдаун 30 дней,
    истёкший бан не активен, постоянный бан expiresAt=null)
$ pnpm --filter @balloo/web exec tsc --noEmit      → exit 0
```

Осталось владельцу: ручная приёмка — забаненный пользователь видит причину и срок
на экране 555; апелляция отправляется и видна в статусе (перенесено в
`СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел «20.12.2026», строка 3).
