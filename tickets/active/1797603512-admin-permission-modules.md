# Тикет 1797603512 — Админка: 7 модулей прав `admin_permissions`

**Создан:** 18.12.2026 19:20 (unix 1797603512)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 22 «а» — список модулей согласован — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

В `admin_permissions` добавлены 7 модулей; выдаёт только `superadmin`.

## Подзадачи

- [ ] 1. Модули: `chats.read`, `chats.moderate`, `stories.moderate`, `calls.read`, `payments.read`, `invites.read`, `devices.read`.
- [ ] 2. Миграция (аддитивная) в `packages/shared/prisma/migrations` + сид модулей.
- [ ] 3. Сервер: middleware проверки модуля на админских эндпоинтах (403 без модуля).
- [ ] 4. UI `web-admin`: экран «Права админов» — чекбоксы 7 модулей у superadmin; у admin — «вам доступен …» + заглушка.

## Критерии готовности

- Миграция аддитивная: `git diff --stat <a>..<b> -- packages/shared/prisma` показывает только новые файлы.
- Тесты server: superadmin выдаёт модуль — 200; admin без модуля — 403. jest 0 failed.
- `pnpm --filter @balloo/web-admin build` — exit 0.

## Проблемы и решения

—

## Результат

—