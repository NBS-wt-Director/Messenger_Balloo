**Создан:** 11.12.2026 (unix 1796992101)
**Статус:** не начат
**Источник:** мета-тикет `tickets/active/1796969400-deploy-system-blue-green.md`,
подзадача 2 (часть 1) (разложение по `tickets/ПРОТОКОЛ.md` §2).
**Ограничения владельца (§25 п.1):** один сервер; второй набор гасится через
`compose stop`; канарейку не делать; схему прода не менять без согласования;
секреты не в git и не в логах. Серверные команды печатает Ксюша, выполняет
владелец (решение №7).

## Цель
Заменить жёсткие теги `balloo/*:local` на параметризуемые `${IMAGE_TAG}` /
`${NODE_TAG}`, чтобы green и blue-наборы различались тегом, а не именем
сервиса. Тег `latest` не вводить.

## Найденные факты (замеры)
- `docker/prod/docker-compose.local.yml`: `image: balloo/server:local` (стр. 113),
  `balloo/web:local` (261), `balloo/features:local` (282),
  `balloo/web-admin:local` (304), `balloo/web-history:local` (324),
  `balloo/web-download:local` (344), `balloo/web-assets:local` (226),
  `balloo/web-nodes:local` (237).
- Откатные теги сегодня создаются вручную: `docker tag balloo/server:local
  balloo/server:rollback-<дата>` (батч E в тик. `1796970515` §6).
- **Риск:** правка `image:` в compose затрагивает прод — менять только
  обратно-совместимо (дефолт `${IMAGE_TAG:-local}`) и с `docker compose config`
  до и после правки.

## Подзадачи
- [ ] 1. Замер: `grep -n "image: balloo/" docker/prod/docker-compose.local.yml` —
       зафиксировать 8 строк.
- [ ] 2. Снять `docker compose -f docker-compose.local.yml --env-file
       .env.production config` ДО правки (артефакт в тикет) — базовый снимок.
- [ ] 3. Заменить теги на `${IMAGE_TAG:-local}` / `${NODE_TAG:-local}` (8 строк);
       дефолты сохранены → поведение без env не меняется.
- [ ] 4. Снять `config` ПОСЛЕ и diff'ом доказать: без `IMAGE_TAG` вывод
       идентичен базовому снимку; с `IMAGE_TAG=blue` теги меняются.
- [ ] 5. Команды на сервере владельцу: `IMAGE_TAG=blue $COMPOSE build server` и
       `docker images --format '{{.Repository}}:{{.Tag}}'`.
- [ ] 6. Обновить батчи E/G в тикетах деплоя (тег отката = `${NODE_TAG}`).

## Критерии готовности
| Критерий | Чем доказывается |
|---|---|
| Поведение без env не изменилось | diff `compose config` до/после — пустой |
| Теги параметризуемы | `IMAGE_TAG=blue docker compose config` → `balloo/server:blue` |
| `latest` не появился | `docker images` без `:latest` у `balloo/*` |

## Проблемы и решения
Не возникали (работа не начата).

## Результат
Пусто — тикет не выполнялся.
