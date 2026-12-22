# 1797932025 — админка: убрать моки, починить доступ и белые экраны (22.12.2026)

**Статус:** код готов 23.12.2026 (коммит `bb13a90`), проверен (server 1070 / web-admin 48 / web 741 тестов — 0 failed, tsc 0, build 0). Остался шаг владельца: деплой + браузерная приёмка + решения по изменяемости — `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел 22.12.2026. Перенесён в `tickets/Done/from_MVP0.5/2026-12-23/`.

Источник: сообщение владельца 22.12.2026 (скриншот Feature Flags) после деплоя `0ee6291`.
Роль `o8eryuhtin` в БД — `superadmin` (подтверждено SQL: `SELECT … FROM users`),
`admin_permissions` пуст (superadmin получает все модули автоматически).

## Жалобы владельца (приёмка)

1. Много устаревших мок-вкладок — **ни одна мок-вкладка не должна остаться**.
2. Дашборд — чистые мок-данные.
3. В некоторых вкладках «Доступ разрешён только администраторам», хотя роль superadmin.
4. На некоторых вкладках «Не удалось загрузить данные».
5. Некоторые вкладки — белый экран (ошибки нет, просто пусто).
6. Админка ничего не отображает и ничего не меняет.

**Правило владельца:** если клиентская часть функции не написана, но запланирована —
в админке заглушка «Позже». Если есть — статистику показываем; по изменяемости
спрашивать владельца, если не найдено в документах/комментариях.

## Найденные корневые причины (по коду)

### A. Устаревшая роль в JWT → 403 у superadmin
- `packages/server/src/middleware/auth.ts:130-135` — `req.user.role = decoded.role`
  (из JWT, не из БД).
- `packages/server/src/services/authService.ts:665` — `refreshTokens` выпускает
  новый токен с `decoded.role` старого refresh-токена, а не с `user.role` из БД.
- `adminOnly` (`auth.ts:224`), `superadminOnly` (`auth.ts:251`),
  `hasAdminPermission` (`reactionService.ts:416`) смотрят на `req.user.role` —
  после выдачи роли в БД старая сессия получает 403 «Доступ разрешён только
  администраторам» / «Недостаточно прав для этого раздела».
- Кнопка «Обновить сессию» (`AdminLayout.tsx`) перечитывает только
  `GET /api/users/me` (из БД), но токен не перевыпускает.

### B. Белый экран — ErrorBoundary из web (hash-роутер) в админке (BrowserRouter)
- `packages/web/src/components/providers/ErrorBoundary.tsx:40-43,53-55`: при ошибке
  рендера ставит `window.location.hash = '#/500'` и `setState({ redirected: true })`,
  после чего `render()` возвращает `null`.
- В админке `BrowserRouter` (маршрута `/500` нет, hash не используется) →
  любая ошибка рендера даёт пустой экран без сообщения.

### C. Моки в экранах и `adminStore`
- `packages/web/src/store/adminStore.ts` — дашборд: фолбэки 12345/1023/45678,
  мок-алерты, мок-жалобы.
- Мок-экраны: FeatureFlags, Announcements, AuditLogs, Versions, Downloads,
  SystemSettings, Departments, Employees, Texts, Vacancies, FeaturesMgmt,
  AdminFiles, AdminBotsMgmt, AdminGroupsMgmt, AdminServiceStatus, BlogQueue,
  BlogChannels, BlogCategories (часть — при наличии серверного API).
- Скрытые (`hidden: true`) пункты меню — тот же набор.

## План

- [x] 1. Роль из БД: `adminOnly`/`superadminOnly` читают актуальную роль из БД;
      `refreshTokens` — `user.role`; кнопка «Обновить сессию» дергает
      `/api/auth/refresh-cookie`.
      - `packages/server/src/middleware/auth.ts`: `resolveActualRole()` — роль
        из БД для `adminOnly`/`superadminOnly`/`moderatorOnly`;
      - `authService.ts`: `generateTokens(..., user.role)` в `register`/`login`/
        `verify2FA`/`oauthLogin`; `refreshTokens` берёт `user.role` из БД;
      - `web-admin/src/api.ts`: `refreshSessionCookies()` → `POST /api/auth/refresh-cookie`;
        `sessionStore.loadSession(force)` при `force=true` сначала перевыпускает
        cookie, затем `GET /api/users/me`.
      - Доказательство: `pnpm --filter @balloo/server test -- --testPathPattern
        "middleware-auth|team-applications"` → `Test Suites: 2 passed, Tests: 35 passed`.
- [x] 2. Свой ErrorBoundary в web-admin: видимое сообщение + «Повторить», без
      редиректа на `#/500`.
      - `packages/web-admin/src/components/ErrorBoundary.tsx` (новый): сообщение
        ошибки + «Повторить» (перемонтирует детей) + «На дашборд»; `App.tsx`
        переключён с `@/components/providers/ErrorBoundary` (web-версия ставила
        `window.location.hash = '#/500'` и возвращала `null` → белый экран).
- [x] 3. Аудит всех экранов админки (мок/API, серверные маршруты, падения).
      - Прогон по `packages/web-admin/src/screens/*.tsx`: для каждого экрана
        сняты вызовы API и сверены с `packages/server/src/routes/*`; формы
        ответов сверены с контроллерами (`{ announcements }`, `{ flags }`,
        `{ logs, pagination }`, `{ items, total }`, `{ requests, total }`,
        `{ vacancies, pagination }`, `{ pages, pagination }`, массивы bots/
        employees/departments).
      - Найдено и исправлено: `api.getAdminUsers`/`getReports`/`getBans`/
        `getAuditLogs` не передавали query-параметры (поиск/фильтр/пагинация не
        работали); `getReports`/`getBans` были типизированы как `any[]`, хотя
        сервер отдаёт объект с пагинацией.
- [x] 4. Дашборд — только реальные данные (`/api/admin/metrics`, жалобы, аудит-лог);
      без мок-фолбэков.
      - `DashboardScreen.tsx`: `GET /api/admin/metrics` → `summary`, жалобы
        (`/api/admin/reports?status=open`), журнал (`/api/admin/audit-logs?limit=8`);
        ошибка + «Повторить» вместо подстановки.
      - `packages/web/src/store/adminStore.ts`: мок-данные (12345/1023/45678,
        фейковые алерты и жалобы, фолбэки «если API недоступен») удалены;
        остались только типы ленты активности.
- [x] 5. Экраны с готовым API — подключить; остальные моки — заглушка «Позже».
      - Подключены к реальному API: FeatureFlags, Announcements (+ создание),
        Versions, AuditLogs, Bans, Employees, Departments, Vacancies, Texts,
        FeaturesMgmt, Боты (`/api/bots`), Группы: заявки СМИ
        (`/api/admin/groups/media-requests`), Настройки системы
        (`/api/admin/system`), Файлы загрузок (`/api/downloads`).
      - Заглушка «Позже» (`components/ComingSoon.tsx`): AdminFiles (статистика
        файлов — серверных маршрутов `/api/admin/files/*` нет), AdminServiceStatus,
        BlogQueue, BlogChannels, BlogCategories.
      - Удалены выдуманные данные: в `DownloadsScreen` блок «MinIO 1.2 TB /
        Yandex Disk 4.5 TB / buckets 2.4 GB / 856 MB / 1.1 TB» и фейковые
        локальные «загрузка»/«удаление» (меняли только состояние клиента);
        вместо них — заглушка «Позже» (DELETE-эндпоинта нет, по правилу
        владельца вопрос вынесен).
      - Убраны кнопки-пустышки без обработчика: «✏️ Редактировать» (Texts),
        «+ Создать вакансию» (Vacancies), «✏️» (Departments), «⚙️»
        (FeaturesMgmt) — на их месте пометка «🕒 … — позже (решение владельца
        по изменяемости)». Кнопка «+ Создать отдел» оставлена (реальный POST).
- [x] 6. Проверить и починить «не удалось загрузить» (403/404/500) и белые экраны.
      - Все переписанные экраны показывают ошибку через `ApiErrorState`
        (сообщение + «Повторить») вместо пустого экрана; `ErrorBoundary`
        (п.2) ловит падения рендера; типы ответов приведены к серверным
        (п.3) — `TypeError` на реальных данных устранены.
- [x] 7. Тесты + `tsc --noEmit` + `vite build` (web-admin, server).
      - См. «Результат» (команды и вывод).
- [~] 8. Документы (`владельцу.md`, `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`) и деплой по команде.
      - `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`: добавлен раздел «Задачи владельцу — 22.12.2026»
        (вопросы по изменяемости + приёмка после деплоя). `владельцу.md` §1 не
        переписывался: деплоя ещё не было (правило — раздел переписывается
        после деплоя). Деплой — по команде владельца.

## Критерии готовности

- [x] Ни одного мок-блока с выдуманными данными в экранах админки (grep по
      `1.2 TB`/`sha256:generated`/`12345` — только комментарии).
- [x] `tsc --noEmit` — 0 (server, web-admin, web).
- [x] Тесты — 0 failed (server 1070, web-admin 48, web 741).
- [x] `vite build` — 0 (web-admin, web).
- [ ] Браузерная приёмка владельца после деплоя (шаг владельца).

## Результат (23.12.2026)

Проверки (команды запущены, вывод приложен):

1. `pnpm --filter @balloo/server exec tsc --noEmit` → `SERVER_TSC=0`.
2. `pnpm --filter @balloo/web-admin exec tsc --noEmit` → `ADMIN_TSC=0`.
3. `pnpm --filter @balloo/web exec tsc --noEmit` → `WEB_TSC=0`.
4. `pnpm --filter @balloo/server test` → `Test Suites: 79 passed, 79 total`,
   `Tests: 1070 passed, 1070 total` (`SERVER_TEST=0`).
5. `pnpm --filter @balloo/web-admin test` → `Test Files 7 passed (7)`,
   `Tests 48 passed (48)` (`ADMIN_TEST=0`).
6. `pnpm --filter @balloo/web test` → `Test Files 93 passed (93)`,
   `Tests 741 passed (741)` (`WEB_TEST=0`).
7. `pnpm --filter @balloo/web-admin build` → `✓ built in 3.43s`
   (`ADMIN_BUILD=0`); `pnpm --filter @balloo/web build` → `✓ built in 8.55s`
   (`WEB_BUILD=0`).
8. Моки в собранном бандле: `grep -rl "1.2 TB\|sha256:generated"
   packages/web-admin/dist/` → единственный хит — `DownloadsScreen-*.js.map`
   с комментарием исходника (выдуманных данных в коде нет).

Что изменено:

| Область | Файлы | Суть |
|---|---|---|
| Сервер: роль из БД | `middleware/auth.ts`, `services/authService.ts`, `controllers/adminController.ts` | `adminOnly`/`superadminOnly`/`moderatorOnly` читают роль из БД; JWT выпускается с `user.role`; `refreshTokens` — `user.role`; поиск пользователей принимает точный id |
| Сервер: тесты | `__tests__/middleware-auth.test.ts`, `__tests__/team-applications.test.ts` | под асинхронные guard'ы и роль из БД |
| Админка: ErrorBoundary | `components/ErrorBoundary.tsx` (новый), `App.tsx` | видимая ошибка + «Повторить» вместо белого экрана |
| Админка: сессия | `api.ts`, `sessionStore.ts` | «Обновить сессию» перевыпускает cookie (`POST /api/auth/refresh-cookie`) |
| Админка: экраны | 20 экранов (`screens/*.tsx`) | реальные API вместо моков; ошибки через `ApiErrorState`; кнопки-пустышки убраны; `ComingSoon` для разделов без серверного API |
| Админка: заглушка | `components/ComingSoon.tsx` (новый) | «Позже» для разделов без клиентской/серверной части |
| Web: API-клиент | `services/api.ts`, `store/adminStore.ts` | query-параметры в админских GET; типы ответов с пагинацией; мок-фолбэки дашборда удалены |

Осталось владельцу:

- Деплой (команда «Деплой»): сначала API (миграций нет — только код), затем
  web-nodes (`--profile build build web-nodes` → `build web-admin` →
  `up -d --no-deps --force-recreate web-admin`), `BUILD_TAG` в обеих командах.
- Браузерная приёмка: под `o8eryuhtin` все разделы открываются без «⚠ Доступ
  разрешён только администраторам» и без «Не удалось загрузить данные»; ни на
  одном экране нет выдуманных цифр; в разделах без API — «🕒 Позже».
- Решения по изменяемости (вопросы в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел 22.12.2026):
  загрузка/удаление файлов загрузок, редактирование текстовых страниц,
  создание/редактирование вакансий и отделов, модерация фич-реквестов.
