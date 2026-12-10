# Тикет 1796027871 — features.test.ts: флакующий тест счётчика ответов в комментариях

**Создан:** 30.11.2026 (unix 1796027871)
**Источник:** найден при прогоне проверок тикета `1795894524` (деплой `13b521d`).
**Приоритет:** низкий (тест, не продукт). К правкам `1795894524` отношения не имеет.
**Статус:** перенесён в `Done/` 09.12.2026 по решению владельца — **не выполнен**,
весь план (F1–F4) перенесён в `tickets/active/1796817226-remaining-work-combined.md`,
блок A.

## Симптом

`pnpm test:server` (последовательно, `--runInBand`):

```
FAIL src/__tests__/features.test.ts
● Features API (фич-реквесты) › feature comments (В-117) › supports text payload and parentId for replies

    expect(received).toBe(expected)
    Expected: 1
    Received: 0

      332 |       expect(listRes.status).toBe(200);
      333 |       expect(listRes.body.total).toBe(2);
    > 334 |       expect(listRes.body.comments[0]._count.replies).toBe(1);
```

Полный прогон 29.11.2026: `Test Suites: 1 failed, 56 passed` /
`Tests: 1 failed, 847 passed, 848 total`. Прогон 30.11.2026 после правок:
**848 passed / 57 suites** — т.е. падение плавающее.

## Диагноз (проверено чтением кода)

Тест (`features.test.ts:318-335`) ждёт, что в `GET /api/features/:id/comments`
первым идёт родительский комментарий, у которого `_count.replies === 1`.

`getFeatureComments` (`packages/server/src/services/featureService.ts:393-404`)
сортирует `orderBy: { createdAt: 'desc' }`, а `createdAt` пишется в **секундах**:
`createdAt: Math.floor(Date.now() / 1000)` (`featureService.ts:365`).

Отсюда два эффекта:

1. **Порядок неустойчив.** Родитель и ответ часто попадают в одну unix-секунду →
   порядок внутри равных ключов не определён Postgres → `comments[0]` бывает
   ответом (у него `_count.replies = 0`) → `Expected 1, Received 0`.
2. **Сортировка «сначала ответы» логически неверна.** При `desc` ответ,
   созданный позже родителя, стабильно встанет **перед** ним, как только
   пересёк границу секунды. Тест проходит только по совпадению секунд.

## План

- [ ] F1. Тест не должен зависеть от порядка секунд: искать комментарий по `id`
      (`listRes.body.comments.find(c => c.id === parentId)._count.replies`),
      а не по индексу `[0]`.
- [ ] F2. Сервис: сортировка, годная для ленты комментариев —
      сначала корни (`parentId: null`), ответы внутри треда; вторичный ключ
      `id` для детерминизма при равных `createdAt`
      (`orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]` + группировка тредов
      либо поле `rootId`). Выбор зафиксировать здесь же комментарием.
- [ ] F3. Проверить, не завязан ли экран `web-features` на текущий плоский
      порядок (grep по `comments` в `packages/web-features/src`) — при смене
      формы ответа обновить клиент.
- [ ] F4. Прогон 10 раз подряд: `for i in $(seq 10); do pnpm --filter
      @balloo/server exec jest features --runInBand 2>&1 | grep '^Tests:'; done`
      → 10/10 зелёные. До правки — зафиксировать число падений тем же циклом.

## Критерии готовности

10 последовательных прогонов `jest features` без единого падения; серверные
тесты монорепо зелёные; клиент фич-реквестов не регрессировал.

## Проблемы и решения

_(по ходу)_

## Результат

_(по ходу)_
