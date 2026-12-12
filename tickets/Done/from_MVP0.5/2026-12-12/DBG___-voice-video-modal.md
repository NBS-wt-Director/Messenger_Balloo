Тип: ДЕБАГ

# Тикет 1797059089 — окно записи голосового/видео: починка + видео-сообщения

**Тип:** ДЕБАГ (`DBG___-voice-video-modal.md`; тип зарегистрирован 11.12.2026 —
`tickets/ПРОТОКОЛ.md` §2.1: визуальные/косметические дефекты и точечные
исправления без изменения архитектуры. Переведён из обычного тикета
`1797059089-voice-video-modal.md` по указанию владельца 12.12.2026.)
**Создан:** 12.12.2026 (unix 1797059089)
**Статус:** ✅ ЗАКРЫТ — задеплоен на прод и подтверждён выводом сервера + скриншотом владельца
**Цель деплоя:** `HEAD=0ceca93` (push `a04c8c2..0ceca93`, 12.12.2026, команда «Деплой»)
**Источник запроса:** чат владельца 12.12.2026 (скриншот слетевшего окна записи + требования к видео-сообщениям)

## Цель

1. **Дебаг:** окно записи голосового сообщения «выбивается из концепции окон»
   и «буквально нихрена не работает» (скриншот владельца).
2. **Фича:** видеосообщения с камеры (front/back/both, переключение на лету).
3. Требования владельца (константы, не пересматривать):
   - длина аудио/видео — **не более 15 секунд**;
   - качество видео — **360p**;
   - срок жизни — **месяц** (MVP2: бессрочные за 2 балла — отложено),
     просроченные **стираем**;
   - хранение — **на сервере** (MinIO, как остальные вложения);
   - **2 отдельные вкладки** в окне (Аудио / Видео);
   - дизайн — стандарт Balloo: **восьмиугольники, круглого в окне ничего нет**;
   - **читаемость символов в теме Урал**.

## Найденные факты (замеры)

| Факт | Проверка |
| --- | --- |
| **Корень дефекта:** классы `.modal`, `.modal-overlay`, `.modal__header`, `.modal__title`, `.modal__close`, `.modal__body`, `.modal__footer`, `.modal--status-*` используются в ~12 компонентах web (VoiceMessageModal, TextNoteModal, ScheduledMessagesModal, AttachmentFormModal, AttachmentDetailsModal, ContactsScreen, …), но **не определены ни в одном CSS web-пакета** | `grep -rn "modal" packages/web/src/styles/*.css` → 0 совпадений (кроме `theme-picker__modal` в themes.css); `grep modal packages/web/dist/assets/styles/*.css` → 0 |
| Единственный источник этих классов — `mockups/assets/common.css:1064-1143` (источник правды по макетам), в web не перенесён | `read_file` common.css |
| Следствие: окно рендерится без позиционирования/фона/оверлея — контент прямо на малахите темы ural, тёмный текст нечитаем (скриншот владельца) | скриншот + `grep` |
| В ural `--bg-glass: rgba(250,250,248,0.92)` (мрамор), `--text-primary: #06231a` — после определения `.modal` с `var(--bg-glass)` читаемость восстанавливается штатно | `packages/web/src/styles/themes.css:261-284` |
| Кнопка записи сейчас — круг (`borderRadius: '50%'`), противоречит концепции | `VoiceMessageModal.tsx:340,439` |
| Кнопка 🎥 в MessageInput сейчас открывает панель вложений, модалки видео нет | `ChatViewScreen.tsx:856-858` |
| Вложения: `MessageAttachment` (type/url/size/duration/createdAt BigInt-секунды у Message), загрузка `POST /api/upload/file` (multer memory → MinIO), cron уже есть (`services/cron.ts`, 15 мин) | `schema.prisma:483`, `routes/upload.ts`, `cron.ts` |
| Голосовое сейчас шлётся как `type: 'voice'` + attachment `type: 'audio'`; лимит в модалке 600 с | `VoiceMessageModal.tsx:18,290-299` |

## Подзадачи

- [x] 1. CSS: перенести `.modal*` из `mockups/assets/common.css` в
      `packages/web/src/styles/design-system.css` (видимые по умолчанию —
      react-модалки монтируются условно, без `--visible`); плюс override для
      темы ural (мраморный фон + тёмно-зелёный текст) в `themes.css`
- [x] 2. Переписать `VoiceMessageModal.tsx`: вкладки Аудио/Видео, лимит 15 с,
      октагон-кнопки (без `borderRadius: 50%`), состояния idle/recording/preview/sending
- [x] 3. Видео: пайплайн через canvas 640×360 (360p) — `canvas.captureStream`
      + аудиодорожка; режимы камеры front/back/both (both = сплит-скрин 2×320×360);
      переключение камеры на лету без остановки записи (меняется только то,
      что рисуется в canvas)
- [x] 4. `ChatViewScreen`: `onVideoClick` → открывать модалку на вкладке Видео
- [x] 5. Сервер: retention аудио/видео-сообщений 30 дней — cron-очистка
      (удаляем MinIO-объекты + строки MessageAttachment; сообщение без
      вложений и контента удаляем тоже), MVP2-отметка «бессрочные за 2 балла»
- [x] 6. Проверки: `tsc --noEmit` (web+server), тесты, `vite build`,
      grep «кругов» в новой модалке = 0

## Критерии готовности

- `.modal*` определены в CSS web; окно записи — панель с мраморным/стеклянным
  фоном, читаемая во всех 4 темах (особенно ural).
- Вкладки Аудио/Видео; лимит 15 с в обоих; круглых элементов в окне нет.
- Видео пишется с камеры, 360p, переключение front/back/both на лету.
- Просроченные (>30 дней) аудио/видео-вложения удаляются cron'ом.
- Типы зелёные, тесты зелёные, сборка зелёная.

## Результат

**Статус: готов (локально, ждёт деплоя).** 12.12.2026.

### Что сделано

1. **Корень дефекта устранён:** `.modal-overlay`, `.modal`, `.modal__header`,
   `.modal__title`, `.modal__close`, `.modal__body`, `.modal__footer`,
   `.modal--status-*` перенесены из `mockups/assets/common.css:1064-1143`
   в `packages/web/src/styles/design-system.css` (отличие от макета: в web
   модалки монтируются условно — `display: flex` сразу, без `--visible`).
   Это чинит не только окно записи, но и все ~12 других модалок web
   (TextNote, Scheduled, AttachmentForm/Details, ContactPicker и др.),
   которые использовали те же классы.
2. **Тема ural:** `[data-theme='ural'] .modal { color: var(--text-on-marble) }`
   в `themes.css` — мраморная панель + тёмно-зелёный текст (медь с body
   на мраморе нечиталась).
3. **`VoiceMessageModal.tsx` пересобран:** вкладки Аудио/Видео
   (`initialTab`), лимит 15 с с авто-стопом, все кнопки восьмиугольные
   (`clipPath: OCTAGON`), круглых элементов 0 (grep `borderRadius: '50%'` = 0).
4. **Видео:** canvas 640×360 (360p) + `captureStream(30)` + микрофон;
   режимы front/back/both (both = сплит-скрин 2×320×360); переключение
   камеры на лету не прерывает запись (рекордерписан на canvas-поток,
   меняется только источник отрисовки); превью `<video controls>`;
   отправка: `POST /api/upload/file` → `sendMessage type=video`,
   attachment `type=video` (тип уже есть в `MESSAGE_TYPES` сервера).
5. **`ChatViewScreen`:** 🎥 больше не открывает панель вложений — открывает
   модалку на вкладке «Видео»; 🎤 — на «Аудио».
6. **Retention 30 дней:** `services/voiceVideoRetention.ts`
   (`expireOldVoiceVideo`: MinIO-файлы best-effort + строки MessageAttachment
   + пустые сообщения voice/video старше TTL), подключён в `cron.ts`
   (тик 15 мин). MVP2 «бессрочные за 2 балла» — отмечено в шапке сервиса
   как будущее расширение (флаг бессрочности), не реализовано.

### Проверки

```text
$ pnpm --filter @balloo/web exec tsc --noEmit     → exit 0
$ pnpm --filter @balloo/server exec tsc --noEmit  → exit 0
$ jest voice-video-retention.test.ts              → 6 passed, 6 total
$ pnpm --filter @balloo/web test                   → 79 файлов, 629 passed
$ pnpm --filter @balloo/server test                → 70 suites, 962 passed
$ pnpm --filter @balloo/web build                  → ✓ built, exit 0
$ grep -o "modal-overlay|modal__header|modal__body" dist/assets/styles/*.css
  → все три есть в собранном CSS (ранее — 0)
$ grep "borderRadius: '50%'" VoiceMessageModal.tsx → 0 совпадений
```

### Перепроверка 12.12.2026 (после перевода в тип ДЕБАГ)

Все проверки прогнаны заново в новой сессии — не по памяти:

```text
$ pnpm --filter @balloo/web exec tsc --noEmit     → WEB_TSC=0
$ pnpm --filter @balloo/server exec tsc --noEmit  → SERVER_TSC=0
$ pnpm --filter @balloo/server exec jest voice-video-retention
                                                  → 1 suite, 6 passed / 6
$ pnpm --filter @balloo/web test                  → 79 файлов, 629 passed
$ pnpm --filter @balloo/server test               → 70 suites, 962 passed
$ pnpm --filter @balloo/web build                 → ✓ built in 9.23s, WEB_BUILD=0
```

Гrep-критерии (перепроверены):

```text
$ grep -o "modal-overlay|modal__header|modal__body|modal__footer|modal__title|modal__close"
  packages/web/dist/assets/styles/*.css
  → modal-overlay=1, modal__header=1, modal__title=2, modal__body=1,
    modal__footer=1, modal__close=3   (до фикса было 0)
$ grep -c "borderRadius: '50%'" packages/web/src/components/chat/VoiceMessageModal.tsx → 0
$ grep -c "border-radius: 50%"   packages/web/src/styles/design-system.css             → 0
```

Подтверждение состава правок по коду:

| Требование | Где подтверждено |
|---|---|
| лимит 15 с (аудио и видео) | `VoiceMessageModal.tsx:35` `MAX_DURATION = 15`, авто-стоп `:198-200` |
| 360p | `VoiceMessageModal.tsx:37-38` `CANVAS_W=640`, `CANVAS_H=360` |
| вкладки Аудио/Видео | `VoiceMessageModal.tsx:23,30,90` (`Tab`, `initialTab`), кнопки `:552-561` |
| восьмиугольники, кругов нет | `OCTAGON` `:46`, `grep borderRadius '50%'` = 0 |
| тема ural читаема | `themes.css:375-380` `[data-theme='ural'] .modal { color: var(--text-on-marble) }` |
| 🎥 открывает модалку на «Видео» | `ChatViewScreen.tsx:862` `onVideoClick={() => { setRecordTab('video'); … }}` |
| retention 30 дней | `voiceVideoRetention.ts:23` `VOICE_VIDEO_TTL_SECONDS = 30*24*60*60`; вызов в `cron.ts:4,58` |

### Что не проверено (честно)

- Живой браузер с камерой/микрофоном (getUserMedia, canvas.captureStream,
  переключение front/back/both на лету) — требует ручной приёмки на прод/девопсе;
  автотестами не покрыто (jsdom не имеет MediaStream).
- Реальнаяcron-очистка на проде — логика покрыта тестами на БД, но запуск
  cron виден только в логах сервера.

## Деплой 12.12.2026 (батчи A→G, команда «Деплой» владельца)

**Цель:** `HEAD=0ceca93` (push `a04c8c2..0ceca93`).

### Этапы A–E (локально и на сервере)

| Этап | Команда/проверка | Результат |
|---|---|---|
| A | `pnpm test` / `pnpm build` | `MONO_TEST=0` (web 629/79, server 962/70), `MONO_BUILD=0` |
| B | `git push origin main` | `a04c8c2..0ceca93`, `rev-list --count origin/main..HEAD` = 0 |
| C | read-only факты | `HEAD=3975218`, `MOD=1`, 6 контейнеров Up, диск 52G свободно, бандль `index-DHBWox8j.js` |
| C2 | разбор `MOD=1` | `docker/prod/.env.production` — прод-секреты, правлены руками на сервере; в диапазоне `3975218..0ceca93` файл **не менялся** → деплой его не перезаписывает |
| E1 | откатные теги | `rollback-20261212-150727`: server `15b1d550eb1d`, web `a117f0b27986` (ID совпадают с `local`) |
| E2 | дамп БД | `balloo-pre-0ceca93-20261212-150741.sql`, **419 086 B**, `dump complete`=1, `LATEST.sql` переустановлен |

### Ошибка батча F и её причина (важно для будущих деплоев)

Первый прогон `build server web` упал:

```
STALE_ASSETS: dist собран из '6c9f97b', а образ из 'unknown'.
Пересоберите: docker compose --profile build build web-assets web-nodes
```

Причина — **не дефект кода**, а схема сборки из тикетов `1796900310`/`1796919208`:
бандли собираются один раз в `web-assets`/`web-nodes` (`profiles: ["build"]`),
а финальные стадии `web`/`features`/… — лёгкий `nginx` + сверка `BUILD_TAG`
(`Dockerfile.web:171-177`). Без `export BUILD_TAG=$(git rev-parse --short HEAD)`
финальная стадия получает `unknown` и падает на рассинхроне.

**Правильный порядок — в `deploy/README.md:24-34`:**

1. `export BUILD_TAG=$(cd /data/balloo/repo && git rev-parse --short HEAD)`
2. `$DC --profile build build web-assets web-nodes`
3. `$DC build server web`

Побочный вывод: `up -d --force-recreate`, выполненный после упавшей сборки,
пересоздаёт контейнеры **на старых образах** — «Уп и Healthy» не является
доказательством деплоя. Проверять `docker inspect .Image` против `docker images`.

### Доказательства (батч G/G2, вывод сервера)

```text
$ docker inspect -f '{{.Name}} img={{.Image}} restarts={{.RestartCount}}' balloo-server balloo-web
/balloo-server img=sha256:2d5fd95c715b… restarts=0
/balloo-web    img=sha256:9e9b1ba3449c… restarts=0
$ docker run --rm --entrypoint cat balloo/web-assets:local /app/BUILD_TAG   → 0ceca93
$ docker run --rm --entrypoint cat balloo/web-nodes:local  /app/BUILD_TAG   → 0ceca93
$ docker exec balloo-server ls -l /app/packages/server/dist/services/voiceVideoRetention.js
  -rw-r--r-- 1 root root 5265 Dec 12 10:18
$ docker exec balloo-server grep -c expireOldVoiceVideo …/dist/services/cron.js → 1
$ docker exec balloo-web grep -c modal-overlay /usr/share/nginx/html/assets/styles/*.css → 1
$ docker exec balloo-web grep -o "modal__header|modal__body|modal__footer" … → по 1
$ curl -s http://127.0.0.1:8090/  → index-D8IOJFzC.js
$ curl -s https://balloo.su/      → index-D8IOJFzC.js   (одинаков с 8090)
$ curl api.balloo.su/api/chats → 401 ;  balloo.su → 200
$ docker logs --tail 12 balloo-server → Server running, [Redis] Connected, WS-соединения, без ошибок
```

Хэш бандля на проде `index-D8IOJFzC.js` **отличается** от прежнего
`index-DHBWox8j.js` — новый код развёрнут. Локальный `vite build` даёт
`index-CZzySseG.js`: расхождение хэша ожидаемо, `VITE_YM_METRIKA_ID` и
`VITE_VAPID_PUBLIC_KEY` запекаются из `.env.production` и на прод-машине другие.
**Сверять нужно сменю бандля, а не совпадению хэша с локальной машиной.**

### Браузерная приёмка владельца (12.12.2026)

Скриншот владельца: окно записи рендерится как панель с фоном, заголовок
«🎤 Запись голосового», вкладки «Аудио»/«Видео», восьмиугольная кнопка записи,
подпись «Максимум: 15 секунд · OGG формат · доступно 30 дней», текст читаем.
**Дефект «выбивается из концепции окон» устранён.**

⚠️ **Поправка 12.12.2026 (важно, первая версия этого раздела была неверной).**
Запись не стартовала, и я сначала записала причину как «системная политика
браузера/ОС». Это **опровергнуто**: `chrome://policy` владельца пуст, на других
сайтах запись работает. Настоящая причина — **наш собственный HTTP-заголовок**
`Permissions-Policy: camera=(), microphone=()`, который полностью запрещал API
и отбивал `getUserMedia` до показа диалога разрешения. Найден и исправлен
тикетом `DBG___-permissions-policy-blocks-media` (коммит `c89e78e`, задеплоен
12.12.2026: с домена отдаётся `camera=(self), microphone=(self)`).

Урок: «CSS починен» ≠ «функция работает». Проверка модалки свелась к рендеру и
тестам; вызов `getUserMedia` вживую не проверялся, и заголовок, глушивший его,
остался незамеченным. Тикет закрыт по визуальной части; работоспособность
записи подтверждается приёмкой тикета `1797072657`.

### Остаток (не закрыто этим тикетом)

- Фактическая запись аудио/видео с камеры и переключение front/back/both на
  лету — **передано в приёмку `DBG___-permissions-policy-blocks-media`**:
  после фикса заголовка браузер обязан показать диалог разрешения.
- Реальная cron-очистка (>30 дней) — логика покрыта тестами, прод-прогон
  возможен только при наличии просроченных записей.