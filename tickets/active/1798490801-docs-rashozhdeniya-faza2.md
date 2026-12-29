# Docs-батч: расхождения документация ↔ решения ↔ макеты (P0, вопросы 8–15, 19)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490801)
**Статус:** `[ ]`
**Источник:** вопросник `1798467247` (Ф17, Ф18, Ф19, Ф20, Ф21, Ф22, Ф23, Ф24, Ф28),
ответы владельца: 8а, 9а, 10а, 11а, 12б, 13а, 14а, 15а, 19б.
**Почему P0:** вопрос 9 — это ровно инцидент 15.12.2026 (деплой «успешен», бандль
старый). Инструкцию исполняет владелец, ошибка в ней дорого стоит.

## Шаги

### 1. `AGENTS.md` батч F без `web-assets` (9а) — немедленно

- [ ] `AGENTS.md:578`: заменить `$COMPOSE build web` на двухшаговый порядок из
  `KODA.md` §6: `--profile build build web-assets` (или `web-nodes`) →
  `build web` → `up -d --no-deps --force-recreate web`, с обязательным
  `export BUILD_TAG=$(git rev-parse --short HEAD)` **в обеих** командах
  (защита `STALE_ASSETS`, `docker/Dockerfile.web:184-185`).

### 2. `KODA.md` §8 — секреты (8а)

- [ ] Заменить «❌ (секретный, на сервере)» на факт: **файл в git**
  (`git ls-files docker/prod/.env.production` найден; `.gitignore:21`), секреты
  **не трогаем до 1000 пользователей** (решение 3). Добавить предупреждение:
  на сервере запрещены `git checkout -- .` / `git clean -fd` (тик. `1798387109`).

### 3. Темы 3 → 4 (10а)

- [ ] `AGENTS.md:964` и 8 макетов: `mockups/desktop/settings.md:41`,
  `mockups/mobile/{overview:57,settings:44,profile:76,archive:48,
  calls-history:57,poll-editor:83,report-message:57}.md`,
  `mockups/balloo-su/onboarding.md:30` → «4 темы: dark, light, russian, ural»
  (факт: `packages/shared/src/constants/themes.ts:5,33-35,49`).

### 4. Правило скруглений — одна норма (11а)

- [ ] `AGENTS.md`: убрать противоречие `:190` / `:199` / `:966`; записать одну
  норму: «скругления запрещены; вместо них полигоны; `50%`/`999px` допустимы
  только для круглых точек, аватарок, статусов». Чистка кода — по мере касания
  (решение 21б, тик. `1798401125`).

### 5. `.poly-16` — «зарезервировано» (12б)

- [ ] `AGENTS.md:197-198` и `KODA.md` §5: пометить `.poly-16` как
  «зарезервировано, 0 применений, применяется по мере касания»
  (`packages/ui/src/styles/polygons.css:56-57`).

### 6. Скругления в макетах (13а)

- [ ] `mockups/assets/common.css:829,2254,2723` и др. — 5 значений (`3px`,
  `12px 12px 0 0`) привести к полигонам/`--radius: 0`.

### 7. 2FA в макетах (14а)

- [ ] `mockups/mobile/two-factor.md:6,46`, `mockups/mobile/settings.md:70-76`,
  `mockups/TICKETS_MOBILE_DESKTOP_REWRITE.md:254,285-286`: код входа — основной
  способ, TOTP/QR/backup — фолбэк (факт: TOTP жив,
  `services/authService.ts:80-116,1424-1449`, `routes/auth.ts:103,106`).

### 8. Боты в макетах (15а)

- [ ] `mockups/api_schema.md:2083,2221`: `/bots/{botId}/start` →
  `POST /api/v1/bots/:token/sendMessage` (`routes/botApi.ts:49`).
- [ ] `mockups/balloo-su/bots.md:6,29-30`: список ботов **без токенов**, токен
  показывается только при создании (Ф13, `services/botService.ts:37-39,55-66`).

### 9. `KODA.md` — цифры заменить командами замера (19б)

- [ ] `KODA.md:334` («82 модели, 22 миграции») и `KODA.md:257` (номер строки
  guard) → убрать числа, оставить команды замера:
  `grep -c "^model " packages/shared/prisma/schema.prisma`,
  `ls packages/shared/prisma/migrations | wc -l`,
  `grep -n "STALE_ASSETS" docker/Dockerfile.web`.

## Проверка

- [ ] grep-подтверждение: в `AGENTS.md`/`KODA.md` не осталось строк «.env.production
  не в git», «3 темы», трёх правил про скругления, «.poly-16 используется».
- [ ] Коммит: `docs(tickets): docs-батч расхождений (вопросы 8–15, 19)`.

## Результат

- (заполнить по ходу: diff-выжимки по каждому пункту)