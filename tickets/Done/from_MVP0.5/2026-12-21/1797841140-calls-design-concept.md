# Тикет 1797841140 — Звонки: концептуальное соответствие дизайн-концепции проекта

**Создан:** 21.12.2026 (unix 1797841140)
**Статус:** готов к работе
**Источник запроса:** владелец 21.12.2026 — «админка должна концептуально
соответствовать дизайн концепции всего проекта. как и звонки»; ранее (20.12):
«экран в звонках корявый».

## Постановка

Макеты (источник правды, `KODA.md` §5):

- `mockups/balloo-su/calls.md|html` — список звонков;
- `mockups/balloo-su/active-call.md|html` — активный звонок;
- `mockups/desktop/calls-history.md|html` — история (desktop);
- `mockups/mobile/calls-history.md|html` — история (mobile).

Экраны web: `packages/web/src/screens/calls/CallsScreen.tsx`,
`ActiveCallScreen`, входящий оверлей; админка: раздел «Звонки»
(`web-admin/src/screens/CallsScreen.tsx`, `1797603516`).

Дизайн-концепция — единая система `@balloo/ui` (`chrome.css`): CSS-переменные
тем, стиль кнопок/полей, сетки 4×4 для селекторов.

## Подзадачи

- [x] 1. Сверка экранов звонков с макетами (структура, подписи, состояния:
  исходящий/входящий/активный/завершённый/пропущенный, история). Таблица
  «макет → экран → расхождения» — см. раздел «Сверка с макетами» ниже.
- [x] 2. Привести `CallsScreen`/`ActiveCallScreen`/входящий оверлей к
  макетам и дизайн-системе: инлайн-стили → классы/CSS-переменные;
  состояния пустого списка и ошибки — по макету.
  Доказательство: `grep -n "style={{" packages/web/src/screens/calls/CallsScreen.tsx
  packages/web/src/screens/active-call/ActiveCallScreen.tsx
  packages/web/src/components/call/IncomingCallOverlay.tsx` → пусто (exit 1);
  классы звонков определены в `packages/web/src/styles/design-system.css`
  (блок «Звонки (тик. 1797841140)»): `.page-title/.page-subtitle`,
  `.empty-state*`, `.chip__pictogram`, `.call-overlay*`, `.call-participant*`,
  `.call-pip`, `.call-control*`, `.incoming-call*`; тесты
  `calls.test.tsx`/`active-call.test.tsx`/`incoming-call-overlay.test.tsx`
  проверяют отсутствие `[style]` в разметке экранов.
  Сетка 4×4: в экранах звонков селекторов нет (только 2 кнопки-фильтра и
  модалка «Новый звонок» со списком контактов) — сетку 4×4
  (`theme-picker`/`lang-picker` в `@balloo/ui`) применять не к чему;
  примитивы взяты из той же дизайн-системы (`.btn`, `.chip`, `.avatar--*`,
  `.list__item*`).
- [x] 3. Раздел «Звонки» в админке — в том же проходе, что и `1797841120`
  (единый layout разделов), здесь только звонки.
  Выполнено в проходе `1797841120` (коммит `186f637`):
  `packages/web-admin/src/screens/CallsScreen.tsx` переведён на общий layout
  (`SectionHeader`/`FilterBar`/`TableBlock`/`Pagination` из
  `adminSectionsShared.tsx`) и классы `styles/admin.css`; проверка —
  `pnpm --filter @balloo/web-admin exec tsc --noEmit` exit 0, тесты
  7 файлов / 48 passed, build exit 0.
- [x] 4. Проверка: `tsc --noEmit` → тесты web → `vite build`.
  Доказательство (21.12.2026, полный прогон после всех правок):
  `pnpm --filter @balloo/web exec tsc --noEmit` → `TSC_EXIT=0`;
  `pnpm --filter @balloo/web test` → `Test Files 93 passed (93)`,
  `Tests 741 passed (741)`, `TEST_EXIT=0` (0 failed);
  `pnpm --filter @balloo/web build` → `✓ built in 9.00s`, `BUILD_EXIT=0`.
  Полный вывод — в разделе «Результат».
- [ ] 5. Приёмка владельца: браузерная сверка с макетами.

## Ограничения

- Групповые звонки (`1797603508`, `[~]`) не трогать: ждут coturn/сигнализации.
- Функциональность WebRTC (`1797603501-507`) не ломать: только вёрстка/стили.

## Сверка с макетами (подзадача 1)

Файлы экранов: `packages/web/src/screens/calls/CallsScreen.tsx`,
`packages/web/src/screens/active-call/ActiveCallScreen.tsx`,
`packages/web/src/components/call/IncomingCallOverlay.tsx`.
Стили: `packages/web/src/styles/design-system.css` (блок «Звонки»),
`packages/web/src/styles/chat.css` (`.list__item*`, `.chip*`, `.avatar--*`),
`@balloo/ui` `chrome.css` (`.topbar*`, примитивы).

### `mockups/balloo-su/calls.md|html` → `CallsScreen.tsx`

| Что в макете | Было в web | Исправлено (тик. 1797841140) |
|---|---|---|
| Заголовок `h1.page-title` 28px/800 + `p.page-subtitle` 16px, отступы 16/32 | Классы `.page-title`/`.page-subtitle` в CSS web **не были определены** (только в `mockups/assets/common.css`) → рендерился дефолтный `h1`; отступы — инлайном | Классы определены в `design-system.css` (порт из `common.css:1660-1671`); инлайн-стили убраны |
| Кнопки быстрого звонка 📞 (primary) / 📹 (secondary) — `btn btn--icon` | Две группы кнопок с инлайн-стилями `padding/fontSize`; фильтр 📞/📹 без `btn--icon` | `.calls-filters` + `btn btn--icon`, `aria-pressed`; группа действий экрана («Позвонить/Что это?/Проверить оборудование» — тик. 1795683301) — `.calls-actions` |
| Элемент списка: `.avatar--sm.avatar--bordered.avatar--ctx-contact` + `.list__item-body` + `.list__item-title`/`__subtitle` | `.avatar--sm avatar--bordered` без `--ctx-*`, инлайн `clipPath`/`img`-стили; инфо-блок с инлайн `flex/minWidth/fontSize`; вместо `.list__item-body` — `div` | Классы макета 1:1, `img` внутри `.avatar__inner` (стили `.avatar__inner img` из `design-system.css`) |
| Chip статуса: `.chip.chip--accent/--danger.chip--pictogram` + внутри круг 20×20 с ✓/✕ | Только `span.chip.chip--pictogram` с инлайн-фоном `#2db84d`/`#e74c3c`, `#fff` | `.chip--accent`/`.chip--danger` + `.chip__pictogram` (фон `var(--accent)`/`var(--danger)`, текст `var(--accent-text)`/`#fff`) |
| Подзаголовок: `📹 Видео • Принятый • 12:30 • 0:45:23`; вчера — `Вчера`, раньше — `15.07` | Длительность `M:SS` (`0:45`), время всегда `HH:MM` даже для вчерашних/старых | `formatDuration` → `H:MM:SS`; `formatWhen` → сегодня `HH:MM`, вчера `Вчера`, иначе `DD.MM` |
| `title` пиктограммы: Принятый / Пропущенный / Исходящий | Всегда «Принятый» для принятых (и для исходящих) | По направлению: Пропущенный / Принятый / Исходящий |
| Пустое состояние (требование U5 тик. 1795683301, не в самом макете): объяснение + призыв к действию | Инлайн-стили на каждом узле (`border`, `fontSize`, `marginInline`…) | `.empty-state.empty-state--centered`, `.empty-state__animation/__title/__subtitle/__actions` |
| Ошибка загрузки | Серая строка «Не удалось загрузить звонки», без действия | `.empty-state--error` (рамка/фон `--danger`/`--danger-bg`), `role="alert"`, кнопка «Повторить» (`loadCalls(page, filter)`) |
| Список: `.list` без доп. стилей | `.list` + инлайн `display:flex;flexDirection:column;gap:8px` | Чистый `.list` (`.list__item` уже даёт разделитель `border-bottom`) |

Оставшиеся расхождения (не входили в вёрстку / требуют решения — см.
«Проблемы и решения»): пагинация (`page`/`limit=50` без кнопок
перелистывания — в макете её нет), фильтры по статусу/направлению
(в макете desktop-узла есть, в web — только аудио/видео), клик по строке →
перезвонить (в макете «Перезвонить — клик на элемент истории», в web строка
не кликабельна; см. вопрос 3).

### `mockups/balloo-su/active-call.md|html` → `ActiveCallScreen.tsx`

| Что в макете | Было в web | Исправлено |
|---|---|---|
| `.call-overlay` (flex-колонка: header → main speaker `flex:1` → controls), `.call-overlay__header`, `.call-overlay__timer`, `.call-participant__video[--speaking]`, `.call-participant__name`, `.call-overlay__controls`, `.call-control--mute/--video/--screen/--hangup` | **Ни один из этих классов в CSS web не был определён** — экран рендерился «голой» разметкой без раскладки и цветов (жалоба владельца «экран в звонках корявый») | Весь блок классов портирован в `design-system.css` из `mockups/assets/common.css:1355-1446` + `active-call.html` (flex-колонка, header, speaker `flex:1`, controls, октагон-кнопки `clip-path: var(--octagon-clip)`) |
| Хедер: аватар-октагон `avatar--sm avatar--bordered avatar--status-busy avatar--ctx-contact`, имя + таймер (`call-overlay__timer`) под именем; справа чипы + `btn btn--tertiary` «Завершить» | Самодельный круг `call-header__group-avatar` (без CSS), заголовок «Видеозвонок — Имя» в `call-header__title`, кнопка `btn--danger` | `.call-overlay__header` / `.call-overlay__peer` / `.call-overlay__peer-name` / `.call-overlay__timer`; аватар-октагон; чип типа (`📹 Видео`/`📞 Аудио`) и `chip chip--warning` «⚠ …» при `statusMessage` (в т.ч. «Плохая связь — видео отключено» от монитора качества); кнопка `btn btn--tertiary` («Завершить» / «Отменить» для исходящего `ringing`) |
| Главный говорящий: `call-participant__video--speaking` (accent-рамка), без видео — аватар `avatar--lg` (в html — 120px), имя + «говорит 🎤» | Класс `call-participant__avatar-lg` (не существует), рамка говорящего не подсвечивалась, инлайн-стили на `<video>` | `.call-main-speaker` (flex:1), `.call-participant__video` + `--speaking` (accent-рамка + glow), `.call-participant__video-el`; без видео — `avatar avatar--xl avatar--bordered avatar--ctx-contact`; подписи `.call-participant__name` / `__speaking` |
| Своё видео — PiP-окном | Инлайн-стили (`position/right/bottom/width/height/background:#000`) | `.call-pip` + `.call-pip__video` (переменные темы) |
| Controls: `call-control--mute`, `--video`, `--screen`, `--hangup` (danger); в мобильном макете — `--active` + `opacity .5` | `call-control` без модификаторов, завершение — `call-control--danger` (не существует); `call-control--active` не определён | Модификаторы макета (`--mute/--video/--screen/--hold/--hangup`) + `.call-control--active` (opacity .55), `aria-pressed`, `:focus-visible` |
| Таймер `00:00` | `MM:SS` | `MM:SS` до часа, `H:MM:SS` после |

Оставшиеся расхождения (осознанно, вне задачи — см. «Проблемы и решения»):
макет `active-call` — **групповой** звонок (полоса участников 120×90,
чип «5 участников», кнопки «⏺ Запись»/«Демонстрация экрана» в topbar,
«Свернуть» в мобильном); в web — звонок 1-на-1, групповые ждут
`1797603508` (coturn). Полосу участников и запись не добавлял.
Кнопка «Демонстрация экрана» у нас в контролах (как в макете controls и
мобильном), а не в topbar. Кнопка паузы (`--hold`, тик. 1797603505) —
дополнение к макету, стилизована под ту же октагон-кнопку.

### `mockups/desktop/calls-history.md|html` → `CallsScreen.tsx`

| Что в макете | Было в web | Исправлено |
|---|---|---|
| Titlebar/statusbar/phone-frame, sidebar с фильтрами (Все звонки / 📞 Аудио / 📹 Видео / ✅ Принятые / ❌ Пропущенные), счётчик «5 звонков» | В web нет (узловой desktop-макет Electron; для web источник — `balloo-su/calls.html`) | Не делалось: в web-экране только переключатели типа 📞/📹 (`.calls-filters`), фильтров по статусу/направлению и счётчика нет — вопрос владельцу (вопрос 1) |
| Карточки списка (`.list__item`, аватар sm, `.list__item-body`, chip--pictogram) | как в `calls.html` | Приведено в `CallsScreen` (см. таблицу выше) |

### `mockups/mobile/calls-history.md|html` → `CallsScreen.tsx` (адаптив)

| Что в макете | Было в web | Исправлено |
|---|---|---|
| Заголовок 20px/800, подзаголовок 13px, отступы 16px | Классы `.page-title`/`.page-subtitle` не определены | `@media (max-width: 768px)` для `.page-title` (20px) и `.page-subtitle` (13px) — как в макете |
| Кнопки 📞/📹 — `btn btn--icon` | инлайн `padding/fontSize` | `.calls-filters` + `btn--icon` |
| Список звонков | как в web | см. таблицу `calls.html` |
| Phone-frame, tabbar (Звонки активна) | — | Относится к мобильному узлу (Expo `packages/mobile-android`), не web — не делалось |
| Call Overlay (header с «Свернуть», participants, controls) | `ActiveCallScreen` | Классы макета применены; «Свернуть»/participants — групповые, не делались (см. выше) |

### Входящий звонок (`IncomingCallOverlay.tsx`, тик. 1797603503)

| Что в макете | Было в web | Исправлено |
|---|---|---|
| Отдельного макета нет (в `calls.md` только WS `call:incoming`) | 100% инлайн-стилей: фон `rgba(0,0,0,0.75)`, окно `var(--bg-primary, #1c1c24)`, круглый аватар 88px, кнопки с захардкоженными `#e74c3c`/`#2db84d` | `.incoming-call` (фон `var(--bg-overlay)`), `.incoming-call__dialog` (glassmorphism: `--bg-glass`, `--blur`, `--border-strong`, `--shadow-glass`), аватар-октагон `avatar avatar--lg avatar--bordered avatar--ctx-contact`, кнопки `.btn.btn--danger.btn--lg` / `.btn.btn--primary.btn--lg`; инлайн-стилей нет, `[style]`-узлов — 0 (тест) |

## Проблемы и решения

1. **Классы звонков не были определены в CSS web.** `ActiveCallScreen` и
   `CallsScreen` рисовали классы `.call-overlay`, `.call-header*`,
   `.call-main-speaker`, `.call-participant*`, `.call-controls`,
   `.call-control--danger`, `.page-title`, `.page-subtitle`, `.chip--pictogram`,
   `.empty-state*`, которых не было ни в `design-system.css`/`chat.css`, ни в
   `@balloo/ui`. Отсюда «корявый экран» (жалоба владельца 20.12). Решение:
   портировать блок из `mockups/assets/common.css` (источник правды) и
   `active-call.html` в `packages/web/src/styles/design-system.css`
   (блок «Звонки (тик. 1797841140)»); `packages/ui` не трогали (ограничение
   задачи — правки только в `packages/web`).
2. **`.page-title`/`.page-subtitle` теперь определены глобально.**
   Их используют и другие экраны web (`InvitesScreen`, `BotsScreen`,
   `FeaturesListScreen`, `DocsScreen`, `MyDevicesScreen`, `blog-landing/*`,
   `VersionDetailScreen`, `FeatureDetailScreen`, `FeatureCreateScreen`,
   `JoinInviteScreen`, `BlogSubscribeScreen`). До правки заголовок был
   браузерным `h1` (≈2em/700), теперь — 28px/800 с `margin-bottom:16px`,
   подзаголовок — 16px `--text-secondary` с `margin-bottom:32px` (по макету
   `common.css:1660-1671`). Это намеренное приведение к макету, но визуально
   затронет и другие экраны — стоит учесть на приёмке (вопрос 4).
3. **`CallsInfoModal` описывает фильтры, которых нет.** В тексте модалки
   «Что это?»: «Кнопки над списком переключают вид: все звонки, пропущенные,
   входящие, исходящие. Список листается постранично — внизу кнопки
   перелистывания». Фактически: фильтр только 📞/📹 (тип), пагинации в UI нет
   (`limit=50`). Текст модалки — из тик. 1795683301; менять его без решения
   владельца не стал (вопрос 2).
4. **Расхождение «макет active-call = групповой звонок, web = 1-на-1».**
   Макет `active-call.html` — групповой («Групповой звонок — Команда
   разработки», «5 участников», полоса участников 120×90, запись, «Свернуть»).
   Групповые звонки — тик. `1797603508` (`[~]`, ждут coturn/сигнализации),
   по ограничению не трогал. Вёрстку 1-на-1 привёл к той же системе классов
   (`.call-participant__video`, `.call-overlay__controls` и т.д.), чтобы
   групповой экран потом собирался из этих же блоков.
5. **Кнопка «⏺ Запись» (макет, v2) не реализована** — в макете помечена
   «(v2)», API `POST /api/calls/:id/record` — v2. Не делал.
6. **Мобильный макет — отдельный узел (Expo).** `mockups/mobile/calls-history.html`
   содержит phone-frame/tabbar — это `packages/mobile-android`, не web.
   Из него в web перенесены только адаптивные размеры заголовков.
7. **Desktop-макет — узел Electron.** Боковая панель фильтров
   (`mockups/desktop/calls-history.html`) — часть desktop-узла; в web
   источник правды `mockups/balloo-su/calls.html`. Вопрос владельцу — нужны
   ли фильтры по статусу/направлению в web (вопрос 1).
8. **Тесты.** Изменение DOM (появление `avatar__inner`, `.chip__pictogram`,
   `role="button"` у кнопок, `aria-pressed`) не сломало существующие тесты
   `calls.test.tsx` (91 файл / 727 тестов проходили после правки кода).
   Добавлены осмысленные проверки: отсутствие инлайн-стилей, классы макета,
   формат длительности `H:MM:SS`, ошибка с «Повторить», новые
   `active-call.test.tsx` (6 тестов) и `incoming-call-overlay.test.tsx`
   (4 теста). Итог: 93 файла / 741 тест, 0 failed.
9. **Сетка 4×4.** В экранах звонков селекторов нет (только 2 кнопки-фильтра
   📞/📹 и модалка выбора контакта) — применять сетку 4×4 не к чему.
   Примитивы (кнопки, чипы, аватары-октагоны, списки) — из общей системы.

## Вопросы владельцу

1. Нужны ли в web-экране «Звонки» фильтры по направлению/статусу
   (Все / Аудио / Видео / Принятые / Пропущенные — как в
   `mockups/desktop/calls-history.html`) и счётчик звонков? Сейчас в web
   только переключатели типа 📞/📹 (как в `balloo-su/calls.html`).
2. `CallsInfoModal` («Что это?») обещает фильтры «все/пропущенные/входящие/
   исходящие» и кнопки перелистывания страниц — их нет. Что делаем: добавить
   фильтры/пагинацию или поправить текст модалки?
3. В макете `calls.md`: «Перезвонить — клик на элемент истории → новый
   звонок». В web строка истории не кликабельна (только hover-подсветка).
   Делать ли перезвон по клику на строку (и по какому типу — как в записи)?
4. Глобальные `.page-title`/`.page-subtitle` (порт из макета) меняют вид
   заголовков и на других экранах web (invites, bots, features, docs,
   my-devices, blog-landing, history). Подтвердите, что это ожидаемо, или
   ограничить стиль только экраном звонков.
5. Нужно ли в `ActiveCallScreen` добавить кнопку «Запись» (в макете v2) и
   вынести «Демонстрацию экрана» в шапку, как в `active-call.html`, или
   оставить в нижних контролах (как сейчас и в мобильном макете)?

## Результат

Выполнено: подзадачи 1, 2, 4 (п. 3 — другой исполнитель, п. 5 — приёмка
владельца).

Изменённые файлы:
- `packages/web/src/styles/design-system.css` — блок «Звонки (тик.
  1797841140)»: `.page-title`/`.page-subtitle` (+мобильные размеры),
  `.empty-state*`/`.empty-state--error`, `.chip__pictogram`, `.calls-actions`/
  `.calls-filters`, `.call-overlay*`, `.call-main-speaker`, `.call-participant*`,
  `.call-pip*`, `.call-control*`, `.incoming-call*`, адаптив ≤480px;
- `packages/web/src/screens/calls/CallsScreen.tsx` — классы макета вместо
  инлайн-стилей, `formatDuration` (H:MM:SS), `formatWhen` (сегодня/Вчера/DD.MM),
  `StatusPictogram` по направлению (Принятый/Пропущенный/Исходящий), пустое
  состояние и ошибка на `.empty-state*` + «Повторить»;
- `packages/web/src/screens/active-call/ActiveCallScreen.tsx` — разметка на
  классы макета (`.call-overlay__header`, `.call-overlay__controls`,
  `.call-participant__video--speaking`, `.call-control--mute/--video/--screen/
  --hold/--hangup`, `.call-pip`), аватар-октагон, чип типа и `chip--warning`
  для `statusMessage`; логика WebRTC/callEngine не менялась;
- `packages/web/src/components/call/IncomingCallOverlay.tsx` — классы
  `.incoming-call*`, `.btn`, аватар-октагон; инлайн-стилей нет;
- `packages/web/src/__tests__/screens/calls.test.tsx` — +4 проверки (классы
  макета/нет инлайн-стилей, формат подзаголовка H:MM:SS, ошибка с
  «Повторить», классы определены в CSS);
- `packages/web/src/__tests__/screens/active-call.test.tsx` — новый файл,
  6 тестов;
- `packages/web/src/__tests__/components/incoming-call-overlay.test.tsx` —
  новый файл, 4 теста.

Проверки (21.12.2026, фактический вывод):

```
$ pnpm --filter @balloo/web exec tsc --noEmit
TSC_EXIT=0

$ pnpm --filter @balloo/web test
 Test Files  93 passed (93)
      Tests  741 passed (741)
   Start at  20:49:27
   Duration  23.10s (transform 14.67s, setup 38.40s, collect 59.10s, tests 57.78s, environment 107.06s, prepare 24.20s)
TEST_EXIT=0

$ pnpm --filter @balloo/web build
dist/assets/chunks/ChatViewScreen-BJTje6Yq.js              112.81 kB │ gzip: 31.64 kB │ map: 418.39 kB
dist/assets/chunks/PairScanScreen-CvNqagMR.js              135.54 kB │ gzip: 49.26 kB │ map: 419.95 kB
dist/assets/chunks/react-vendor-HNo2b72d.js                203.73 kB │ gzip: 65.51 kB │ map: 773.25 kB
dist/assets/index-CmxjFjr_.js                              298.09 kB │ gzip: 96.19 kB │ map: 946.48 kB
✓ built in 9.00s
BUILD_EXIT=0
```

Примечание: до правок тесты web — 91 файл / 727 тестов; после — 93 файла /
741 тест (добавлены 2 новых файла тестов и 4 проверки в `calls.test.tsx`),
0 failed.

## Критерии готовности

- [x] Таблица «макет → экран → расхождения» заполнена (раздел «Сверка с
  макетами»).
- [x] Вёрстка приведена к макетам; тесты и сборка зелёные; вывод приложен
  (раздел «Результат»).
