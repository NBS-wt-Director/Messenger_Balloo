# Тикет 1797603542 — P-4: robots.txt, favicon.ico, manifest.webmanifest + PWA-манифест

**Создан:** 18.12.2026 19:20 (unix 1797603542)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** вторая итерация, ответ P-4 «Починить» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §5.1 от 16.12.2026.

## Цель

`/robots.txt`, `/favicon.ico`, `/manifest.webmanifest` отдают корректные файлы (сейчас — `index.html`), PWA-манифест подключён в `index.html`.

## Подзадачи

- [ ] 1. Проверить `packages/web/public/` и `docker/nginx.conf` (fallback на `index.html` перехватывает статические файлы).
- [ ] 2. Добавить/починить `robots.txt`, `favicon.ico`, `manifest.webmanifest` в `packages/web/public/`.
- [ ] 3. Подключить `<link rel="manifest" href="/manifest.webmanifest">` в `index.html`.
- [ ] 4. Nginx: отдавать эти пути как статику (не SPA-fallback), корректные `Content-Type`.

## Критерии готовности

- Локальная сборка: `pnpm --filter @balloo/web build` exit 0; в `dist/` есть все три файла.
- `curl -sI` по каждому пути после деплоя: 200 и правильный `Content-Type` (вывод владельца/сервера).
- Ручная проверка: DevTools → Application → Manifest читается.

## Проблемы и решения

—

## Результат

—