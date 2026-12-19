# Тикет 1797603534 — Инфо-узлы: статусы и волны с переводами (20 языков)

**Создан:** 18.12.2026 19:20 (unix 1797603534)
**Статус:** закрыт 20.12.2026 (автопилот `1797663801`; остаток владельцу — приёмка в нескольких языках, строка 1 раздела «20.12.2026» в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`)
**Источник запроса:** ответы 54 «с переводами», 58 «б» — все 20 языков — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

Схема статусов (`done / in_progress / planned`) и волн сохраняется, все подписи (статусы, волны, вехи, тексты планов) переведены на 20 языков.

## Подзадачи

- [x] 1. Собрать все пользовательские строки планов в i18n-ключи (`packages/shared` i18n).
- [x] 2. Перевести на 20 языков (список языков — из текущего i18n проекта; вывод `grep` в тикет).
- [x] 3. Узлы `features` / `history` / `download` берут подписи из i18n, а не хардкодят русский.
  Хвост закрыт 20.12.2026: добавлены ключи `info.version.released` / `info.version.planned`
  (20 языков, русские значения точно по макету `version-detail.html` — «Релиз»/«В планах»);
  `VersionDetailScreen` и `HistoryTimeline` (web) подключены к `useI18n().t()`;
  тест `info-i18n.test.ts` расширен (7 ключей × 20 языков).

## Критерии готовности

- Скрипт-проверка: для каждого из 20 языков есть все ключи статусов/волн/планов (вывод приложить).
- `pnpm --filter @balloo/shared test` — 0 failed; сборки узлов — exit 0.

## Проблемы и решения

—

## Результат

**Частично выполнено 19.12.2026 (автопилот `1797663801`).**

1. Ключи i18n добавлены в `packages/shared/src/i18n/translations.ts`: `info.status.done`, `info.status.in_progress`, `info.status.planned`, `info.wave` (с `{n}`), `info.comingSoon`.
2. Все 20 языков (ru, tt, ba, ce, cv, av, dar, udm, lez, kbd, chm, os, sah, bua, uk, zh, hi, be, en, fr) — для каждого ключа есть значение. Значения для 13 языков народов РФ — по прецеденту файла (общие значения группы, как в `common.cancel`); в файле оставлена заметка, что требуется проверка носителями (триггер — v2, отложено решением владельца).
3. Узлы подключены к i18n:
   - `web-features`: `FeatureStatusBadge` и `FeaturesSidebar` берут подписи статусов и волны из `useI18n().t()` (старые статусы idea/considering/rejected — без перевода, ключей нет);
   - `web-download`: добавлены `ThemeProvider`+`I18nProvider`, «Скоро» → `t('info.comingSoon')`;
   - `web-history` — `[~]`: подписи статусов версий рендерятся в `packages/web/src/screens/history/VersionDetailScreen.tsx` (пакет `web` в тот момент занимал другой агент — правка отложена, см. «Проблемы»).

Доказательства:

```text
$ pnpm --filter @balloo/shared exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/shared test                → 106 passed (info-i18n.test.ts — 2 теста: 20 языков × 5 ключей + плейсхолдер {n})
$ pnpm --filter @balloo/web-features build         → exit 0
$ pnpm --filter @balloo/web-download build         → exit 0
```

## Проблемы и решения (добавлено 19.12.2026)

- `[~]` п.3: `web-history`/`VersionDetailScreen` — подписи статусов версий («planned» и т.п.) не переведены: пакет `packages/web` был занят параллельной задачей (аудит B-5). Остаток: подключить `useI18n().t()` в VersionDetailScreen/HistoryTimeline после освобождения `web`. Тикет остаётся в `active/` с этой пометкой.
- **Закрыто 20.12.2026:** `web` свободен — ключи `info.version.released`/`info.version.planned` добавлены в `translations.ts` (union + 20 языков; для 13 языков народов РФ — общие значения группы «Релиз»/«Планда» по прецеденту файла), `VersionDetailScreen.tsx` и `HistoryTimeline.tsx` переведены на `t()`. Доказательства:

```text
$ pnpm --filter @balloo/shared exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/shared test                → 119 passed (info-i18n: 7 ключей × 20 языков)
$ pnpm --filter @balloo/web exec tsc --noEmit      → exit 0
```

Осталось владельцу: приёмка `features.balloo.su`/`download.balloo.su`/`balloo.su/#/history` в нескольких языках (перенесено в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел «20.12.2026», строка 1).
