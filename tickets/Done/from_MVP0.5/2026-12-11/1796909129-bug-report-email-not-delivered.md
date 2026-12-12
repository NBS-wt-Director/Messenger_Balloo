# 1796909129 — Почта канала «Сообщить о баге» не доходит

**Симптом (владелец, 10.12.2026):** после отправки отчёта из формы 🐞 письмо не
пришло ни на `balloo.Messenger@yandex.ru`, ни на `o8eryuhtin@yandex.ru`, ни на
`i@o8eryuhtin.ru`.

## Что уже известно из кода (без сервера)

- `bugReportService.deliverEmail()` берёт получателей из `BUG_REPORT_EMAILS`
  (`packages/server/src/services/bugReportService.ts:218`), пустой список →
  статус `emailStatus='skipped'`, письмо не отправляется.
- Дефолт схемы: `o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru`
  (`config/env.ts:127`). Адреса `i@o8eryuhtin.ru` там нет вовсе — он не мог
  получить письмо даже при работающем SMTP.
- В `docker/prod/.env.production` строки `BUG_REPORT_EMAILS` **нет** → работает
  дефолт (два адреса).
- Отправка идёт через `nodemailer` на `SMTP_HOST` = шлюз docker-сети
  `172.19.0.1` (хостовый postfix), `SMTP_USER/PASSWORD` убраны — без SASL.
- Статус доставки пишется в запись `BugReport.emailStatus` (`sent|failed|skipped`).

## Гипотезы (проверяются батчем A)

| # | Гипотеза | Признак |
|---|---|---|
| H1 | Отчёт не дошёл до БД (honeypot / 4xx) | в `BugReport` нет записи за сегодня |
| H2 | `emailStatus='failed'` | postfix отверг (relay denied / 5xx) |
| H3 | `emailStatus='skipped'` | `BUG_REPORT_EMAILS` пуст в контейнере |
| H4 | Письмо ушло, но в спам/фильтр Яндекса | `emailStatus='sent'`, в mail.log `status=sent` |
| H5 | postfix на хосте не слушает / не релеит | `NO_SMTP_LISTEN`, `mailq` с очередью |

## Шаги

- [x] 1. Батч A (read-only): env получателей, статусы последних отчётов, логи
      `[EMAIL]`/`[BUG_REPORT]`, `mailq`, `mail.log`, доступность `172.19.0.1:25`.
- [x] 2. По результату — точечная починка (список адресов / relay / DNS).
- [x] 3. Добавить `i@o8eryuhtin.ru` в `BUG_REPORT_EMAILS` (решение владельца).
- [x] 4. Контрольный отчёт с прода → `emailStatus='sent'` + письмо в ящике.


## Результат батча A (10.12.2026)

Гипотеза **H4 подтверждена**: письма уходят, вопрос только в адресе ящика.

| Что проверяли | Вывод |
|---|---|
| `BUG_REPORT_EMAILS` в контейнере | **переменной в контейнере нет вовсе** → работает zod-дефолт `o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru` (`config/env.ts:127`); `i@o8eryuhtin.ru` в списке отсутствует |
| `bug_reports` | `BR-QQ4WGE`: `emailStatus='sent'`, `botStatus='skipped'`, `kind='bug'` |
| `docker logs balloo-server` | `[EMAIL] SMTP connection verified successfully`, `[EMAIL] Sent to o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru messageId: <b8bd449c-…@balloo.su>` |
| `mailq` | `Mail queue is empty` — ретраев и застрявших писем нет |
| `mail.log` | `C94A61003CC`: по обоим адресам `relay=mx.yandex.ru[77.88.21.249]:25 … status=sent (250 2.0.0 Ok: queued on mail-nwsmtp-mxfront-production-main-96)` |
| `ss -lntp` | postfix слушает `0.0.0.0:25` и `[::]:25` — H5 отпадает |
| SMTP из контейнера | `SMTP_HOST=172.19.0.1 SMTP_PORT=25`; проверка `/dev/tcp` **недействительна** — `docker exec` запускает `dash`, а `/dev/tcp` — расширение bash |

Итог: `emailStatus='sent'`, postfix принял оба письма и передал их в
`mx.yandex.ru` с ответом `250 Ok`. Значит `skipped`/`failed` исключены; на
`i@o8eryuhtin.ru` письмо не могло прийти по построению.

### Две ловушки диагностики, замедлившие разбор

1. `printf "[%s]" "$VAR"` печатает `[]` и для **пустой**, и для **отсутствующей**
   переменной. Различать нужно так:
   `docker exec balloo-server sh -c 'env | grep -c "^BUG_REPORT_EMAILS="'` →
   `0` = переменной нет, `1` = есть (со значением).
2. Первая проверка SQL использовала `to_timestamp("createdAt"/1000)`, хотя
   `createdAt` в `bug_reports` хранится в секундах (см. «Побочная находка») —
   отсюда `1970-01-21`.

## Причина №2: переменная не доходила до контейнера

Правка `.env.production` сама по себе ничего не меняет: у сервиса `server` в
`docker-compose.local.yml` **нет `env_file`**, а список `environment:` задан
вручную. В контейнер попадают только перечисленные там переменные, поэтому
`BUG_REPORT_*` из `.env.production` отсекались на входе, и `up -d --force-recreate
server` воспроизводил ту же картину (`BUG_REPORT_EMAILS=[]`, `BR-T3YTER` снова
`sent` на два адреса по дефолту).

Исправление (тик. `1796909129`, правки в git): в `docker-compose.local.yml` и
`docker-compose.prod.yml` в `environment` сервиса `server` добавлены
`BUG_REPORT_EMAILS`, `BUG_REPORT_BOT_USERNAME`, `BUG_REPORT_WEBHOOK_URL`,
`BUG_REPORT_SALT` с интерполяцией из `--env-file`.

Локальная проверка:

```bash
BUG_REPORT_EMAILS='i@o8eryuhtin.ru,o8eryuhtin@yandex.ru' \
  docker compose -f docker/prod/docker-compose.local.yml config | grep BUG_REPORT
# → BUG_REPORT_EMAILS: i@o8eryuhtin.ru,o8eryuhtin@yandex.ru
# → BUG_REPORT_BOT_USERNAME: ""  BUG_REPORT_SALT: ""  BUG_REPORT_WEBHOOK_URL: ""
```

`docker-compose.prod.yml` содержит ту же четвёрку строк; его `config` не
проверяется по **существовавшей до правки** причине:
`services.deploy.replicas: can't set container_name and server as container name
must be unique` (воспроизводится на `HEAD`, к этой задаче отношения не имеет).
Старый `docker-compose.yml` не правился (не используется на проде).


Итог: `emailStatus='sent'`, postfix принял оба письма и передал их в
`mx.yandex.ru` с ответом `250 Ok`. Значит `skipped`/`failed` исключены; на
`i@o8eryuhtin.ru` письмо не могло прийти по построению.

Почему `emailStatus` не был виден в админке как ошибка: статус корректный —
`sent`. Проблема была не в доставке, а в списке получателей.

## Починка (выполняет владелец на сервере)

Шаг 1 уже сделан владельцем (`.env.production` содержит
`BUG_REPORT_EMAILS=i@o8eryuhtin.ru,o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru`,
бэкап `.env.production.bak-20261210-email`), но до контейнера он не дошёл —
см. «Причина №2». После `git pull` на сервере достаточно пересоздать `server`:

```bash
cd /data/balloo/repo
git checkout -B main origin/main
cd docker/prod
DC="docker compose -f docker-compose.local.yml --env-file .env.production"
$DC config | grep BUG_REPORT          # ожидаем непустое значение EMAILS
$DC up -d --no-deps --force-recreate server
sleep 20
docker exec balloo-server sh -c 'env | grep -c "^BUG_REPORT_EMAILS="'   # ожидаем 1
docker exec balloo-server sh -c 'printenv BUG_REPORT_EMAILS'
```

Миграций в этом батче нет, `prisma migrate deploy` в entrypoint — no-op.

Проверка после отправки контрольного отчёта из формы 🐞:

```bash
docker exec balloo-postgres psql -U balloo -d balloo -c \
'select "publicId", to_timestamp("createdAt")::timestamp(0) as created,
        "emailStatus", "botStatus" from bug_reports order by "createdAt" desc limit 5;'
sudo -n grep 'i@o8eryuhtin' /var/log/mail.log | tail -10
docker logs --since 10m balloo-server 2>&1 | grep '\[EMAIL\]'
```

Ожидание: новый `publicId` с `emailStatus='sent'`, в `[EMAIL] Sent to` — три
адреса, в `mail.log` строка `to=<i@o8eryuhtin.ru> … status=sent`.

## Итог на проде (11.12.2026, BUILD_TAG 946e079)

Выполнено владельцем; вывод сервера:

```text
$DC config | grep BUG_REPORT
BUG_REPORT_EMAILS: i@o8eryuhtin.ru,o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru
docker exec balloo-server sh -c 'env | grep -c "^BUG_REPORT_EMAILS="'  → 1
docker exec balloo-server sh -c 'printenv BUG_REPORT_EMAILS'           → три адреса
server: now_started=2026-12-10T19:36:55Z health=healthy  (был 16:56:55Z)

[EMAIL] Sent to i@o8eryuhtin.ru,o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru
        messageId: <6899fc92-2002-3c97-68e2-74ea79918f43@balloo.su>
CC45B10033B: to=<i@o8eryuhtin.ru>, relay=mx.yandex.ru[77.88.21.249]:25,
             dsn=2.0.0, status=sent (250 2.0.0 Ok: queued on mail-nwsmtp-mxfront-production-main-63)

BR-FJ7FEM | 2026-12-10 19:48:08 | emailStatus=sent | botStatus=skipped
```

Контрольный отчёт `BR-FJ7FEM` дошёл: приложение отправило на все три адреса,
postfix передал в `mx.yandex.ru` с `250 Ok`, в БД `emailStatus='sent'`.

### Осталось на стороне владельца

Открыть письмо в `i@o8eryuhtin.ru` (или проверить спам). Доставка подтверждена
до шлюза Яндекса; если письма нет в ящике — это уже фильтрация Яндекса
(DKIM/SPF домена `balloo.su`), отдельная задача.

### Побочный эффект: bot-канал теперь выключен явно

`BUG_REPORT_BOT_USERNAME` в compose проброшен как `${…:-}`. В `.env.production`
он не задан → в контейнер пришла **пустая строка**, и `resolveBugBotId()`
(`bugReportService.ts:244`) возвращает `null` → `botStatus='skipped'`
(`deliverBot`, строка 305). Раньше переменной не было вовсе и работал дефолт
`bugbot` (`config/env.ts:129`) — но в БД такой учётки нет, поэтому статус был
`skipped` и до правки: поведение не изменилось.

Если бот-копия нужна: создать учётку `bugbot` сидом (`seedBugBot`) и прописать
`BUG_REPORT_BOT_USERNAME=bugbot` в `.env.production`, затем пересоздать `server`.


## Побочная находка

`BugReport.createdAt` хранится в **секундах** (`BigInt(Math.floor(Date.now() /
1000))`, `bugReportService.ts:175`), тогда как остальные модели репозитория
пишут миллисекунды. Админка (`AdminBugReportsScreen.formatDate`) умножает на
1000 — отображение корректное, но запрос `to_timestamp("createdAt")` даёт 1970-й.
Для SQL использовать `to_timestamp("createdAt")` без деления. Выравнивание на
ms — отдельная задача (потребует миграции данных), в этом тикете не делаем.

## Что НЕ делаем

- Не меняем SMTP-схему (хостовый postfix без SASL — рабочая конфигурация,
  письма верификации/сброса пароля идут через неё же).
- Не трогаем `balloo-server`, пока не получен батч A: пересоздание контейнера
  потеряет логи и усложнит диагностику.
- Не добавляем `env_file: .env.production` сервису `server`: это просунуло бы в
  контейнер ВСЕ ключи файла (включая секреты, которые сейчас сознательно не
  проброшены), а список `environment:` остаётся явным контрактом.
