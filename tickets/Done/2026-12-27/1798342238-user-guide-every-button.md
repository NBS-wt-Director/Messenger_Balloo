# Тикет 1798342238 — Полная инструкция: все кнопки основного web-клиента

**Создан:** 27.12.2026 08:30:38 +05 (unix 1798342238)
**Статус:** готов
**Источник запроса:** владелец, 27.12.2026: пересобрать PDF-инструкцию; она должна отражать и объяснять каждую кнопку.
**Связанный тикет:** `1798308849` — исходная инструкция и обучение (закрыт, базовый охват); `1798341946` — сводная приёмка текущего релиза.

## Цель

Обновить официальный PDF `инструкция для пользователей.pdf`: составить проверяемый каталог кнопок основного web-клиента Balloo, объяснить назначение и ожидаемый результат каждой кнопки, затем пересобрать PDF и синхронизировать опубликованную копию web-download.

## Границы

- Включить все кнопки основного web-клиента и авторизации, в том числе общую шапку/навигацию, чат и composer, группы/каналы, приглашения, звонки, истории, профиль, настройки, обучение и доступные диалоги/формы.
- Включать только реально существующие в текущем интерфейсе действия; для неактивных/«Скоро» кнопок явно писать, что действие пока недоступно.
- Не включать админ-панель, корпоративные узлы и инструменты разработчика: это отдельные продукты и не являются частью руководства основного мессенджера.
- Не менять поведение приложения. Если надпись или действие неоднозначны, фиксировать соответствие по фактическому компоненту и маршруту, не выдумывать назначение.

## Подзадачи

- [x] 1. Каталог действий сверен с фактическими компонентами и маршрутами (`packages/web/src/**`, `packages/ui/src/**`). Проверены: `router/index.tsx` (маршрутов `/chats` нет, есть `/chat`), `OnboardingScreen.tsx:91,119` (`navigate('/chats')` — несуществующий маршрут), `RegisterScreen.tsx:172-175` (повторный код без API), `ChannelViewScreen.tsx:208-212` («Подписаться» без обработчика), `ChatHeader.tsx:149-204` (меню чата, «Экспорт в PDF · позже», блокировка «· позже»), `ChatViewScreen.tsx:899-927,1025-1065` (звонки из шапки), `ChatList.tsx:83-161` и `EmptyChatState.tsx:176-186` (быстрые кнопки), `MessageInput.tsx:491-679` (сетка 4×4, «скоро»-заглушки, ℹ/⇄), `NotificationsBell.tsx` (до 30 уведомлений), `AppTopbar.tsx` + `LearningPrompt/LearningHelp` (обучение), `CookieBanner.tsx`, `PwaStartupGate.tsx`, `GroupSettingsScreen.tsx:77-87,1445-1544,1909-1962,2023` (вкладки, голосовые каналы, «➕ Создать канал · v2» disabled, экспорт/импорт), `ChannelSettingsScreen.tsx:47-53`, `VoiceChannelsScreen.tsx:238-305` («📌 На трибуну», «🚪 Выгнать»), `InvitesScreen.tsx` + `InviteQrModal.tsx` + `qrPoster/qrPdf` (текст + QR + PDF A4), `StoryCreateScreen.tsx:35,409-520,605-714` («💾 Черновик», лимит 5 кадров, музыка, контрастные пары), `PollScreen.tsx:160-337` («📊 Создать интерактив», «+ Добавить вариант», «Проголосовать»), `MessageEditorScreen.tsx:124-192` (B/I/U/код/ссылка/цитата/список, «История»), `ProfileScreen.tsx:229-583` («🤖 Сгенерировать AI» без обработчика), `MyDevicesScreen.tsx:100-234` («Подробнее», «Остановить», «📷 Отсканировать QR для входа»), `AccountsScreen.tsx`, `SettingsScreen.tsx:442-556,558-645,743-876` (2FA/кэш/поддержка — заготовки), `PrivacySettingsScreen.tsx:354-375,616-626` (2FA-переключатель и экспорт истории — заготовки), `NotificationSettingsScreen.tsx` (mute-список реальный), `BlockedUsersScreen.tsx`, `ContactDetailsCard.tsx:322-390` (6 действий + 3 слота «позже»), `ContactsScreen.tsx`, `SearchScreen.tsx:155-186`, `ChatInfoPanel.tsx:367-382,597-636,707`, `CallsScreen.tsx:145-303`, `FeaturesListScreen/FeatureDetailScreen.tsx:268` («Ответить» без обработчика), `InterviewScreen.tsx:343-353` («📅 Перенести» без обработчика), `DownloadScreen.tsx` + `components/*` (PWA-кнопка, контрольная сумма, «Скоро»-платформы), `BotsScreen.tsx`, `KnowledgeScreen/EditPageScreen.tsx:52-61` (сохранение локальное), `SupportScreen.tsx`, `shared/*` (403/500/503/555/offline), `Error555Screen.tsx:100` («📝 Обжаловать бан»), `AboutCompanyScreen.tsx:52` (Telegram), `LoginScreen.tsx:196-201` (ссылка на PDF).
- [x] 2. `scripts/generate-pdfs.js`: руководство-справочник по разделам с описаниями действий и ограничений; режим `--user-guide-only`; убраны искусственные пустые страницы. По итогам сверки исправлены 20 формулировок, расходящихся с кодом (кнопки звонков в шапке, «📢 Создать канал», «⇄» только на мобильном, «📦 В архив», «➕ Создать канал · v2», «📌 На трибуну»/«🚪 Выгнать», «💾 Черновик» и лимит кадров, музыка/контрастные пары, «📄 Экспорт в JSON/TXT/PDF» без обработчиков, заготовки 2FA/кэша/поддержки в настройках, «Подробнее»/«Остановить»/QR на устройствах, «🤖 Сгенерировать AI», «+ Добавить вариант»/«Проголосовать», «📅 Перенести», «✕» в поиске, «🔇 Заглушить»/«🔊 Снять мут», «политике cookies», «⬇️ Перейти к скачиванию» в авто-баннере, «Проверить» контрольную сумму, «📄 Экспорт в PDF» в меню чата). Синтаксис: `node --check scripts/generate-pdfs.js` — exit 0; `git diff --check` — чисто.
- [x] 3. PDF и опубликованная копия пересобраны штатным генератором: `node scripts/generate-pdfs.js --user-guide-only` — 29/29 скриншотов захвачено, 2.16 МБ. `pdfinfo`: 30 страниц, A4, 2 328 730 байт; извлечено 46 699 символов; `FALLBACK=False`; `HAS_NEW=True` (все новые формулировки присутствуют); `cmp -s "инструкция для пользователей.pdf" packages/web-download/public/docs/balloo-user-guide.pdf` — exit 0 (копии побайтово совпадают).
- [x] 4. Команды владельцу подготовлены в разделе «Результат». Связанные тикеты: `1798308849` (исходная инструкция, закрыт) — обновлённый PDF заменяет его версию на проде; `1798341946` (сводная приёмка) — пункт про PDF добавлен в «Результат» этого тикета.

## Критерии готовности

1. У каждой кнопки основного web-клиента есть понятное описание: где находится, что делает, что произойдёт при нажатии и какие ограничения/права применяются.
2. Каждое описание подтверждается текущим компонентом/маршрутом, а не только макетом или устаревшим текстом.
3. Генератор пересобрал официальный PDF и копию для web-download; обе копии побайтно совпадают.
4. PDF структурно валиден, текст извлекается, скриншоты не заменены fallback-плашками.
5. Команды для владельца обновляют только PDF-файлы на сервере и не затрагивают секреты или другие локальные изменения.

## Проблемы и решения

- Субагентная сверка разделов 5–16 упёрлась в лимит контекста сессии (`Context limit exceeded`). Продолжено основными средствами: разделы проверены точечными grep/чтением компонентов (см. подзадачу 1).
- В `generateUserInstructionHTML()` было две синтаксические ошибки (пропущенные запятые в строках 387/486) — исправлены до первого запуска генератора.

## Результат

PDF-руководство пересобрано и совпадает с опубликованной копией; 20 формулировок приведены в соответствие с фактическим кодом.

Доказательства:

```text
node --check scripts/generate-pdfs.js            → exit 0
node scripts/generate-pdfs.js --user-guide-only  → 29/29 скриншотов, 2.16 MB, Опубликовано в packages/web-download/public/docs/balloo-user-guide.pdf
pdfinfo "инструкция для пользователей.pdf"       → Pages: 30, Page size: A4, File size: 2328730 bytes
cmp -s "инструкция для пользователей.pdf" packages/web-download/public/docs/balloo-user-guide.pdf → exit 0 (CMP_OK)
pdftotext … → TEXT_CHARS=46699, FALLBACK=False, HAS_NEW=True
git diff --check -- scripts/generate-pdfs.js → exit 0
```

### Команды владельцу (только PDF-файлы, секреты не затрагиваются)

PDF попадает в образ `web-download` из `packages/web-download/public/docs/balloo-user-guide.pdf` (стадия `web_download` копирует `dist` стадии `web-nodes`), поэтому нужен деплой `web-nodes` + `web-download`:

```bash
# 1. На своей машине: закоммитить и запушить изменённые PDF + генератор
git add "инструкция для пользователей.pdf" packages/web-download/public/docs/balloo-user-guide.pdf scripts/generate-pdfs.js tickets/active/1798342238-user-guide-every-button.md
git commit -m "docs(guide): полный справочник кнопок веб-клиента Balloo"
git push origin main

# 2. На сервере (батч D → F):
cd /data/balloo/repo && git checkout -B main origin/main
cd /data/balloo/repo/docker/prod
export BUILD_TAG=$(git -C /data/balloo/repo rev-parse --short HEAD)
docker compose -f docker-compose.local.yml --env-file .env.production --profile build build web-nodes
docker compose -f docker-compose.local.yml --env-file .env.production build web-download
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web-download

# 3. Доказательство (батч G):
curl -sI https://download.balloo.su/docs/balloo-user-guide.pdf   # ожидаем 200 и новый Content-Length
docker inspect balloo-web-download --format '{{.Image}} {{.State.Status}} restart={{.RestartCount}}'
```

⚠️ `BUILD_TAG` обязан быть задан в **обе** команды сборки (защита `STALE_ASSETS` иначе сравнивает `unknown` с `unknown` и молча проходит).
