# Тикет 1797841100 — Профиль владельца `o8eryuhtin`: максимальные права в админке

**Создан:** 21.12.2026 (unix 1797841100)
**Статус:** готов к работе
**Источник запроса:** владелец 21.12.2026 — «в админке у моего профиля должны
быть максимальные права».

## Факты из кода (проверено)

- Сервер: `superadmin` проходит **все** `requireAdminPermission` без записи в
  `admin_permissions` (`packages/server/src/middleware/permissions.ts:3-4`,
  `hasAdminPermission`). `adminOnly`/`superadminOnly` — `middleware/auth.ts:210,238`.
- Клиент админки: роль берётся из `GET /api/users/me`
  (`packages/web-admin/src/sessionStore.ts:29-36`), кэш — **до перезагрузки
  страницы** (`loadSession` без `force` не повторяет запрос при `status==='ready'`).
- Sidebar фильтрует `superadminOnly`-пункты по `user?.role === 'superadmin'`
  (`AdminLayout.tsx:307`).
- На проде (20.12) SQL `UPDATE users SET role='superadmin' WHERE username='o8eryuhtin'`
  — команда из `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` R6; **выполнение владельцем не подтверждено**.

## Подзадачи

- [ ] 1. Проверить на сервере (read-only, команда владельцу): роль
  `o8eryuhtin` и строка `admin_permissions`:
  `docker exec balloo-postgres psql -U balloo -d balloo -c "SELECT id, username, role FROM users WHERE username='o8eryuhtin';"`
- [ ] 2. Если роль не `superadmin` — команда владельцу (R6): `UPDATE users SET
  role='superadmin' …`; после — **перезагрузить страницу админки** (кэш роли).
- [ ] 3. Улучшение клиента (код): кнопка «Обновить сессию» в шапке админки —
  `loadSession(true)` (перечитать `/api/users/me` без выхода из аккаунта).
  Малый фикс, снимает класс «роль выдали, а панель не видит».
- [ ] 4. Тест: `AdminLayout` при `role==='superadmin'` показывает все пункты,
  включая `superadminOnly` (Метрики); при `admin` — скрывает.
- [ ] 5. Проверка: `tsc --noEmit` → тесты web-admin → `vite build`.

## Критерии готовности

- [ ] Роль и права подтверждены read-only SQL-выводом владельца.
- [ ] Кнопка «Обновить сессию» работает (тест + сборка).
- [ ] Приёмка владельца: все разделы `admin.balloo.su` видны под `o8eryuhtin`.