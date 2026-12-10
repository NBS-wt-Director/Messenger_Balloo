# Тикет 1796805236 — Канал «Сообщить о баге»: кнопка в шапке, форма, доставка

**Создан:** 09.12.2026 13:33 (unix 1796805236)
**Статус:** реализовано локально, ждёт деплоя и прод-приёмки.
**Деплой:** входит в батч 09.12.2026 (server+web+admin+features).
**Источник:** владелец (чат 09.12.2026): «давай продумаем, как нам будут говорить о
багах. добавь кнопку в шапку, открывает формы, деперсонализируем, собираем максимум
техинформации. отчёт приходит мне на почту и на balloo.Messenger@yandex.ru с темой
"найден баг". и в соответствующего бота».

## 1. Функция

Один вход для любого сообщения о проблеме: гость или авторизованный, с любого
экрана, в один клик по кнопке в шапке. Отчёт уходит владельцу тремя каналами и
обязательно сохраняется в БД — чтобы сбой SMTP не означал потерю сигнала.

Принципы:

- **деперсонализация по умолчанию** — в отчёт физически не попадают данные,
  по которым автора можно опознать; пользователь не должен об этом помнить;
- **максимум техинформации** — сервер получает то, что обычно выпрашивают в
  переписке («а какой браузер? а что в консоли?»), одним снимком;
- **минимум трения** — одно обязательное поле, остальное по желанию.

## 2. Пользовательская ситуация

> Пользователь на мобиле нажал 💬 у контакта, чат не открылся. Он жмёт 🐞 в
> шапке, пишет две строки «жму на написать — кидает в список чатов», жмёт
> «Отправить». Получает номер `BR-7K2F9`. Владелец в этот момент видит письмо
> с темой «найден баг · BR-7K2F9», сообщение в боте и запись в админке — с
> маршрутом, версией клиента, списком ошибок консоли и кодами API-ответов.

## 3. Экраны

Кнопка 🐞 живёт в `AppTopbar` (правый блок, перед меню) — это единая шапка всех
экранов web: `MainLayout`, `PageChrome`, `ErrorShell` и ~25 экранов получают её
без правок. `aria-label="Сообщить о баге"`, на мобиле — как соседние
`topbar__actions-btn`.

Форма — модалка (не отдельный экран: не теряет контекст и не уводит с
поломанной страницы, где баг только что случился).

| Поле | Обяз. | Примечание |
| --- | --- | --- |
| Что случилось | да | textarea, 10..4000 знаков, счётчик |
| Что ожидали | нет | 1 строка |
| Шаги воспроизведения | нет | textarea |
| Тип | да | баг (default) / неудобно / идея |
| Серьёзность | да | блокирует / мешает / косметика (default — мешает) |
| Технический снимок | да, по включено | свёрнутый блок «что уйдёт вместе с отчётом» — раскрыв, пользователь видит точный состав и может снять галочку |
| Скрытое honeypot-поле | — | анти-спам, заполнено → тихий 201 без доставки |

Ответ после отправки: «Спасибо! Отчёт BR-7K2F9 отправлен. Личные данные не
передавались — только технические.» + кнопка «Скопировать номер».
Нет сети → отчёт в `localStorage`-очередь и повтор при появлении связи
(тот же приём, что `utils/clientErrorLog.ts`).

## 4. Состав технического снимка

Кольцевой буфер на клиенте (`bugContext.ts`) пишется **всегда**, а не только
когда открыта форма, — иначе ошибка, случившаяся до клика, в отчёт не попадёт.

**Окружение:** `userAgent` + разбор (браузер, мажорная версия, ОС, тип
устройства), `navigator.platform`, экран (`width/height`), viewport, DPR, язык,
часовой пояс (смещение в минутах, без гео), `hardwareConcurrency`,
`deviceMemory`, `navigator.connection` (`effectiveType`, `downlink`,
`saveData`), `navigator.storage.estimate()`, PWA `display-mode`, включены ли
cookies, online/offline-статус.

**Клиент:** версия сборки (git sha + время сборки из `import.meta.env`), имя
главного бандла, версия service worker, состояние WS (`open`/`reconnecting`),
признак авторизации (**bool, без id**), активная тема, `route` — путь hash-роутера
**без query и без id-сегментов** (`/chat/:chatId`, `/profile/:username`),
`document.referrer` — только хост.

**Производительность:** `performance.timing` (TTFB, DCL, load), `long task`
за последние 60 с, `memory.usedJSHeapSize` если доступен.

**Ошибки:** последние 20 записей из `window.onerror` +
`unhandledrejection` + перехвата `console.error/warn` (сообщение, файл:строка,
стек), последние 20 фетчей: метод, путь без query, статус, длительность.
Отдельно — буфер `ErrorBoundary` (тик. см. §9): при падении компонента в
форму попадает готовый стек.

## 5. Деперсонализация

Сервер **повторно** прогоняет всё через санитайзер — клиентскому фильтру не
доверяем (свой же код может и навредить).

Удаляется/маскируется на клиенте и на сервере:

| Что | Правило |
| --- | --- |
| email, телефон | маскируются целиком (`[email]`, `[phone]`) |
| `@username` | `[username]` — иначе имя собеседника утекает в стек-трейсе |
| id сущностей (cuid, 25 симв., длинные цифры) | `[id]` |
| query-строки URL, токены, `?token=` | вырезаются целиком |
| содержимое сообщений, названия чатов, имена | не собираются никогда |
| `userId`, email, телефон автора | в отчёт не попадают; в БД `userId` хранится отдельно и в каналы не отдаётся |

Для группировки дублей — необратимый
`fingerprint = sha256(salt + UA + viewport + route + kind)`. Соль серверная, из
env; по `fingerprint` видно «это тот же баг в десятый раз», не зная, кто автор.

## 6. API

`POST /api/bug-reports` — **публичный** (гость тоже сообщает о баге).

- лимит тела 64 КБ, `Content-Type: application/json`;
- rate-limit: 5/час и 20/сутки на IP (отдельный лимитер в
  `middleware/rateLimit.ts`, по образцу `authLimiter`); `ipHash = sha256(salt+ip)`
  — только для антиспама, срок хранения 30 дней;
- honeypot + минимальное «время на форму» (< 2 с → тихий отказ доставки);
- ответы: `201 { publicId }`, `400` (валидация), `429` (лимит).

`GET /api/admin/bug-reports[/:id]`, `PATCH /api/admin/bug-reports/:id` (статус) —
`authRequired + adminOnly`, по образцу `/api/admin/support/tickets`.

## 7. Доставка (три канала)

Каналы независимы и не блокируют друг друга: доставка асинхронная, статус
каждого пишется в запись (`emailStatus`, `botStatus`). Сбой одного — лог, не
ошибка запроса.

| # | Канал | Как |
| --- | --- | --- |
| 1 | Почта | `sendEmail()` (`services/emailService.ts`) на `BUG_REPORT_EMAILS` (через запятую). Тема: `найден баг · BR-7K2F9 · blocker`. Тело — HTML в стиле существующих писем: номер, тип, серьёзность, текст пользователя, маршрут, версия, тех-снимок `<pre>` |
| 2 | Бот | сообщение в чат с пользователем-ботом (`BUG_REPORT_BOT_USERNAME`, по образцу `resolveSupportBotId()` в `supportService.ts` — поиск по username). Нет бота → `BUG_REPORT_WEBHOOK_URL` (внешний webhook). Нет и его → `botStatus=skipped` + лог |
| 3 | БД | запись `BugReport` — всегда, до попыток доставки |

Тема письма начинается ровно со слов «найден баг», чтобы фильтр/поиск в
почтовике работал, а суффикс с `publicId` не склеивал разные отчёты в тред.

## 8. Модель данных

Новая модель, миграция аддитивная (правил «миграции только аддитивные» не
нарушаем):

```prisma
model BugReport {
  id              String   @id @default(cuid()) @db.VarChar(25)
  publicId        String   @unique @db.VarChar(20) // BR-XXXXXX, показывает пользователю
  kind            String   @db.VarChar(20) // bug | ux | idea
  severity        String   @db.VarChar(20) // blocker | major | minor
  summary         String   @db.Text
  expected        String?  @db.Text
  steps           String?  @db.Text
  route           String   @db.VarChar(255)
  appVersion      String?  @db.VarChar(64)
  clientMeta      Json?    // окружение + сборка (см. §4)
  techInfo        Json?    // ошибки, запросы, производительность
  fingerprint     String   @db.VarChar(64)
  isAuthenticated Boolean  @default(false)
  userId          String?  // ВНУТРЕННЕ: канал ответа. В письма/бота не уходит
  status          String   @default("new") @db.VarChar(20) // new|triaged|duplicate|fixed|wontfix
  emailStatus     String   @default("pending") @db.VarChar(20)
  botStatus       String   @default("pending") @db.VarChar(20)
  ipHash          String?  @db.VarChar(64) // антиспам, TTL 30 дней
  createdAt       BigInt   @default(0)

  @@index([createdAt])
  @@index([status])
  @@index([fingerprint])
  @@map("bug_reports")
}
```

`userId` — nullable и **не** в связях с рассылкой: нужен только чтобы
предложить автору канал ответа через чат поддержки.

## 9. Файлы (предварительно)

| Слой | Файл | Что |
| --- | --- | --- |
| web | `src/utils/bugContext.ts` (новый) | кольцевые буферы: console/ошибки/фетчи; снимок окружения |
| web | `src/utils/bugReportSanitize.ts` (новый) | маскирование email/телефон/@username/id/query |
| web | `src/components/bug/BugReportButton.tsx`, `BugReportModal.tsx` (новые) | кнопка + форма |
| web | `src/components/chrome/AppTopbar.tsx` | кнопка в правом блоке |
| web | `src/services/api.ts` | `createBugReport()` |
| server | `src/routes/bugReports.ts`, `controllers/bugReportController.ts`, `services/bugReportService.ts` (новые) | приём, санитайзер, доставка |
| server | `src/services/emailService.ts` | `sendBugReportEmail()` + шаблон |
| server | `src/middleware/rateLimit.ts` | `bugReportLimiter` |
| server | `src/routes/index.ts`, `src/routes/admin.ts` | монтирование |
| shared | `prisma/schema.prisma` + миграция | модель `BugReport` |
| web-admin | `src/screens/AdminBugReportsScreen.tsx` | список/просмотр/статус |
| env | `.env.production.example` | `BUG_REPORT_EMAILS`, `BUG_REPORT_BOT_USERNAME`, `BUG_REPORT_WEBHOOK_URL`, `BUG_REPORT_SALT` |

## 10. Решения владельца (09.12.2026)

1. **Адреса почты** — `o8eryuhtin@yandex.ru` + `balloo.Messenger@yandex.ru`
   (`BUG_REPORT_EMAILS`).
2. **Бот** — отдельный (`bugbot`), не `support`.
3. **Скриншот** — не делаем, MVP1 без файла.
4. **Гости** — отправку разрешаем.
5. **Обратная связь** — только авторизованному: в форме показываем, что ответ
   придёт в чат поддержки под номером `BR-…`. Гостю этого не обещаем.

## 11. Подзадачи

- [x] П1. Ответы на §10, фиксация решения в тикете
- [x] П2. Миграция + модель `BugReport` (`pnpm db:generate`, `pnpm db:migrate`)
- [x] П3. Клиент: `bugContext.ts` (сборщик снимка) + тесты
- [x] П4. Общий санитайзер `@balloo/shared/utils/bugSanitize.ts` + тесты
      маскирования (клиент и сервер используют один модуль)
- [x] П5. Сервер: сервис + контроллер + роутер + часовой/дневной лимитеры + тесты
- [x] П6. Доставка: письмо + бот (`bugbot`, find-or-create direct-чата) +
      webhook-фолбэк + статусы каналов
- [x] П7. UI: кнопка 🐞 в `AppTopbar` (в т.ч. гостю) + модалка + очередь
      `localStorage` при офлайне
- [x] П8. Админка: `AdminBugReportsScreen` (список/просмотр/статус) + пункт меню
- [x] П9. `tsc --noEmit` (web/server/shared/web-admin), тесты, `vite build`
- [ ] П10. Деплой (сервер + web + админка) и приёмка владельцем: реальный
      отчёт → письмо, бот, запись

## 12. Критерии готовности

- [x] Кнопка видна на авторизованном и гостевом экране (шапка `AppTopbar`)
- [ ] Отчёт доходит письмом с темой, начинающейся с «найден баг» (прод-приёмка)
- [ ] Отчёт виден в боте (прод-приёмка)
- [x] Запись в `bug_reports` с полным тех-снимком (интеграционный тест)
- [x] В сохранённом отчёте **нет** email, телефона, `@username` и id —
      проверено тестом на заведомо «грязном» вводе (и на клиенте, и на сервере)
- [x] Гость отправляет отчёт; honeypot → запись без доставки; лимиты 5/час и
      20/сутки (в тестовом режиме пропускаются)
- [x] Нет сети в момент отправки — отчёт не потерян (очередь `localStorage`)

## 13. Результат реализации (09.12.2026)

**Схема.** `BugReport` + аддитивная миграция `20261209000000_bug_reports`
(только новая таблица, существующие не меняются).

**Санитайзер — один модуль на клиент и сервер:**
`packages/shared/src/utils/bugSanitize.ts` (`sanitizeText`, `sanitizeUrl`,
`sanitizeRouteFragment`, `sanitizeDeep`). Маскирует email, телефон, `@username`,
cuid/длинные id, JWT/секреты, query-строки; удаляет ключи `email/userId/phone/
username/token/...` из объектов. Сервер применяет его повторно — клиенту не
доверяем.

**Клиент:**

| Файл | Что |
| --- | --- |
| `utils/bugContext.ts` | постоянные кольцевые буферы ошибок/console/fetch + снимок окружения; `installBugContext()` в `main.tsx` |
| `components/bug/BugReportModal.tsx` | форма: 1 обязательное поле, тип/серьёзность, превью техснимка с галочкой, honeypot, очередь при офлайне |
| `components/bug/BugReportButton.tsx` | кнопка 🐞, лениво грузит модалку |
| `components/chrome/AppTopbar.tsx` | кнопка в правом блоке — на всех экранах, включая гостя |
| `services/api.ts` | `createBugReport` + админские `getBugReports/getBugReport/setBugReportStatus` |

**Сервер:**

| Файл | Что |
| --- | --- |
| `services/bugReportService.ts` | валидация, повторный санитайз, `publicId` `BR-XXXXXX`, fingerprint, ipHash, три канала доставки |
| `services/emailService.ts` | `sendBugReportEmail` — тема `найден баг · BR-… · severity`, HTML+text |
| `controllers/bugReportController.ts`, `routes/bugReports.ts` | `POST /api/bug-reports` (публичный), админские обработчики |
| `routes/admin.ts` | `GET/PATCH /api/admin/bug-reports[/:id]` |
| `middleware/rateLimit.ts` | `bugReportHourlyLimiter` 5/час, `bugReportDailyLimiter` 20/сутки |
| `config/env.ts` | `BUG_REPORT_EMAILS/BOT_USERNAME/WEBHOOK_URL/SALT` |
| `prisma/seed.js` | `seedBugBot()` — идемпотентно создаёт `@bugbot` |

**Админка:** `packages/web-admin/src/screens/AdminBugReportsScreen.tsx` +
маршрут `/bug-reports` и пункт меню «🐞 Баги». Список не отдаёт `userId/ipHash`.

**Бот.** Find-or-create direct-чата `bugbot ↔ первый superadmin`, сообщение
пишется от бота. Нет бота в БД → внешний `BUG_REPORT_WEBHOOK_URL`; нет и его →
`botStatus=skipped`. Письмо и бот независимы, статусы пишутся в запись.

**Доказательства (локально, 09.12.2026):**

```text
tsc --noEmit  shared / server / web / web-admin → exit 0
pnpm test:shared  → 5 файлов / 97 тестов / 0 failed
pnpm test:web     → 77 файлов / 605 тестов / 0 failed (было 599, +6)
pnpm test:server  → 67 suites / 943 теста / 0 failed (было 923, +20)
build:shared / build:server → tsc OK
build:web       → ✓ built in 7.10s (чанк BugReportModal-BSFOIOUY.js — ленивый)
web-admin build → ✓ built in 2.99s
```

**Осталось:** деплой (нужны сервер + web + админка: новая миграция и
эндпоинты) и прод-приёмка: отчёт → письмо на оба адреса, сообщение в `@bugbot`,
запись в админке.

## 14. Повторная проверка перед деплоем (09.12.2026)

Код не менялся; прогон проверок повторён на текущем дереве (вместе с правками
темы «Уральская», тик. `1796742000`, — уйдут одним батчем).

```text
tsc --noEmit  shared / server / web / web-admin / ui / web-features → exit 0
pnpm test:shared  → 5 файлов / 98 тестов / 0 failed
pnpm test:web     → 77 файлов / 606 тестов / 0 failed
pnpm test:server  → 67 suites / 943 теста / 0 failed (в т.ч. bugReport.test.ts)
build:web         → ✓ built in 9.19s
web-admin build   → ✓ built in 2.75s
web-features build → ✓ built in 2.03s
```

Готовность к деплою: **да** — миграция `20261209000000_bug_reports` аддитивная,
`entrypoint.server.sh` применит её при старте (`RUN_MIGRATIONS=1`). Порядок:
сначала server (миграция + `POST /api/bug-reports` + `GET/PATCH
/api/admin/bug-reports`), затем web и web-admin.

Перед прод-приёмкой владельцу нужно проверить наличие в `.env.production`:
`BUG_REPORT_EMAILS=o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru`,
`BUG_REPORT_BOT_USERNAME=bugbot`, `BUG_REPORT_SALT` (и опционально
`BUG_REPORT_WEBHOOK_URL`). `@bugbot` создаётся идемпотентным seed при старте.

## Деплой 10.12.2026 — на проде (серверная часть подтверждена)

Батч `405fc3e` → прод, миграция применилась на старте:

```
[entrypoint] Applying Prisma migrations (prisma migrate deploy)...
32 migrations found in prisma/migrations
Applying migration `20261209000000_bug_reports`
All migrations have been successfully applied.
```

| Проверка | Результат |
|---|---|
| `_prisma_migrations` (последняя) | `20261209000000_bug_reports` |
| `to_regclass('public.bug_reports')` | `bug_reports` |
| `POST /api/bug-reports` `{}` | **400** (роут есть, тело валидируется) |
| `GET /api/admin/bug-reports` | **401** (роут есть, защищён) |
| Маркер в web-бандле | `BugReportModal-oKTXrKDG.css`, `chunks/BugReportModal-BIy40ir8.js` |

**Осталось:** сквозная проверка отправки формы владельцем — письмо на два
адреса, копия `@bugbot`, запись в админ-экране.

## Перенос в Done

Сквозная приёмка (П10 + два критерия) вынесена в отдельный тикет
`tickets/active/1796899254-acceptance-batch-405fc3e.md`, раздел 5 (E1–E6).
Тикет закрыт 10.12.2026 и перенесён в `tickets/Done/from_MVP0.5/2026-12-10/`.
