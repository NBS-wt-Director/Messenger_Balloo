# Тикет 1796817226 — Остатки трёх тикетов (флак-тест, морзе-тикер, приёмка вложений)

**Создан:** 09.12.2026 (unix 1796817226)
**Источник:** решение владельца 09.12.2026 — остатки разделов объединить в один тикет.
**Объединены остатки (исходные тикеты перенесены в `tickets/Done/from_MVP0.5/2026-12-09/`):**

| Исходный тикет | Что перенесено сюда |
|---|---|
| `1796027871` — features: флакующий тест счётчика ответов | весь тикет (F1–F4), не начат |
| `1795677854` — подвал-морзе | триггеры `notification.new` (приглашения, входящие вызовы, заявки в контакт), тесты store/`formatTimeZoneCity`, e2e Cypress |
| `1795677071` — многотипные вложения | ручная браузерная приёмка отправки сообщения с файлами + не-файловым вложением |

---

## Блок A. Флак-тест `features.test.ts` (из `1796027871`)

**Симптом:** `pnpm test:server` иногда падает:
`Features API › feature comments › supports text payload and parentId for replies`
— `expect(comments[0]._count.replies).toBe(1)` получает `0`.

**Диагноз:** `getFeatureComments` (`packages/server/src/services/featureService.ts:393-404`)
сортирует `orderBy: { createdAt: 'desc' }`, а `createdAt` пишется в секундах
(`featureService.ts:365`). Родитель и ответ попадают в одну секунду → порядок
не определён; при `desc` ответ встаёт перед родителем.

- [x] A1. Тест ищет комментарий по `id`, а не по индексу `[0]`:
      `comments.find(c => c.id === parentId)._count.replies`.
      **Факт:** `packages/server/src/__tests__/features.test.ts:334-339`.
- [x] A2. Сервис: детерминированный порядок — выбран вторичный ключ `id`
      (без `rootId`/группировки: форма ответа не меняется, клиент не правится).
      `orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]` в `getFeatureComments`
      и `getFeature` (`featureService.ts`), выбор зафиксирован комментарием в коде.
- [x] A3. `web-features` не зависит от плоского порядка: `FeatureDetailScreen.tsx:254`
      рендерит `feature.comments.map(...)` в том порядке, что отдал сервер;
      форма ответа не изменилась — правок клиента не потребовалось.
- [x] A4. 10 последовательных прогонов
      `pnpm --filter @balloo/server exec jest features --runInBand` →
      **10 × `Tests: 27 passed, 27 total`** (09.12.2026).

## Блок B. Остаток подвала-морзе (из `1795677854`)

- [x] B1. Триггеры `notification.new`: приглашение принято (ссылка чата
      `chatController.joinByInvite` + `/api/invites/accept/:code`),
      входящий звонок (`POST /api/calls`), добавление в контакты
      (`POST /api/users/contacts/:userId`). Хелперы —
      `notifyInviteAccepted` / `notifyIncomingCall` / `notifyContactAdded`
      в `notificationService.ts`; тесты — `__tests__/notification-triggers.test.ts`
      (4/4 зелёные).
- [x] B2. Тесты `footerTickerStore` уже есть и зелёные:
      `web/src/__tests__/components/FooterMorseTicker.test.tsx`,
      describe «useFooterTickerStore — приоритеты» (idle, notification,
      update > notification, emergency > update, автосброс TTL, clear).
- [x] B3. Тесты `formatTimeZoneCity`/`tzOffsetHours`/`detectTimeZone` —
      `web/src/__tests__/lib/locale.test.ts` (12 тестов, зелёные).
- [x] B4. e2e Cypress `web/cypress/e2e/footer-morse.cy.ts`: морзе-паттерн,
      ltr/rtl к центру, `animation-name` к центру, мобильная ширина —
      **4 passing** (firefox, xvfb, dev-сервер 5173).

## Блок C. Ручная приёмка многотипных вложений (из `1795677071`)

- [ ] C1. В браузере отправить сообщение с 3 фото + опросом; проверить вид в чате
      (миниатюры файлов, карточка опроса, без дублей).
- [ ] C2. Проверить предупреждение о платности при >15 вложений и запрет при >50.

## Критерии готовности

Блок A: 10/10 прогонов `jest features` зелёные; серверные тесты монорепо зелёные.
Блок B: триггеры шлют WS-кадр, тесты store/`formatTimeZoneCity` зелёные, e2e проходит.
Блок C: ручная приёмка владельцем подтверждена (скриншот/запись в тикете).

## Проблемы и решения

- **A2: выбран вторичный ключ `id`, а не `rootId`.** `id` — cuid, монотонно
  растёт по времени создания, поэтому `[{ createdAt: 'desc' }, { id: 'desc' }]`
  даёт детерминированный порядок без миграции и без изменения формы ответа.
  Группировка тредов (корни отдельно) отложена: экран фич рисует плоский
  список, требования к тредовой ленте нет.
- **B1: «заявка в контакт» в модели отсутствует.** `Contact` не имеет статуса
  (заявка/принято) — `addContact` добавляет сразу. Поэтому триггер реализован
  как уведомление добавленному: «X добавил вас в контакты» (`kind=contact`).
  Если появится полноценный flow заявок — триггер переедет на создание заявки.
- **B1: входящий звонок.** Клиенты web/desktop/mobile не шлют WS `call.start`
  (grep по `packages/*/src` — 0), иницииация идёт через `POST /api/calls` →
  `createCall`. Уведомление повешено там; WS `call.incoming` в `handlers.ts`
  остаётся для будущей сигнализации.
- **B4: e2e потребовал dev-сервер.** Cypress ходит на `localhost:5173`
  (`cypress.config.ts`); прогон — `pnpm --filter @balloo/web dev` в фоне +
  `xvfb-run npx cypress run --spec … --browser firefox`.
- **Ошибка теста по ходу:** `POST /api/users/contacts/:userId` отвечает `200`,
  а не `201` — ожидание в новом тесте исправлено (тест упал, факт зафиксирован).

## Результат

**Блок A — закрыт 09.12.2026.**

| Проверка | Команда | Результат |
|---|---|---|
| Типы server | `pnpm --filter @balloo/server exec tsc --noEmit` | exit 0, вывод пуст |
| 10 прогонов features | `jest features --runInBand` × 10 | `Tests: 27 passed` × 10 |
| Полный server | `pnpm test:server` | exit 0, `Test Suites: 68 passed`, `Tests: 947 passed` |

**Блок B — закрыт 09.12.2026.**

| Проверка | Команда | Результат |
|---|---|---|
| Тесты триггеров | `jest notification-triggers --runInBand` | `Tests: 4 passed` |
| Тесты locale | `vitest run src/__tests__/lib/locale.test.ts` | `12 passed` |
| Полный web | `pnpm --filter @balloo/web exec vitest run` | `78 files`, `618 passed` |
| Типы + сборка web | `tsc --noEmit` + `vite build` | exit 0, `✓ built in 8.02s` |
| e2e морзе | `cypress run --spec footer-morse.cy.ts --browser firefox` | `4 passing` |

**Блок C — открыт:** ручная браузерная приёмка (владелец). Тикет остаётся в
`active/` до C1–C2.

**Деплой 10.12.2026:** блоки A и B на проде — батч `405fc3e`, образы `server`
и `web` пересобраны, контейнеры пересозданы, миграции 32/32. Осталось только C.

## Перенос в Done

Блок C (C1–C2) вынесен в отдельный тикет
`tickets/active/1796899254-acceptance-batch-405fc3e.md`, раздел 6 (F1–F3).
Блоки A и B закрыты полностью. Тикет закрыт 10.12.2026 и перенесён в
`tickets/Done/from_MVP0.5/2026-12-10/`.
