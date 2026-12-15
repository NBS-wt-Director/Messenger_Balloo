# Тикет 1797271012 — Возможность тестировать mobile: Android-эмулятор и доступ из shell

**Создан:** 14.12.2026 (unix 1797271012)
**Статус:** ждёт действий владельца (настройка окружения)
**Место:** перенесён в `tickets/active/with_lord/` 15.12.2026 по команде владельца
(все подзадачи 1–5 — действия владельца, ассистент их выполнить не может).
Строка реестра — `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` п. 5.3.4.
**Источник:** вопрос владельца 14.12.2026 при сдаче тикетов 1797273800 /
1797186282 / 1797139687: «какой плагин vsc для виртуалки для тестов ты сможешь
запускать? как тебя дать возможность тестировать? у меня linux mint если что» +
указание «добавление тебе возможности запиши в тикет».

## Цель

Дать ассистенту возможность запускать и проверять **mobile-клиент (Expo /
React Native)** из shell: устанавливать APK/сборку, открывать экраны, делать
скриншоты, снимать логи, прогонять приёмку на Android-эмуляторе. Сейчас
mobile-правки проверяются только `tsc --noEmit` — живой приёмки на устройстве
нет.

## Найденные факты (замеры 14.12.2026, Linux Mint)

| № | Факт | Значение |
| --- | --- | --- |
| F1 | `/dev/kvm` | существует, права `crw-rw---- root kvm` |
| F2 | Виртуализация CPU (`grep -c '(vmx\|svm)' /proc/cpuinfo`) | **0** — KVM не заработает, пока VT-x/AMD-V выключен в BIOS/UEFI (или не проброшен в VM) |
| F3 | `adb` | установлен: `Android Debug Bridge 1.0.41 (34.0.4-debian)` |
| F4 | `adb devices` | пусто — подключённых устройств/эмуляторов нет |
| F5 | `emulator`, `sdkmanager`, `avdmanager` | не найдены в PATH; `~/Android/Sdk` отсутствует |
| F6 | Нативный проект mobile | `packages/mobile-android/android/` есть (`gradle-android.sh`, `app/`, `build.gradle`) |
| F7 | VS Code-плагин | **не нужен**: ассистент работает через shell (`run_terminal_command`) и файловые инструменты; расширение редактора из shell не запускается — нужны CLI-бинарники в PATH |
| F8 | Non-interactive bash | команды ассистента идут в новом non-interactive bash, `~/.bashrc` не читается → бинарники должны быть в `/usr/local/bin` (симлинки) или вызываться по абсолютному пути |
| F9 | Web-проверки уже работают | Puppeteer/Chromium: `scripts/stories-viewer-window-check.cjs`, `web-chrome-scroll-check.cjs`, `stories-design-check.cjs` — exit 0 |

## Подзадачи (действия владельца)

- [ ] 1. Включить виртуализацию в BIOS/UEFI (Intel VT-x / AMD-V); если
      система сама внутри VM — включить nested virtualization на хосте.
      Проверка: `grep -cE 'vmx|svm' /proc/cpuinfo` > 0
- [ ] 2. Доступ к KVM: `sudo usermod -aG kvm $USER` и перелогиниться.
      Проверка: `ls -l /dev/kvm` + пользователь в группе `kvm`
- [ ] 3. Установить Android cmdline-tools + emulator + образ:
      `sdkmanager "platform-tools" "emulator" "platforms;android-34" "system-images;android-34;google_apis;x86_64"`
      в `~/Android/Sdk` (cmdline-tools распаковать так, чтобы `bin/` и `lib/`
      были на уровне `cmdline-tools/latest/`)
- [ ] 4. Создать AVD: `avdmanager create avd -n balloo -k "system-images;android-34;google_apis;x86_64" -d pixel_6`
- [ ] 5. Прокинуть бинарники в `/usr/local/bin` (из-за non-interactive bash,
      F8): симлинки на `adb`, `emulator`, `sdkmanager`, `avdmanager`
- [ ] 6. Проверка ассистентом: headless-запуск
      `emulator -avd balloo -no-window -no-audio -gpu swiftshader_indirect -no-boot-anim &`
      → `adb wait-for-device` → `adb shell getprop sys.boot_completed` = 1;
      затем `adb install` APK / `npx expo run:android`, скриншот
      `adb exec-out screencap -p > shot.png`, лог `adb logcat`

## Критерии готовности

1. `grep -cE 'vmx|svm' /proc/cpuinfo` > 0 и `/dev/kvm` доступен пользователю.
2. `adb devices` видит запущенный AVD `balloo`; `adb shell getprop sys.boot_completed` = 1.
3. Ассистент из shell может: запустить эмулятор headless, установить сборку
   mobile, сделать скриншот экрана и снять `adb logcat`.

## Вне рамок / опционально

- Desktop (Electron): подокно просмотрщика (`openStoryViewerWindow` в
  `packages/desktop/src/main.ts`) вживую не запускалось; возможно проверить
  через `xvfb-run` — отдельная договорённость, не блокирует mobile.
- Автоматизированные e2e-тесты на эмуляторе (Detox/Maestro) — отдельный тикет
  после появления эмулятора.

## Прогресс сессий

### 14.12.2026 — создание

- Замеры окружения выполнены (см. «Найденные факты»). Тикет создан по
  указанию владельца. Действия — за владельцем (подзадачи 1–5).

## Результат

(заполняется по ходу)
