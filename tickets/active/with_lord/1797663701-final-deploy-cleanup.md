# Задача владельцу 1797663701 — очистка предрелизного мусора вместе с финальным деплоем MVP0.5

**Создан:** 19.12.2026 12:30 (unix 1797663701)
**Статус:** ждёт владельца — выполняется **вместе с финальным деплоем MVP0.5** (ответ 2, §10)
**Источник запроса:** ответы 2 (3.6 «да, всё, но вместе с финальным деплоем»), 10 (CSP «а»), 12 (MinIO «а»), 11 (чаты/аватар «да»), 12 (архив/`pm2 save`/образ «да») — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1, §8, §10.

## Что сделать (выполняет владелец; SSH у ассистента нет)

Выполнять **одним батчем при финальном деплое MVP0.5** (после сборки/пересоздания контейнеров).

### 1. CDN/MinIO

```bash
cd /data/balloo/repo/docker/prod
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate minio
curl -sI https://cdn.balloo.su
```

(диагностика «то грузятся, то нет» — см. `with_lord/1797663601-minio-recreate.md`; если 403 — bucket `balloo-media` → Access Policy `public`)

### 2. CSP `frame-src` (Метрика)

В `/etc/nginx/sites-enabled/balloo-docker.conf` и синхронно в `docker/prod/nginx/balloo-docker.conf`:
`frame-src 'none'` → `frame-src 'self' https://mc.yandex.ru`, затем:

```bash
nginx -t && systemctl reload nginx
```

### 3. Тестовые чаты-сироты и битый аватар Яндекса

- тестовые чаты-сироты — скрипт тикета `1795254659` (порядок: **сначала чаты, потом пользователи**);
- битый аватар Яндекса — очистить поле `avatarUrl` у пользователя (`GET https://avatars.yandex.net/...` → 404).

### 4. Архив старой альфы (2,3 ГБ)

Заархивировать `sites/alpha.balloo.su` на `sdd` и удалить с `/`.

### 5. `pm2 save`

```bash
pm2 save
```

### 6. Удалить старый образ

```bash
docker rmi balloo/web:rollback-20260924
```

## Критерии готовности

- Вывод каждой команды приложен в этот файл.
- `curl -sI https://cdn.balloo.su` → 200; CSP без ошибки `frame-src` в консоли; чаты-сироты/аватар убраны; `pm2 save` выполнен; старый образ удалён.

## Стоп-условия

- `docker compose down`/`rm`/`network prune`, `up -d --build` на весь стек, `systemctl restart docker`, `git clean -fd`/`reset --hard`, `docker builder prune -a` — **запрещены** (`AGENTS.md` §6).