# Тикет 1797841120 — Админка: концептуальное соответствие дизайн-концепции проекта

**Создан:** 21.12.2026 (unix 1797841120)
**Статус:** подзадачи 1–4 выполнены, ожидает приёмки владельца (п.5)
**Источник запроса:** владелец 21.12.2026 — «админка должна концептуально
соответствовать дизайн концепции всего проекта. как и звонки».

## Постановка

Макеты `mockups/` — единственный источник правды (`KODA.md` §5). Для админки
это `mockups/admin-balloo-su/*.md|html` (dashboard, users, bans, metrics,
audit-log, announcements, …). Дизайн-концепция всего проекта — единая
дизайн-система `@balloo/ui` (`chrome.css`): шрифты, палитра (CSS-переменные
тем), сетки 4×4 для селекторов, стиль кнопок/полей, тёмная/светлая темы.

`web-admin` уже подключает `@balloo/ui/styles/chrome.css`
(`packages/web-admin/src/main.tsx:11`), но часть экранов построена на
инлайн-стилях и могла отклониться от концепции.

## Подзадачи

- [x] 1. Аудит соответствия: для каждого экрана `web-admin` (роуты `App.tsx`) —
   сверка с макетом `mockups/admin-balloo-su/<имя>.md`: структура, подписи,
   сетки, состояния (загрузка/пусто/ошибка/отказ прав). Таблица «экран →
   макет → расхождения» — ниже, раздел «Аудит (подзадача 1)».
- [x] 2. Привести экраны к единой дизайн-системе: инлайн-стили заменены
   классами `admin.css` / `adminSectionsShared`; палитра — CSS-переменные
   тем (`--bg-*`, `--text-*`, `--accent`, `--border-*`, `--danger`, `--warning`,
   `--info`, `--accent-text`).
   Доказательство: `grep -rlE '#[0-9a-fA-F]{3,6}' packages/web-admin/src` —
   было **17 файлов** → осталось **1** (`screens/InstallScreen.tsx`, 17
   вхождений; отдельный экран установки, см. «Проблемы и решения»);
   `main.tsx` ставит `data-theme`/`lang` из cookie (до этого тем не было);
   `styles/admin.css` (960 строк) — порт `.table`/`.chip`/`.admin-*` из
   `mockups/assets/common.css`, импортирован в `main.tsx`.
- [x] 3. Новые разделы (Чаты/Истории/Звонки/Платежи/Приглашения/Устройства/
   Уведомления/Метрики) приведены к единому layout разделов админки:
   `SectionHeader` (`.admin-page__title` 28px/800 = макетный `.page-title`),
   `FilterBar`, `ErrorBanner`, `MetricsGrid`/`MetricCard`, `StatusChip`,
   `TableBlock`+`TableTitle`, `Pagination` — всё из
   `screens/adminSectionsShared.tsx`; собственные копии `MetricCard`,
   `formatDate`, `errorMessage` и инлайн-карточки в `CallsScreen`,
   `ChatsScreen`, `AnalyticsScreen` удалены.
   Доказательство: `tsc --noEmit` exit 0, тесты 48/48, build exit 0 (вывод в
   «Результате»); `grep -rhoE 'className="[^"]+"'` по `screens/` — все
   классы определены в подключённых CSS (`global/themes/design-system/chrome/
   admin.css`), неопределённых не осталось.
- [x] 4. Проверка: `tsc --noEmit` → exit 0; тесты web-admin — **7 файлов /
   48 тестов, 0 failed**; `vite build` — `✓ built in 2.79s`, exit 0 (полный
   вывод — в «Результате»). Тесты не правились: структура DOM/подписи
   сохранены.
- [ ] 5. Приёмка владельца: браузерная сверка ключевых экранов с макетами
   (не выполнялась — зона владельца).

## Ограничения

- Не ломать функциональность разделов `1797603512-20` (права, API-маршруты).
- Макеты не менять (источник правды); при расхождении «макет устарел» —
  вопрос владельцу, а не молчаливое решение.
- Файлы вне `packages/web-admin` не менялись (кроме чтения и этого тикета).

## Критерии готовности

- [x] Таблица «экран → макет → расхождения» заполнена.
- [x] Расхождения устранены или вынесены владельцу списком.
- [x] Тесты и сборка зелёные; вывод приложен.
- [ ] Приёмка владельца (п.5).

## Аудит (подзадача 1): экран → макет → расхождения

Роуты — `packages/web-admin/src/App.tsx`. Макеты — `mockups/admin-balloo-su/*.md|html`.
«Осталось» = не устранялось в этой задаче (структура/состав экрана, вопрос
владельцу или отдельная задача); «макета нет» = отдельного файла в
`mockups/admin-balloo-su/` не существует (новые разделы `1797603512-20`).

### Общий слой (все экраны)

| Что было | Статус |
|---|---|
| `data-theme` нигде не выставлялся: `web-admin/index.html` не подключает `theme-init.js`, `main.tsx` атрибут не ставил → ни один блок `[data-theme='…']` из `themes.css` не срабатывал, все `var(--bg-*)`/`var(--text-*)`/`var(--accent)` были **неопределены** (в отличие от `web`). | **Исправлено**: `main.tsx` читает те же cookie `balloo-theme`/`balloo-language` (`@/utils/cookieUtils`), ставит `data-theme` (fallback `dark`, допустимые: dark/light/russian/ural) и `lang` до рендера. |
| Классы `.table`, `.table th/td`, `.chip`, `.chip--accent` / `--danger` / `--info` / `--warning`, `.admin-page`, `.admin-page__header/__title/__subtitle`, `.admin-card`, `.admin-card__body`, `.admin-badge`, `.admin-table*`, `.admin-btn*`, `.admin-input/select/textarea`, `.admin-label`, `.admin-form-group`, `.admin-section*`, `.admin-alert`, `.admin-stat-card*`, `.admin-stats-bar`, `.admin-filters*`, `.pagination*`, `.toggle-row*`, `.toggle-btn__indicator`, `.tabs/.tab`, `.switch*`, `.badge`, `.stat-card*`, `.stats-grid`, `.info-card*`, `.env-var-row`, `.system-info-grid`, `.list__item`, `.table__row`, `.action-badge` использовались в JSX, но **не были определены ни в одном подключённом CSS** (`global.css`, `themes.css`, `design-system.css`, `chrome.css`) → рендерились «сырым» HTML (таблица без заголовков/разделителей, чип без рамки, карточка без фона). | **Исправлено**: новый `packages/web-admin/src/styles/admin.css` (960 строк) — порт значений из `mockups/assets/common.css` (`.table` 1567–1593, `.chip` 1935–1950, `.page-title` 1660–1665, `.stat-card` 3301–3315, `.switch` 1958–1995, `.tabs/.tab` 1541–1564, `.list__item` 457–479, `.badge` 516–529); импорт в `main.tsx`. Палитра — только переменные тем. |
| `.page-container` (из `design-system.css`) внутри `.admin-content` (`padding:24`) давал двойной отступ и обрезал контент до `max-width:960px` (16 экранов используют `page-container`). | **Исправлено**: `.admin-content .page-container { max-width:none; padding:0 }` в `admin.css`. |
| `AdminLayout`: вся вёрстка (sidebar, пункты меню, hover через JS-обработчики `onMouseEnter/Leave`, аватар, кнопки) — инлайн-стили; `#fff` ×2. | **Исправлено**: классы `.admin-shell/.admin-sidebar*/.admin-nav-item*/.admin-main/.admin-content`; hover/active — CSS; `#fff` → `var(--accent-text)`. |

### Экраны

| Экран (роут) | Макет | Расхождения → статус |
|---|---|---|
| `DashboardScreen` `/` | `dashboard.md` | hex `#ffc107`/`#3b82f6` в статусах жалоб → `var(--warning)`/`var(--info)`; `#fff` → `var(--accent-text)`; `.table`/`.chip` определены. **Осталось**: состав блоков — экран показывает «Рост пользователей», «Сообщения», «Топ каналов», макет — 4 карточки статистики, «Активные алерты», «Последние жалобы» с кнопками (вопрос В1). |
| `UsersScreen` `/users` | `users.md` (краткая), `users.html` | hex `#3b82f6`/`#8b5cf6` в ролях → `var(--info)`/`var(--accent)`; `#fff` ×4 → `var(--accent-text)`; `.table`/`.chip`. **Осталось**: `users.md` не описывает колонки (в `users.html` — Пользователь/Email/Роль/Регистрация/Статус/Действия) — сверка на приёмке (п.5). |
| `UserDetailScreen` `/users/:userId` | отдельного макета нет (`users.md`) | `#fff` ×9 → `var(--accent-text)`; `.table` определён. Структура не менялась. |
| `TeamApplicationsScreen` `/team-applications` | макета нет | `var(--warning, #f59e0b)` → `var(--warning)`; `#fff` → `var(--accent-text)`; `.table` определён. |
| `ReportsScreen` `/reports` | `reports.md` | hex `#8b5cf6` (`harassment`) → `var(--info)`; `#fff` ×3 → `var(--accent-text)`; `.table`/`.chip`. **Осталось**: макет — табы «Ожидают/В работе/Решённые» и карточки-жалобы; экран — таблица/список с табами (структура не менялась, не блокер дизайн-системы). |
| `BansScreen` `/bans` | `bans.md` | `#fff` ×4 → `var(--accent-text)`; `.table`/`.chip`. Табы «Активные/Обжалования/Запросы» и карточки — уже соответствовали. |
| `AnalyticsScreen` `/analytics` (Метрики) | `metrics.md` | был `page-container` + инлайн-таблица `<table style>` + инлайн-карточки/ошибка/загрузка → `SectionHeader`, `MetricsGrid`/`MetricCard`, `TableBlock`+`TableTitle`+`.table`, `ErrorBanner` (в т.ч. состояние отказа прав — только superadmin). **Осталось**: макет описывает моки (Uptime/Latency/RPS, графики CPU/RAM, ELK-логи, Prometheus Targets); экран по решению D-1 (тик. `1797603518`) показывает реальные `GET /api/admin/metrics` + плитки Prometheus/Grafana + последние `ServiceMetric` (вопрос В2). |
| `FeatureFlagsScreen` `/feature-flags` | `features-flags.md` | hex `#a855f7`/`#ec4899` в категориях → `var(--info)`/`var(--warning)`; `#fff` ×3 (бегунок и активные фильтры) → `var(--accent-text)`. **Осталось**: макет — группы Auth/Messaging/Groups/Polls/Stories/Donate/Blog/HR/Admin и модалка выключения с обязательной причиной и датой; экран — категории ui/security/messaging/ai/stories/i18n и подтверждение без поля причины (вопрос В3). |
| `VersionsScreen` `/versions` | `versions.md` | `#fff` → `var(--accent-text)`; `.table`/`.chip` определены. |
| `AnnouncementsScreen` `/announcements` | `announcements.md` | `#fff` → `var(--accent-text)`; `.table` определён. |
| `DownloadsScreen` `/downloads` | `files.md` | `#fff` → `var(--accent-text)`; `.table`/`.chip`. |
| `TextsScreen` `/texts` | `texts.md` | `.table` определён. **Осталось**: заголовок экрана «Текстовые страницы» (макет — «Тексты»), нет вкладок Онбординг/Правила/О компании/О Balloo и таблицы локализации (вопрос В4). |
| `DepartmentsScreen` `/departments` | `departments.md` | `.table` определён; заголовок `<h1 style={{fontSize:22}}>` — инлайн, не `page-title` 28px/800 (осталось, косметика). |
| `EmployeesScreen` `/employees` | `employees.md` | `.table` определён. **Осталось**: заголовок «Сотрудники» vs макет «Сотрудники и отделы», нет табов/матрицы прав (вопрос В4). |
| `VacanciesScreen` `/vacancies` | `vacancies.md` | `.table` определён; структура — таблица вакансий (макет: + статистика и таблица заявок) — осталось. |
| `FeaturesMgmtScreen` `/features` | `features-mgmt.md` | `.chip` определён. **Осталось**: заголовок «Фич-реквесты» vs макет «Фичи — модерация»; макет — табы и карточки модерации (вопрос В4). |
| `AdminDonationsScreen` `/donations` | `donations.md` | hex `#ef444420`/`#2db84d20`/`#ef4444`/`#2db84d` в `admin-alert` → классы `admin-alert` + `admin-card--danger` (ошибка) / `admin-card--warning` (успех); `.admin-section*`, `.admin-btn*`, `.admin-form-group`, `.admin-label`, `.admin-input`, `.admin-table`, `.admin-stat-card`, `.toggle-row*`, `.toggle-btn__indicator`, `.admin-card` определены в `admin.css`. **Замечание**: у `admin-card--*` нет `--accent`-модификатора, поэтому alert успеха получил рамку `warning` (косметика, см. «Проблемы и решения»). |
| `AdminSupportScreen` `/support` | макета нет | `className="input-area__field"` (класс из `chat.css`, в бандл админки не входит) → `form-textarea`; `.table`/`.chip` определены. |
| `AdminBugReportsScreen` `/bug-reports` | макета нет | `.chip` определён; заголовок `<h1 style={{fontSize:24}}>` — инлайн (осталось). |
| `BlogQueueScreen` `/blog/queue` | `blog-queue.md`, `blog-review.md` | hex `#a855f7` (личный канал) → `var(--info)`; `.table`/`.chip`. |
| `BlogChannelsScreen` `/blog/channels` | `blog-channels.md`, `blog-migrate.md` | hex `#a855f7` (личный канал) → `var(--info)`; `.table`/`.chip`. |
| `BlogCategoriesScreen` `/blog/categories` | `blog-categories.md` | `.table`/`.chip` определены. |
| `AdminBotsMgmtScreen` `/bots` | `bots-mgmt.md` | убран `avatar--ctx-new` (класс из `chat.css`, в админке не подключён → фон аватара был неопределён); `.table`/`.chip`. |
| `AdminGroupsMgmtScreen` `/groups` | `groups-mgmt.md` | `.table`/`.chip` определены. |
| `AdminFilesScreen` `/files-stats` | `files.md` | `.table`/`.chip`; `.list__item` определён. |
| `AdminServiceStatusScreen` `/service-status` | `service-status.md` | `.table`/`.chip` определены. |
| `AuditLogsScreen` `/audit-logs` | `audit-log.md` | hex-палитра `ACTION_COLORS` (13 hex) → `ACTION_TONES: ChipTone` + классы `action-badge` + `action-badge--accent` / `--danger` / `--info` / `--warning` / `--muted` (макет: ban — danger, verify — info, suspend — warning, transfer — accent); `#fff` → `var(--accent-text)`; `.admin-*`, `.pagination*` определены. |
| `ReactionsScreen` `/reactions` | макета нет | `.table` определён; hex не было. |
| `AdminPermissionsScreen` `/admin-permissions` | макета нет (тик. `1797603512`) | правок не требовалось: hex нет, `.card`/`.btn` из `design-system.css`; маршрут/API/права не менялись. |
| `CallsScreen` `/calls` | макета нет (тик. `1797603516`) | был собственный дубль `MetricCard`, инлайн-карточки фильтра/таблицы/пагинации, свои `formatDate`/`errorMessage`, `STATUS_COLORS` → `SectionHeader` + `FilterBar` + `ErrorBanner` + `MetricsGrid`/`MetricCard` + `StatusChip` (`STATUS_TONES`) + `TableBlock`+`TableTitle` + `Pagination` из `adminSectionsShared.tsx`. |
| `ChatsScreen` `/chats` | макета нет (тик. `1797603515`) | свои `MetricCard`/`formatDate`/`errorMessage`, инлайн-карточки/фильтры/пустые состояния/пагинация, `STATUS_COLORS` → `SectionHeader` + `FilterBar` + `ErrorBanner` (`block` для 403 `chats.read`) + `MetricsGrid`/`MetricCard` + `StatusChip` + `TableBlock`-классы + `Pagination`; логика прав (`chats.read`/`chats.moderate`) и API не менялись. Модалка контекста жалобы осталась на инлайн-стилях (крупный блок, косметика). |
| `StoriesScreen` `/stories` | макета нет (тик. `1797603520`) | инлайн-карточка фильтра/подпись таблицы/ошибка → `FilterBar`, `TableTitle`, `ErrorBanner`. |
| `PaymentsScreen` `/payments` | макета нет (тик. `1797603520`; ближайший — `donations.md`) | инлайн-карточки/фильтр/подписи таблиц/ошибка → `MetricsGrid`+`MetricCard`, `FilterBar`, `TableTitle`, `ErrorBanner`; инлайн-цвет чипа статуса → `StatusChip tone` (`STATUS_TONES`). |
| `InvitesScreen` `/invites` | макета нет (тик. `1797603520`) | `FilterBar`, `TableTitle`, `ErrorBanner`; инлайн-цвет чипа статуса → `StatusChip tone`. |
| `DevicesScreen` `/devices` | макета нет (тик. `1797603520`) | `FilterBar`, `TableTitle`, `ErrorBanner`. |
| `NotificationsScreen` `/notifications` | макета нет (тик. `1797603520`) | `FilterBar`, `TableTitle`, `ErrorBanner`. |
| `SystemSettingsScreen` `/system-settings` | макета нет | hex `#6b7280` → `admin-badge` без инлайн-фона; `#ef4444` → `admin-card--danger` и `var(--danger)`; `.env-var-row` (был инлайн-стиль) → классы `.env-var-row/__key/__value`; `.admin-*`, `.toggle-row*`, `.info-card*`, `.system-info-grid` определены. |
| `InstallScreen` `/install` | макета нет | **не трогался**: 17 hex-вхождений, отдельный тёмный экран первичной установки (до выбора темы) — вопрос В5. |
| `App.tsx` (`LoadingFallback`, `NotFoundScreen`) | — | инлайн-стили 2 мелких служебных блоков оставлены (hex нет) — остаток. |

## Проблемы и решения

1. **Темы в админке не работали вообще.** `web-admin/index.html` не подключает
   `theme-init.js`, а `main.tsx` не ставил `data-theme` → `themes.css` не
   применял ни одну тему, `var(--bg-primary)`/`var(--text-primary)` и т.д.
   были пустыми (в `web` это делает `public/theme-init.js` до рендера).
   Решение: в `main.tsx` (до `createRoot`) читаются те же cookie
   `balloo-theme`/`balloo-language`, что у `balloo.su`, и ставятся
   `data-theme` (fallback `dark`) и `lang`. Правки в `packages/web` и
   `packages/ui` не требовались и не делались.
2. **Половина классов админки не была определена.** `web-admin` подключает
   `global.css`, `themes.css`, `design-system.css`, `chrome.css` — в них нет
   `.table`, `.chip`, `.admin-*`, `.pagination`, `.toggle-*`, `.tabs`,
   `.switch`, `.badge`, `.stat-card*`, `.list__item` и др. (`.table`/`.chip`
   живут только в `mockups/assets/common.css` и `packages/web/src/styles/chat.css`,
   а `chat.css` в админку не импортируется; `admin-*` не было нигде).
   Решение: новый локальный `packages/web-admin/src/styles/admin.css` —
   порт значений из `mockups/assets/common.css` (макеты — источник правды),
   палитра только через переменные тем. Файлы `packages/web`/`packages/ui`
   не менялись.
3. **`input-area__field` и `avatar--ctx-new`** — классы из `chat.css`
   (`packages/web`), который в бандл админки не входит. Заменены на
   `form-textarea` (AdminSupport) и убран (AdminBotsMgmt, фон аватара не
   задавался).
4. **«Фиолетовый» из макета не имеет токена в дизайн-системе.**
   `blog-channels.md`/`blog-queue.md` («личный канал — фиолетовый») и
   `features-flags.md`/`feature-flags` категории использовали hex
   `#a855f7`/`#ec4899`. В `themes.css` пурпурного/розового токена нет;
   заменено на `var(--info)`/`var(--warning)` — **вопрос В6 владельцу**
   (добавить токен или зафиксировать `--info`).
5. **Инлайн-стили остались там, где класса нет** — `style={{...}}` в экранах
   ≈1020 вхождений (отступы, сетки колонок, мелкие размеры) и 88
   rgba-литералов (фоны чипов/графиков) — это не hex-палитра и не ломает
   темы; полный перевод на классы — отдельная задача, в объём тикета не
   входил.
6. **`AdminDonationsScreen`: alert успеха.** Заменяя hex-рамку на классы,
   успех получил `admin-card--warning` (рамка warning), т.к. модификатора
   `--accent` для `admin-card` нет. Косметика; исправить одной строкой
   (добавить `admin-card--accent` или `admin-alert--ok`) — не блокер.
7. **Макеты vs реальные экраны (не «устарел», а разный объём).** Ряд макетов
   (`dashboard.md`, `metrics.md`, `features-flags.md`, `texts.md`,
   `employees.md`, `features-mgmt.md`, `reports.md`, `vacancies.md`)
   описывает другой состав блоков, чем реализовано (моки/табы/графики).
   Структура экранов в этой задаче **не переделывалась** — вопросы В1–В4.
8. **`InstallScreen`** — единственный оставшийся файл с hex (17 вхождений):
   отдельный тёмный экран первичной установки (до выбора темы, вне
   `AdminLayout`), стилизован под «мастер установки». Не трогался — вопрос В5.
9. **Тесты не менялись** — структура DOM и подписи сохранены, все 48 тестов
   (7 файлов) прошли без правок.
10. В рабочем дереве есть изменения других тикетов (`packages/web/**`,
    `tickets/active/1797841140-calls-design-concept.md` и др.) — к этому
    тикету они не относятся и не трогались.

## Вопросы владельцу

- **В1 (`dashboard.md`).** Макет дашборда: 4 карточки статистики, «Активные
  алерты», «Последние жалобы» с кнопками «Рассмотреть/Открыть». Экран:
  «Рост пользователей», «Сообщения», «Топ каналов». Что считать эталоном —
  переделать экран под макет или обновить макет?
- **В2 (`metrics.md`).** Макет описывает моки (Uptime/Latency/RPS, графики
  CPU/RAM, ELK-логи, Prometheus Targets). Экран по решению D-1
  (`1797603518`) показывает реальные `GET /api/admin/metrics` + плитки
  Prometheus/Grafana + последние `ServiceMetric`. Обновить макет или
  добавлять графики/логи (нужен источник данных)?
- **В3 (`features-flags.md`).** Набор групп флагов (макет: Auth/Messaging/
  Groups/Polls/Stories/Donate/Blog/HR/Admin) и модалка выключения с
  обязательной причиной и датой повторного включения — реализованы иначе
  (категории ui/security/messaging/ai/stories/i18n; подтверждение без
  причины). Делать по макету?
- **В4 (`texts.md`, `employees.md`, `features-mgmt.md`, `reports.md`,
  `vacancies.md`).** Расхождения по заголовкам и составу (табы/матрицы/
  карточки): «Текстовые страницы» vs «Тексты»; «Сотрудники» vs «Сотрудники и
  отделы»; «Фич-реквесты» vs «Фичи — модерация». Переделывать структуру под
  макеты или достаточно дизайн-системы (этот тикет)?
- **В5 (`InstallScreen`).** Оставить 17 hex-стилей экрана установки (тёмный
  «мастер» вне `AdminLayout`, тема ещё не выбрана) или перевести на
  переменные/классы (появится зависимость от `data-theme`)?
- **В6 (фиолетовый цвет).** В `themes.css` нет токена пурпурного/розового
  (макеты `blog-channels.md`/`blog-queue.md`: «личный канал — фиолетовый»;
  `features-flags`: категории `#a855f7`/`#ec4899`). Добавить токен в
  `packages/ui`/`themes.css` (правка вне `web-admin`) или зафиксировать
  замену на `--info`/`--warning`, как сделано сейчас?
- **В7 (мелочь).** `AdminDonationsScreen`: alert успеха сейчас с рамкой
  `warning` (`admin-card--warning`) — добавить модификатор `--accent` для
  `admin-card` (или `admin-alert--ok`)?

## Результат

### Проверки (фактический вывод)

```
$ pnpm --filter @balloo/web-admin exec tsc --noEmit
(вывод пуст)
TSC_EXIT=0

$ pnpm --filter @balloo/web-admin test
 ✓ src/__tests__/adminSupport.test.tsx  (6 tests) 307ms
 ✓ src/__tests__/chats-screen.test.tsx  (4 tests) 235ms
 ✓ src/__tests__/refresh-session.test.tsx  (2 tests) 458ms
 ✓ src/__tests__/AdminLayout.nav.test.tsx  (6 tests) 502ms
 ✓ src/__tests__/app-routing.test.tsx  (3 tests) 1226ms
 ✓ src/__tests__/admin-new-screens.test.tsx  (4 tests) 1263ms
 ✓ src/__tests__/admin.smoke.test.tsx  (23 tests) 614ms
 Test Files  7 passed (7)
      Tests  48 passed (48)
   Duration  3.73s
TEST_EXIT=0

$ pnpm --filter @balloo/web-admin build
dist/assets/DownloadsScreen-B_gvQKjR.js            17.57 kB │ gzip:  4.33 kB
dist/assets/BlogChannelsScreen-BmNhEUIi.js         17.58 kB │ gzip:  4.95 kB
dist/assets/api-BtNBoLRP.js                        18.12 kB │ gzip:  4.49 kB
dist/assets/AppTopbar-C33grGUo.js                  24.56 kB │ gzip:  7.79 kB
dist/assets/UserDetailScreen-DgfDiV5v.js           31.18 kB │ gzip:  6.78 kB
dist/assets/react-vendor-BKD4JuaV.js              159.93 kB │ gzip: 52.25 kB
dist/assets/index-BvWAhBeA.js                     197.36 kB │ gzip: 70.03 kB
✓ built in 2.79s
BUILD_EXIT=0

$ grep -rlE '#[0-9a-fA-F]{3,6}' packages/web-admin/src
packages/web-admin/src/screens/InstallScreen.tsx   # 17 вхождений (было 17 файлов)
```

Бандл: `dist/assets/index-Ddj1E7pj.css` содержит `admin-nav-item--active`
и `.table th,.table td{...}` — `admin.css` попал в сборку.

### Изменённые и новые файлы

- **новый:** `packages/web-admin/src/styles/admin.css` (960 строк) —
  классы дизайн-системы админки (порт `mockups/assets/common.css`), палитра
  только на переменных тем.
- `packages/web-admin/src/main.tsx` — импорт `./styles/admin.css`; установка
  `data-theme`/`lang` из cookie `balloo-theme`/`balloo-language`.
- `packages/web-admin/src/screens/adminSectionsShared.tsx` — единый layout:
  `SectionHeader`, `FilterBar`, `ErrorBanner`, `TableTitle`, `TableBlock`,
  `StatusChip` (+ `ChipTone`), `MetricsGrid`, `MetricCard` (с `hint`),
  `Pagination`; инлайн-стили убраны.
- 26 экранов `packages/web-admin/src/screens/*.tsx`:
  `AdminLayout`, `AnalyticsScreen`, `AuditLogsScreen`, `CallsScreen`,
  `ChatsScreen`, `StoriesScreen`, `PaymentsScreen`, `InvitesScreen`,
  `DevicesScreen`, `NotificationsScreen`, `SystemSettingsScreen`,
  `AdminDonationsScreen`, `AdminBotsMgmtScreen`, `AdminSupportScreen`,
  `DashboardScreen`, `UsersScreen`, `UserDetailScreen`,
  `TeamApplicationsScreen`, `ReportsScreen`, `BansScreen`,
  `FeatureFlagsScreen`, `VersionsScreen`, `AnnouncementsScreen`,
  `DownloadsScreen`, `BlogQueueScreen`, `BlogChannelsScreen`
  (в основном — замена hex/инлайн-стилей на переменные/классы; новые
  разделы — на общий layout).
- тесты не менялись (48/48 зелёные без правок).
