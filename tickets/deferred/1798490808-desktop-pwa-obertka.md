# Десктоп = PWA в окне под ОС (вопрос 2б) — после текущей очереди

**Создан:** 29.12.2026 01:45 +05 (unix 1798490808)
**Статус:** `[~]` **В ОТЛОЖЕННЫХ с 29.12.2026 (решение владельца 10: «не в MVP1»).**
Код выполнен 29.12.2026 (коммит `5e350fc`, шаги 1–4 `[x]`); осталась продуктовая
проверка за владельцем (запуск Electron-сборки) — выполнять при возврате к узлу.
**Источник:** вопросник `1798467247` (Ф1, Ф2), ответ владельца — **2б** с
уточнением: «десктоп — тот же PWA, только собранный в окне под конкретную ОС и
предзагруженный».

## Трактовка

Десктоп **не** становится нативным клиентом: это web/PWA-бандль, упакованный в
окно под ОС (Electron/CEF-обёртка) с предзагрузкой (offline-кэш ассетов).
Узел у_09 перепринимается как «desktop = web в обёртке»; 22 неподключённых
desktop-экрана — мёртвый код, источник ложного ощущения готовности.

## Факты

- Electron рендерит web-роутер: `packages/desktop/src/renderer/src/DesktopApp.tsx:7,18`
  (`import { router } from '@balloo/web/router'`); своего роутера в
  `packages/desktop/src` нет.
- 22 экрана экспортируются, но не подключены:
  `packages/desktop/src/renderer/src/screens/index.ts:4,10,18`; экранов входа/
  регистрации нет вовсе (вход даёт web-роутер).

## Шаги

- [x] 1. Зафиксировать трактовку в `AGENTS.md`/`KODA.md` (узел у_09 = «web в
  обёртке») и в `mockups/desktop/*` — где обещан нативный UI.
- [x] 2. Удалить мёртвые экраны `packages/desktop/src/renderer/src/screens/*`
  (22 файла + `screens/index.ts`), включая вложенную копию
  `packages/desktop/packages/web/src/components/shared/Button.tsx` (см.
  тик. `1798401125`, «вторая волна»).
- [x] 3. Предзагрузка: проверить/настроить offline-кэш (`sw.js`, immutable
  ассеты) и стартовый splash, чтобы окно открывалось без белого экрана.
  → **SW не подключён, новая архитектура НЕ изобреталась** — факт зафиксирован
  ниже в «Предзагрузка: что есть сейчас».
- [x] 4. Сборка под ОС: зафиксировать матрицу (Windows/Linux/macOS) и команду
  сборки в `packages/desktop/package.json`; описать в `docs/`.
  → матрица **уже есть** (`electron-builder.yml` + скрипты `build:win|linux|mac|all`
  + CI-воркфлоу), новый конфиг не добавлял. Описание в `docs/` — **отложено**
  (вне области задачи), см. «Сборка под ОС».
- [~] 5. Проверка: `pnpm dev:desktop` — вход через web-роутер работает,
  offline-повтор после перезапуска; `tsc --noEmit` @balloo/desktop → exit 0.
  → `tsc --noEmit` = **exit 0** (вывод ниже). `pnpm dev:desktop` **не запускался**
  (нужен GUI) — продуктовая проверка остаётся на владельца.
- [!] 6. Коммит: `refactor(desktop): desktop = PWA в обёртке, удалены мёртвые экраны (вопрос 2б)`.
  → **не выполнялся**: по запрету задачи `git commit` запрещён. Сообщение готово,
  коммит — по явной команде владельца.

## Результат

### 1. Трактовка зафиксирована (3 файла)

| Файл | Что добавлено |
|---|---|
| `AGENTS.md` §«Решения владельца» | новая строка **11**: «Десктоп — НЕ нативный клиент, а web/PWA-бандль в Electron-обёртке» + графа «Что запрещено» (не писать отдельные desktop-экраны/роутер, не обещать нативный UI, не восстанавливать `screens/*`) |
| `AGENTS.md` §«Номера узлов» | строка `у_09` переписана: «desktop — web в обёртке окна ПК (решение 2б …)» |
| `AGENTS.md` §дерево репозитория | `mockups/desktop/` — «макеты-обёртки окна ПК — узел 09 (web в обёртке, не нативный UI)»; `packages/desktop/src/` — «Electron-обёртка: main + preload + рендер web-роутера» |
| `KODA.md` §3 | строка `packages/desktop/` — «Electron-обёртка над web (решение 2б, тик. `1798490808`: НЕ нативный клиент; рендер монтирует web-роутер `@balloo/web/router`, своих экранов/роутера нет)» |
| `mockups/desktop/overview.md` | шапка-цитата «Трактовка (решение 2б …)» под заголовком генерального макета |

**Почему только `overview.md`:** проверено `grep -rn -iE "нативн|native|Tauri|CEF"
mockups/desktop/*.md` — ни один макет **не обещает нативный UI**: все описывают
«Обёртка окна (Electron / Tauri) … Внутри — полноценный мессенджер», т.е. трактовка
2б уже согласуется с макетами. Единственное место, где читается как «нативный
клиент» — генеральный `overview.md`; пометка поставлена туда один раз, макеты не
переписывались.

### 2. Удалено (25 файлов, `git rm`)

`packages/desktop/src/renderer/src/screens/` — **23 файла** (22 экрана + `index.ts`):

```
index.ts                          DesktopOverviewScreen.tsx
DesktopAddDeviceScreen.tsx        DesktopArchiveScreen.tsx
DesktopCallsHistoryScreen.tsx     DesktopChatAttachmentsScreen.tsx
DesktopChatScreen.tsx             DesktopContactsScreen.tsx
DesktopDevicesScreen.tsx          DesktopDonateScreen.tsx
DesktopGroupCreateScreen.tsx      DesktopMediaViewerScreen.tsx
DesktopModesScreen.tsx            DesktopMyDonatesScreen.tsx
DesktopNotificationSettingsScreen.tsx
DesktopPasswordChangeScreen.tsx   DesktopPasswordResetScreen.tsx
DesktopPollEditorScreen.tsx       DesktopProfileScreen.tsx
DesktopReportMessageScreen.tsx    DesktopSettingsScreen.tsx
DesktopStoriesScreen.tsx          DesktopTwoFactorScreen.tsx
```

Плюс вложенная мёртвая копия `packages/desktop/packages/` — **2 файла**:

- `packages/web/src/components/shared/Button.tsx` (указан в тикете; тик. `1798401125`)
- `packages/desktop/index.html` (побочная копия корневой `packages/desktop/index.html`,
  удалена вместе с деревом: vite-root = `packages/desktop`, entry — корневой
  `index.html`,   вложенный не используется; оставить его = оставить полудиракторию)

**Проверка перед удалением** (никто не импортирует):

```
$ grep -rn --include=*.ts --include=*.tsx -E "DesktopOverviewScreen|renderer/src/screens|from '\./screens'" packages docs tickets scripts | grep -v dist-
packages/desktop/src/renderer/src/screens/index.ts:4:export { DesktopOverviewScreen } from './DesktopOverviewScreen';
packages/desktop/src/renderer/src/screens/DesktopOverviewScreen.tsx:1,13   ← сам файл
```

Единственные совпадения — самоопределения внутри `screens/` и упоминания в старых
тикетах. Дополнительно: алиас `@/screens/*` в `packages/desktop/tsconfig.json:28`
указывает в `../web/src/screens/*`, т.е. даже через алиас desktop-экраны
недостижимы. `DesktopApp.tsx` → `RouterProvider router={router}` из
`@balloo/web/router`; `App.tsx` → `DesktopApp`; в `main.tsx` — только `App`.

### 3. Предзагрузка: что есть сейчас (факт, правок кода нет)

- **Откуда грузится web-роутер.** `packages/desktop/src/main.ts:50-55`:
  - dev: `mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)` (vite dev-сервер, порт 5180, `vite.config.ts:58`);
  - прод/собранный: `mainWindow.loadFile(path.join(__dirname, '../dist-renderer/index.html'))` —
    **локальный** бандль из `dist-renderer/` внутри `app.asar`, не прод-URL.
    Это и есть фактическая «предзагрузка»: ассеты упакованы в установщик.
- **Service worker НЕ подключён.** `grep -rn "service-worker|serviceWorker|sw.js"
  packages/desktop` (без `dist-*`/`release`) → единственное совпадение — алиас
  `packages/desktop/tsconfig.json:33` → `../web/src/service-worker-registration`;
  его никто не импортирует. В собранном `dist-renderer/` только `assets/` +
  `index.html`, `sw.js` нет. **Новая архитектура не изобреталась** (по условию
  задачи). Дополнительно: в упакованном окне страница грузится по `file://`, а SW
  требует http(s)-origin — registration в таком режиме всё равно не сработает,
  значит offline-кэш для desktop должен делаться не SW, а другой механикой
  (offline-страницы web + `electron-store`/кэш Electron). Отдельный тикет.
- **Белый экран.** Splash-компоненты/индикатора загрузки в desktop **нет**
  (`grep -rni "splash|loading" packages/desktop/src` → пусто). При этом белой
  вспышки не возникает по двум причинам:
  1. `main.ts:38` `show: false` + `main.ts:63-65` `once('ready-to-show', …show())`
     — окно показывается только после первой отрисовки рендера;
  2. фон `body` = `var(--bg-primary)` (`packages/web/src/styles/global.css:19-21`,
     тёмная тема по умолчанию) — под React-деревом тёмный фон, не белый.
  Минимальных правок не потребовалось; отдельный splash не добавлялся
  (это новая архитектура/UX — вне задачи).

### 4. Сборка под ОС: матрица уже есть (новый конфиг НЕ добавлялся)

`packages/desktop/package.json:20-23` + `packages/desktop/electron-builder.yml`:

| ОС | Скрипт | Цели (electron-builder.yml) |
|---|---|---|
| Windows | `build:win` → `electron-builder --win` | nsis (x64, ia32), msi (x64), portable (x64) |
| Linux | `build:linux` → `--linux` | deb (x64, arm64), AppImage (x64, arm64), tar.gz (x64, arm64); **rpm закомментирован** («requires rpmbuild, not available in dev env», строки 48-50) |
| macOS | `build:mac` → `--mac --universal` | dmg (x64, arm64), zip (x64, arm64) |
| все | `build:all` → `--win --linux --mac` | — |

CI (уже есть, не трогался):

- `.github/workflows/ci.yml` job `desktop-windows` → `pnpm --filter @balloo/desktop build:win`,
  артефакты `release/*.exe`, `*.msi`, `latest.yml`;
- `.github/workflows/windows.yml` — отдельный `runs-on: windows-latest`, тот же
  `build:win` (тик. `1794474255`, решение 14а);
- macOS-джобы в CI **нет**; Linux-артефакты в `packages/desktop/release/` лежат
  локально (собраны руками), в CI не собираются.

**Что требуется (зафиксировано, НЕ сделано — вне области задачи):**

1. `electron-builder.yml:69` `mac.icon: assets/icon.icns` — файла **нет**:
   `ls packages/desktop/assets/` → `background.png`, `icon.ico`, `icon.png`,
   `tray-icon.png`. `build:mac` упадёт на иконке → нужен `icon.icns`.
2. `ci.yml:102-103` — `tsc --noEmit || true`: падение типов **маскируется**
   (именно поэтому 2 ошибки из п.5 жили незамеченными). Убрать `|| true`.
3. Кросс-сборка nsis/dmg с Linux-хоста невозможна (нужен wine / macOS-хост) →
   матрица держится только на Windows-раннере GitHub Actions; macOS-раннер не
   заведён.
4. `publish.url: https://download.balloo.su/desktop/updates`
   (`electron-builder.yml:93-96`, `electron-updater` в `main.ts:360-397`) —
   живой ли endpoint, не проверялось (прод-домен вне задачи).
5. Описание матрицы в `docs/` (шаг 4 исходной формулировки) — **не сделано**:
   файлы вне `packages/desktop/` трогать запрещено. Факт зафиксирован здесь.

### 5. Проверка

`tsc --noEmit` @balloo/desktop — **exit 0**:

```
$ pnpm --filter @balloo/desktop exec tsc --noEmit
EXIT=0
```

**Побочная правка, без которой exit 0 не достигается:** до удаления экранов
прогон дал 2 ошибки — обе в `packages/web/src/router/index.tsx:69,70`
(`Cannot find module '@/pages/ForbiddenPage' / '@/pages/ServerErrorPage'`).
Причина — в `packages/desktop/tsconfig.json` переопределён алиас `@/*` →
`./src/renderer/src/*`, и для файлов web-роутера, попавших в программу,
`@/pages/*` резолвился в desktop, а не в web. Добавлена одна строка
`"@/pages/*": ["../web/src/pages/*"]` (рядом с уже существующими
`@/store/*`, `@/components/*`, `@/screens/*`, …). Правка внутри
`packages/desktop/`, `packages/web/` не тронут.

Дополнительно (уровень «сборка», не требовался по тикету, но подтверждает, что
удаление не сломало бандль):

```
$ pnpm --filter @balloo/desktop exec vite build
dist-renderer/assets/index-Bix6olA4.js   520.42 kB │ gzip: 169.24 kB
dist-electron/main.js 7.77 kB, dist-electron/preload.js 1.44 kB
✓ built in 7.53s / 41ms / 10ms
EXIT=0
```

В бандле — экраны **web** (`ChatViewScreen`, `GroupCallScreen`, …), т.е.
desktop-окно действительно рендерит web-роутер.

**Продуктовая проверка — НЕ выполнена, остаётся владельцу:** `pnpm dev:desktop`
(нужен GUI, в безголовом окружении не запускался). Что проверить: вход через
web-роутер в окне, titlebar/трей/уведомления, повтор после перезапуска.

### Итог по файлам

Изменено/создано: `AGENTS.md`, `KODA.md`, `mockups/desktop/overview.md`,
`packages/desktop/tsconfig.json`, `tickets/active/1798490808-desktop-pwa-obertka.md`.
Удалено (`git rm`): `packages/desktop/src/renderer/src/screens/` (23 файла),
`packages/desktop/packages/` (2 файла). Коммита не делал.
