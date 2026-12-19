# Тикет 1797603519 — Админка: sidebar почистить (D-5)

**Создан:** 18.12.2026 19:20 (unix 1797603519)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 31 «а» — лишние скрыть, реальные оставить — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

В sidebar `web-admin` 26 пунктов → оставить только экраны с реальными API; моки/ненаписанное скрыть из меню (маршруты могут остаться, но не рекламироваться).

## Подзадачи

- [x] 1. Инвентаризация — таблица в «Результат».
- [x] 2. Скрыты через флаг `hidden` в `NAV_GROUPS` (`screens/AdminLayout.tsx`): маршруты в `App.tsx` сохранены — экраны достижимы по URL.
- [x] 3. Экраны на моках не менялись — только скрытие пунктов меню.

## Критерии готовности

- [x] Таблица «пункт → статус» заполнена в «Результат».
- [x] `pnpm --filter @balloo/web-admin build` — exit 0.
- [~] Ручная проверка (в меню нет пунктов на мок-данные/404) — приёмка владельца.

## Проблемы и решения

—

## Результат

Инвентаризация пунктов меню (`api=` — число обращений к API в экране):

| Пункт | Экран | Статус | В меню |
|---|---|---|---|
| Дашборд `/` | DashboardScreen | статика (витрина) | да (верхний пункт) |
| Пользователи `/users` | UsersScreen | реальный API | да |
| Заявки в команду `/team-applications` | TeamApplicationsScreen | реальный API | да |
| Жалобы `/reports` | ReportsScreen | реальный API | да |
| Баны `/bans` | BansScreen | реальный API | да |
| Поддержка `/support` | AdminSupportScreen | реальный API | да |
| Баги `/bug-reports` | AdminBugReportsScreen | реальный API | да |
| Версии `/versions` | VersionsScreen | API + частичный мок | да |
| Фичи (модерация) `/features` | FeaturesMgmtScreen | реальный API | да |
| Донаты `/donations` | AdminDonationsScreen | реальный API | да |
| Объявления `/announcements` | AnnouncementsScreen | API + частичный мок | да |
| Файлы `/downloads` | DownloadsScreen | API + частичный мок | да |
| Тексты `/texts` | TextsScreen | реальный API | да |
| Отделы `/departments` | DepartmentsScreen | реальный API | да |
| Сотрудники `/employees` | EmployeesScreen | реальный API | да |
| Вакансии `/vacancies` | VacanciesScreen | реальный API | да |
| Feature Flags `/feature-flags` | FeatureFlagsScreen | API + частичный мок | да |
| Логи действий `/audit-logs` | AuditLogsScreen | API + частичный мок | да |
| Реакции `/reactions` | ReactionsScreen | реальный API | да |
| Права админов `/admin-permissions` | AdminPermissionsScreen | реальный API | да |
| Настройки системы `/system-settings` | SystemSettingsScreen | API (мок-версия → тик. `1797663663`) | да |
| Группы `/groups` | AdminGroupsMgmtScreen | **нет API (мок)** | **скрыт** |
| Боты `/bots` | AdminBotsMgmtScreen | **нет API (мок)** | **скрыт** |
| Файлы (стат) `/files-stats` | AdminFilesScreen | **нет API (мок)** | **скрыт** |
| Статус сервиса `/service-status` | AdminServiceStatusScreen | **нет API (мок)** | **скрыт** |
| Метрики `/analytics` | AnalyticsScreen | **нет API (мок)** | **скрыт** |
| Блог: Очередь `/blog/queue` | BlogQueueScreen | **нет API (мок)** | **скрыт** |
| Блог: Каналы `/blog/channels` | BlogChannelsScreen | **нет API (мок)** | **скрыт** |
| Блог: Категории `/blog/categories` | BlogCategoriesScreen | **нет API (мок)** | **скрыт** |

- `pnpm --filter @balloo/web-admin exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web-admin exec vitest run src/__tests__/AdminLayout.nav.test.tsx` → 4 passed, 0 failed
- `pnpm --filter @balloo/web-admin test` → 5 файлов / 40 тестов passed; `vite build` → exit 0

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток —
> только ручная приёмка в браузере. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1);
> перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
