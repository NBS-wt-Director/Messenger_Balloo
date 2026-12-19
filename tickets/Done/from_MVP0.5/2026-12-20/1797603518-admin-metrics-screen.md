# Тикет 1797603518 — Админка: экран «Метрики» (D-1)

**Создан:** 18.12.2026 19:20 (unix 1797603518)
**Статус:** закрыт 20.12.2026 (автопилот `1797663801`; остаток владельцу — ручная приёмка, строка 5 раздела «20.12.2026» в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`)
**Источник запроса:** ответ 28 «а» — экран «Метрики» делаем — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

Экран «Метрики» в `admin.balloo.su` (находка аудита D-1): Prometheus / Grafana / ELK.

## Подзадачи

- [x] 1. Выбрать форму: iframe Grafana / ссылки-плитки / собственный экран с ключевыми метриками (решение записать в тикет; мониторинг-профиль docker уже есть — `KODA.md` §2).
  **Решение 20.12.2026: собственный экран с ключевыми метриками + плитки-ссылки
  Prometheus/Grafana.** Реальные метрики — из существующего `GET /api/admin/metrics`
  (adminController.getMetrics: пользователи/чаты/сообщения/жалобы/баны + последние
  ServiceMetric); ссылки — из переменных сборки `VITE_PROMETHEUS_URL` /
  `VITE_GRAFANA_URL` (не заданы → честное состояние «Не настроен»). iframe Grafana
  отклонён: требует собственной авторизации и на MVP1 хрупок; моки (прежний
  AnalyticsScreen с фейковым DAU 12 345) удалены — правило тикета `1797603519`.
- [x] 2. Право доступа: только superadmin (или отдельный модуль — зафиксировать).
  **Зафиксировано: только superadmin** (отдельный модуль не заводится: `GET
  /api/admin/metrics` — adminOnly, гейт superadmin — на уровне меню и экрана;
  не-superadmin, пришедший по URL, видит состояние отказа).
- [x] 3. UI: пункт меню «Метрики» в блоке «Система» (тикет `1797603517`).
  Пункт `/analytics` в блоке «Система»: раньше `hidden: true` (мок), теперь
  реальный, с флагом `superadminOnly` (AdminLayout фильтрует по `user.role`).

## Критерии готовности

- `pnpm --filter @balloo/web-admin build` — exit 0.
- Ручная проверка: экран открывается, данные/ссылки работают (скриншот в «Результат»).

## Проблемы и решения

- Прежний `AnalyticsScreen` был целиком на моках (фейковые DAU/MAU/топы) и скрыт
  из меню (тик. `1797603519`). Переписан на реальные данные; маршрут `/analytics`
  сохранён (не ломает закладки/тесты роутера).
- Замечание вне рамок тикета: `packages/web/src/store/adminStore.ts` (Дашборд)
  имеет фейковые fallback-значения метрик (12345/1023/45678) при недоступном API —
  кандидат в отдельный тикет (не мой scope: Дашборд не входил в очередь автопилота).

## Результат

**Выполнено 20.12.2026 (автопилот `1797663801`).**

1. `packages/web-admin/src/screens/AnalyticsScreen.tsx` — переписан: реальные
   метрики из `GET /api/admin/metrics` (карточки + таблица последних ServiceMetric),
   плитки Prometheus/Grafana (`VITE_*_URL`, fallback «Не настроен»), состояние
   отказа не-superadmin, состояния загрузки/ошибки. Моков нет.
2. `packages/web-admin/src/api.ts` — `getMetrics()` + типы `AdminMetricsResponse`.
3. `packages/web-admin/src/screens/AdminLayout.tsx` — `NavItem.superadminOnly`,
   пункт «Метрики» виден только superadmin.
4. Тест `AdminLayout.nav.test.tsx` дополнен (аноним/admin — пункта нет;
   superadmin — есть).

Доказательства:

```text
$ pnpm --filter @balloo/web-admin exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/web-admin test                → 6 files, 46 passed (0 failed)
$ pnpm --filter @balloo/web-admin build               → exit 0
```

Осталось владельцу: ручная приёмка — `admin.balloo.su/#/analytics` под superadmin
(скриншот в приёмку), под admin — состояние отказа; плитки работают после задавания
`VITE_PROMETHEUS_URL`/`VITE_GRAFANA_URL` на сборке (команды владельцу — P-2).
