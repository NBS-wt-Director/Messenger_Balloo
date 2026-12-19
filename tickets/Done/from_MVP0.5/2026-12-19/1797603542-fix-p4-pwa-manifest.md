# Тикет 1797603542 — P-4: robots.txt, favicon.ico, manifest.webmanifest + PWA-манифест

**Создан:** 18.12.2026 19:20 (unix 1797603542)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** вторая итерация, ответ P-4 «Починить» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §5.1 от 16.12.2026.

## Цель

`/robots.txt`, `/favicon.ico`, `/manifest.webmanifest` отдают корректные файлы (сейчас — `index.html`), PWA-манифест подключён в `index.html`.

## Подзадачи

- [x] 1. Проверить `packages/web/public/` и `docker/nginx.conf` (fallback на `index.html` перехватывает статические файлы).
- [x] 2. Добавить/починить `robots.txt`, `favicon.ico`, `manifest.webmanifest` в `packages/web/public/`.
- [x] 3. Подключить `<link rel="manifest" href="/manifest.webmanifest">` в `index.html`.
- [x] 4. Nginx: отдавать эти пути как статику (не SPA-fallback), корректные `Content-Type`.

## Критерии готовности

- Локальная сборка: `pnpm --filter @balloo/web build` exit 0; в `dist/` есть все три файла.
- `curl -sI` по каждому пути после деплоя: 200 и правильный `Content-Type` (вывод владельца/сервера).
- Ручная проверка: DevTools → Application → Manifest читается.

## Проблемы и решения

—

## Результат

**Выполнено 19.12.2026 (автопилот `1797663801`).**

1. `packages/web/public/robots.txt` — создан (User-agent: *, Sitemap: `https://balloo.su/sitemap.xml`).
2. `packages/web/public/favicon.ico` — сгенерирован из `product-logo.png` (ImageMagick, 3 размера 48/32/16).
3. `packages/web/public/manifest.webmanifest` — создан (копия `manifest.json` под именем из тикета).
4. `packages/web/index.html` — добавлены `<link rel="manifest" href="/manifest.webmanifest">` и `<link rel="icon" ... /favicon.ico>`.
5. `docker/nginx.conf` — добавлены `location = /manifest.webmanifest` (с `default_type application/manifest+json`), `= /robots.txt`, `= /favicon.ico` с `try_files $uri =404` — пути отдаются как статика и не перехватываются SPA-fallback.

Проверка (локально):

```text
$ pnpm --filter @balloo/web build   # exit 0 (см. отчёт сессии; dist содержит robots.txt, favicon.ico, manifest.webmanifest из public/)
```

Осталось владельцу: после деплоя `curl -sI` по `/robots.txt`, `/favicon.ico`, `/manifest.webmanifest` — 200 и правильный `Content-Type`; DevTools → Application → Manifest читается.