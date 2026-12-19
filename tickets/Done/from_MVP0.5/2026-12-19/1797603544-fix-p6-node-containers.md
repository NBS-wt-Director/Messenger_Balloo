# Тикет 1797603544 — P-6: history/download на свои контейнеры (:8093/:8094)

**Создан:** 18.12.2026 19:20 (unix 1797603544)
**Статус:** в работе (ждёт команд владельца — SSH у ассистента нет)
**Источник запроса:** вторая итерация, ответ P-6 «Починить» (совпадает с ответом 13 «а») — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 и §5.1 от 16.12.2026.

## Цель

`history.balloo.su` и `download.balloo.su` отдают свой бандль (свои контейнеры `127.0.0.1:8093` / `:8094`), а не общий SPA с `:8090`.

## Подзадачи

- [ ] 1. Read-only: проверить, что контейнеры `history`/`download` подняты и слушают 8093/8094.
- [ ] 2. Подготовить команды для владельца: в `/etc/nginx/sites-enabled/balloo-docker.conf` proxy_pass для `history.balloo.su` → `127.0.0.1:8093`, `download.balloo.su` → `127.0.0.1:8094`; синхронно в репозитории `docker/prod/nginx/balloo-docker.conf`.
- [ ] 3. Владелец выполняет `nginx -t && systemctl reload nginx` → вывод.

## Критерии готовности

- `curl -s https://history.balloo.su/` отдаёт бандль, отличный от `balloo.su` (доказательство — хэши `assets/index-*.js`).
- То же для `download.balloo.su` (вывод приложить).
- Правка nginx синхронизирована в репозитории.

## Проблемы и решения

- Блокер: nginx на сервере — выполняет владелец.
- **Репозиторная часть выполнена 19.12.2026 (автопилот `1797663801`):** в `docker/prod/nginx/balloo-docker.conf` добавлены серверные блоки `history.balloo.su` → `127.0.0.1:8093` и `download.balloo.su` → `127.0.0.1:8094` (по образцу блока admin: общий сертификат `balloo.su`, API-прокси на :3100, SPA-прокси на порт контейнера, 80→443 редирект).

## Результат

**Частично: правка nginx синхронизирована в репозитории; остальное — только команды владельца (SSH нет).**

Команды для владельца (P-2 п.4 `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`):

1. Скопировать обновлённый `docker/prod/nginx/balloo-docker.conf` в `/etc/nginx/sites-enabled/balloo-docker.conf` (или вручную добавить два блока history/download).
2. Проверить контейнеры: `docker ps` — `balloo-web-history` (:8093), `balloo-web-download` (:8094) подняты.
3. `nginx -t && systemctl reload nginx`.
4. SAN сертификата: `echo | openssl s_client -connect 127.0.0.1:443 -servername history.balloo.su 2>/dev/null | openssl x509 -noout -ext subjectAltName` — если history/download не в SAN, `certbot --nginx -d history.balloo.su -d download.balloo.su`.

Осталось владельцу: вывод `curl -s https://history.balloo.su/` и `https://download.balloo.su/` — хэши `assets/index-*.js`, отличные от `balloo.su`.