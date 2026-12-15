Тип: ДЕБАГ

# Дебаг-тикет DBG___-web-chrome-scroll-regress — web: пропали прокрутка, шапка/подвал/левая панель на части экранов

**Создан:** 13.12.2026 (unix 1797145000)
**Статус:** закрыт 13.12.2026 — деплой `9d5b7ff` подтверждён (вывод сервера +
read-only curl + приёмка владельца «пока принимаю», запись в
`ручная_приёмка.md` п. 1.36–1.38). Хвост: аватарка сайдбара не кликабельна →
тикет `1797186282-sidebar-avatar-profile`.
**Источник:** приёмка владельца 13.12.2026 после деплоя `64f2b51`:
«в целом принимаю, но: опять исчезла прокрутка. сколько можно? критическая
ошибка рендеринга в !нескольких! (сама разберись в каких) экранах узла web.
отсутствуют и/или: шапка, подвал, левая панель меню. они должны быть на всех
экранах узла. это дебаг».

## Цель

1. Вернуть вертикальную прокрутку на экранах web, где она пропала (регресс).
2. Обеспечить на **всех** экранах узла web единый каркас: шапка + левая панель
   меню + подвал.
3. Не сломать уже работающие экраны (MainLayout, features/history/download).

## Найденные факты (13.12.2026, HEAD `61f9637`)

| № | Факт | Путь:строка |
|---|---|---|
| F1 | `body` и `#root` — `height:100vh; overflow:hidden`: прокрутку обязан давать контейнер экрана, у которого предок — flex с ограниченной высотой | `packages/web/src/styles/global.css:19-35` |
| F2 | `/stories` вынесен в **публичную зону вне `MainLayout`** (концепция §29) | `packages/web/src/router/index.tsx:483-492` |
| F3 | `StoriesScreen` не использует ни `MainLayout`, ни `PageChrome`, ни `AppTopbar`/`AppFooter` → нет шапки, подвала, левой панели | `packages/web/src/screens/stories/StoriesScreen.tsx` (grep пусто) |
| F4 | `.stories-screen` рассчитан на flex-родителя (`flex:1 1 auto; min-height:0; overflow-y:auto`), а рендерится прямо в `#root` (не flex, `overflow:hidden`) → высота по контенту, прокрутки нет. **Это регресс фикса тикета 1795859968** | `packages/web/src/screens/stories/stories.css:15-27` + `global.css:31-35` |
| F5 | `PageChrome` (шапка + контент + подвал) **не содержит левой панели** — все одиночные публичные экраны без меню | `packages/web/src/components/chrome/PageChrome.tsx:20-32` |
| F6 | `MainLayout` — единственное место, где есть Sidebar + Topbar + Footer (protected-зона) | `packages/web/src/layouts/MainLayout.tsx:80-177` |
| F7 | `StoryCreateScreen` — в protected-зоне (MainLayout): обвязка есть; собственный `.story-create-screen` скроллится | `router/index.tsx:584-587`, `stories.css:122-132` |

## Подзадачи

- [x] 1. Точный перечень дефектных экранов: puppeteer-скрипт по всем публичным
      маршрутам (topbar / footer / sidebar / реальная прокрутка) — вывод приложить
- [~] 2. Единый каркас: `PageChrome` получает левую панель (`Sidebar`) —
      шапка + панель + контент + подвал, как `MainLayout`; кнопка `☰` в шапке
- [x] 3. `/stories` обернуть в `PageChrome` (шапка/панель/подвал + flex-родитель
      для `.stories-screen` → прокрутка)
- [x] 4. Прогнать скрипт п.1 повторно: 0 дефектов по всем маршрутам
- [x] 5. Проверки: web `tsc --noEmit`, vitest (включая StoriesScroll), `vite build`
- [x] 6. Коммит/деплой — по команде владельца; приёмка владельца
      (коммит `c59c34c`, деплой `9d5b7ff`, приёмка записана в
      `ручная_приёмка.md` п. 1.36–1.38)

## Критерии готовности

1. Скрипт п.1: на всех публичных маршрутах есть `header.topbar`,
   `#app-sidebar`, `footer.balloo-footer`, прокрутка работает.
2. `/stories` гостем: шапка + панель + подвал видны, лента прокручивается.
3. `tsc --noEmit` (web) exit 0, vitest 0 failed, `vite build` exit 0.
4. Владелец подтвердил в браузере на проде.

## Механика контроля переполнения сессии (рекуррентно)

Действует на каждом заходе (акт. `active/ПРОТОКОЛ.md` §9):

1. Оценка остатка контекста в начале захода; ≲2% — сессия исчерпана.
2. Стоп-работа: только фиксация прогресса.
3. Запись в «Прогресс сессий»: что сделано/проверено (команда+вывод)/осталось.
4. Вывести владельцу готовую команду старта новой сессии.
5. Правило наследуется до закрытия тикета.

## Прогресс сессий

### 13.12.2026 — сессия 1 (диагностика)

- Создан по вердикту владельца при приёмке деплоя `64f2b51`.
- Найдено (read-only): F1–F7 выше. Корень дефектов: `/stories` перенесён в
  публичную зону без каркаса; `PageChrome` не содержит левой панели.
- Правки не начаты.

## Результат

### 13.12.2026 — сессия 1 (диагностика + правки каркаса)

**Скрипт диагностики (новый):** `scripts/web-chrome-scroll-check.cjs` —
поднимает vite (порт 3212), обходит 41 публичный маршрут, проверяет
`header.topbar`, `#app-sidebar`, `footer.balloo-footer` и реальную
прокручиваемость (программный `scrollTop`), скриншоты → `scripts/web-chrome-shots/`.
Режим `--auth` подставляет кэш пользователя в localStorage (`balloo-auth`),
т.к. `Sidebar` рендерится только авторизованному (`Sidebar.tsx:38` — `if (!user) return null`).

**Замеры до правок (гость):** `Итог: 0/41 PASS` — `sidebar=false` везде;
`/stories`: `topbar=false sidebar=false footer=false scroll=false` (нет
каркаса и прокрутки — критично).

**Сделано:**
- `PageChrome.tsx` — добавлена левая панель `Sidebar` + кнопка `☰` в шапке
  (проп `sidebar`, по умолчанию true); на мобиле раскрытая панель скрывает
  контент (как в `MainLayout`);
- `router/index.tsx` — `/stories` обёрнут в `PageChrome title="Истории"`;
- массовый перевод экранов, вручную рисующих пару `AppTopbar`+`AppFooter`, на
  `PageChrome` — делегирован субагенту (в работе).

**Замер после правок каркаса (авторизованный режим):** `17/41 PASS`;
`/stories` → `PASS topbar=true sidebar=true footer=true scroll=true
[stories-screen (+55px)]`. Остальные 24 маршрута — экраны с ручной парой
шапки/подвала, переводятся субагентом.

**Проверка типов:** `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT 0
(после правок `PageChrome` + роутер).

### 13.12.2026 — сессия 2 (перевод экранов + проверки)

**Переведено на `PageChrome` (шапка + левая панель + подвал):** 24 экрана —
`about/{AboutBalloo,AboutCompany}`, `auth/{Login,Register,TwoFactor,ResetPassword,
AddDevice,PairScan}`, `balance/Balance`, `docs/Docs`, `donate/Donate`,
`download/Download`, `features/FeaturesList`, `history/History`,
`landing/ForKassa`, `legal/{Cookies,Privacy,Rules}`,
`shared/{ComingSoon,Error503,Error555,NotFound,OfflineAuthed,OfflineGuest}`,
`specifity/Specifity`, `support/Support`, `components/layout/ErrorShell`.
Собственные узкие панели фильтров (Docs — эндпоинты, Features — статусы)
сохранены внутри контентной области.

**Адаптация теста:** `__tests__/screens/NotFoundScreen.test.tsx` — проверка
«ровно один fetch» заменена на «есть вызов `/api/client-errors`»: каркас
(`Sidebar`/`Topbar`) делает собственные запросы. Бизнес-проверка сохранена.

**Проверки (все зелёные):**
- `node scripts/web-chrome-scroll-check.cjs --auth` → **41/41 PASS**, дефектов нет;
- `node scripts/web-chrome-scroll-check.cjs --auth --mobile` (390×844) → **41/41 PASS**;
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT 0;
- `pnpm --filter @balloo/web exec vitest run` → **79 файлов, 629 passed, 0 failed**;
- `pnpm --filter @balloo/web exec vite build` → «✓ built in 9.95s», EXIT 0.

`/stories` в прогоне: `PASS topbar=true sidebar=true footer=true scroll=true
[stories-screen (+55px)]`.

**Известное ограничение (для владельца):** `Sidebar` рендерится только
авторизованному (`Sidebar.tsx:38` — `if (!user) return null`), поэтому у гостя
видны шапка и подвал, а панель меню — нет. В прогоне режим гостя
(`--auth` без флага) даёт 41/41 PASS с учётом этого правила. Если требуется
панель и гостю — это отдельное решение (что показывать в ней без сессии).

**Осталось:** коммит и деплой — по команде владельца; браузерная приёмка.

### 13.12.2026 — сессия 3 (коммит)

- Владелец подтвердил ограничение по панели у гостя («это то что надо») и дал
  команду «комить».
- Коммит `c59c34c` `fix(web): каркас PageChrome с левой панелью на всех
  экранах; прокрутка /stories` — 30 файлов, +633/−299 (PageChrome, роутер,
  24 экрана, тест NotFoundScreen, скрипт диагностики, тикет). Скриншоты
  `scripts/web-chrome-shots/` (37 МБ) в коммит не включены.
- Осталось: деплой (по команде «деплой») и браузерная приёмка владельца.

### 13.12.2026 — сессия 4 (деплой, Этап A+B)

- Команда владельца «деплой». Этап A: трекаемое дерево чистое; впереди 2
  коммита (`c59c34c`, `9d5b7ff`); `git diff --stat 61f9637..HEAD -- packages/server
  packages/shared` → пусто: **сервер/БД не тронуты, деплоится только web**.
- Этап B: `git push origin main` → `61f9637..9d5b7ff`.
  **Хэш цели деплоя: `9d5b7ff`.**
- Осталось: батчи C–G (только web) и браузерная приёмка.

### 13.12.2026 — сессия 4 (деплой C–G: выполнен)

- Батч выполнен владельцем на сервере (вывод в чате), отклонений нет:
  - C: до деплоя `HEAD=64f2b51`, диск 52G, все `balloo-*` Up; web `image_id=1857bea9616f…`;
  - D: `git checkout -B main origin/main` → `HEAD=9d5b7ff` (= цель деплоя);
  - E: теги отката `rollback-20261213b` (web `1857bea9616f`, web-assets
    `bfae16140c9a` — ID совпадают с `:local`);
  - F: web-assets 64.9s, web 27.5s — ✔, guard `STALE_ASSETS` прошёл;
  - F2: пересоздан только `balloo-web` → `Up`;
  - G: web `image_id=9104bb4fff3c…` (новый), `restarts=0`; **server
    `image_id=646570065b7f…` не тронут** (тот же, что в прошлый деплой);
    web с :8090 → 200; бандль `assets/index-D3ao_LOs.js` (был
    `index-9pk2dn3z.js`).
- Моя read-only проверка (13.12.2026): `https://balloo.su/` → 200, бандль
  `index-D3ao_LOs.js` (совпадает с контейнером); `https://api.balloo.su/api/stories`
  без JWT → 200 (сервер не тронут, работает).
- Статус: серверная часть подтверждена (вывод сервера + read-only curl).
  Осталась браузерная приёмка владельца (батч H) — тогда деплой «успешен».
