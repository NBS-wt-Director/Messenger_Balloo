# Docs-батч: расхождения документация ↔ решения ↔ макеты (P0, вопросы 8–15, 19)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490801)
**Статус:** `[x]` выполнен 29.12.2026 (все 9 шагов + проверка)
**Источник:** вопросник `1798467247` (Ф17, Ф18, Ф19, Ф20, Ф21, Ф22, Ф23, Ф24, Ф28),
ответы владельца: 8а, 9а, 10а, 11а, 12б, 13а, 14а, 15а, 19б.
**Почему P0:** вопрос 9 — это ровно инцидент 15.12.2026 (деплой «успешен», бандль
старый). Инструкцию исполняет владелец, ошибка в ней дорого стоит.

## Шаги

### 1. `AGENTS.md` батч F без `web-assets` (9а) — немедленно

- [x] `AGENTS.md:578`: заменить `$COMPOSE build web` на двухшаговый порядок из
  `KODA.md` §6: `--profile build build web-assets` (или `web-nodes`) →
  `build web` → `up -d --no-deps --force-recreate web`, с обязательным
  `export BUILD_TAG=$(git rev-parse --short HEAD)` **в обеих** командах
  (защита `STALE_ASSETS`, `docker/Dockerfile.web:184-185`).

### 2. `KODA.md` §8 — секреты (8а)

- [x] Заменить «❌ (секретный, на сервере)» на факт: **файл в git**
  (`git ls-files docker/prod/.env.production` найден; `.gitignore:21`), секреты
  **не трогаем до 1000 пользователей** (решение 3). Добавить предупреждение:
  на сервере запрещены `git checkout -- .` / `git clean -fd` (тик. `1798387109`).

### 3. Темы 3 → 4 (10а)

- [x] `AGENTS.md:964` и 8 макетов: `mockups/desktop/settings.md:41`,
  `mockups/mobile/{overview:57,settings:44,profile:76,archive:48,
  calls-history:57,poll-editor:83,report-message:57}.md`,
  `mockups/balloo-su/onboarding.md:30` → «4 темы: dark, light, russian, ural»
  (факт: `packages/shared/src/constants/themes.ts:5,33-35,49`).

### 4. Правило скруглений — одна норма (11а)

- [x] `AGENTS.md`: убрать противоречие `:190` / `:199` / `:966`; записать одну
  норму: «скругления запрещены; вместо них полигоны; `50%`/`999px` допустимы
  только для круглых точек, аватарок, статусов». Чистка кода — по мере касания
  (решение 21б, тик. `1798401125`).

### 5. `.poly-16` — «зарезервировано» (12б)

- [x] `AGENTS.md:197-198` и `KODA.md` §5: пометить `.poly-16` как
  «зарезервировано, 0 применений, применяется по мере касания»
  (`packages/ui/src/styles/polygons.css:56-57`).

### 6. Скругления в макетах (13а)

- [x] `mockups/assets/common.css:829,2254,2723` и др. — 5 значений (`3px`,
  `12px 12px 0 0`) привести к полигонам/`--radius: 0`.

### 7. 2FA в макетах (14а)

- [x] `mockups/mobile/two-factor.md:6,46`, `mockups/mobile/settings.md:70-76`,
  `mockups/TICKETS_MOBILE_DESKTOP_REWRITE.md:254,285-286`: код входа — основной
  способ, TOTP/QR/backup — фолбэк (факт: TOTP жив,
  `services/authService.ts:80-116,1424-1449`, `routes/auth.ts:103,106`).

### 8. Боты в макетах (15а)

- [x] `mockups/api_schema.md:2083,2221`: `/bots/{botId}/start` →
  `POST /api/v1/bots/:token/sendMessage` (`routes/botApi.ts:49`).
- [x] `mockups/balloo-su/bots.md:6,29-30`: список ботов **без токенов**, токен
  показывается только при создании (Ф13, `services/botService.ts:37-39,55-66`).

### 9. `KODA.md` — цифры заменить командами замера (19б)

- [x] `KODA.md:334` («82 модели, 22 миграции») и `KODA.md:257` (номер строки
  guard) → убрать числа, оставить команды замера:
  `grep -c "^model " packages/shared/prisma/schema.prisma`,
  `ls packages/shared/prisma/migrations | wc -l`,
  `grep -n "STALE_ASSETS" docker/Dockerfile.web`.

## Проверка

- [x] grep-подтверждение: в `AGENTS.md`/`KODA.md` не осталось строк «.env.production
  не в git», «3 темы», трёх правил про скругления, «.poly-16 используется».
- [ ] Коммит: `docs(tickets): docs-батч расхождений (вопросы 8–15, 19)`.
  — **не выполнялся сознательно**: git-мутации запрещены в этом прогоне,
  коммит делает родительский агент.

## Результат

### Проверенные факты (до правок)

| Факт из тикета | Проверка | Итог |
|---|---|---|
| `docker/prod/.env.production` в git | `git ls-files docker/prod/.env.production` | ✅ найден; `.gitignore:21` — закомментирован с пометкой «коммитится» |
| 4 темы | `packages/shared/src/constants/themes.ts` | ✅ `ThemeId = 'dark'\|'light'\|'russian'\|'ural'`, `THEME_IDS` (4), `DEFAULT_THEME='dark'` |
| `.poly-16` — 0 применений | `grep -rn "poly-16" packages/ --include=*.tsx --include=*.ts --include=*.css \| grep -v /dist/ \| grep -v polygons.css` | ✅ пусто (только определение `polygons.css:56-57` + комментарий в `chrome.css:6`) |
| guard `STALE_ASSETS` | `grep -n "STALE_ASSETS" docker/Dockerfile.web` | ✅ строка 185 (`RUN test` — 184); в тикете/`KODA.md` было «173» — устарело |
| TOTP жив | `routes/auth.ts`, `services/authService.ts` | ✅ `POST /2fa/enable` (103), `POST /2fa/verify-enable` (106), `verifyTOTP` (88-116), `generateTOTPSecret`/`totpAuthUrl`/`backupCodes` (1424-1450); комментарий «TOTP и backup-коды остаются рабочим фолбэком» (503) |
| Bot API | `routes/botApi.ts`, `routes/index.ts` | ✅ монтирование `router.use('/api/v1/bots', botApiRouter)`; `router.post('/:token/sendMessage', …)` |
| токен только при создании | `services/botService.ts` | ✅ `CreatedBotResponse extends BotResponse { token }` (37-39), `BOT_SELECT` без `token` (55-66), комментарий «утечка токенов в списках» (35-36) |

**Расхождение, найденное по ходу (не из тикета):** `DELETE /auth/2fa` в
`routes/auth.ts` **нет** — реальный эндпоинт отключения `POST /auth/2fa/disable`
(строка 109). Также нет `POST /auth/2fa/setup` и
`POST /auth/2fa/backup-codes/regenerate` — реальная пара подключения TOTP это
`POST /auth/2fa/enable` → `POST /auth/2fa/verify-enable` (103, 106).
Неверный контракт был в 7 местах — исправлен все:
`mockups/mobile/two-factor.md`, `mockups/mobile/settings.md` (2 блока),
`mockups/TICKETS_MOBILE_DESKTOP_REWRITE.md` (3 места),
`mockups/balloo-su/two-factor.md`, `mockups/desktop/two-factor.md`,
`mockups/api_schema.md` (реестр `2_01_10` + раздел).
Проверка: `grep -rnE "DELETE /auth/2fa|DELETE /api/auth/2fa|2fa/setup|backup-codes/regenerate" mockups/ --include=*.md` → пусто.

**Расхождение по цифрам (подтверждает шаг 9):** замер показал
`grep -c "^model " packages/shared/prisma/schema.prisma` → **110** (в `KODA.md`
было «82») и `ls packages/shared/prisma/migrations | wc -l` → **50** (было «22»).
Цифры действительно устарели — заменены на команды.

### Что изменено (28 файлов)

**Шаг 1 — `AGENTS.md`, батч F:**
- строка таблицы батча F: `$COMPOSE build web` → «ТРИ команды, не одна»:
  `export BUILD_TAG=…` → `--profile build build web-assets` (или `web-nodes`) →
  `build web` → `up -d --no-deps --force-recreate web`;
- добавлен блок **«Батч F — web собирается в ДВА шага»** с готовым bash-блоком
  (инцидент 15.12.2026, тик. `1796900310`: стадия `assets_web`, профиль `build`,
  образ `balloo/web-assets:local`) и объяснением `STALE_ASSETS`/`BUILD_TAG`;
- в список «Ловушки» добавлен пункт про `build web` без `web-assets` + признак
  («container recreated, restart=0, новый imageid, но хэш `assets/index-*.js` тот же»).

**Шаг 2 — `KODA.md` §8:** «❌ (секретный, на сервере)» → «✅ **да, файл в git**»
с командой проверки; добавлены абзацы «Факт (решение 3, вопрос 8а)» и «Секреты
не трогаем до 1000 пользователей»; добавлен блок-предупреждение о запрете
`git checkout -- .` / `git checkout .` / `git restore .` / `git clean -fd` /
`git reset --hard` на проде (тик. `1798387109`) с правильным способом обновления
кода. Удалена строка «Секреты … не хранятся в репозитории».

**Шаг 3 — темы 3 → 4 (18 файлов):**
`AGENTS.md` (дизайн-система + раздел «Фиксация темы оформления» — с ссылкой на
`themes.ts` и исторической справкой), `mockups/desktop/settings.md`,
`mockups/desktop/profile.md`, `mockups/balloo-su/onboarding.md`,
`mockups/mobile/{overview,settings,profile,archive,calls-history,poll-editor,
report-message,stories,chat-attachments,right-menu,contacts,group-create,chat}.md`,
`mockups/voprosy_po_vsem_problemam.md`, `mockups/specifity-balloo-su/home.md`.
В тикете было перечислено 9 макетов — grep нашёл ещё 9 `.md` с тем же дефектом,
исправлены все (иначе остаётся противоречие «документация ↔ код»).

**Шаг 4 — одна норма скруглений (`AGENTS.md`):** раздел переписан в «одну норму»
с цитатой-правил; три прежние формулировки («новые файлы — без border-radius»,
«кроме switch и аватарок», «круглые элементы — тоже без border-radius») удалены
и перечислены как удалённые; в дизайн-системе пункт про border-radius приведён
к той же норме со ссылкой на раздел.

**Шаг 5 — `.poly-16`:** в `AGENTS.md` и `KODA.md` §5 — статус «зарезервировано,
0 применений в коде, применяется по мере касания» + команда замера.

**Шаг 6 — `mockups/assets/common.css`:** `border-radius` приведён к `0` в
`.input-area__btn` (было `3px`), `.balloo-footer__copyright` (было `3px`),
`.slide-panel--bottom` (было `12px 12px 0 0`). Оставлены `50%` у `.spinner` и
`.skeleton--circle` — это круглые индикаторы, разрешённые нормой. `box-shadow`
не тронут. Итого в файле: 8× `0` + 2× `50%`, нарушений 0.

**Шаг 7 — 2FA:** `mockups/mobile/two-factor.md` (шапка «ВАЖНО», таблица API,
блок «Удалено» → «Фолбэк», таблица адаптации), `mockups/mobile/settings.md`
(блок «Безопасность» + блок «API (2FA)»), `mockups/TICKETS_MOBILE_DESKTOP_REWRITE.md`
(5 мест: API-зависимости тикета 2, «Особенности», API-зависимости тикета 3,
`two-factor.html`, сводка), `mockups/balloo-su/two-factor.md`,
`mockups/desktop/two-factor.md`, `mockups/api_schema.md` (`2_01_08…2_01_10`).
Везде: код на email — основной способ; TOTP/QR/backup — фолбэк сервера, на экран
не выводится; эндпоинты приведены к реальным маршрутам `routes/auth.ts`.

**Шаг 8 — боты:** `mockups/api_schema.md` — строка реестра `2_01_82` и раздел
`POST /bots/{botId}/start` → `POST /api/v1/bots/:token/sendMessage` с реальным
контрактом (`content`/`chatId`/`replyToId`/`type`, ответ `201`, ошибки
`401 unauthorized` / `403 forbidden` / `400 bad_request` — по
`controllers/botApiController.ts`); `mockups/balloo-su/bots.md` — описание,
структура, функционал, дизайн-требования, компоненты: список ботов без токенов,
токен — одноразовая модалка после создания.

**Шаг 9 — `KODA.md`:** «82 модели, 22 миграции» → команды замера;
`docker/Dockerfile.web:173` → `grep -n "STALE_ASSETS" docker/Dockerfile.web`;
`routes/index.ts:93` → `grep -n "api/service" packages/server/src/routes/index.ts`
(тоже устарело: реально 121).

### Выводы проверок

```
$ grep -n "не в git\|секретный, на сервере\|не хранятся в репозитории" AGENTS.md KODA.md
(пусто)

$ grep -n -i "3 тем\|три тем\|3 themes" AGENTS.md KODA.md
(пусто)

$ grep -n "border-radius" AGENTS.md KODA.md
AGENTS.md:188:### Правило: без скруглений (border-radius) — одна норма
AGENTS.md:192:> Скругления (`border-radius`) запрещены: глобальный токен `--radius: 0`.
AGENTS.md:196:> Новые файлы — без `border-radius`.
AGENTS.md:200:три формулировки («новые файлы — без border-radius», «кроме switch и аватарок»,
AGENTS.md:201:«круглые элементы — тоже без border-radius»). Оставлена одна — приведённая выше;
AGENTS.md:1005:- **Без border-radius** — везде прямые углы; `50%`/`999px` только для круглых точек…
KODA.md:183:- **Скругления (border-radius) не используются:** глобальный токен `--radius: 0`;
KODA.md:187:  Новые файлы — без border-radius.
→ одна норма + отсылки; противоречий нет

$ grep -n "poly-16" AGENTS.md KODA.md
AGENTS.md:210:**Статус `.poly-16`: зарезервировано, 0 применений в коде.**
KODA.md:188:  **`.poly-16` — зарезервировано, 0 применений в коде**, …
→ «используется» нигде не утверждается

$ grep -rn -i "3 тем\|три тем\|3 themes" mockups/ --include=*.md
(пусто)
```

`tsc`/тесты не запускались: код `packages/` не менялся, правки только в
`AGENTS.md`, `KODA.md`, `mockups/**` (`.md` + один `.css`).

### Не сделано / вне объёма

- **Коммит не выполнялся** — git-мутации запрещаны в этом прогоне.
- **HTML-макеты с «3 темы» не правились** (12 мест, публичная копирайтинг-
  копия на выносах сайтов): `balloo-su/onboarding.html:76`,
  `admin-balloo-su/texts.html:84,108`, `command-balloo-su/knowledge-base.html:133`,
  `mobile/right-menu.html:280,290`, `blog-balloo-su/post.html:76`,
  `blog-balloo-su/feed.html:40,63`, `history-balloo-su/version-detail.html:55`,
  `history-balloo-su/version-list.html:80`, `features-balloo-su/list.html:73`.
  Причина: там не только число, но и название темы (««Наша»» вместо
  «Российская») и перечисление из трёх имён — механическая замена цифры дала бы
  «4 темы: тёмная, светлая, „Наша"». Нужна формулировка владельца. Отдельный
  тикет.