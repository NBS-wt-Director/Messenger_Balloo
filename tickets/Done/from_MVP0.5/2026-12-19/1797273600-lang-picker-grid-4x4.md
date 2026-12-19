# Тикет 1797273600 — Селектор языка: сетка 4×4 во всех местах

**Создан:** 14.12.2026 (unix 1797273600)
**Статус:** в работе
**Источник:** задача владельца 14.12.2026: «перестроить селектор языка (во
всех местах один). Квадрат 4 на 4:
`1 2 3 4 / 5 6 7 8 / 9 а б в / г д е ё`, где 9–в — языки, г — промотать
список назад, ё — промотать вперёд (закольцевать все языки), д и е — одна
сплошная кнопка «что это?» с предупреждением, что переводы пока не полные».

## Цель

Единый селектор языка — сетка 4×4 (по образцу сетки тем 3×3, тик. 1796969460)
во всех местах web-семейства, где сейчас выбор языка разнороден.

## Найденные факты

| № | Факт | Путь:строка |
| --- | --- | --- |
| F1 | `LanguageSwitcher` — дропдаун-список 20 строк (используется в TopBar web) | `packages/ui/src/components/LanguageSwitcher.tsx` |
| F2 | `RightMenu` — подменю языка, список 20 `.right-menu__subitem` (общее меню всех узлов) | `packages/ui/src/components/RightMenu.tsx:260–274` |
| F3 | `ProfileScreen` — `<select>` с optgroup только из 10 языков; зовёт `authStore.setLanguage` (cookie + кэш user, но НЕ `useUIStore` → интерфейс не переключается) | `packages/web/src/screens/profile/ProfileScreen.tsx:409–433` |
| F4 | `SettingsScreen` (вкладка «Язык») — `<select>` мёртвый (не связан со стором) + карточки групп | `packages/web/src/screens/settings/SettingsScreen.tsx:57–125` |
| F5 | Прецедент: `ThemePickerGrid` — сетка 3×3 в `@balloo/ui`, встроена в RightMenu/Profile/Settings | `packages/ui/src/components/ThemePickerGrid.tsx` |
| F6 | Контракт — 20 языков `SUPPORTED_LANGUAGES` | `packages/ui/src/store/uiStore.ts:33–54` |

## Дизайн (решение владельца 14.12.2026)

Сетка 4×4, 16 ячеек:

```text
1  2  3  4     строки 1–3: 12 языковых ячеек — окно из 20 контрактных
5  6  7  8     языков (по 12 на экран), прокрутка ЗАКОЛЬЦОВАННАЯ
9  а  б  в     (г → назад, ё → вперёд, шаг — 1 язык)
г  [д-е]  ё    строка 4: г — прокрутка назад; д+е — ОДНА сплошная кнопка
               «Что это?» (открывает окно описания + предупреждение, что
               переводы пока не полные); ё — прокрутка вперёд
```

- Окно при открытии начинается с текущего языка (текущий язык — ячейка 1).
- API переключения прежний: `setLanguage` из общего стора `@balloo/ui`
  (Zustand + cookie `.balloo.su`). Компонент отвечает только за UI.
- Модалка «Что это?» — портал в `document.body` (прецедент багрепорта и
  «Больше тем»: у `.topbar` backdrop-filter — containing block для fixed).

## Подзадачи

- [x] 1. Ключи перевода в `@balloo/shared`: `menu.langWhatIs`,
      `menu.langWhatIsText`, `menu.langPartial`, `menu.langBack`,
      `menu.langForward` (локалей две ru/en — прецедент `menu.moreThemes`)
- [x] 2. `LanguagePickerGrid` в `@balloo/ui` + стили `.lang-picker` в
      `chrome.css` + экспорт из `index.ts`
- [x] 3. Встроить сетку: `LanguageSwitcher` (дропдаун), `RightMenu`
      (подменю языка), web `ProfileScreen` (вместо select — заодно починен
      рассинхрон F3), web `SettingsScreen` (вместо мёртвого select)
- [x] 4. Тесты: новый `LanguagePickerGrid.test.tsx` (по образцу
      `ThemePickerGrid.test.tsx`) + правка двух тестов языка в
      `RightMenu.test.tsx`
- [x] 5. Проверки: `tsc --noEmit` (shared, ui, web), vitest затронутых тестов
- [x] 6. Коммит/деплой — по команде владельца — выполнено: коммит `c9e2172`,
      деплой `e7c2747` (батчи C–G подтверждены, тикет `1797271200`);
      правки приёмки 15.12.2026 (дубль «Язык» в меню — `c7739f0`) ждут
      следующего деплоя

## Вне рамок (другой стек, отдельно)

- `mobile-android` (React Native — DOM-сетку не рендерит, свой экран языка);
- `desktop` `DesktopSettingsScreen` (хардкод-список ru/en/zh/fr из своего
  мокапа). Скажутся владельцу отдельно.

## Критерии готовности

1. Во всех местах web-семейства (TopBar-дропдаун, правое меню, профиль,
   настройки) язык выбирается ОДНОЙ сеткой 4×4: 12 языков + г/ё (кольцевая
   прокрутка всех 20) + сплошная кнопка «Что это?» с предупреждением.
2. Проверки п.5 зелёные.

## Результат

### 14.12.2026 — реализация

Создан `LanguagePickerGrid` (`packages/ui/src/components/LanguagePickerGrid.tsx`):
сетка 4×4 — 12 языковых ячеек (окно из 20, кольцевая прокрутка г/ё шагом в один
язык, старт с текущего языка), ячейки д+е — одна сплошная кнопка «Что это?»
(портал-модалка с бейджем «Переводы пока не полные»). Сетка встроена в
`LanguageSwitcher` (дропдаун шапки), `RightMenu` (подменю), web `ProfileScreen`
(вместо select на 10 языков с рассинхроном F3) и web `SettingsScreen` (вместо
мёртвого select).

Проверки (выводы команд):

- `tsc --noEmit` — shared, ui, web: exit 0 (без вывода).
- vitest web: `LanguagePickerGrid.test.tsx` (11) + `RightMenu.test.tsx` (16) +
  `ThemePickerGrid.test.tsx` (9) — 36 passed; smoke/profile — 13 passed.
- vitest shared: 98 passed (5 файлов).
- `node scripts/check-i18n.cjs`: «в словаре, но нет в TranslationKey: 0;
  в TranslationKey, но нет в словаре: 0; использованы в коде, но не
  определены: 0».
- `vite build` (web): ✓ built in 9.03s (exit 0).

Уровень «продукт» (живой браузер) — за владельцем при приёмке.

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен, остаток —
> только браузерная приёмка; перенесён в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1.5).
> Тикет перенесён в `tickets/Done/from_MVP0.5/2026-12-19/`.
