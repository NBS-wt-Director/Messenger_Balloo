# Тикет 1796688000 — Предзаполнение данных узлов (Features / History / Download) + подготовка к деплою

**Создан:** 08.12.2026
**Источник:** пользователь — «валидное текущему состоянию и планам предзаполнение данных узлов + подготовка к деплою»

---

## 0. Контекст

MVP0.5 закрыт (коммит `7925993`), но данные узлов не обновлены под текущее состояние:

- **Features** — `fr-sd-calls` помечен `done` (звонки WebRTC = 0), нет новых фич MVP0.5 (пересылка, поиск, настройки группы, контакт-вложение), словарь категорий `FeatureCategory` рассинхронизирован с API.
- **History** — последняя `isLatest: true` на `v1.1.0` (08.10), нет `MVP0`/`MVP0.5` по правилу U6, planned `v2.0.0` не отражает текущие отложенные списки.
- **Download** — нет `seedDownloadFiles()` (сканирование DOWNLOADS_DIR для публикации реальных сборок); `web-download` читает `data.android` вместо `data.mobile.android` (англ. shape mismatch, тик. 1795683301 D4); `DownloadScreen.tsx` показывает `Версия 1.0.0-beta · 30 июля 2026`.

**У6 (AGENTS.md:1041):** «Сейчас существует две версии: `MVP0` (первый деплой на сервер) и `MVP0.5` (текущая). Новая версия добавляется только по фразе владельца «MVP1 — закончен». Самостоятельно генерировать версии/релизы запрещено.»

**Формулировка MVP0.5 (Q20, `1796458062:315`):**
> «MVP0.5 — переписка realtime, вложения (файлы/фото/голос/видео, опросы, квизы, списки, персонали, карточка контакта), пересылка сообщений, группы и каналы со ссылками-приглашениями и настройками, аккаунт (вход, 2FA, устройства, сессии, OAuth Яндекс/Mail.ru), уведомления и mute, профиль с никнеймом, контакты и группы контактов, глобальный поиск (чаты, люди, каналы, файлы, медиа, ссылки), админ-панель (базовая), legal-страницы. Установка — как PWA; нативные сборки — «позже». Звонки, пересылка в боты, фотоальбом, i18n «под ключ» — следующие версии.»

---

## 0.5. Принцип предзаполнения: замещение, а не накопление (требование владельца, 08.12.2026)

> «новые данные в узлах только вместо старых и не актуальных»

Seed **не дополняет** таблицы, а приводит их к текущему состоянию:

| Таблица | Seed-owned id | Что делает seed | Что НЕ трогает |
|---|---|---|---|
| `feature_requests` | `fr-sd-*` | upsert актуального списка + `deleteMany` записей `fr-sd-*`, которых в новом списке нет | фичи, созданные пользователями через `features.balloo.su` (id — cuid) |
| `feature_categories` | `fc-<slug>` | upsert 9 категорий API + `deleteMany` по `slug NOT IN` (снимает `fc-messaging`, `fc-ui`) | — |
| `service_versions` | `sv-<version>` | upsert списка версий + `deleteMany` seed-записей вне списка (снимает `v1.0.0-beta`) | версии, созданные админом через `POST /api/admin/versions` (id — cuid) |
| `download_files` | `df-<sha1>` | upsert по реальным файлам `DOWNLOADS_DIR` + `deleteMany` записей `df-*`, чей файл удалён | загрузки, залитые админом через `/api/downloads/upload-*` (id — cuid) |

**Правило префикса.** Seed удаляет только строки со своим префиксом id. cuid-записи
пользователей и админа остаются всегда — предзаполнение не может стереть реальные
данные. Проверка: перед `deleteMany` в запросе обязательно `id: { startsWith: '<prefix>' }`.

**Побочный эффект (осознанный).** `FeatureVote`/`FeatureComment` висят на
`feature_requests` с `onDelete: Cascade`, поэтому удаление устаревшей seed-фичи
удаляет и её голоса/комментарии. Это верно по смыслу: голоса за несуществующую
фичу на витрине быть не должно.

**Следствие для статусов.** Старые неактуальные статусы исправляются, а не
дописываются рядом: `fr-sd-calls` был `done` при нулевом WebRTC → становится
`planned` (волна 1), а не получает дубль «Звонки (обновить)».

---

## 1. План изменений

### 1.1. 💡 Features — `seedFeatureRequests()` + `seedFeatureCategories()`

**seedFeatureCategories():**

- Привести словарь к 9 категориям API `getCategories()`: `messenger, calls, groups, uiux, bots, files, privacy, integrations, other`.
- Заполнить `categoryId` для всех 20+ FeatureRequest записей.

**seedFeatureRequests():**

- `fr-sd-calls`: `done` → `planned` (wave 1). Доказательство: WebRTC = 0 вхождений, «следующие версии» (`1796458062:346`).
- `fr-sd-attach`: оставить `done` (принято на проде 30.11, тик. 1795894524).
- `fr-sd-multiattach`: оставить `in_progress` (реализовано, приёмки нет), обновить описание.
- `fr-sd-notify`: оставить `in_progress`, обновить описание (push в фоне S14, NotificationPrefs, mute).
- Добавить 6 новых `in_progress` (MVP0.5, реализовано, приёмки отложены):
  - `fr-sd-forward` (пересылка B1–B6, wave null, messenger)
  - `fr-sd-search` (глобальный поиск H1–H6, wave null, other)
  - `fr-sd-contact-attach` (карточка контакта E1–E6, wave null, messenger)
  - `fr-sd-contact-groups` (группы контактов F1–F4, wave null, groups)
  - `fr-sd-group-settings` (настройки группы/канала G1–G6, wave null, groups)
  - `fr-sd-invites` (ссылки-приглашения, wave null, groups)
- Добавить 5 новых `planned` (из deferred/закрытых тикетов):
  - `fr-sd-bots` (боты в чате, wave 3/MVP3, bots)
  - `fr-sd-photoalbum` (фотоальбом, wave 4/MVP4, files)
  - `fr-sd-search-privacy` (платный флаг приватности поиска, wave 3/MVP3, privacy)
  - `fr-sd-dnd` (DND/quiet + настройки звонков в уведомлениях, wave 1/MVP1, uiux)
  - `fr-sd-native` (нативные сборки desktop/mobile, wave 3/MVP3, uiux)

### 1.2. 📜 History — `seedServiceVersions()`

- Добавить `MVP0` (12.09.2026, `isLatest: false`, первый прод-деплой, commits `0342381`).
- Добавить `MVP0.5` (08.12.2026, `isLatest: true`, Q20 формулировка как summary, commits `7925993, bc76079`).
- Снять `isLatest: true` с `v1.1.0`.
- Обновить planned `v2.0.0`: добавить в `sections.new` фотоальбом (MVP4), нативные сборки, платный флаг приватности поиска.

### 1.3. ⬇️ Download — `seedDownloadFiles()` + UI данные

- Новая функция `seedDownloadFiles()`: сканирует DOWNLOADS_DIR, вычисляет sha256/size, upsert DownloadFile с детерминированными id `df-*`. Удаляет seed-owned записи (`id startsWith 'df-'`) файлов которых больше нет. Если каталог пуст — логирует «артефактов нет — узел покажет состояние «позже»».
- `web-download/DownloadPage.tsx`: исправить shape `data.android` → `data.mobile?.android` / `data.mobile?.ios` (иначе seeded артефакты не подсвечивают плитки).
- `DownloadScreen.tsx`: убрать поддельные DEFAULT_* URLs (нет реальных сборок), заменить `Версия 1.0.0-beta · 30 июля 2026` → `MVP0.5 · декабрь 2026`.

### 1.4. Подготовка к деплою

- Батч C: фиксация состояния «было» (image_id, HEAD, БД).
- Батч D: `git checkout -B main origin/main`.
- Батч E: откатные теги + бэкап БД.
- Батч F: сборка (server, web, web-history, web-download, web-features, ui) + `up -d --no-deps --force-recreate`.
- Батч G: доказательства (вывод сервера, HEAD, маркеры в бандле, health, WS, миграции).
- Батч H: приёмка владельцем (OAuth Mail.ru, чаты P0, Features/History/Download данные).
- Миграция: `20261205000000_mvp0_5_closeout` (аддитивная, применится автоматически).
- Seed: **запускается сам** при старте `balloo-server` — в `docker/prod/docker-compose.local.yml:164`
  стоит `RUN_SEED: ${RUN_SEED:-1}` (в entrypoint дефолт 0, но compose его переопределяет).
  Значит предзаполнение применится деплоем без отдельной команды, и вместе с ним
  сработает замещение (§0.5) — отсюда обязательный бэкап БД в батче E.

Подробные батчи C→H с командами и стоп-условиями — `tickets/active/1796710572-deploy-mvp0.5-prefill.md`.

---

## 2. Проверки (до деплоя)

- [x] `tsc --noEmit` shared / server / web / web-history / web-download / web-features / ui → exit 0
- [x] `pnpm test:shared` (vitest) → 5 файлов / 97 тестов / 0 failed
- [x] `pnpm test:web` (vitest) → 75 файлов / 592 теста / 0 failed
- [x] `pnpm test:server` (jest, --runInBand) → 66 suites / 923 теста / 0 failed
- [x] `pnpm build:shared`, `pnpm build:server` → tsc OK
- [x] `pnpm build:web` → vite build OK (7.65s)
- [x] build `web-features`, `web-history`, `web-download` → vite build OK
- [x] `node prisma/seed.js` на локальной БД — идемпотентность (2 прогона, дублей нет)
- [x] `seedDownloadFiles` на реальном файле: парсинг version/arch, публикация и снятие `df-*`
- [x] Замещение: `fr-sd-*` / `sv-*` / `df-*` / `fc-*` вне актуального списка удаляются,
      cuid-записи пользователей не трогаются (в локальной БД 1291 пользовательская
      фича сохранились нетронутыми)

---

## 3. Что НЕ входит

- Браузерная приёмка (A7, S13) — владелец.
- Переключение хостового nginx на контейнеры history/download (H5, D4) — владелец.
- i18n новых текстов (F7, H6, D5) — тикет `1795679146`.

---

## 4. Порядок работ

1 → 2 → 3 → проверки → деплой-тикет → владелец батчами C→H.

---

## 5. Результат (08.12.2026)

| Узел | Что в данных сейчас | Источник истины |
|---|---|---|
| 💡 Features | 32 фичи: `done=10`, `in_progress=12`, `planned=10` (волны 1/2/3/4); 9 категорий API, `categoryId` у всех 32; `fr-sd-calls` исправлен `done` → `planned` (wave 1) | формулировка MVP0.5 (Q20), блоки A–I тик. 1796646000, `tickets/deferred/` |
| 📜 History | 8 версий: добавлены `MVP0` (10.09.2026, первый деплой) и `MVP0.5` (08.12.2026, `isLatest`); `v1.1.0` больше не latest; `v1.0.0-beta` снята | git log, деплой-тикеты, правило U6 |
| ⬇️ Download | `seedDownloadFiles()`: публикует только реально лежащие в `DOWNLOADS_DIR` артефакты (sha256/size по факту), снимает те, чей файл удалён. Артефактов нет → узел честно показывает «пока не собрано» + PWA | `upload-mobile-file` naming, правило U7 |

Попутно исправлено:

- `web-download/DownloadPage.tsx` читал `data.android` / `data.ios`, которых в ответе
  `GET /api/downloads` нет ( controller группирует в `mobile` ) → плитки Android/iOS
  никогда не видели опубликованные сборки. Теперь читает `mobile.android` / `mobile.ios`.
- `DownloadScreen.tsx` содержал список вымышленных ссылок (`BallooSetup.exe`,
  `balloo.deb`, APK `v1.0.0` …) как fallback при пустой БД. Удалён: пакеты берутся
  только из API; подвал/заголовок больше не врут про `Версия 1.0.0-beta · 30 июля 2026`.
- Словарь `FeatureCategory` (`messaging`, `ui`) не совпадал с API-справочником
  `getCategories()` и табами узла (`uiux`, `messenger`, `files`, `integrations`) →
  фильтр по категории не находил ни одной фичи. Приведён к 9 категориям API.

Осталось на стороне владельца: батчи C→H из тик. 1796710572 (в т. ч. A7 Mail.ru и
S13 чаты P0 — они же были единственными открытыми пунктами MVP0.5).

---

## ЗАКРЫТ 08.12.2026

Деплой `8b6b33d` выполнен (тик. `1796710572`). Seed на проде отработал по принципу
замещения — вывод батча G:

```
✅ ServiceVersion: 8 версий (7 релиза с реальными датами из git log, 1 планируемая)
🧹 FeatureCategory: удалено устаревших категорий: 2
✅ FeatureCategory: 9 категорий
✅ FeatureRequest: 32 фич (done=10, in_progress=12, planned=10), categoryId проставлен у 32
✅ DownloadFile: артефактов в /app/downloads нет — узел ⬇️Download показывает «пока не собрано»
```

API узлов проверены на проде: `/api/history/versions` → `MVP0.5` (`isLatest:true`),
`/api/features` → непустой с `categoryId`, `/api/downloads` → пустые списки (норма).
Браузерная приёмка узлов Features/History/Download (H1–H3) — в рамках завершения MVP0.5.

## Перенос в Done

Тикет фактически закрыт (раздел «ЗАКРЫТ 08.12.2026»); перенесён в
`tickets/Done/from_MVP0.5/2026-12-08/` по решению владельца 09.12.2026 —
в `active/` висел ошибочно.
