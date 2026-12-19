# Команды владельцу 1797603502 — coturn (TURN) на 188.73.176.34

**Создан:** 19.12.2026 (в рамках мета-тикета 1797663801)
**Статус:** ждёт владельца — выполняется при ближайшем деплое (ответ 75: «команды — после кода, при ближайшем деплое»)
**Источник:** тикет `tickets/active/1797603502-calls-turn.md`, решение 74 (coturn на том же физическом сервере).

## Зачем

Звонки Balloo (WebRTC) за NAT и на мобильных сетях без TURN-реле часто не
соединяются. Код уже готов: клиент читает `VITE_TURN_URL` / `VITE_TURN_USERNAME` /
`VITE_TURN_CREDENTIAL` из бандля (web-сборка, тик. 1797603502). Осталось поднять
coturn на сервере и вписать учётки в `.env.production`.

## Шаг 1 — установка (sudo)

```bash
sudo apt-get update
sudo apt-get install -y coturn
```

**Ожидаю:** `coturn` ставится без ошибок.
**Стоп-условие:** пакет не найден — прислать вывод `apt-get install`, решим через docker-образ `coturn/coturn`.

## Шаг 2 — конфиг `/etc/turnserver.conf`

Дописать/заменить содержимое (файл бэкапнуть: `sudo cp /etc/turnserver.conf /etc/turnserver.conf.bak`):

```bash
# Учётки (логин:пароль) — сгенерировать и запомнить
sudo htpasswd -bc /etc/coturn/turnserver.conf balloo <СЕКРЕТ_УЧЁТКИ>
```

Содержимое `/etc/turnserver.conf`:

```
listening-port=3478
fingerprint
use-auth-secret
static-auth-secret=<ДЛИННЫЙ_СЛУЧАЙНЫЙ_СЕКРЕТ>
realm=balloo.su
listening-ip=0.0.0.0
relay-ip=0.0.0.0
min-port=49152
max-port=49999
allowed-peer-ip=0.0.0.0-255.255.255.255
no-multicast-peers
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=127.0.0.0-127.255.255.255
denied-peer-ip=169.254.0.0-169.254.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
no-cli
```

Генерация секретов: `openssl rand -hex 32` (два раза: для учётки и для static-auth-secret).

> Вариант проще (без use-auth-secret): `lt-cred-mech` + `user=balloo:<СЕКРЕТ>` в
> конфиге; тогда в `.env.production` идут те же логин/пароль.

## Шаг 3 — порты (файрвол/облако)

Открыть входящие: `3478/tcp`, `3478/udp`, `5349/tcp`, `5349/udp`, диапазон
`49152-49999/udp` (relay). На хосте с ufw:

```bash
sudo ufw allow 3478/tcp && sudo ufw allow 3478/udp
sudo ufw allow 5349/tcp && sudo ufw allow 5349/udp
sudo ufw allow 49152:49999/udp
```

## Шаг 4 — запуск и проверка STUN

```bash
sudo systemctl enable --now coturn
sudo systemctl status coturn --no-pager
sudo turnutils_stunclient -p 3478 127.0.0.1
```

**Ожидаю:** `status coturn` → `active (running)`; `turnutils_stunclient` печатает
XOR-MAPPED-ADDRESS (сервер видит публичный IP).
**Стоп-условие:** coturn не стартует — прислать `sudo journalctl -u coturn -n 50`.

## Шаг 5 — вписать в `.env.production` (sudo vi /data/balloo/repo/docker/prod/.env.production)

```
VITE_TURN_URL=turn:188.73.176.34:3478
VITE_TURN_USERNAME=balloo
VITE_TURN_CREDENTIAL=<СЕКРЕТ_УЧЁТКИ>
```

## Шаг 6 — пересобрать web (при ближайшем деплое, батч F по KODA.md §6)

```bash
cd /data/balloo/repo/docker/prod
export BUILD_TAG=$(git -C /data/balloo/repo rev-parse --short HEAD)
docker compose -f docker-compose.local.yml --env-file .env.production \
  --profile build build web-assets
docker compose -f docker-compose.local.yml --env-file .env.production build web
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web
```

`BUILD_TAG` — в обеих командах (защита STALE_ASSETS, KODA.md §6).

## Критерии готовности

- `turnutils_stunclient` отвечает с сервера (вывод приложить).
- Звонок mobile-интернет ↔ Wi-Fi соединяется (подтверждение владельца в браузере, тик. 1797603502 п.5).
- В бандле есть маркер TURN: `curl -s http://127.0.0.1:8090/ | grep -c turn:` ≥ 1 (или grep по assets).