# Тикет 1797603543 — P-5: www.balloo.su, app., staging. отвечают (DNS/nginx)

**Создан:** 18.12.2026 19:20 (unix 1797603543)
**Статус:** в работе (ждёт команд владельца — SSH у ассистента нет)
**Источник запроса:** вторая итерация, ответ P-5 «Починить» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §5.1 от 16.12.2026.

## Цель

`www.balloo.su`, `app.balloo.su`, `staging.balloo.su` не отдают `000` (сейчас недоступны).

## Подзадачи

- [ ] 1. Read-only проверка сейчас: `curl -sI` по трём доменам + `dig +short` — что именно (DNS или nginx).
- [ ] 2. Подготовить команды для владельца:
  - DNS: A-записи `www`, `app`, `staging` → `188.73.176.34` (или CNAME на `balloo.su`);
  - nginx: `server_name` в `/etc/nginx/sites-enabled/balloo-docker.conf` (и синхронно `docker/prod/nginx/balloo-docker.conf`), сертификат (`certbot`).
- [ ] 3. Владелец выполняет → присылает вывод.

## Критерии готовности

- `curl -sI https://www.balloo.su` → 200/301 (не 000); то же для `app.` и `staging.` (вывод приложить).
- `dig +short www.balloo.su` → `188.73.176.34` (или корректный CNAME).
- Правка nginx синхронизирована в репозитории.

## Проблемы и решения

- Блокер: DNS/nginx на сервере — выполняет владелец. Команды — в «Проблемы и решения» после read-only проверки.
- **Репозиторная часть выполнена 19.12.2026 (автопилот `1797663801`):** `www.balloo.su` уже входит в `server_name` основного блока `docker/prod/nginx/balloo-docker.conf` (строка 79) — синхронизация не требовалась. Для `app.`/`staging.` в репозитории серверных блоков нет (сертификаты на хосте не созданы) — команды ниже.

## Результат

**Частично: репозиторий синхронизирован; остальное — только команды владельца (SSH нет).**

Команды для владельца (P-2 п.3 `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`):

1. DNS: A-записи `www`, `app`, `staging` → `188.73.176.34`.
2. На хосте: `www` уже в `server_name` — проверить `nginx -t && systemctl reload nginx`.
3. `app.`/`staging.`: добавить серверные блоки (по образцу `balloo.su` в `docker/prod/nginx/balloo-docker.conf`) + `certbot --nginx -d app.balloo.su -d staging.balloo.su`.

Осталось владельцу: выполнить команды → вывод `curl -sI https://www.balloo.su` (200/301, не 000) и `dig +short www.balloo.su` → `188.73.176.34`.

## Уточнение 24.12.2026 — вариант A (решение владельца)

**Меняем объём: только `www`.** Read-only проверка 23–24.12.2026 показала:
DNS `www`/`app`/`staging` уже резолвится в `188.73.176.34`, `:80` → 301; SAN
сертификата `admin, api, app, balloo, blog, cdn, command, docs, download,
history` — **нет `www` и `staging`**; `app`/`staging` проваливаются в
`default_server` старой альфы (`301 → alpha.balloo.su → 502`), блоков для них в
хостовом nginx нет. `staging` — домен-призрак: реального staging-окружения нет,
env-изоляция (тик. `1796992103`: `.env.beta`, БД `balloo_staging`, bucket
`balloo-media-beta`) не начата; поднимать staging на `.env.production` нельзя
(прод-БД + реальные письма).

Новые шаги владельца (подробно — `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, R4):

1. `sudo certbot certificates` — проверить, знает ли certbot текущий сертификат.
2. `sudo certbot --nginx --expand -d balloo.su -d www.balloo.su` — добавить `www`
   к существующему SAN.
3. `sudo nginx -t && sudo systemctl reload nginx`.
4. `staging` **не поднимать**; `staging` (и, по желанию, `app`) убрать из
   `server_name` хостового nginx; `app`/`staging` — в отложенное до `1796992103`.
5. Проверка: `curl -sI https://www.balloo.su` → 200/301 (не 000); `www` в SAN;
   `dig +short www.balloo.su` → `188.73.176.34`.

Критерий закрытия P-5 теперь: «`www` отвечает 200/301 с валидным сертификатом».