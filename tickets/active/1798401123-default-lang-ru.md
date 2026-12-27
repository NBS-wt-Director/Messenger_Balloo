# Дефолтный язык интерфейса `en` → `ru` (вопрос 11 → ответ «а»)

**Создан:** 28.12.2026 00:51 +05 (unix 1798401123)
**Статус:** `[~]` — код готов и проверен, остался коммит
**Решение владельца:** 11 → (а) — продукт российский, аудитория русскоязычная.
(Вопрос 10 → (б): остальные быстрые i18n-правки — в фазы тикета `1798401130`.)

## Шаги

- [ ] 1. `packages/ui/src/store/uiStore.ts:72` — `DEFAULT_LANGUAGE: Language = 'en'` → `'ru'`
  (дефолт применяется, когда нет cookie и браузер не определил язык из 20
  поддерживаемых).
- [ ] 2. Проверить `I18nProvider`/`SUPPORTED_LANGUAGES` — падений при `'ru'` нет
  (`pnpm --filter @balloo/ui exec tsc --noEmit` → exit 0).
- [ ] 3. Тесты: `pnpm --filter @balloo/web exec vitest run` → 0 failed.
- [ ] 4. Коммит: `fix(i18n): дефолтный язык интерфейса ru (вопрос 11)`.

## Результат

- `packages/ui/src/store/uiStore.ts:72`: `DEFAULT_LANGUAGE = 'ru'` (комментарий с
  ссылкой на вопрос 11). Дефолт применяется, когда нет cookie и браузер не
  распознан; автодетект по `navigator.languages` сохранён.
- `languageDetection.test.ts` обновлён (запасной `en` → `ru`).
- Проверки: `@balloo/ui tsc --noEmit` → exit 0; `@balloo/web vitest run` →
  844 passed, 0 failed (включая languageDetection).
