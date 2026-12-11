**Создан:** 11.12.2026 (unix 1796992100)
**Статус:** готов (проверено, кода не требует)
**Источник:** мета-тикет `tickets/active/1796969400-deploy-system-blue-green.md`,
подзадача 5 (разложение по `tickets/ПРОТОКОЛ.md` §2).
**Ограничения владельца (§25 п.1):** один сервер; второй набор гасится через
`compose stop`; канарейку не делать; схему прода не менять без согласования;
секреты не в git и не в логах. Серверные команды печатает Ксюша, выполняет
владелец (решение №7).

## Цель
`/healthz`-эквивалент у каждого сервиса с реальной проверкой БД/Redis/MinIO —
основа для автопереключения и отката.

## Найденные факты (замеры)
- `packages/server/src/app.ts:97-99` — `GET /health` (liveness):
  `{ status: 'ok', timestamp }`.
- `packages/server/src/app.ts:104-139` — `GET /health/ready` (readiness):
  Prisma `$queryRaw SELECT 1`, Redis `ping()`, MinIO `listBuckets()`; детали
  ошибок наружу не отдаются, текст — в лог сервера; при любом `ok:false` →
  HTTP 503 и `status: 'not_ready'`.
- `packages/server/src/routes/service.ts:43` — `GET /api/service/health`.
- **Вывод:** мета-подзадача 5 закрыта существующим кодом; нового кода не
  требуется, требуется зафиксировать контракт в документации.

## Подзадачи
- [x] 1. Найти существующие health-маршруты (grep `health` в
       `packages/server/src`) — найдены `app.ts:97` и `app.ts:104`.
- [x] 2. Убедиться, что проверка реальная (БД/Redis/MinIO), а не заглушка —
       `app.ts:104-139`: три независимых `try/catch`, 503 при отказе.
- [x] 3. Зафиксировать контракт в `docs/deploy/manual.md`
       (тик. `1796992110-docs-deploy-manual`).

## Критерии готовности
| Критерий | Чем доказывается |
|---|---|
| Liveness и readiness существуют | `grep -n "app.get('/health" packages/server/src/app.ts` |
| Проверка реальная (БД/Redis/MinIO) | вывод `sed -n '95,140p'` |
| Контракт задокументирован | раздел в `docs/deploy/manual.md` |

## Проблемы и решения
Мета-тикет планировал создание `/healthz` «с нуля». Факт: маршруты уже есть
(`health/ready` с реальными проверками). Решение: не плодить второй маршрут,
использовать существующий и описать его в `docs/deploy/manual.md`.

## Результат
**Проверено 11.12.2026 (замер, код не менялся):**

```text
$ grep -n "app.get('/health" packages/server/src/app.ts
97:app.get('/health', (_req, res) => {
104:app.get('/health/ready', async (_req, res) => {

$ sed -n '95,140p' packages/server/src/app.ts
app.get('/health', …)          → { status: 'ok', timestamp }
app.get('/health/ready', …)    → ok-флаги database/redis/minio,
                                 200 'ready' | 503 'not_ready'

$ grep -n "router.get('/health', health)" packages/server/src/routes/service.ts
43:router.get('/health', health);
```

Вывод: мета-подзадача 5 **закрыта существующим кодом**. Контракт описан в
`docs/deploy/manual.md`.
