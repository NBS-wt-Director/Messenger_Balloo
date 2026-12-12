# 1796900310 — Окно «Сообщить о баге»: строгое центрирование во всех узлах

**Статус:** ✅ ЗАКРЫТ — код, проверки и деплой выполнены; прод-проверка
маркера во всех пяти узлах 12.12.2026 (см. «Закрытие» в конце файла).

**Источник:** замечание владельца по скриншоту (web, тема «Уральская»): форма
багрепорта открывается не по центру экрана, а смещена вправо и прижата к шапке,
верх и низ обрезаны.

## Причина (найдена в коде)

`BugReportButton` живёт в правом блоке шапки (`.topbar__actions`), а
`BugReportModal` рендерится прямо там же — в дереве React внутри `.topbar`.

`packages/ui/src/styles/chrome.css:16-29` — у `.topbar` стоит
`backdrop-filter: blur(var(--blur))`. Любой `backdrop-filter` (как `transform`,
`filter`, `will-change`, `contain`) делает элемент **containing block** для
`position: fixed`-потомков. Поэтому оверлей формы:

- вместо вьюпорта привязан к полоске шапки (56 px) и к её ширине;
- `align-items/justify-content: center` центрируют форму внутри шапки, а не экрана;
- форма выезжает за оверлей вверх и вниз, затемнение не покрывает экран.

Отсюда и скриншот: оверлей = размеры шапки, ширина формы сошлась к
`min(560px, 100%)` от оверлея, а не от вьюпорта.

## Решение

Модальное окно должно монтироваться **порталом в `document.body`** — тогда
`position: fixed; inset: 0` снова считается от вьюпорта, окно центрируется по
центру экрана и перекрывает весь интерфейс на любом экране и в любом узле, где
есть кнопка 🐞.

## Шаги

### Часть 1 — центрирование

- [x] 1. `BugReportModal`: рендер через `createPortal(..., document.body)`
      (обе ветки — форма и экран «отправлено»).
- [x] 2. CSS формы: `max-height: calc(100dvh - 32px)` с фолбэком на `100vh`.
- [x] 3. `AppTopbar.tsx`: 🐞 не теряется там, где экран передал свой `right`.

### Часть 2 — канал во всех узлах (по решению владельца)

- [x] 4. `BugReportModal` + сборщик техснимка (`bugContext`) + CSS перенесены в
      `@balloo/ui` (`components/bug/*`, `styles/bugReport.css`). Компонент не знает
      о конкретном узле: отправка — проп `submit` (по умолчанию публичный
      `POST /api/bug-reports` на `VITE_API_URL`), авторизация — проп
      `isAuthenticated`, узел — проп `node` (по умолчанию определяется по хосту).
- [x] 5. `BugReportButton` рисует **единая шапка** `Topbar` из `@balloo/ui` →
      кнопка автоматически есть в web, web-admin (берёт шапку web), web-features,
      web-history, web-download и desktop (рендерит web-роутер).
- [x] 6. `Topbar` получил `bugReportSubmit` — web передаёт свой `api.createBugReport`
      (сохраняются `X-Device-Id`, refresh-on-401 и типизированные ошибки).
- [x] 7. `installBugContext()` включён в точках входа web-admin, web-features,
      web-history, web-download, desktop — техснимок наполняется и там.
- [x] 8. Удалены дубли из web (`components/bug/*`, `utils/bugContext.ts` →
      ре-экспорт), тест формы переведён на `@balloo/ui` и мок `submit`.
- [x] 9. `@balloo/ui`: `react-dom` в peerDependencies, `@types/react-dom` в dev,
      `src/styles.d.ts` (`declare module '*.css'`), desktop получил зависимость и
      alias `@balloo/ui`.

## Доказательства

```bash
ui   tsc --noEmit / web tsc --noEmit / web-admin,web-features,web-history,web-download,desktop tsc --noEmit
                                                   → без вывода (exit 0)

vitest (web) AppTopbar + BugReportModal            → Test Files 2 passed, Tests 15 passed
pnpm test:web (весь пакет)                         → Test Files 78 passed, Tests 620 passed
pnpm --filter @balloo/web-admin test               → Test Files 4 passed, Tests 36 passed

сборки (чанк формы ленивый, появился в каждом узле):
  web            → BugReportModal-BkeObXZD.js     ✓ built in 9.58s
  web-admin      → BugReportModal-C0pWT-J4.js     ✓ built in 2.65s
  web-features   → BugReportModal-Cqs29qQ4.js     ✓ built in 2.23s
  web-history    → BugReportModal-CBCZ_X8r.js     ✓ built in 2.31s
  web-download   → BugReportModal-DzoJihdl.js     ✓ built in 2.51s
  desktop        → BugReportModal-C7zwda51.js     ✓ built in 3.99s

браузерная проверка (scripts/check-bug-modal-center.cjs, puppeteer, 1280x800):
  @balloo/web           covers=true dx=0 dy=0  ok
  @balloo/web-history   covers=true dx=0 dy=0  ok
  @balloo/web-download  covers=true dx=0 dy=0  ok
  @balloo/web-features  covers=true dx=0 dy=0  ok
  → «OK: окно по центру во всех проверенных узлах»
```

`covers=true` — оверлей ровно `0,0,W,H` вьюпорта; `dx/dy` — отклонение центра
формы от центра экрана в пикселях.

## Границы

- Мобильные (`mobile-android`, `mobile-ios`) — React Native без DOM: портал и
  `localStorage`-очередь там не работают, канал в них не подключён.
- `web-admin` в гостевом предпросмотре не проверялся: `AdminGuard` не пускает к
  `AdminLayout`, поэтому шапки нет. Чанк формы в бандле админки есть (см. выше).

## Деплой — один батч

Диапазон `405fc3e..HEAD`: только `@balloo/ui`, `@balloo/web`, узлы и desktop.
**Миграций нет, `packages/server` не тронут, `docker/prod/.env.production` не
тронут** → `balloo-server` не пересобирается и не пересоздаётся.

Пересобираются и пересоздаются пять web-образов: `web`, `features`,
`web-admin`, `web-history`, `web-download` (Dockerfile.web собирает все стадии
из одних и тех же исходников `packages/ui`).

**Маркер нового кода:** `bug-modal__backdrop` в CSS каждого узла. До деплоя он
есть только в `balloo-web`, в остальных четырёх — нет. После — во всех пяти.

**Откат:** теги `rollback-<TS>` снимаются до сборки (batch E внутри),
`docker tag balloo/<svc>:rollback-<TS> balloo/<svc>:local` +
`up -d --no-deps --force-recreate <svc>`.

## Что НЕ делаем

- Не убираем `backdrop-filter` у `.topbar` — он из макета (`mockups/assets/common.css`,
  источник правды) и нужен для эффекта стекла.
- Не трогаем другие модалки: у них нет этой проблемы, они не рендерятся внутри
  `.topbar`.

## Закрытие 12.12.2026 — деплой подтверждён read-only проверкой прода

Тикет числился в `active/` как «ждёт батча деплоя» — это было **устаревшее
состояние** (снимок очереди от 11.12.2026), а не факт. Проверено прогоном по
проду 12.12.2026: маркер `bug-modal__backdrop` присутствует во всех пяти узлах.

```text
$ curl -s https://balloo.su/       → assets/styles/index-CIrqIuNy.css → grep -c bug-modal__backdrop = 1
$ curl -s https://history.balloo.su/      → assets/styles/index-CIrqIuNy.css → 1
$ curl -s https://download.balloo.su/     → assets/styles/index-CIrqIuNy.css → 1
$ curl -s https://features.balloo.su/     → assets/index-BRSF793P.css → 1
$ curl -s https://admin.balloo.su/        → assets/index-oFK2tiyi.css → 1
```

Ленивый чанк формы есть в бандлях узлов: `features` →
`BugReportModal-DtlCj-x3.js`, `admin` → `BugReportModal-DBJYTzsg.js`.

Коммит `12e9e40` («канал вынесен в `@balloo/ui`, окно строго по центру») —
в `HEAD` и в `origin/main` (`git merge-base --is-ancestor` → да).

Итог: код развёрнут, центрирование доказано браузерной проверкой
(`covers=true dx=0 dy=0` на web/history/download/features, раздел
«Доказательства»). Тикет перенесён в `Done/from_MVP0.5/2026-12-12/`.

**Урок для сессии:** состояние очереди нельзя переносить из старых снимков
`ИСТОРИЯ_И_КАТАЛОГ.md` как факт — перед отчётом владельцу сверять с прод'ом
или с состоянием файлов. Снимок 11.12.2026 содержал «ждёт батча деплоя»,
деплой уже был выполнен раньше.
