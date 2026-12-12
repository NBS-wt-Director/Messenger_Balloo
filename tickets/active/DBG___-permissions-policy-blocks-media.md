Тип: ДЕБАГ

# Тикет 1797072657 — Permissions-Policy запрещает камеру и микрофон на проде

**Создан:** 12.12.2026 (unix 1797072657)
**Статус:** в работе
**Источник:** приёмка владельца тикета `1797059089` (окно записи) 12.12.2026:
диалог разрешения к микрофону/камере не появляется никогда; `balloo.su`
отсутствует в списках «Доступ к микрофону» (оба таба); `chrome://policy`
пуст; на других сайтах (webcammictest) запись работает.

## Корень дефекта

Заголовок `Permissions-Policy` с пустыми списками `camera=()`, `microphone=()`
выставляется на всех ответах и **полностью запрещает** браузеру эти API —
`getUserMedia()` отбивается до показа диалога разрешения. Отсюда все симптомы:

| Симптом | Объяснение |
|---|---|
| диалог «Сайт хочет доступ к микрофону» не появляется | API запрещено политикой страницы, запрос не формируется |
| `balloo.su` нет ни в «Разрешен», ни в «Запрещен» | решению сайта нечего быть запомненным |
| `chrome://policy` пуст | политика не в браузере/ОС, а в нашем HTTP-заголовке |
| браузер пишет «Ваша организация запретила…» | это штатная формулировка Chrome именно для `Permissions-Policy` |
| на других сайтах запись работает | там заголовка нет |

**Где живёт дефект:**

| Файл | Строка | Значение |
|---|---|---|
| `docker/nginx.conf` | 58–60 | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()` |
| `docker/prod/nginx-production.conf` | 65 | `camera=(), microphone=(), geolocation=(), payment=()` |

Комментарий в `docker/nginx.conf:59` фиксирует устаревшее допущение:
«мессенджер не использует их в веб-версии». Оно неверно уже давно — веб-версия
использует камеру и микрофон в трёх местах:

| Функция | Код | Когда появилась |
|---|---|---|
| Проверка устройств звонков | `packages/web/src/screens/calls/DeviceCheckModal.tsx:98,126` | звонки |
| QR-сканирование при входе | `packages/web/src/screens/auth/PairScanScreen.tsx:198` | вход по QR |
| Голосовые/видеосообщения | `packages/web/src/components/chat/VoiceMessageModal.tsx:209,268,335` | тикет `1797059089` |

Значит заголовок глушит не только новое окно записи, но и **звонки с проверкой
устройств** и **вход по QR-коду** — это не только косметика.

## Подзадачи

- [x] 1. `docker/nginx.conf`: `camera=(self)`, `microphone=(self)`,
      `display-capture=(self)`; `geolocation`, `payment`, `usb`, сенсоры —
      оставить закрытыми (мессенджер их не использует). Комментарий обновлён:
      зафиксировано, что `x=()` — это запрет API, а не «скрытие запроса».
- [x] 2. `docker/prod/nginx-production.conf`: то же для хостового nginx.
- [x] 3. `describeMediaError` в `VoiceMessageModal.tsx`: показывать `err.name`
      и `err.message` дословно вместо единственной догадки про «политику
      организации»; отдельная ветка «устройство не найдено». Причина: текущее
      сообщение одинаково для всех отказов и маскирует настоящий дефект —
      именно оно уводило приёмку от причины.
- [x] 4. Проверки: `tsc --noEmit` web = 0, тесты web 629/79, `vite build` = 0,
      `grep Permissions-Policy` — оба конфига с `camera=(self)`.
- [x] 5. Прод-проверка: `curl -sI https://balloo.su/ | grep -i permissions-policy`
      → `camera=(self), microphone=(self)`; затем браузерная приёмка:
      диалог разрешения появляется, `balloo.su` попадает в настройки сайта.

## Критерии готовности

- Заголовок на проде разрешает `camera` и `microphone` для `self`.
- При клике на кнопку записи браузер показывает диалог разрешения.
- После разрешения сайт появляется в `chrome://settings/content/microphone`.
- Ошибка в окне записи различает «запрещено» / «нет устройства» / «занято».

## Результат

**Статус: код задеплоен и подтверждён выводом сервера 12.12.2026.**
Остаётся браузерная приёмка владельца (диалог разрешения).

### Деплой `c89e78e` (батч владельца, 12.12.2026)

```text
HEAD=c89e78e ; BUILD_TAG=c89e78e
ASSETS_EXIT=0 ; WEB_BUILD_EXIT=0 ; метка assets = c89e78e
balloo-web img=sha256:8151101c2dc2… restarts=0 ; UP_EXIT=0
контейнер: add_header Permissions-Policy "camera=(self), …
curl -sI http://127.0.0.1:8090/ → Permissions-Policy: camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()
curl -sI https://balloo.su/    → permissions-policy: camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()
curl https://balloo.su/ → 200
```

**Важный факт:** хостовый nginx (`/etc/nginx/sites-enabled/balloo-docker.conf`)
заголовок **не перезаписывает** — с домена приходит ровно контейнерное значение.
Правка хостового конфига не потребовалась (проверено `curl` с домена).

Откатный тег: `balloo/web:rollback-<timestamp>` (создан до сборки).
Бэкап конфига: `docker/prod/.env.production.bak-<timestamp>`.

### Что осталось (на владельце)

Браузерная приёмка: открыть `https://balloo.su` → чат → 🎤/🎥 →
**браузер обязан показать диалог разрешения** → после «Разрешить» запись
стартует, `balloo.su` появляется в `chrome://settings/content/microphone`.
