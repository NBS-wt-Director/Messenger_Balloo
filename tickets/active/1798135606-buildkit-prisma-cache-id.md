# Тикет 1798135606 — BuildKit: битый cache-mount `prisma-engines` при сборке `server`

**Создан:** 24.12.2026 (unix 1798135606)
**Статус:** `[~]` — фикс в коде (переименование cache id), ждёт пересборки `server` на проде

## Проблема

Во время деплоя `f1a40e1` (батч F1, сборка `server`) SSH-сессия оборвалась
посередине сборки. После этого `docker compose build server` стабильно падает:

```text
#18 [builder 10/15] RUN --mount=type=cache,id=prisma-engines,... cd packages/shared && npx prisma generate
failed to solve: failed to commit ynzmrywkcz108jsvutg2vx5ec to f4o0dc1vsgp92q7a6hs73z3sc
during finalize: failed to stat active key during commit: snapshot ... does not exist: not found
```

Причина: в BuildKit остался битый snapshot cache-mount `prisma-engines`
(сборка убита обрывом). `docker buildx prune --filter type=exec.cachemount -f`
(689 MB) битый snapshot не убрал — ошибка повторяется.

## Решение

Переименовать cache id `prisma-engines` → `prisma-engines-v2` в
`docker/Dockerfile.server` и `docker/Dockerfile.web` (6 мест) — BuildKit
создаст свежий snapshot cache-mount. Данные (скачанные prisma-engines)
перекачаются один раз (~50 МБ).

## Подзадачи

- [x] 1. Переименован cache id в `docker/Dockerfile.server` (4 места) и
      `docker/Dockerfile.web` (2 места).
- [ ] 2. Пересборка `server` на проде (`F1`) — владелец.
- [ ] 3. Пересборка web (`F2`) и батч `G`.
