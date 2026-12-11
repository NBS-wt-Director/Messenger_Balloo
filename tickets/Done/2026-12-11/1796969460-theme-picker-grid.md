# Тикет 1796969460 — Переключатель цветовых тем: сетка 3×3

**Создан:** 11.12.2026 (unix 1796969460)
**Статус:** в работе (сессия 11.12.2026, вечер)
**Источник запроса:** команда владельца в чате, 11.12.2026 («МЕТА-ТИКЕТ:
создать 2 тикета», тикет B); запись — `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §25

## Цель

Заменить текущее подменю выбора тем (кнопки-строки, 4 темы) на сетку 3×3 во
всех местах, где есть выбор темы. Меняется **только UI выбора**, текущее API
переключения тем сохраняется.

## Требуемая раскладка (от владельца, дословно)

```text
1 ☀️ Светлая    2 🌙 Тёмная     3 🕐 (неактивна, mvp2)
4 🇷🇺 Наша      5 ⋯             6 ⋯
7 ⛰️ Уральская  8 ⋯             9 ⋯
```

| Ячейка | Содержание |
|---|---|
| 1 | ☀️ Светлая |
| 2 | 🌙 Тёмная |
| 3 | Неактивная, тема не создана (mvp2) — placeholder под 4 темы «время суток / время года»; иконку подобрать самому |
| 4 | 🇷🇺 Наша |
| 7 | ⛰️ Уральская |
| 5, 6, 8, 9 | **Одна** большая кнопка «Больше тем» (иконка «три точки»), занимает все четыре ячейки; открывает модальное окно выбора платной/кастомной темы. До mvp2 — стандартная заглушка («скоро») |

## Требования

- Вставить меню **везде, где сейчас есть выбор темы** (найти все места).
- Сетка адаптивная: 3 колонки на десктопе, корректно сжимается на мобилке.
- Сохранить текущее API переключения тем — меняется только UI выбора.
- Иконку ячейки 3 и вид заглушки модалки — на усмотрение исполнителя,
  **согласовать с владельцем перед реализацией**.

## Найденные факты (замеры, 11.12.2026, сессия)

Разведка выполнена grep'ами по репозиторию (`useUIStore|setTheme`,
`ThemeSwitcher`, `menu.theme*`, `'ural'`):

**API переключения (не меняется):**
- `packages/ui/src/store/uiStore.ts`: `type Theme = 'dark' | 'light' | 'russian' | 'ural'`,
  `setTheme: (theme: Theme) => void`; хранится в Zustand + cookie `balloo-theme`
  (`THEME_COOKIE`, `packages/ui/src/utils/cookieUtils.ts:71`), дефолт — `russian`.
- Дублирование типа: `packages/shared/src/constants/themes.ts` (`THEME_IDS`),
  `packages/shared/src/__tests__/types.test.ts` (4 темы).
- `packages/web/src/store/{uiStore,authStore}.ts` — реэкспорты `@balloo/ui`.
- Desktop (`packages/desktop`) — использует `@balloo/web`-компоненты через
  `@balloo/web/components/providers`; своего UI выбора тем нет (только IPC-
  переключатель dark в main.ts, не сетка).

**Места выбора темы (UI), найдено 4:**

| # | Место | Что сейчас | Пакет |
|---|---|---|---|
| 1 | `packages/ui/src/components/ThemeSwitcher.tsx` | 4 иконки-кнопки в ряд; рендерится из `packages/web/src/components/topbar/TopBar.tsx:63` (TopBar в web **никем не импортируется** — живая шапка это `AppTopbar` → `Topbar` из `@balloo/ui`) | ui |
| 2 | `packages/ui/src/components/RightMenu.tsx:295–311` (блок «Тема») | подменю из 4 кнопок-строк `right-menu__subitem`; рендерится единой шапкой `Topbar` → значит есть во всех узлах: web, web-admin, web-features (history/download шапки не используют) | ui |
| 3 | `packages/web/src/screens/settings/SettingsScreen.tsx:27–114` (`AppearanceSettingsScreen`) | 4 кнопки-строки с чипом «Активна» | web |
| 4 | `packages/web/src/screens/profile/ProfileScreen.tsx:403–408` | 4 кнопки-строки `btn btn--secondary btn--sm` | web |

Вне объёма (зафиксировано, не меняем):
- `packages/mobile-android/src/screens/SettingsScreen.tsx:160` — 3 темы
  (dark/light/russian, без ural), React Native: сетка CSS-grid там неприменима,
  `@balloo/ui` мобильным не подключается;
- `packages/desktop/src/renderer/src/screens/DesktopSettingsScreen.tsx:17` —
  статичный `select` с 3 темами;
- `packages/web/src/screens/shared/BanAppealScreen.tsx:22` — только читает
  `setTheme` из стора, UI выбора нет;
- web-history / web-download — UI выбора темы нет (grep по `src/` пустой).

**i18n:** ключи `menu.themeDark|themeLight|themeRussian|themeUral`
(`packages/shared/src/i18n/translations.ts:3474–3558`), `settings.theme`
(строка 1743). Тест `packages/web/src/__tests__/components/RightMenu.test.tsx:125–172`
проверяет подписи «Тёмная/Светлая/Наша/Уральская» и переключение «Светлая» →
`useUIStore.getState().theme === 'light'`.

**Макеты:** сетки 3×3 в `mockups/` НЕТ — макеты описывают 3 темы
(`mockups/mobile/right-menu.md:53`, `balloo-su/profile.md:66` — «3 кнопки»);
раскладка 3×3 задана решением владельца 11.12 (дословно в разделе «Требуемая
раскладка» выше) и старше макетов как источник UI-решения этого тикета.

## Подзадачи

- [x] 1. Разведка — выполнена, факты выше (grep по `useUIStore|setTheme`,
      `ThemeSwitcher`, `menu.theme*`, `'ural'`; 4 живых места + 2 вне объёма).
- [x] 2. ~~Согласование иконки ячейки 3 и вида заглушки~~ — **снята решением
      владельца 11.12.2026** (`with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §26 п.6):
      делать на усмотрение исполнителя. Принято: 🕐 + `disabled` для ячейки 3;
      заглушка — модалка «Больше тем / Скоро» порталом в `document.body`.
- [x] 3. Компонент `packages/ui/src/components/ThemePickerGrid.tsx` —
      сетка `repeat(3, minmax(0,1fr))`, позиции ячеек задаются явно
      (`grid-column`/`grid-row`), адаптив за счёт `minmax(0,1fr)`; компактный
      вид `compact` для шапки.
- [x] 4. Кнопка «Больше тем» — `gridColumn: '2 / span 2'`,
      `gridRow: '2 / span 2'` (ячейки 5/6/8/9) + заглушка-модалка «Скоро».
- [x] 5. Старые кнопки заменены во всех 4 живых местах: `RightMenu` (подменю
      «Тема»), `web/settings/SettingsScreen` (Оформление), `web/profile/
      ProfileScreen`, `ui/ThemeSwitcher` (компактная сетка).
- [x] 6. Тесты: `packages/web/src/__tests__/components/ThemePickerGrid.test.tsx`
      (9 тестов) + обновлён `RightMenu.test.tsx` (выбор темы через ячейку 1).
- [x] 7. Проверки: `tsc --noEmit` по `ui`, `shared`, `web`, `web-admin`,
      `web-features`, `web-history`, `web-download` — exit 0; `@balloo/web
      test` — 629/629; `@balloo/web build` — exit 0; `check-i18n.cjs` — 0
      расхождений.

## Критерии готовности

| Критерий | Чем доказывается |
|---|---|
| Все места выбора темы используют сетку 3×3 | grep-отчёт «старых кнопок не осталось» + скриншот/тест на каждое место |
| Ячейка 3 неактивна, 5/6/8/9 — одна кнопка | тест на `disabled` и на `colSpan`/`rowSpan` |
| «Больше тем» до mvp2 открывает заглушку «скоро» | тест рендера модалки |
| Адаптив | скриншоты/тест на 3 колонки и на сжатие |
| API переключения не изменилось | diff без правок сигнатур + тесты на переключение |
| Иконка ячейки 3 и заглушка согласованы | ответ владельца в `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` |
| Сборка и тесты зелёные | вывод `tsc --noEmit`, `pnpm test`, `vite build` |

## Проблемы и решения

1. **Тест сетки не мог прочитать CSS-контракт.** jsdom не применяет CSS-файлы,
   `getComputedStyle(grid).gridTemplateColumns` → пустая строка (первый прогон:
   1 failed). Решение: 3-колоночный контракт проверяется по исходнику
   `packages/ui/src/styles/chrome.css` (`readFileSync(resolve(process.cwd(),
   '../ui/src/styles/chrome.css'))`) + позиции ячеек по инлайн-`gridColumn`/
   `gridRow`. Второй прогон упал на `new URL(..., import.meta.url)` в jsdom
   (`The URL must be of scheme file`) — заменено на `resolve(process.cwd())`.
2. **`ThemeSwitcher` был мёртвым кодом** (его `TopBar.tsx` в web никем не
   импортируется; живая шапка — `AppTopbar` → `Topbar` из `@balloo/ui`).
   Компонент оставлен как публичный экспорт, но теперь рисует ту же сетку в
   компактном виде — второго вида выбора темы в коде нет.
3. **Макеты описывают 3 темы и не содержат сетки 3×3.** Раскладка задана
   решением владельца 11.12.2026 (дословно в шапке тикета) — она и принята за
   источник UI-решения; макеты не правились (вне задачи).

## Результат

**Выполнено 11.12.2026.** Доказательства — вывод команд:

```text
$ pnpm --filter @balloo/ui exec tsc --noEmit          → (пусто, exit 0)
$ pnpm --filter @balloo/shared exec tsc --noEmit      → SHARED_EXIT=0
$ pnpm --filter @balloo/web exec tsc --noEmit         → EXIT=0
$ for p in web-admin web-features web-history web-download; do tsc --noEmit; done
                                                       → EXIT=0 (все четыре)
$ pnpm --filter @balloo/web exec vitest run \
    src/__tests__/components/ThemePickerGrid.test.tsx \
    src/__tests__/components/RightMenu.test.tsx
  ✓ ThemePickerGrid.test.tsx (9 tests) 212ms
  ✓ RightMenu.test.tsx (16 tests) 630ms
  Test Files  2 passed (2) / Tests  25 passed (25)
$ pnpm --filter @balloo/web test
  Test Files  79 passed (79) / Tests  629 passed (629)   (18.15s)
$ pnpm --filter @balloo/web build
  dist/assets/index-CUpzPcon.js  270.52 kB │ gzip: 87.83 kB
  ✓ built in 7.92s   → WEB_BUILD_EXIT=0
$ node scripts/check-i18n.cjs
  словарь: 189, TranslationKey: 189, использовано: 141
  в словаре, но нет в TranslationKey: 0
  в TranslationKey, но нет в словаре: 0
  использованы в коде, но не определены: 0
```

grep-отчёт «старых кнопок-строк не осталось»:

```text
$ grep -rn "Тёмная</button>|Светлая</button>|Российская</button>|Уральская</button>" \
    packages --include=*.tsx | grep -v node_modules | grep -v dist
(пусто)
$ grep -rln "ThemePickerGrid" packages --include=*.tsx | grep -v node_modules | grep -v dist
packages/ui/src/components/ThemeSwitcher.tsx
packages/ui/src/components/RightMenu.tsx
packages/ui/src/components/ThemePickerGrid.tsx
packages/web/src/screens/settings/SettingsScreen.tsx
packages/web/src/screens/profile/ProfileScreen.tsx
packages/web/src/__tests__/components/ThemePickerGrid.test.tsx
```

Изменённые файлы: `packages/ui/src/components/ThemePickerGrid.tsx` (новый),
`packages/ui/src/components/ThemeSwitcher.tsx`, `packages/ui/src/components/
RightMenu.tsx`, `packages/ui/src/index.ts`, `packages/ui/src/styles/chrome.css`,
`packages/shared/src/i18n/translations.ts` (3 ключа: `menu.moreThemes`,
`menu.themeSoon`, `menu.themeSoonHint`), `packages/web/src/screens/settings/
SettingsScreen.tsx`, `packages/web/src/screens/profile/ProfileScreen.tsx`,
`packages/web/src/__tests__/components/RightMenu.test.tsx` +
новый `ThemePickerGrid.test.tsx`.

**Не проверялось:** визуальный вид в браузере (скриншот) — прод/дев-сервер в
этой сессии не поднимался; проверка ограничена тестами, `tsc` и `vite build`
(§0 п.5: минимальный честный набор на этой машине). Мобильное приложение
(React Native) и статичный `select` в desktop — вне объёма, зафиксировано выше.
