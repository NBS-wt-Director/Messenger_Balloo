# Тикет 1796742000 — 4-я бесплатная тема «Уральская» + осветление «Русской»

**Создан:** 08.12.2026 20:00 (unix 1796742000) — **план на вечер 08.12.2026**
**Статус:** реализовано локально 09.12.2026, ждёт деплоя и браузерной приёмки.
**Деплой:** входит в батч 09.12.2026 (server+web+admin+features).
**Источник:** владелец, чат 08.12.2026 (описание темы ниже, дословно сохранено)
**Связанные:** `1795560004` (яркость/градиент «Русской»), `1795369073` (выравнивание
«Русской»), `1795683301` (U2 — прокрутка без полосы)

> ⚠️ **Решение владельца 08.12.2026:** тема делается **после** деплоя MVP0.5,
> отдельным коммитом (в MVP0.5 не входит). Светлую и тёмную стандартные темы
> **не трогаем**, «Русскую» — только осветляем, концепцию не меняем.

---

## 0. Описание темы «Уральская» (ТЗ владельца, дословно)

**Общая концепция:** уральский стиль — малахит, медь, белый мрамор.

1. **Фон (page background)**
   - Тёмно-зелёный градиент в стиле малахита.
   - Базовые цвета фона: `#06231a` (почти чёрно-зелёный) → `#0e4a36` → `#1a6b4c`.
   - Поверх основного градиента — мягкие слоистые «прожилки»
     (`repeating-linear-gradient` под углом ~30–45°, полосы цвета
     `#0b3b2b` / `#175740` с низкой прозрачностью, чтобы имитировать слоистую
     текстуру малахита). Прожилки не мешают читаемости основного текста.
   - Тема тёмная, основная поверхность всегда тёмная.
2. **Рамки и типографика (медь)**
   - Акцентный цвет: медь. Базовый: `#b87333`, светлый: `#e8a860`.
   - Заголовки: цвет медный (допустим градиент текста от `#e8a860` к `#b87333`).
   - Рамки карточек/контейнеров: 1–2px, медный (`#b87333`), допустим мягкий
     внешний блик (`box-shadow` с медным оттенком).
   - Требование: медь чуть светлее базовой — основной цвет текста и рамок ближе
     к `#c98a45` / `#e8a860`, чтобы на тёмно-зелёном фоне был достаточный контраст.
3. **Контейнеры и кнопки (белый мрамор)**
   - Поверхности (карточки, панели, input, кнопки): белый мрамор.
   - Базовый цвет: `#fafaf8` → `#f2f0ec` (лёгкий градиент).
   - Тонкие серые «прожилки» (`repeating-linear-gradient`, ~`#d8d4cc`, низкая прозрачность).
   - Скругления: умеренные (10–14px), мягкая тень.
   - Кнопки: мраморная поверхность, медная рамка, тёмно-зелёный текст (`#06231a`)
     для контраста. Primary — медная заливка (градиент `#e8a860` → `#b87333`),
     белый текст.
   - Hover/active: медная рамка подсвечивается (`#e8a860`), тень чуть усиливается.
4. **Палитра (токены)**
   - `bg.primary`: `#06231a`
   - `bg.gradient`: `linear-gradient(160deg, #06231a, #0e4a36, #1a6b4c)`
   - `accent.copper`: `#b87333`
   - `accent.copper.light`: `#e8a860`
   - `surface.marble`: `#fafaf8`
   - `surface.gradient`: `linear-gradient(180deg, #fafaf8, #f2f0ec)`
   - `text.on-dark`: `#e8a860` (медь), secondary — `#cfe3d8`
   - `text.on-marble`: `#06231a`

Тема добавляется как **бесплатная**, ставится в общий список тем **4-й по счёту**.
Название: **«Уральская»**.

**Дополнительно по темам:**

- Светлую и тёмную стандартные темы не трогаем.
- Меняем только авторские темы.
- 3-ю тему «Русская» концептуально не меняем — только **чуть светлим**
  (фон, поверхности, акценты на пару тонов светлее), сохраняя цвета, орнаменты
  и характер оформления.

---

## 1. Анализ: что реально нужно тронуть

> Проверено по репозиторию 08.12.2026. Тема — **сквозной контракт** web + ui +
> shared + 3 копии CSS + i18n + мобильный, а не один файл.

| Слой | Файл | Что менять |
| --- | --- | --- |
| Типы | `packages/shared/src/constants/themes.ts` | `ThemeId` += `'ural'`; `THEMES.ural`; `THEME_IDS` (4-й) |
| Типы | `packages/ui/src/store/uiStore.ts` | `type Theme` += `'ural'`; whitelist `['dark','light','russian','ural']` в `getInitialTheme` |
| UI | `packages/ui/src/components/ThemeSwitcher.tsx` | 4-я кнопка `{ value:'ural', label:'Уральская', icon:'⛰️' }` |
| UI | `packages/ui/src/components/RightMenu.tsx` | `THEMES` += `{ id:'ural', icon:'⛰️', labelKey:'menu.themeUral' }` |
| UI | `packages/ui/src/providers/ThemeProvider.tsx` | массив `themes` += `'ural'` (2 места) |
| i18n | `packages/shared/src/i18n/translations.ts` | ключ `menu.themeUral` в union-тип + **15 локалей** (ru/en обязательны, остальные — как у `menu.themeRussian`) |
| CSS | `packages/web/src/styles/themes.css` | `[data-theme='ural']` (~60 токенов) + `body`, `.content.content`, `.messages.messages`, `.message__bubble`, `.btn--primary` |
| CSS | `packages/ui/src/styles/themes.css` | **копия того же блока** (отдельный файл!) |
| CSS | `packages/web-features/src/styles/themes.css` | **третья копия** |
| Экраны | `packages/web/src/screens/settings/SettingsScreen.tsx` | 4-й пункт «⛰️ Уральская» |
| Экраны | `packages/web/src/screens/profile/ProfileScreen.tsx` | кнопка темы (рядом с 🇷🇺 Наша) |
| Тесты | `packages/shared/src/__tests__/types.test.ts` | «exactly 3 themes» **упадёт** → 4; `has ... 'ural'` |
| Тесты | `packages/web/src/__tests__/components/RightMenu.test.tsx` | `menu.themeUral` в список ключей |
| Тесты | `packages/web/src/__tests__/stores/uiStore.test.ts` | кейс `setTheme('ural')` |

**Осветление «Русской»** — отдельная правка ~20 токенов `[data-theme='russian']`
в **тех же трёх** `themes.css`. Значения подобрать на пару тонов светлее текущих
(`--bg-primary #161a26 → ~#1c2130`, `--bg-secondary`, `--bg-tertiary`, `--accent`
и т.д.), сохранив флаг-градиент и малахит-пузыри.

**Важно:** `themes.css` живёт в трёх независимых копиях (web 254 / ui 230 /
features 209 строк, уже рассинхронизированы). Правку дублировать в каждой —
именно поэтому объём больше, чем кажется.

### Вне scope этого тикета (зафиксировать, не делать)

- `packages/mobile-android/src/components/ThemedBackground.tsx` — RN-фон знает
  только `russian`; «Уральская» на мобиле покажет плоский фон. Отдельно, если понадобится.
- `packages/desktop` — импортирует `@balloo/web/styles/themes.css`, подхватит автоматически.
- `packages/web-admin` — свои темы, не трогаем.

---

## 2. Подзадачи

- [x] 1. `shared/constants/themes.ts` — `'ural'` в `ThemeId`, `THEMES`, `THEME_IDS`
- [x] 2. `ui/store/uiStore.ts` — тип `Theme` + whitelist cookie
- [x] 3. `ThemeSwitcher.tsx`, `RightMenu.tsx`, `ThemeProvider.tsx` — 4-я тема
- [x] 4. `translations.ts` — `menu.themeUral` (union + 15 локалей)
- [x] 5. `web/styles/themes.css` — блок `[data-theme='ural']` + селекторы `body`/`.content`/`.messages`/`.message__bubble`/кнопки
- [x] 6. Продублировать блок в `ui/styles/themes.css` и `web-features/src/styles/themes.css`
- [x] 7. `SettingsScreen.tsx`, `ProfileScreen.tsx` — пункты выбора
- [x] 8. Осветлить `[data-theme='russian']` (все 3 копии), концепцию не менять
- [x] 9. Тесты: `types.test.ts` (3→4), `RightMenu.test.tsx`, `uiStore.test.ts`
- [x] 10. Проверки: `tsc --noEmit` (shared/ui/web/web-features), `pnpm test:shared` + `test:web`, `pnpm build:web` + build features
- [ ] 11. Браузерная приёмка: переключение на «Уральскую» на `balloo.su`, контраст текста, прокрутка без полосы; «Русская» — стала светлее, малахит/флаг на месте

## Критерии готовности

- [x] В переключателе тем — 4 темы, «Уральская» 4-я, бесплатная
- [x] Фон малахитовый (градиент + прожилки), рамки/заголовки медные, поверхности мраморные
- [x] Контраст основного текста на тёмно-зелёном ≥ читаемого (медь светлее базовой)
- [x] «Русская» осветлена, флаг-градиент и малахитовые пузыри сохранены
- [x] Тёмная и светлая — без изменений
- [x] `tsc` exit 0, `test:shared`/`test:web` 0 failed, `build:web` exit 0

## Оценка (для планирования вечера)

- **Время:** ~35–50 мин (реализация 25–30, прогоны tsc+тесты+билды ~7, доводка ~10)
- **Запросов агента:** 2–4
- **Риск:** низкий (чистый фронт, без миграций/API); главный источник объёма —
  три копии `themes.css` и i18n-локали

## Результат

**Реализовано 09.12.2026 (локально).**

| Слой | Файл | Что сделано |
| --- | --- | --- |
| shared | `src/constants/themes.ts` | `ThemeId` += `'ural'`; `THEMES.ural` (`name: 'Уральская'`, `isDark: true`); `THEME_IDS` — 4-й элемент `'ural'` |
| ui | `src/store/uiStore.ts` | `type Theme` += `'ural'`; whitelist cookie `['dark','light','russian','ural']` |
| ui | `src/components/ThemeSwitcher.tsx` | 4-я кнопка `⛰️ Уральская` |
| ui | `src/providers/ThemeProvider.tsx` | `themes` += `'ural'` (default-контекст и рантайм) |
| ui | `src/components/RightMenu.tsx` | пункт `{ id:'ural', icon:'⛰️', labelKey:'menu.themeUral' }` |
| shared | `src/i18n/translations.ts` | ключ `menu.themeUral` в union + 15 локалей (ru/en + тюркские/финно-угорские/uk/zh/hi/be/fr) |
| CSS | `web/src/styles/themes.css` | блок `[data-theme='ural']` (~60 токенов) + `body`/заголовки/`.topbar`/`.card`/`.content`/`.messages`/`.message__bubble`/`.btn--primary`/`.btn--secondary`; `[data-theme='russian']` осветлён |
| CSS | `ui/src/styles/themes.css` | тот же блок `ural` (+`--bubble-*`), `russian` осветлён, opacity флага синхронизирован с web (0.32/0.55/0.60) |
| CSS | `web-features/src/styles/themes.css` | тот же блок `ural`, `russian` осветлён, opacity флага синхронизирован |
| web | `screens/settings/SettingsScreen.tsx` | 4-й пункт «⛰️ Уральская» (малахит + медь + мрамор) |
| web | `screens/profile/ProfileScreen.tsx` | кнопка «⛰️ Уральская» рядом с «🇷🇺 Наша» |
| тесты | `shared/__tests__/types.test.ts` | «4 темы», `ural` 4-я, `THEMES.ural.name === 'Уральская'` |
| тесты | `web/__tests__/components/RightMenu.test.tsx` | «Уральская» в подписях, `menu.themeUral` не течёт сырым ключом |
| тесты | `web/__tests__/stores/uiStore.test.ts` | кейс `setTheme('ural')` |

**«Русская» (осветление):** фон `#161a26 → #1c2130` (`--bg-primary`),
`#1e2432 → #242b3b` (`--bg-secondary`), `#262e40 → #2e374a` (`--bg-tertiary`);
акцент `#c9a227 → #d9b23c` (`--accent`), hover `#e0b830 → #eecb4a`,
`--border-strong` 0.35 → 0.42, `--text-primary/secondary/muted` и драгметаллы
чуть светлее. Флаг-градиент 45° и малахитовые пузыри `--message__bubble`
сохранены.

**Доказательства (локально, 09.12.2026):**

```text
tsc --noEmit  shared / ui / web / web-features → exit 0 (4/4)
pnpm test:shared  → 5 файлов / 98 тестов / 0 failed (было 97, +1)
pnpm test:web     → 77 файлов / 606 тестов / 0 failed (было 605, +1)
build:web         → ✓ built in 9.19s
web-features build → ✓ built in 2.03s
```

**Осталось:** браузерная приёмка владельцем: 4 темы в переключателе,
«Уральская» — малахит/медь/мрамор, контраст; «Русская» светлее, флаг и малахит
на месте.

## Деплой 10.12.2026 — на проде

Батч `405fc3e` → прод (`pre-405fc3e-20261210-151532`, откатные теги
`rollback-20261210-151532`). Образ `balloo/web:local` пересобран
(`COPY --from=builder …/web/dist`, не CACHED), контейнер пересоздан.
Доказательство: в образе `data-theme=ural` найден —
`/usr/share/nginx/html/assets/styles/index-BA1H1i8C.css`.

## Перенос в Done

Приёмка (п.11) вынесена в отдельный тикет
`tickets/active/1796899254-acceptance-batch-405fc3e.md`, раздел 1 (A1–A7).
Тикет закрыт 10.12.2026 и перенесён в `tickets/Done/from_MVP0.5/2026-12-10/`.

### Вне scope (зафиксировано)

- `mobile-android` — RN-фон знает только `russian`; «Уральская» на мобиле покажет
  плоский фон (отдельная задача, если понадобится).
- `desktop` — импортирует web-`themes.css`, подхватит автоматически (в его
  `DesktopSettingsScreen` статический список тем не трогали).
- `web-admin` — свои темы.
