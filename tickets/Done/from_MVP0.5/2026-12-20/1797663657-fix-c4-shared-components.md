# Тикет 1797663657 — C-4: каталог общих компонентов packages/shared/src/components

**Создан:** 19.12.2026 12:20 (unix 1797663657)
**Статус:** закрыт 20.12.2026 (автопилот `1797663801`; остаток владельцу — приёмка экранов 555/апелляции в браузере)
**Источник запроса:** ответ 25 (C-4 «а» — создать каталог) — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §9 от 19.12.2026.

## Цель

Создан каталог `packages/shared/src/components/` для общих экранов (ошибки, офлайн, бан, обжалование) — макеты требуют его (находка C-4).

## Подзадачи

- [x] 1. Создать каталог `packages/shared/src/components/` (структура по макетам `mockups/shared/`).
- [~] 2. Перенести/вынести общие компоненты: 403, 500, 555, офлайн, апелляция — если сейчас дублируются в узлах.
  React-реализации НЕ переносились: `packages/shared` — CommonJS-пакет без React
  (tsconfig: module=commonjs, нет `react`), JSX туда физически не собрать.
  Вместо переноса — контракты и реестр экранов (`banAppeal.ts` — DTO/константы/
  нормализаторы апелляции; `sharedScreens.ts` — реестр 8 экранов `mockups/shared/`
  с путями реализаций в узлах). Дублирования React-кода между узлами нет: каждый
  экран реализован ровно в одном узле (`web`), остальные узлы его не дублируют.
- [x] 3. Настроить экспорт из `@balloo/shared` — `packages/shared/src/index.ts`
  реэкспортирует `./components/index` (проверено: `web` импортирует
  `normalizeBanStatus`/`banTypeLabel`/`APPEAL_WINDOW_HOURS` из `@balloo/shared`,
  tsc web exit 0).

## Критерии готовности

- `ls packages/shared/src/components` — каталог существует (вывод приложить).
- `pnpm --filter @balloo/shared exec tsc --noEmit` — exit 0; тесты shared 0 failed.
- `pnpm build` — exit 0 (или хотя бы affected-пакеты).

## Проблемы и решения

- JSX в `packages/shared` невозможен (CJS-пакет без React) — каталог хранит
  контракты (TS-типы, константы, нормализаторы) и реестр экранов; причина
  зафиксирована в `packages/shared/src/components/README.md`.

## Результат

**Выполнено 20.12.2026 (автопилот `1797663801`).**

1. Каталог `packages/shared/src/components/` создан: `index.ts` (barrel),
   `README.md` (почему без React), `banAppeal.ts` (контракт `GET/POST /api/bans/*`:
   `BanStatusDto`, `BanAppealStatusDto`, константы 72ч/24ч/30дн/2000/4-подтв.,
   нормализаторы, `banTypeLabel`, `formatCountdown`), `sharedScreens.ts`
   (реестр 8 экранов `mockups/shared/` 1_00_01…1_00_08 с путями реализаций).
2. Экспорт из `@balloo/shared` настроен (`src/index.ts` → `./components/index`).
3. Дублирования общих экранов между узлами нет — перенос React-кода не потребовался
   (см. п.2 подзадач).

Доказательства:

```text
$ ls packages/shared/src/components/
README.md  banAppeal.ts  index.ts  sharedScreens.ts
$ pnpm --filter @balloo/shared exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/shared test                → 8 files, 119 passed (вкл. sharedComponents.test.ts)
$ pnpm --filter @balloo/server exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/web exec tsc --noEmit      → exit 0
```

Осталось владельцу: браузерная приёмка экранов 555/бан-апелляция после деплоя.
