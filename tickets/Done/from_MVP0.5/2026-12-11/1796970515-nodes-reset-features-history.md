# Тикет 1796970515 — Обнуление данных узлов 💡Features и 📜History + обновление строго по документации (дата старта MVP1 = 12.12.2026)

**Создан:** 11.12.2026 (unix 1796970515)
**Источник:** владелец (чат 11.12.2026): «узлы 💡Features и 📜History немного врут.
создай тикет чтобы обнулить информацию и обновить её строго по документации.
официальную дату старта назначь 12.12.2026».
**Статус:** готов (11.12.2026) — код и проверки выполнены, деплой отложен до батча п.4 сессии.

---

## 0. Цель и границы

1. **Обнулить** seed-данные двух узлов — 💡Features (`feature_requests`,
   `feature_categories`) и 📜History (`service_versions`) — и заполнить их заново
   **строго по документации** (формулировки MVP, `docs/`, `tickets/Done/from_MVP0.5/`),
   без домыслов.
2. **Официальная дата старта = 12.12.2026** — назначить её в данных узлов
   (дата старта нового этапа, см. §2.2).
3. **Состав MVP1 дополнен решением владельца 11.12.2026:**
   - **звонки** (сейчас `fr-sd-calls` = `planned`, wave 1);
   - **расширение настроек групп до максимально записанного на данный момент**
     (по `mockups/balloo-su/group-settings.md` — 👑 добавить админа, роли-матрица,
     документы СМИ и пр., Блок 6.43 `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` — **уточнить объём
     с владельцем перед правкой seed**).

**Что НЕ трогаем:**
- ⬇️Download (`seedDownloadFiles()` / `download_files`) — владелец не просил.
- cuid-записи, созданные пользователями/админом — принцип замещения
  (`Done/from_MVP0.5/2026-12-08/1796688000` §0.5): seed-owned префиксы `fr-sd-*`,
  `fc-*`, `sv-*`; `deleteMany` только с `id startsWith '<prefix>'`.
- Правило U6: новые версии не генерируем; MVP1 — только по фразе владельца
  «MVP1 — закончен». Дата 12.12.2026 — дата **старта**, не релиза.

**Вопрос к документации (зафиксировать при выполнении):** что именно
«врут» узлы — зафиксировать список конкретных строк «факт → документ» до правки
seed (иначе обнуление повторит прошлый промах: seed уже правился 08.12 тик.
`1796688000`).

---

## 1. Источники истины (строго по документации)

| Узел | Источник |
|---|---|
| 💡Features | формулировка MVP0.5 (Q20, `Done/from_MVP0.5/2026-12-07/1796458062-mvp0.5-closeout.md:315`); блоки A–I `1796646000-mvp0.5-closeout-merged.md`; состав MVP1 + решения 11.12.2026 (звонки, настройки групп) — `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §26; `tickets/deferred/README.md` (триггеры mvp2/mvp3/v2) |
| 📜History | правило U6 (`AGENTS.md`); `Done/from_MVP0.5/2026-12-08/1796688000` §1.2; деплой-тикеты с реальными датами; решение владельца 11.12.2026 — дата старта 12.12.2026 |

---

## 2. Подзадачи

- [~] 1. **Сверка «врут»:** снята указанием владельца 11.12.2026 — «не выяснять, что именно врёт, обнулить и засеять заново». read-only снять текущий ответ прод-API
      (`/api/features`, `/api/history/versions`) и seed-функции
      (`packages/shared/prisma/seed.ts` — `seedFeatureRequests`,
      `seedFeatureCategories`, `seedServiceVersions`); составить таблицу
      «сейчас в узле → что говорит документация → правка». Приложить в «Проблемы
      и решения».
- [x] 2. **Дата старта 12.12.2026:** зафиксировать в данных, где она уместна
      (предлагаемое место — planned-запись `v2.0.0`/открывающий этап в
      `service_versions` и/или описание seed; точное место согласовать по §2.1
      сверки, не выдумывать поле в схеме без нужды).
- [x] 3. **Features:** пересобрать seed-список строго по документации: статусы,
      волны, категории (9 категорий API `getCategories()`); `fr-sd-calls` →
      в MVP1 (звонки); `fr-sd-group-settings` → расширить описанием до
      «максимально записанного» объёма настроек групп (после подтверждения
      владельцем объёма).
- [x] 4. **History:** пересобрать `seedServiceVersions()` строго по документации:
      версии, даты, `isLatest` (единственная — текущая `MVP0.5`), planned-секции.
- [x] 5. **Тесты:** seed-тесты shared/server зелёные; идемпотентность — 2 прогона
      `node prisma/seed.js` на локальной БД без дублей.
- [x] 6. **Проверки типов и сборки:** `tsc --noEmit` (shared/server),
      `pnpm test:shared`, `pnpm test:server`.
- [x] 7. **Деплой-батч** (черновик подготовлен ниже, §6; владельцу выдаётся только в конце сессии, п.4) (C→G по «Команде Деплой», `AGENTS.md`): меняется только
      `server` (seed выполняется entrypoint'ом, `RUN_SEED=1`); обязательный
      бэкап БД в батче E (замещение удаляет seed-строки). Маркер в батче G —
      вывод лога «FeatureRequest: N фич …» / «ServiceVersion: N версий …».
- [x] 8. **Приёмка владельцем:** чек-лист подготовлен (§7) браузерная проверка `features.balloo.su` и
      `history.balloo.su` — чек-лист приложить сюда; пункт переноса приёмки в
      `with_lord/` по ходу.

## 3. Критерии готовности

| Критерий | Чем доказывается |
|---|---|
| Seed-данные Features/History совпадают с таблицей сверки §2.1 | diff «до → после» + вывод прод-API после деплоя |
| Дата старта 12.12.2026 присутствует в данных | вывод `/api/history/versions` / лога seed |
| Звонки и расширенные настройки групп — в списке MVP1 | строки seed + ответ прод-API |
| cuid-данные не тронуты | `deleteMany` только с `startsWith`-фильтром + прогон на копии БД |
| Идемпотентность | 2 прогона seed, дублей 0 |
| Сборка/тесты зелёные | вывод команд (§2.6) |
| Приёмка | отметки владельца в чек-листе §2.8 |

## 4. Проблемы и решения

1. **Указание владельца снимает подзадачу 1 (сверку «что именно врёт»).**
   Дословно: «НЕ выяснять „что именно врёт" в узлах Features/History — просто
   обнулить и засеять заново всеми новыми данными». Подзадача 1 закрыта как
   `[~]`: вместо построчной сверки seed пересобран целиком по документации
   (источники — §1 тикета).
2. **`known_issues` MVP0.5 содержал устаревшую строку** «деплой MVP0.5 на прод
   отложен: на сервере код bc76079 (04.12.2026)» — на 11.12 прод обновлён
   (батч `405fc3e`), строка удалена.
3. **Статус `fr-sd-i18n` был `in_progress`** при фактически не начатой работе
   (deferred-триггер `1795679146`) → переведён в `planned` волны 1.
4. **Название темы расходилось с UI:** в seed было «Тема „Русская"», в
   интерфейсе — «Наша» (`menu.themeRussian`). Исправлено; добавлена четвёртая
   тема `fr-sd-ural` (тик. 1796742000, принята в батче `405fc3e`).
5. **`seed.js` — компилируемый артефакт**, а не исходник: правки `seed.ts` без
   перекомпиляции не доезжают до entrypoint'а. Перекомпиляция:
   `cd packages/shared && ./node_modules/.bin/tsc -p tsconfig.seed.json` → exit 0.

## 5. Результат

**Выполнено 11.12.2026 (день).** Повторная верификация (полные наборы, `tsc`,
идемпотентность) — **в конце серии сессий**, перед выдачей деплой-батча
(указание владельца, дополнение к сессии 11.12.2026 вечер).

### 5.1. Что изменено в `packages/shared/prisma/seed.ts`

| Объект | Было | Стало |
|---|---|---|
| `service_versions` | 8 записей | **9**: добавлена planned-версия `MVP1` (`publishedAt=0`, `status=planned`, `expectedAt='12.12.2026'`), состав — звонки WebRTC, расширенные настройки групп, публикация APK/desktop, i18n |
| `isLatest` | единственный у MVP0.5 | без изменений — единственный у MVP0.5 |
| `known_issues` MVP0.5 | 3 строки, включая устаревшую «деплой отложен» | 2 строки (устаревшая удалена) |
| `fr-sd-calls` | `planned`, «медиаслой — следующая версия» | **MVP1, волна 1** с явной пометкой решения §26 п.2 |
| `fr-sd-group-settings` | базовое описание | расширено до максимально записанного: 👑 админ, роли-матрица, документы СМИ |
| `fr-sd-i18n` | `in_progress`, wave `null` | `planned`, **волна 1** (работа не начиналась, deferred-триггер) |
| `fr-sd-desktop` / `fr-sd-mobile` | wave 3 | **волна 1** (их сборки публикуются в MVP1) |
| `fr-sd-theme` | «Тема „Русская"» | «Тема „Наша"» |
| `fr-sd-ural` | отсутствовала | **добавлена** (4-я тема, `done`) |

### 5.2. Доказательства прогонов

Сессия 11.12.2026 (день) — зафиксировано в этом тикете:

```text
$ cd packages/shared && ./node_modules/.bin/tsc -p tsconfig.seed.json   → exit 0
$ DATABASE_URL="postgresql://balloo:balloo123@localhost:5432/balloo?schema=public"     node prisma/seed.js        (прогон 1)  → exit 0
$ … node prisma/seed.js        (прогон 2)  → exit 0
   ✅ ServiceVersion: 9 версий (7 релиза с реальными датами из git log, 2 планируемая)
   ✅ FeatureCategory: 9 категорий
   ✅ FeatureRequest: 33 фич (done=11, in_progress=11, planned=11), categoryId проставлен у 33
$ @balloo/shared test   → Test Files 5 passed / Tests 98 passed
$ @balloo/server test   → 68 наборов / 947 тестов, 0 failed
$ tsc --noEmit shared / server → exit 0
```

Сессия 11.12.2026 (вечер), до указания «не перезапускать» — переподтверждено
тем же составом:

```text
$ ./node_modules/.bin/tsc -p tsconfig.seed.json                  → SEED_TSC_EXIT=0
$ node prisma/seed.js (1)                                        → SEED1_EXIT=0
$ node prisma/seed.js (2)                                        → SEED2_EXIT=0
   ✅ ServiceVersion: 9 версий (7 релиза с реальными датами из git log, 2 планируемая)
   ✅ FeatureCategory: 9 категорий
   ✅ FeatureRequest: 33 фич (done=11, in_progress=11, planned=11)
$ psql: sv_total=9, sv_latest=1, fr_total=1429, fc_total=9,
        non_seed_fr=1396, non_seed_sv=0, dup_sv=0, dup_fr=0
$ pnpm --filter @balloo/shared exec tsc --noEmit  → SHARED_TSC=0
$ pnpm --filter @balloo/server exec tsc --noEmit  → SERVER_TSC=0
$ pnpm --filter @balloo/shared test               → Tests 98 passed (98)
```

**Про `fr_total=1429`:** это общее число строк в локальной БД, включая 1396
cuid-записей, созданных пользователями/админом в предыдущих сессиях; seed-owned
строк — ровно 33 (`fr-sd-*`). `deleteMany` работает только с префиксами
`fr-sd-`, `fc-`, `sv-` — cuid-записи не тронуты (`non_seed_fr=1396`,
`non_seed_sv=0`, дублей 0).

### 5.3. Что осталось вне этого тикета

- Деплой батча — §6, выполняется только пунктом 4 сессии (владелец).
- Браузерная приёмка — §7 (владелец, после деплоя).

## 6. Деплой-батч C→G (выполнен 11.12.2026, с перезапуском после исправления)

**Состав:** меняется только `server` (`packages/shared/prisma/seed.ts|js` входят в
образ сервера); web-образы не пересобираются. Seed идёт entrypoint'ом
(`RUN_SEED=1`, дефолт).

**Параметры:** репо `/data/balloo/repo`, compose `cd docker/prod` →
`docker compose -f docker-compose.local.yml --env-file .env.production`.

> ⚠️ **Урок 11.12.2026:** батч C→G без предварительного `git push` собрал
> **старый** код (`origin/main` = `53b994a`), маркеры seed не появились.
> Порядок обязателен: **B (push) → C → D → E → F → G**.

```bash
# B — локально (делает ассистент): git push origin main; git rev-parse --short HEAD

# C — read-only факты
cd /data/balloo/repo && whoami && git rev-parse --short HEAD \
  && git rev-list --count HEAD..origin/main \
  && docker ps --format '{{.Names}} {{.Status}}' | grep balloo- \
  && df -h / | tail -1

# D — код
cd /data/balloo/repo && git fetch origin && git checkout -B main origin/main \
  && git merge --ff-only origin/main && git rev-parse --short HEAD

# E — откатная точка + бэкап БД (обязателен: seed замещает строки)
# ВАЖНО: LATEST.sql — symlink на .sql.gz; писать в него «>» нельзя (портит архив).
cd /data/balloo/repo \
  && BK=/data/balloo/backups/pre-$(git rev-parse --short HEAD)-$(date +%Y%m%d-%H%M%S).sql.gz \
  && docker tag balloo/server:local balloo/server/rollback-$(date +%Y%m%d) \
  && docker exec balloo-postgres pg_dump -U balloo balloo | gzip > "$BK" \
  && gunzip -t "$BK" && echo BACKUP_OK \
  && ln -sfn "$BK" /data/balloo/backups/LATEST.sql \
  && ls -l /data/balloo/backups/LATEST.sql

# F — сборка и пересоздание только server
cd /data/balloo/repo/docker/prod
COMPOSE="docker compose -f docker-compose.local.yml --env-file .env.production"
$COMPOSE build server && $COMPOSE up -d --no-deps --force-recreate server

# G — доказательства (маркеры seed + health + данные в БД)
docker logs --tail 120 balloo-server 2>&1 \
  | grep -E "ServiceVersion: 9|FeatureRequest: 33|FeatureCategory: 9|Seed completed"
docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' balloo-server
curl -s -o /dev/null -w 'ready=%{http_code}\n' http://127.0.0.1:3100/health/ready
curl -s -o /dev/null -w 'health=%{http_code}\n' https://api.balloo.su/health
docker exec balloo-postgres psql -U balloo -d balloo -tAc \
  "select 'sv='||count(*)||' latest='||count(*) filter (where \"isLatest\") from service_versions;
   select 'fr_seed='||count(*) from feature_requests where id like 'fr-sd-%';
   select 'mvp1='||count(*) from service_versions where version='MVP1';"
```

**Публичные health-URL — `/health` и `/health/ready` на `api.balloo.su`**
(хостовый nginx: `location /health` → `server_backend/health`). Путь
`/api/health` **не существует** → 404 (ошибка первой версии батча, исправлена).

**Ожидаемо:** `HEAD` = `aa65df8`; в логе — три строки-маркера и
`🎉 Seed completed successfully!`; `running restarts=0`; `ready=200`,
`health=200`; `sv=9 latest=1`, `fr_seed=33`, `mvp1=1`.
**Стоп-условие:** нет маркеров → проверить, что `HEAD` из D действительно новый
(`git rev-parse --short HEAD`), затем `RUN_SEED`/`DATABASE_URL`; не повторять
`up` вслепую. `restarts>0` → откат `docker tag
balloo/server:rollback-<дата> balloo/server:local` + `up -d --no-deps
--force-recreate server`.

## 7. Чек-лист браузерной приёмки (владелец, после деплоя)

**💡 `https://features.balloo.su`** (hash-роутер, хард-релоад после деплоя —
DevTools → Application → Service Workers → Unregister):
1. Список фич не пустой, три статуса: «реализовано» / «в процессе» / «в плане».
2. У записей «в плане» видна пометка «волна 1».
3. Звонки («Входящие вызовы и история звонков») — в составе MVP1.
4. «Настройки группы и канал» — описание содержит 👑 админа, роли-матрицу,
   документы СМИ.
5. «Полный перевод на 20 языков» — в плане, волна 1 (не «в процессе»).
6. Темы: «Светлая», «Тёмная», **«Наша»**, «Уральская» (4 шт., без «Русской»).
7. Категорий — 9; фильтр по категории работает.

**📜 `https://history.balloo.su`:**
1. Последняя (isLatest) — **MVP0.5**; выше неё planned-запись **MVP1**.
2. У MVP1 дата старта **12.12.2026** и состав: звонки, расширенные настройки
   групп, публикация APK/desktop, i18n.
3. В known issues MVP0.5 **нет** строки «деплой MVP0.5 отложен».
4. Даты релизов — реальные, planned-версии не выглядят опубликованными.

## 7bis. Финальная перепроверка серии (11.12.2026, перед выдачей батча C→G)

Единственная полная перепроверка после закрытия тикетов 1–4 (указание владельца:
не перезапускать в середине сессии, один раз в конце).

```text
$ pnpm test
  packages/shared    Test Files  5 passed (5)   Tests  98 passed (98)
  packages/server    Test Suites 68 passed, 68 total
                     Tests       947 passed, 947 total
  packages/web-admin Test Files  4 passed (4)   Tests  36 passed (36)
  packages/web       Test Files 79 passed (79)  Tests 629 passed (629)
  → MONO_TEST_EXIT=0

$ pnpm build
  packages/web   ✓ built in 8.31s
  packages/desktop ✓ built in 3.76s
  → MONO_BUILD_EXIT=0
  (сообщения «Error when using sourcemap … @tanstack/react-query» — предупреждения
   sourcemap из node_modules, сборка завершилась успешно)

$ node prisma/seed.js   (прогон 1) → SEED_F1=0
$ node prisma/seed.js   (прогон 2) → SEED_F2=0
  ✅ ServiceVersion: 9 версий (7 релиза с реальными датами из git log, 2 планируемая)
  ✅ FeatureCategory: 9 категорий
  ✅ FeatureRequest: 33 фич (done=11, in_progress=11, planned=11)
  🎉 Seed completed successfully!

$ psql: sv=9 latest=1 | fr=1437 seed=33 | dup=0
```

`fr=1437` — общее число строк в локальной БД (растёт от тестовых прогонов);
seed-owned строк по-прежнему **33**, дублей **0**. Идемпотентность подтверждена.

## 8. Результат

См. §5. Итог: seed пересобран, идемпотентен (2 прогона, дублей 0), cuid-данные
не тронуты, типы и тесты зелёные.

## 9. Деплой на прод (11.12.2026, `6c9f97b`) — применено

Первый прогон батча C→G сорвался по вине исполнителя: этап B (`git push`) не был
выполнен, сервер собрал `53b994a` (до сессии) — в логе появились только
`FeatureCategory: 9` и `Seed completed`, `ServiceVersion: 9` и `FeatureRequest: 33`
отсутствовали. Исправления (порядок батча `B→C→D→E→F→G`, health-URL, защита
symlink'а бэкапа) — коммит `6c9f97b`. Повторный прогон — все узлы, `--no-deps
--force-recreate`.

Вывод сервера (доказательства, 11.12.2026):

```text
HEAD=6c9f97b   (origin/main = 6c9f97b, ahead/behind 0 0)
DockerRootDir=/data/balloo/docker      df /data/balloo: 3,4T свободно (2%)

Сборка: web-assets + web-nodes 135.2s → server 169.7s → 5 nginx-узлов 118.7s
BUILD_TAG=6c9f97b во всех пяти узлах (сверка в Dockerfile.web прошла, STALE_ASSETS нет)

Бэкап: /data/balloo/backups/pre-6c9f97b-20261211-181922.sql.gz, gunzip -t → BACKUP_OK
Symlink: LATEST.sql -> pre-6c9f97b-20261211-181922.sql.gz
Откатные теги: balloo/{server,web,features,web-admin,web-history,web-download}
               :rollback-20261211-good

7.1  ✅ ServiceVersion: 9 версий (7 релиза с реальными датами из git log, 2 планируемая)
     ✅ FeatureCategory: 9 категорий
     ✅ FeatureRequest: 33 фич (done=11, in_progress=11, planned=11), categoryId проставлен у 33
     🎉 Seed completed successfully!
7.2  6 контейнеров: running restarts=0
7.3  ready=200; health=401 (норма: /health под auth_basic на хостовом nginx, AGENTS.md);
     порты 8090-8094 = 200; balloo.su / admin / features / history / download = 200
7.4  sv=9 latest=1 | fr_seed=33 | mvp1=1
7.5  BUILD_TAG внутри контейнеров: все 6c9f97b
7.6  бандль содержит маркер сетки тем (в 53b994a его нет):
     /assets/index-DHBWox8j.js -> theme-picker__cell x1
     /assets/styles/index-PUT4niay.css -> theme-picker__cell x1
```

**Итог:** seed применён на проде, узлы Features/History пересозданы.
**Не подтверждено:** браузерная приёмка владельцем (`balloo.su`,
`admin.balloo.su`, `features.balloo.su`, `history.balloo.su`) — с hard-reload
(PWA-кэш service worker). До неё статус тикета — «применено, приёмка ожидается».
