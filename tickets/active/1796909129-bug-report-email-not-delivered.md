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

- [ ] 1. Батч A (read-only): env получателей, статусы последних отчётов, логи
      `[EMAIL]`/`[BUG_REPORT]`, `mailq`, `mail.log`, доступность `172.19.0.1:25`.
- [ ] 2. По результату — точечная починка (список адресов / relay / DNS).
- [ ] 3. Добавить `i@o8eryuhtin.ru` в `BUG_REPORT_EMAILS` (решение владельца).
- [ ] 4. Контрольный отчёт с прода → `emailStatus='sent'` + письмо в ящике.

## Что НЕ делаем

- Не меняем SMTP-схему (хостовый postfix без SASL — рабочая конфигурация,
  письма верификации/сброса пароля идут через неё же).
- Не трогаем `balloo-server`, пока не получен батч A: пересоздание контейнера
  потеряет логи и усложнит диагностику.
