# Тикет 1798135606 — BuildKit: битый cache-mount `prisma-engines` при сборке `server`

**Создан:** 24.12.2026 (unix 1798135606)
**Статус:** `[x]` — закрыт 25.12.2026: `--no-cache` + правка Dockerfile обошли
битый снапшот; деплой `a6409fc` подтверждён (батч G)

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

- [x] 1. Переименован cache id в `docker/Dockerfile.server` и `docker/Dockerfile.web`
      (коммит `93b350d`) — не помогло: snapshot-иды остались те же.
- [x] 2. Убран `--mount=type=cache,id=prisma-engines-v2` с инструкций
      `RUN prisma generate` (builder + prod в `Dockerfile.server`, `Dockerfile.web`),
      коммит `da8dec0` — меняет digest слоя, битый снапшот не переиспользуется.
      Изолированный buildx (`docker-container`) не сработал: pull образа завис.
- [x] 3. Пересборка `server` на проде (`F1`) — выполнена 25.12.2026:
      `build --no-cache server` обошёл битый снапшот, `server` Up (healthy),
      миграций 46, `Seed OK`, `[WS]` инициализирован (батч G).
- [x] 4. Пересборка web (`F2`) и батч `G` — выполнены 25.12.2026: web-assets /
      web-nodes собрались штатно (с кэшем), 5 узлов Up, бандль
      `index-BI2i4_A2.js`, `turn:188.73.176.34` в бандле → 1, Service API 200/401.
      **Тикет закрыт, переносится в `Done/`.**
