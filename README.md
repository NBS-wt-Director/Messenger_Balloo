# 🎈 Balloo Messenger

**Российский мессенджер нового поколения** — чаты, каналы, истории, блог, админ-панель и портал сотрудников в одном монорепо.

**Версия:** 0.0.5 (pre-release)
**Статус:** 🟢 Прод balloo.su работает (бандль P37-1); main впереди прода — P38 ждёт команды «Деплой»
**Лицензия:** MIT

---

## 📋 Описание

Balloo — это полнофункциональный мессенджер с поддержкой:

- 💬 **Личные и групповые чаты** с реальным временем (WebSocket)
- 📢 **Каналы** с подписчиками и админами
- 📸 **Истории** с просмотрами и реакциями
- 📊 **Опросы** (5 типов: опрос, квиз, активный/пассивный список, персоналия)
- 📝 **Корпоративный блог** с каналами и категориями
- 🛡️ **Админ-панель** с аналитикой, банами, модерацией
- 🏢 **Портал сотрудников** (HR, вакансии, база знаний, задачи)
- 💡 **Фич-реквесты** с голосованием и комментариями
- 📜 **История версий** с changelog
- ⬇️ **Страница загрузок** для всех платформ
- 🎧 **Экран техподдержки** (`/support`, чат с админами)

### Ключевые особенности

- **20 языков**: русский + 14 языков народов РФ + китайский, хинди, белорусский, английский, французский
- **4 темы**: dark (по умолчанию), light, russian (флаг РФ + драгметаллы), ural (Уральская)
- **Multi-platform**: Web, Desktop (Electron), Mobile (React Native + Expo)
- **Безопасность**: 2FA (одноразовый код входа push/email; TOTP и backup-коды — фолбэк), OAuth (Yandex, VK, Mail.ru), JWT (HS256, access 15 мин / refresh 30 дней)
- **Платежи**: донаты через ЮKassa (сейчас в режиме anonymous — ЮKassa-ключи не введены, решение №4)
- **CDN**: MinIO (self-hosted, S3)
- **Push**: Self-hosted Web Push (VAPID)
- **Мониторинг**: Prometheus + Grafana (в docker-стеке, профиль monitoring)

---

## 🛠 Стек технологий

| Слой | Технологии |
|---|---|
| **База данных** | PostgreSQL 16, Redis 7 |
| **ORM** | Prisma |
| **Бэкенд** | Express.js, TypeScript, WebSocket (ws) |
| **Фронтенд** | React 18, Vite, TypeScript, Zustand, React Router v6 |
| **Мобильное** | Expo, React Native, TypeScript |
| **Десктоп** | Electron, Vite, TypeScript |
| **Доставка** | Nginx (reverse proxy) |
| **CDN** | MinIO (self-hosted, S3) |

---

## 📁 Структура монорепо

```
balloo/
├── README.md                    ← Этот файл
├── AGENTS.md                    ← Инструкция для AI-ассистента
├── package.json                 ← Корневой package.json (pnpm workspaces)
├── pnpm-workspace.yaml          ← Конфиг pnpm workspaces
├── .env.example                 ← Пример ENV-переменных
├── .gitignore
│
├── mockups/                     ← ИСТОЧНИК ПРАВДЫ (макеты экранов)
│   ├── index.html               ← Интерактивный каталог макетов
│   ├── index_ecrans.json        ← Метаданные (JSON)
│   ├── index_ecrans.md          ← Метаданные (Markdown)
│   ├── assets/                  ← CSS/JS дизайн-системы
│   ├── shared/                  ← Общие экраны (ошибки, офлайн)
│   ├── balloo-su/               ← 41 экран (мессенджер)
│   ├── admin-balloo-su/         ← 25 экранов (админ-панель)
│   ├── command-balloo-su/       ← 26 экранов (портал сотрудников)
│   ├── features-balloo-su/      ← 5 экранов (фич-реквесты)
│   ├── history-balloo-su/       ← 3 экрана (changelog)
│   ├── download-balloo-su/      ← 2 экрана (загрузки)
│   ├── docs-balloo-su/          ← 1 экран (API docs)
│   ├── blog-balloo-su/          ← 6 экранов (корпоративный блог)
│   ├── mobile/                  ← 23 экрана (мобильные макеты)
│   ├── desktop/                 ← 23 экрана (desktop обёртки)
│   ├── specifity-balloo-su/     ← 7 экранов (спецификация)
│   ├── data_schema.json         ← Схема данных (81 таблица)
│   └── pre_filled_data.json     ← Seed-данные
│
├── packages/                    ← Код приложения
│   ├── shared/                  ← Общие типы, утилиты, Prisma, i18n
│   │   ├── src/types/           ← TypeScript типы
│   │   ├── src/utils/           ← Утилиты
│   │   ├── src/constants/       ← Константы
│   │   ├── src/i18n/            ← Переводы
│   │   └── prisma/              ← Prisma schema + seed
│   ├── server/                  ← Express API + WebSocket
│   │   └── src/                 ← Контроллеры, сервисы, маршруты
│   ├── web/                     ← React + Vite (web-клиент)
│   │   └── src/                 ← Компоненты, экраны, сторы
│   ├── web-admin/               ← Админ-панель (React + Vite, отдельный билд)
│   │   └── src/screens/         ← 24 админ-экрана (тикет 1792395490-05)
│   ├── desktop/                 ← Electron-приложение
│   │   └── src/                 ← Main process + React renderer
│   ├── mobile-android/          ← Expo + React Native (Android)
│   │   └── src/                 ← Экраны, компоненты
│   └── mobile-ios/              ← Expo-конфиг (вне MVP1, код не написан)
│
├── docs/                        ← Документация проекта
│   ├── 00-master-build-guide.md       ← Гайд по сборке
│   ├── 01-architecture-decisions.md   ← Архитектурные решения
│   ├── 02-requirements-checklist.md   ← Чеклист требований
│   ├── 03-database-schema.md          ← Prisma схема БД
│   ├── 04-api-websocket-spec.md       ← REST API + WebSocket
│   ├── 05-frontend-spec.md            ← Фронтенд спецификация
│   ├── 06-devops-infrastructure.md    ← DevOps инфраструктура
│   ├── 10-operations-manual.md        ← Operations Manual
│   ├── 11-release-process.md          ← Процесс релиза
│   ├── 12-frontend-architecture.md    ← Frontend архитектура
│   ├── 13-backend-architecture.md     ← Backend архитектура
│   ├── 14-business-processes.md       ← Бизнес-процессы
│   ├── 15-domains.md                  ← Реестр доменов
│   ├── 16-bot-api.md                  ← Bot API (эндпоинты, webhook, ошибки)
│   └── 12-security-audit.md           ← Аудит безопасности
├── CONTRIBUTING.md              ← Правила вклада в проект
├── tickets/                   ← Мультитикеты (план реализации)
│   ├── active/                ← Активные задачи
│   ├── Done/                  ← Закрытые задачи
│   ├── archive/               ← Архив
│   └── deferred/              ← Отложенные
├── .old/docs/                 ← Архив промежуточных документов
│   ├── analysis/
│   ├── drafts/
│   └── archive-index.md
│
└── docker/                    ← Docker-контейнеры
    ├── docker-compose.yml
    ├── Dockerfile.server
    ├── Dockerfile.web
    └── nginx.conf
```

---

## 🚀 Быстрый старт

### Предварительные требования

- Node.js 20+
- pnpm 8+
- PostgreSQL 16
- Redis 7
- Docker (опционально, для инфраструктуры)

### Установка

```bash
# 1. Клонировать репозиторий
git clone <repository-url>
cd balloo

# 2. Установить pnpm
npm install -g pnpm

# 3. Установить зависимости
pnpm install

# 4. Настроить окружение
cp .env.example .env
# Отредактировать .env (базовая конфигурация)

# 5. Настроить базу данных (через install-страницу или вручную)
# a) Автоматически: открыть admin.balloo.su/install и пройти мастер настройки
# b) Вручную (dev):
cd packages/shared
npx prisma migrate deploy   # применяет существующие миграции (на непустой БД:
                            # сначала `prisma migrate resolve --applied <id>` для базирования)
npx prisma db seed
cd ../../

# c) Вручную (production):
cd packages/shared
npx prisma migrate deploy
npx prisma db seed
cd ../../
```

### Запуск в режиме разработки

```bash
# Запустить ВСЕ сервисы одновременно:
pnpm dev

# Или каждый отдельно:
pnpm dev:server     # Server: http://localhost:3100
pnpm dev:web        # Web:    http://localhost:5173 (прокси /api и /ws → 3100)
pnpm dev:desktop    # Desktop: Electron app

# Если порт 3100 занят (например, поднят локальный docker-стек balloo-server):
SERVER_PORT=3200 pnpm dev:server   # сервер на 3200; vite-прокси остаётся на 3100 —
                                   # тогда API-запросы web будут идти в контейнер.
                                   # Для полной пары на 3200 правьте vite.config.ts.
```

### Сборка

```bash
# Собрать всё:
pnpm build

# Собрать отдельные пакеты:
pnpm build:server
pnpm build:web
pnpm build:desktop
```

### Тестирование

```bash
pnpm test:all
```

---

## 📦 Скрипты монорепо

| Команда | Описание |
|---|---|
| `pnpm dev` | Запуск всех dev-серверов (server + web) |
| `pnpm dev:server` | Запуск сервера Express |
| `pnpm dev:web` | Запуск Vite dev-сервера |
| `pnpm build` | Сборка всех пакетов |
| `pnpm build:server` | Сборка сервера |
| `pnpm build:web` | Сборка web-клиента |
| `pnpm test:all` | Запуск всех тестов |
| `pnpm lint` | Линтинг всего проекта |
| `pnpm docker:up` | Запуск Docker-инфраструктуры |
| `pnpm docker:down` | Остановка Docker-инфраструктуры |

---

## 🎫 Система тикетов

Задачи проекта живут в `tickets/` и описываются по `tickets/ПРОТОКОЛ.md`
(формат, жизненный цикл, доказательность). Типы тикетов:

| Тип | Именование | Назначение |
|---|---|---|
| обычный тикет | `tickets/active/<unix>-<коротко>.md` | атомарная задача с правками и проверкой |
| мультитикет | документ-карта с подзадачами | большая задача, разбиваемая на несколько сессий/тикетов |
| **дебаг** | `tickets/active/DBG___-<slug>.md` (префикс `DBG___` обязателен) | исправление дефектов вне обычных фичевых тикетов: контрастность/читаемость UI, визуальные и косметические баги, точечные правки без изменения архитектуры |

Дебаг-тикет помечается первой строкой тела — `Тип: ДЕБАГ`; жизненный цикл
общий: `active` → `Done/<ГГГГ-ММ-ДД>/`, раздел «Результат» с доказательствами
обязателен. Полный перечень — `tickets/ПРОТОКОЛ.md` §2.1.

### 📄 Рабочие документы владельца (корень репозитория)

Три файла в корне — то, что открывает человек, а не ассистент. Правила ведения
зафиксированы в `AGENTS.md` §7ter.

| Документ | Назначение | Кто заполняет |
|---|---|---|
| [`владельцу.md`](владельцу.md) | состояние прода, очередь задач владельца (приёмка, ключи, сервер, разметка аудита), состав MVP1, отложенное | Ксюша; владелец — вердикты |
| [`ручная_приёмка.md`](ручная_приёмка.md) | чек-лист браузерной приёмки: «страница → что проверить → вердикт владельца» | владелец ставит вердикт |
| [`баги_от_пользователей.md`](баги_от_пользователей.md) | входной журнал багрепортов от клиентов (каналы: 🐞, `@bugbot`, почта) | владелец вписывает, Ксюша разбирает |

**Приоритет источников:** `tickets/active/with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` →
`владельцу.md` → `tickets/active/with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`.

---

## 🌐 Продакшен-домены (мультитикета)

Продакшен использует схему поддоменов: API живёт только на `api.balloo.su`,
веб-клиент обращается к нему по абсолютному URL (`VITE_API_URL`), WebSocket —
`wss://api.balloo.su/ws/`.

| Переменная | Значение (факт `docker/prod/.env.production`) | Где задаётся |
|---|---|---|
| `VITE_API_URL` | `https://api.balloo.su` | build-arg web-образа (запекается в бандль) |
| `CORS_ORIGIN` | `https://balloo.su,https://admin.balloo.su,https://command.balloo.su,https://features.balloo.su,https://blog.balloo.su,https://history.balloo.su,https://download.balloo.su,https://docs.balloo.su` | env server-контейнера (список через запятую, 8 origin) |
| `APP_URL` | `https://balloo.su` (один URL, не список — возврат OAuth, ссылки писем, возврат платежей) | env server-контейнера |
| Cookie | host-only на `api.balloo.su` (`setAuthCookies`, `middleware/auth.ts:176`: access SameSite=Strict 15 мин, refresh SameSite=Lax 30 дней; `domain` не задаётся) | код |

⚠️ Cookie сейчас **host-only** (без `domain=.balloo.su`) — сессия не переносится
между поддоменами автоматически; перенос входа между поддоменами — задача
пакетов поддоменов (`1790480787-04…-06`).

Порядок деплоя: **сначала API, затем web** (CSP `connect-src` и CORS отдаёт API; новый web-бандль
ожидает, что API уже принимает кросс-origin-запросы).

Откат web — предыдущим тегом образа (`balloo/web:rollback-<дата>`). Откат API — только вместе с web, если менялись
cookie-параметры/`CORS_ORIGIN` (смена домена cookie ломает авторизацию у уже выданных сессий).

### 🗄️ Конфигурация и секреты

| Файл | Что содержит | В git? |
|---|---|---|
| `docker/prod/.env.production` | 62 переменные продакшена: домены, `DATABASE_URL`, `REDIS_URL`, SMTP, OAuth, `VAPID_*`, `ADMIN_TOKEN`, все `*_KEY`/`*_SECRET` | ❌ в `.gitignore` — секретный, на сервере |
| `.env.production.example` | 50 переменных-ключей, значения пустые, есть комментарий «где взять» | ✅ в git |
| `docker/dev/.env.local` | локальные значения разработки | ❌ в `.gitignore` |

**Заполняется владельцем на сервере** (1790942383-01…-03): скопировать
`.env.production.example` → `docker/prod/.env.production` и вписать значения из таблицы
`tickets/active/with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`. Секреты генерятся на сервере
(`openssl rand -hex 32`), **не** хранятся в репозитории и **не** передаются в чат.

### 💾 Резервное копирование (1790942383-06)

Инфраструктура бэкапов **не настроена** — это блокер владельца, запускать прод
без него нельзя (в базе есть пользовательские данные).

Что должно быть на сервере (см. `docs/06-devops-infrastructure.md`):

| Что | Команда / средство | Расписание | Хранение |
|---|---|---|---|
| PostgreSQL | `pg_dump -Fc balloo > /backups/balloo/db-$DATE.dump` | ежедневно, 03:00 | локально 14 дней + вне сервера |
| Загрузки (файлы, аватары) | `mc mirror minio-data /backups/minio/` | ежедневно, 03:30 | то же |
| `.env.production` | `cp` в зашифрованное хранилище | при каждом изменении | вне сервера (секретно) |
| Проверка восстановления | `pg_restore --list` + контрольный `pg_restore` на пустую БД | еженедельно | журнал в `docs/10-operations-manual.md` |

Объём данных: БД ~4 МБ, MinIO 60 МБ (2026-09-28).

Контрольный признак настроенного бэкапа: владелец может назвать дату последней
проверки восстановления. «Бэкап включён, но не проверялся» = бэкапа нет.

---

## 📚 Документация

- **Сборка и запуск**: [docs/00-master-build-guide.md](docs/00-master-build-guide.md)
- **Архитектурные решения**: [docs/01-architecture-decisions.md](docs/01-architecture-decisions.md)
- **Чеклист требований**: [docs/02-requirements-checklist.md](docs/02-requirements-checklist.md)
- **Схема БД**: [docs/03-database-schema.md](docs/03-database-schema.md)
- **REST API + WebSocket**: [docs/04-api-websocket-spec.md](docs/04-api-websocket-spec.md)
- **Фронтенд-спецификация**: [docs/05-frontend-spec.md](docs/05-frontend-spec.md)
- **DevOps и инфраструктура**: [docs/06-devops-infrastructure.md](docs/06-devops-infrastructure.md)
- **Operations Manual**: [docs/10-operations-manual.md](docs/10-operations-manual.md)
- **Процесс релиза**: [docs/11-release-process.md](docs/11-release-process.md)
- **Frontend Architecture**: [docs/12-frontend-architecture.md](docs/12-frontend-architecture.md)
- **Backend Architecture**: [docs/13-backend-architecture.md](docs/13-backend-architecture.md)
- **Бизнес-процессы**: [docs/14-business-processes.md](docs/14-business-processes.md)
- **Аудит безопасности**: [docs/12-security-audit.md](docs/12-security-audit.md)
- **CONTRIBUTING**: [CONTRIBUTING.md](CONTRIBUTING.md)
- **Владельцу (состояние прода и очередь задач)**: [владельцу.md](владельцу.md)
- **Ручная приёмка (браузер)**: [ручная_приёмка.md](ручная_приёмка.md)
- **Баги от пользователей (журнал)**: [баги_от_пользователей.md](баги_от_пользователей.md)
- **Каталог тикетов**: [tickets/catalog.md](tickets/catalog.md)
- **Manual деплоя (blue-green, бета-контур)**: [docs/deploy/manual.md](docs/deploy/manual.md)
- **Макеты**: [mockups/index.html](mockups/index.html)

### Архив

- [`.old/docs/archive-index.md`](.old/docs/archive-index.md) — указатель архива

---

## 📊 Статус проекта

| Компонент | Статус | Примечание |
|---|---|---|
| Макеты (все узлы) | ✅ Принято | MVP1: 79 экранов + 24 admin (приёмка 20.10.2026, `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` Блок 6) |
| Документация | ✅ Задокументировано | 23 файла docs/ + CONTRIBUTING.md |
| Shared-пакет | ✅ Реализовано | Типы, утилиты, Prisma, i18n |
| База данных (Prisma) | ✅ Схема готова | 1713 строк schema.prisma, 78 моделей, 15 миграций |
| Server (API + WebSocket) | ✅ Реализовано | Express, 228 маршрутов, WS `/ws/` (12 событий, вкл. call signaling) |
| Web (React + Vite) | ✅ Реализовано | 137 экранов, hash-роутер, lazy loading |
| Admin (web-admin) | ✅ Реализовано | 24 экрана, AdminGuard, отдельный vite-билд (MVP1, решение 19.10.2026) |
| Desktop (Electron) | ✅ Каркас | Обёртка над web, win/linux/mac-сборки, CI job Windows |
| Mobile (Expo) | ⚠️ Частично | Android: 35 экранов, APK-скрипты; iOS — вне MVP1 (только конфиг) |
| Docker | ✅ Реализовано | docker-compose (prod: 5 сервисов + мониторинг), прод-образы |
| CI/CD | ⚠️ Частично | GitHub Actions: ci.yml (PostgreSQL+Redis services, typecheck, тесты, desktop-windows) |
| Тесты | ✅ 366 unit + 18 e2e | shared 76, web 290 (33 файла), e2e cypress 18/18 (прогон 21.10.2026); server-тесты требуют БД+Redis (в CI с services) |
| **Деплой** | **🟢 balloo.su** | **Прод работает (бандль P37-1); main впереди — P38 (admin, CSP, call WS, employees) ждёт команды «Деплой» (В-105)** |

---

## 📄 Лицензия

MIT © 2026 Balloo

---

## 📞 Контакты

- **Email**: o8eryuhtin@yandex.ru
- **Документация**: [docs.balloo.su](https://docs.balloo.su)
- **Сообщество**: [t.me/kodacommunity](https://t.me/kodacommunity)
