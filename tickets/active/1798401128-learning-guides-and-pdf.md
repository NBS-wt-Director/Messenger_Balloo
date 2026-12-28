# Обучение: гайды по экранам + PDF-руководство (вопросы 5, 6, 8)

**Создан:** 28.12.2026 00:51 +05 (unix 1798401128)
**Статус:** `[ ]`
**Решения владельца:** 5 → (а) убрать дефолтный гайд с правовых/служебных
страниц; 6 → (а) гайды для всех перечисленных экранов; 8 → (б) PDF дополнить
разделами «Баланс» и «Боты».

## Шаги

- [x] 1. Дефолтный гайд «Навигация по Balloo» — **не показывать** на `/privacy`,
  `/rules`, `/cookies`, `/about-*`, `/for_kassa` (вопрос 5а).
- [x] 2. Гайды для экранов (вопрос 6а): `/story-view`, `/balance`, `/bots`,
  `/donat`, `/my-donates`, `/join/:code`.
  **Не делать** для `/knowledge`, `/hiring/*` — скрыты/переносятся на
  `command.balloo.su` (вопросы 35–36).
- [x] 3. PDF-руководство (`scripts/generate-pdfs.js`): добавить разделы
  «Баланс» и «Боты» (вопрос 8б). «Знания/Вакансии» — не добавлять (35–36).
- [ ] 4. Проверка: web vitest → 0 failed; `tsc --noEmit`; перегенерировать PDF
  (`node scripts/generate-pdfs.js`), проверить размер/страницы.
- [ ] 5. Коммиты: `feat(learning): гайды по экранам и без обучения на правовых страницах (вопросы 5–6)`; `docs(guide): разделы Баланс и Боты в PDF-руководстве (вопрос 8)`.

## Результат

- (заполняется)
- Шаг 3 выполнен (тикет `1798401129`, 28.12.2026): в `scripts/generate-pdfs.js` добавлены
  разделы «17. Баланс» и «18. Боты» по факту экранов `/balance` и `/bots` (без обещаний
  несделанного), «Знания/Вакансии» не добавлялись; старый раздел «17. Отключённые…» →
  «19.». PDF перегенерирован: «инструкция для пользователей.pdf» — 32 стр., 2.26 MB,
  опубликована в `packages/web-download/public/docs/balloo-user-guide.pdf`. Шаги 1–2, 4–5
  не трогались (другой поток/коммиты).
- Шаги 1–2 выполнены (поток обучения, 28.12.2026):
  - подавление дефолтного гайда — `packages/web/src/components/chrome/learningGuides.ts`:
    список `DEFAULT_GUIDE_SUPPRESSED_PATHS` (`// тик. 1798401128`), `getLearningGuide`
    возвращает `LearningGuide | null`; `AppTopbar.tsx` не рендерит обучение при `null`;
  - новые гайды в `learningGuides.ts`: `story-view`, `balance`, `bots`, `donat`,
    `my-donates`, `join-invite` (по реальным экранам `packages/web/src/screens/`);
  - проверки: `tsc --noEmit` exit 0; `vitest run src/__tests__/components/learningGuides.test.ts`
    — 5 passed; полный web `vitest run` — 109 files / 846 tests passed, 0 failed.
  - Шаг 3 (PDF) и коммиты (шаг 5) — вне этого потока.
