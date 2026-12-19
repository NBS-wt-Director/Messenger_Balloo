# Задача владельцу 1797663601 — MinIO: пересоздать + диагностика «то грузятся, то нет»

**Создан:** 19.12.2026 12:05 (unix 1797663601)
**Статус:** ждёт владельца
**Источник запроса:** ответ 12 «а» (19.12.2026) — пересоздать MinIO сейчас; пояснение владельца: «аватары то грузятся то нет» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §8.

## Что сделать (выполняет владелец, SSH у Ксюши нет)

### Шаг 1 — read-only диагностика (почему «то грузятся, то нет»)

```bash
cd /data/balloo/repo/docker/prod
docker ps -a --filter name=minio
docker logs --tail 100 balloo-minio
docker stats --no-stream balloo-minio
curl -sI http://127.0.0.1:9000/minio/health/live
curl -sI https://cdn.balloo.su
```

**Ожидаю увидеть:** контейнер `Up` (или `Restarting`!), логи без `OOM`/`error`, health `200`, `cdn.balloo.su` `200`.
**Стоп-условие:** контейнер `Restarting`/`Exited` или в логах `OOM`/`out of memory` — это и есть причина «то грузятся, то нет»; прислать вывод, не пересоздавая.

### Шаг 2 — пересоздать MinIO (решение 12 «а»)

```bash
cd /data/balloo/repo/docker/prod
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate minio
docker ps --filter name=minio
curl -sI https://cdn.balloo.su
```

**Ожидаю увидеть:** контейнер `Up`, `curl` → `200` (или `403` — тогда п.3).
**Стоп-условие:** контейнер не поднялся — прислать `docker logs --tail 100 balloo-minio`.

### Шаг 3 — если `403` (bucket не public)

```bash
docker exec balloo-minio mc alias set local http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"
docker exec balloo-minio mc anonymous set public local/balloo-media
curl -sI https://cdn.balloo.su/<любой-объект>
```

## Критерии готовности

- `curl -sI https://cdn.balloo.su` → `200`; аватар/медиа грузятся стабильно (проверка владельца в браузере, 3–5 обновлений).
- Вывод шагов 1–3 приложен в этот файл.