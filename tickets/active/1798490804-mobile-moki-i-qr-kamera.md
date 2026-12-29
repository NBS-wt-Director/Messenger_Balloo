# Mobile: убрать моки контактов + сканирование QR камерой (вопросы 5а + уточнение к 1)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490804)
**Статус:** `[~]` — код готов и проверен сборкой (шаги 1–9, 11, коммит `e83d934`);
шаг 10 (ручная проверка на реальном устройстве) — владелец, после dev-build
(в приёмку `1798500600` не входит — нужен физический телефон).
**Источник:** вопросник `1798467247` (Ф7), ответ владельца — **5а** + уточнение
к вопросу 1: «на узких экранах добавление устройства должно дать возможность
**считать код камерой**, а не только показать; кнопки для этого нет, хотя это
часть логики».

## Факты

- Контакты падают на мок-данные при сбое:
  `packages/mobile-android/src/screens/ContactsScreen.tsx:57`
  («Silent fail — use mock data for demo»).
- «Добавить устройство»: блок «Скоро» вместо сканера —
  `packages/mobile-android/src/screens/AddDeviceScreen.tsx:162`; ограничение
  зафиксировано в шапке файла `:11-14` (нет `expo-camera`/
  `expo-barcode-scanner` и QR-энкодера).
- Контракт pairing: `POST /api/devices/pair/confirm`, токен из ссылки
  `balloo://pair/<token>` — `packages/server/src/routes/devices.ts:39`;
  web-кодирование QR — `packages/web/src/screens/auth/AddDeviceScreen.tsx:12,57`.

## Шаги

### A. Убрать моки (5а)

- [x] 1. `ContactsScreen.tsx`: удалить fallback на мок-данные; при сбое —
  состояние ошибки с кнопкой «Повторить», при пустом ответе — пустое состояние
  (образец: решение по `/hiring`, тик. `1798401122`).
- [x] 2. Проверить другие экраны mobile на аналогичный silent-fallback
  (grep «mock|DEMO_|Silent fail») — выписать находки в этот тикет.
  Находки: `BlogScreen.tsx:67`, `KnowledgeScreen.tsx:61`, `HiringScreen.tsx:68`
  — все три экрана выведены из MVP1 (тик. `1798490806` п.1: маршруты
  удалены, экраны недостижимы) — править нечего, находки зафиксированы здесь.
- [x] 3. Убрать/пометить блок «Скоро» в `AddDeviceScreen.tsx:162` (заменяется
  пунктом B). — блок удалён, заменён сканером.

### B. Сканирование QR камерой (уточнение к 1а)

- [x] 4. Зависимость: добавить `expo-camera` (+ распознавание штрихкодов
  `CameraView` `barcodeScannerSettings`, либо `expo-barcode-scanner`) в
  `packages/mobile-android/package.json`; зафиксировать, что нужен dev-build /
  EAS (не Expo Go для новых версий SDK) — записать в тикет.
  Выбрано: `expo-camera@~15.0.x` (версия под Expo SDK 51, `expo ~51.0.0`);
  распознавание — `CameraView barcodeScannerSettings={{ barcodeTypes: ['qr'] }}`
  (ML Kit на Android, отдельный `expo-barcode-scanner` не нужен).
  **Требуется dev-build/EAS**: камера — кастомный нативный модуль, в Expo Go
  SDK 51 не работает; в `app.config.js` добавлены `plugins: ["expo-camera"]`
  и `android.permission.CAMERA`. Попутно добавлен `@babel/runtime` (бандл
  Metro его требовал — без него `expo export` падал на резолве хелперов).
- [x] 5. Право на камеру: модалка «Разрешить в настройках» при `denied`
  (правило из решения по PWA-правам, `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §35 п.1–2).
  Реализация: `useCameraPermissions()` → при denied Alert «Нет доступа к
  камере» с кнопками «Отмена»/«Открыть настройки» (`Linking.openSettings()`).
- [x] 6. Кнопка «Сканировать QR» в `AddDeviceScreen`: превью камеры → парсинг
  `balloo://pair/<token>` → подстановка токена в поле и вызов
  `POST /api/devices/pair/confirm` (тот же путь, что у ручного ввода).
  Ручной ввод и сканер сведены на общую `confirmToken()`.
- [x] 7. Ошибки сканера: не тот код, просроченный/повторно использованный токен,
  отмена — понятные сообщения (без фейковых превью).
- [x] 8. Узкие экраны: вёрстка превью/кнопки под 360–412 dp, без перекрытия
  клавиатуры; полигоны вместо скруглений (решение 20б). Кнопка во всю ширину,
  превью в модалке (не в прокручиваемом скролле — клавиатура не перекрывает),
  border-radius нет.

### Проверка

- [x] 9. `tsc --noEmit` @balloo/mobile-android → exit 0; сборка
  `expo export`/dev-build — вывод в «Результат».
- [!] 10. Ручная проверка на устройстве: сбой сети в контактах → ошибка, не
  мок; сканирование QR с web-экрана «Добавить устройство» → успешная привязка.
  Требует владельца: dev-build + физическое Android-устройство с камерой.
- [x] 11. Коммит: `feat(mobile): без моков в контактах + сканирование QR камерой (вопросы 5а, 1)`.

## Результат

Выполнено 29.12.2026 (кроме шага 10 — устройство владельца):

**A. Моки:**
- `ContactsScreen.tsx`: silent-fallback убран; при сбое — состояние ошибки
  (`loadError`) с кнопкой «Повторить» (повторяет обе загрузки); при пустом
  ответе — существующее пустое состояние «Нет контактов».
- Grep по mobile на `Silent fail|mock data|MOCK_|DEMO_`: находки только в
  `BlogScreen/KnowledgeScreen/HiringScreen` — экраны выведены из MVP1
  (тик. `1798490806` п.1), недостижимы.
- Блок «Скоро» в `AddDeviceScreen` удалён.

**B. Сканер:**
- `expo-camera@~15.0.x` (SDK 51) + `@babel/runtime` (требование Metro-бандла);
  `app.config.js`: plugin `expo-camera`, `android.permission.CAMERA`.
- `AddDeviceScreen.tsx`: кнопка «📷 Сканировать QR» → `useCameraPermissions()`
  (denied → Alert «Открыть настройки» через `Linking.openSettings()`) →
  модалка с `CameraView` (`barcodeTypes: ['qr']`) → парсинг
  `balloo://pair/<token>` → подстановка в поле + `confirmToken()` (тот же
  `POST /api/devices/pair/confirm`, что у ручного ввода). Ошибки: «Это не код
  привязки Balloo…», ошибка сервера (просрочен/использован) — в `error`;
  отмена — кнопка «Отмена»/back. Вёрстка под 360–412 dp, без border-radius.

**Проверки:**
- `pnpm --filter @balloo/mobile-android exec tsc --noEmit` → exit 0.
- `expo export --platform android` → успех: `entry-81c1bfa8202ec22c68fd4599ea0d3e4f.hbc (2.65 MB)`.
  До добавления `@babel/runtime` падал на резолве `@babel/runtime/helpers/interopRequireDefault`
  (изолированные node_modules pnpm) — это был предсуществующий дефект сборки,
  исправлен попутно.
- dev-build на устройстве (шаг 10) — владелец: `pnpm --filter @balloo/mobile-android build:android:eas`
  или локальный dev-build; проверка камеры — только на физическом Android.
