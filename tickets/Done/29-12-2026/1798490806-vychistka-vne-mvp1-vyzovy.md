# Вычистка вне-MVP1 вызовов + удаление мёртвого кода `/hiring` (вопросы 21а, 22а)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490806)
**Статус:** `[x]` — закрыт 29.12.2026: п.1 выполнен (коммит `c182cb9`); п.2 решён
вариантом **1б** владельца (29.12) — «удалить только показ, код оставить»: показ
уже убран в п.1 (маршруты закомментированы, переходы вычищены, grep пуст), мёртвый
код `screens/hiring/*` остаётся до отдельного решения.
`screens/hiring/*`) стоит до уточнения оговорки владельца по вопросу 22.
**Источник:** вопросник `1798467247` (Ф30, Ф31), ответы владельца — **21а**, **22а**.
**Образец:** правило «код можно оставить, вызовы убрать» — тик. `1795094088`
(command/blog).

## ⚠️ Блокировка по п.22

Владелец ответил «22 — а, **но мы пока не ука…**» — формулировка оборвана.
**Удаление `screens/hiring/*` не начинать до уточнения оговорки.** Пункт 1
(вычистка вызовов) выполняется независимо.

## 1. Вычистить вызовы вне-MVP1 из MVP1-клиентов (21а)

- [x] web: `/knowledge` — `packages/web/src/router/index.tsx:62-64,659-674`;
      `/features` — `:706-738`; `/docs` — `:819-858`; `/spec` — `:861-880`.
      Убрать навигационные вызовы (пункты меню/ссылок); маршруты-компоненты
      можно оставить закомментированными/недостижимыми.
      + единственная активная ссылка из MVP1-экрана: `BotsScreen.tsx:305`
      `href="/docs"` → переведена на внешний `https://docs.balloo.su`.
- [x] mobile: вкладки Blog/Knowledge/Hiring —
      `packages/mobile-android/src/router/index.tsx:140,162,163`
      (`BlogTab`/`BlogScreen`/`KnowledgeScreen`/`HiringScreen`) — убрать из
      таб-бара/стек навигации.
      Важно: фактический вход mobile — `expo-router/entry` (каталог `app/`),
      `src/router/index.tsx` — legacy-дерево. Вычищены ОБА: `app/(tabs)/_layout.tsx`
      (убрана вкладка blog), `app/_layout.tsx` (сняты blog-post/knowledge/hiring),
      route-файлы `app/(tabs)/blog.tsx`, `app/blog-post.tsx`, `app/knowledge.tsx`,
      `app/hiring.tsx` удалены (`git rm`), shim `src/router/expoNavigation.ts` —
      кейсы BlogTab/BlogPost/Knowledge/KnowledgePage/Hiring убраны (переходы
      попадают в default «Экран недоступен»), legacy `src/router/index.tsx` —
      BlogTab/BlogPost/KnowledgePage + импорты + типы убраны.
- [x] Проверить, что нигде не осталось активных переходов на эти маршруты
      (grep по `navigate(`/`to=`), зафиксировать grep-вывод в «Результат».

## 2. Мёртвый код `/hiring` с фейковыми зарплатами (22а) — после уточнения

- [ ] 2.1. **Уточнить у владельца оговорку** («но мы пока не ука…») — что именно
       отложено: удаление кода целиком или только показ/упоминание.
- [ ] 2.2. Удалить `packages/web/src/screens/hiring/*`
       (`VacanciesScreen.tsx:35-90` — зарплаты 150–350 тыс. ₽), обёртки API
       `packages/web/src/services/api.ts:1021-1042`, smoke-тест
       `packages/web/src/__tests__/screens/screens2.smoke.test.tsx:19-21`.
- [ ] 2.3. Проверка: `tsc --noEmit` @balloo/web → exit 0; web vitest → 0 failed;
       `vite build` → exit 0.
- [ ] 2.4. Коммит: `chore(web): удалён мёртвый код /hiring с фейковыми зарплатами (вопрос 22а)`.

## Результат

### П.1 — выполнен 29.12.2026

**web** (`packages/web/src/router/index.tsx`, образец — прецедент blog-landing,
тик. 1795094088): lazy-импорты и маршруты `/knowledge*` (4), `/features*` (3),
`/doc`+`/docs` (4), `/spec*` (2) закомментированы с пометкой тикета; экраны
остались в `screens/{knowledge,features,docs,specifity}/` (мёртвый код, недостижим).
Активная ссылка из MVP1-экрана `BotsScreen.tsx:305` (`href="/docs"`) переведена
на внешний `https://docs.balloo.su`.

**mobile**: фактический вход — `expo-router/entry` (каталог `app/`), legacy-дерево
`src/router/index.tsx` в `App.tsx` не используется. Вычищены оба:
- `app/(tabs)/_layout.tsx` — вкладка «Блог» убрана из таб-бара;
- `app/_layout.tsx` — Stack.Screen blog-post/knowledge/hiring сняты;
- route-файлы удалены `git rm`: `app/(tabs)/blog.tsx`, `app/blog-post.tsx`,
  `app/knowledge.tsx`, `app/hiring.tsx`;
- `src/router/expoNavigation.ts` — кейсы BlogTab/BlogPost/Knowledge/KnowledgePage/
  Hiring убраны (default → Alert «Экран недоступен»);
- `src/router/index.tsx` (legacy) — BlogTab, BlogPost, KnowledgePage, импорты
  BlogScreen/KnowledgeScreen/HiringScreen и типы параметров убраны.

**Grep-проверка активных переходов** (29.12.2026):

```
$ grep -rn "navigate('/knowledge\|navigate('/features\|navigate('/docs\|navigate('/spec\|to=\"/knowledge\|to=\"/features\|to=\"/docs\|to=\"/spec\|href=\"/docs\|href=\"/knowledge\|href=\"/features\|href=\"/spec" packages/web/src --include=*.tsx --include=*.ts | grep -v "screens/knowledge/\|screens/features/\|screens/docs/\|screens/specifity/\|__tests__"
(пусто)
$ grep -rn "BlogTab\|BlogPost\|KnowledgePage\|navigate('Hiring'\|'/blog'\|'/knowledge'\|'/hiring'" packages/mobile-android/app packages/mobile-android/src/router
(только комментарии-пометки тикета 1798490806)
```

Переходы внутри самих экранов разделов (`screens/knowledge/*` → `/knowledge/...`
и т.п.) оставлены: экраны недостижимы (маршруты закомментированы), правило
«код можно оставить, вызовы убрать».

**Проверки:**
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
- `pnpm --filter @balloo/mobile-android exec tsc --noEmit` → exit 0;
- `pnpm --filter @balloo/web test` → 112 files / 874 tests passed, 0 failed;
- `pnpm --filter @balloo/web build` → ✓ built in 14.69s, exit 0.

### П.2 — стоит

Удаление `packages/web/src/screens/hiring/*` не начиналось: формулировка
владельца по вопросу 22 оборвана («но мы пока не ука…») — ждёт уточнения.
