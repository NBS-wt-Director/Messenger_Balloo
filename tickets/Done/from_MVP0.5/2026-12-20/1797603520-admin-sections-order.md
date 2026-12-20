# Тикет 1797603520 — Админка: новые разделы в порядке ответа 19

**Создан:** 18.12.2026 19:20 (unix 1797603520)
**Статус:** `[x]` реализовано 20.12.2026 (автопилот `1797663801`); ждёт браузерной приёмки владельца → перенос по правилу мета-тикета
**Источник запроса:** ответ 19 — порядок разделов: чаты → истории → звонки → платежи → приглашения → устройства → уведомления — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

Новые разделы `admin.balloo.su` строятся строго в порядке: чаты и сообщения → истории → звонки → платежи и баллы → приглашения → устройства → уведомления.

## Подзадачи (порядок = очерёдность выполнения)

- [x] 1. Чаты и сообщения — ведётся тикетом `1797603515` (закрыт 20.12.2026, коммит `d251f41`).
- [x] 2. Истории: `GET /api/admin/stories` + `DELETE /api/admin/stories/:id`
  (право `stories.moderate`), экран `StoriesScreen` (`/stories`): автор, кадры,
  просмотры, видимость, срок жизни, удаление с подтверждением.
- [x] 3. Звонки — ведётся тикетом `1797603516` (закрыт 20.12.2026, коммит `ac2462a`).
- [x] 4. Платежи и баллы: `GET /api/admin/payments` (право `payments.read`),
  экран `PaymentsScreen` (`/payments`): донаты + агрегаты по статусам + сумма
  завершённых + топ-10 балансов баллов (`user.balancePoints`; отдельной таблицы
  транзакций баллов в MVP1 нет).
- [x] 5. Приглашения: `GET /api/admin/invites` (право `invites.read`), экран
  `InvitesScreen` (`/invites`): код, чат, создатель, использования/принятия,
  срок, статус.
- [x] 6. Устройства: `GET /api/admin/devices` (право `devices.read`), экран
  `DevicesScreen` (`/devices`): тип, платформа, последний IP, активность;
  фильтр по пользователю.
- [x] 7. Уведомления: `GET /api/admin/notifications` (право `settings.manage` —
  отдельного модуля в каталоге `1797603512` нет, журнал отнесён к системному
  блоку), экран `NotificationsScreen` (`/notifications`): пользователь, тип,
  текст, прочитано, дата; фильтры userId/type.

## Критерии готовности

- Каждый раздел: серверный эндпоинт с проверкой модуля + UI-экран + пункт меню в своём блоке (`1797603517`).
- По каждому разделу — тесты (403 без модуля; 200 с) и `web-admin build` exit 0.
- Разделы закрываются по одному, отметки `[x]` по ходу (AGENTS.md §7).

## Проблемы и решения

- Для «Уведомлений» в каталоге модулей (`1797603512`) нет своего кода — использован
  `settings.manage` (системный блок). Если владелец захочет отдельный модуль
  `notifications.read` — добавить в `ADMIN_MODULES` + seed (аддитивно).
- «Баллы» без таблицы транзакций: в MVP1 баллы = `user.balancePoints`, история
  начислений отсутствует — показан топ-10 балансов.

## Результат

**Выполнено 20.12.2026 (автопилот `1797663801`).**

Сервер: `packages/server/src/controllers/adminSectionsController.ts` (новый),
маршруты в `routes/admin.ts` (stories GET/DELETE, payments, invites, devices,
notifications — каждый через `requireAdminPermission`).
UI: экраны `StoriesScreen`/`PaymentsScreen`/`InvitesScreen`/`DevicesScreen`/
`NotificationsScreen` + `adminSectionsShared.tsx`, роуты `App.tsx`, меню и
breadcrumbs `AdminLayout.tsx` (порядок ответа 19 в блоке «Система»), клиент
`api.ts` (типы + 6 методов).
Тесты: `packages/server/src/__tests__/admin-sections.test.ts` (новый) — 401/403
(модуль в теле)/200 + функциональные проверки (созданная запись видна, удаление
истории).

```text
$ pnpm --filter @balloo/server exec tsc --noEmit        → exit 0 (TSC_OK)
$ pnpm --filter @balloo/web-admin exec tsc --noEmit     → exit 0 (TSC_OK)
$ pnpm --filter @balloo/server exec jest --runInBand admin-sections
  → 26 passed (26)
$ pnpm --filter @balloo/server exec jest --runInBand admin
  → 6 suites, 108 passed (регрессий нет)
$ pnpm --filter @balloo/server exec jest --runInBand permissions-middleware dump-routes
    stories notifications invites-link-flow payments devices-pair
  → 8 suites, 75 passed
$ pnpm --filter @balloo/web-admin test                   → 6 files, 46 passed (46)
$ pnpm --filter @balloo/web-admin exec vite build        → ✓ built in 3.37s
```

Остаток владельцу: браузерная приёмка после деплоя (сначала API, затем
web-nodes): выдать admin модули `stories.moderate`/`payments.read`/
`invites.read`/`devices.read` в «Права админов»; проверить 5 экранов.