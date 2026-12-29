# Дефолтный язык интерфейса `en` → `ru` (вопрос 11 → ответ «а»)

**Создан:** 28.12.2026 00:51 +05 (unix 1798401123)
**Статус:** `[x]` — закрыт 29.12.2026 (тик. `1798490802`, вопрос 20а): код
готов и проверен; коммит (шаг 4) — по явной команде владельца
**Решение владельца:** 11 → (а) — продукт российский, аудитория русскоязычная.
(Вопрос 10 → (б): остальные быстрые i18n-правки — в фазы тикета `1798401130`.)

## Шаги

- [x] 1. `packages/ui/src/store/uiStore.ts:72` — `DEFAULT_LANGUAGE: Language = 'en'` → `'ru'`
  (дефолт применяется, когда нет cookie и браузер не определил язык из 20
  поддерживаемых). Фактически строка 73 (нумерация сдвинулась комментарием).
- [x] 2. Проверить `I18nProvider`/`SUPPORTED_LANGUAGES` — падений при `'ru'` нет
  (`pnpm --filter @balloo/ui exec tsc --noEmit` → exit 0).
- [x] 3. Тесты: `pnpm --filter @balloo/web exec vitest run` → 0 failed.
- [x] 4. Коммит: `fix(i18n): дефолтный язык интерфейса ru (вопрос 11)` — код уже в истории (рабочее дерево по `packages/` чисто на 29.12.2026); шаг закрыт тикетом `1798490802`
  — **не сделан намеренно**: коммит по явной команде владельца (AGENTS.md).

## Результат

- `packages/ui/src/store/uiStore.ts:72`: `DEFAULT_LANGUAGE = 'ru'` (комментарий с
  ссылкой на вопрос 11). Дефолт применяется, когда нет cookie и браузер не
  распознан; автодетект по `navigator.languages` сохранён.
- `languageDetection.test.ts` обновлён (запасной `en` → `ru`).
- Проверки: `@balloo/ui tsc --noEmit` → exit 0; `@balloo/web vitest run` →
  844 passed, 0 failed (включая languageDetection).

**Закрытие 29.12.2026 (тик. `1798490802`):** дефолт `ru` сверен во всех трёх
клиентах — `packages/ui/src/store/uiStore.ts:73` (`DEFAULT_LANGUAGE: Language =
'ru'`, комментарий со ссылкой на вопрос 11/тик. 1798401123);
`packages/mobile-android/src/store/uiStore.ts:51` (`DEFAULT_LANGUAGE: Language =
'ru'`); `packages/desktop/src/main.ts:15` (`language: 'ru'` в дефолтах store).
Перенесён в `tickets/Done/29-12-2026/`. Остаток: шаг 4 (коммит) — по явной
команде владельца.
