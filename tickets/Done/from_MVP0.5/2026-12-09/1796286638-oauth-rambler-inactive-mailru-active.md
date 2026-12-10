# Тикет 1796286638 — OAuth: Rambler неактивен, Mail.ru используется

**Создан:** 03.12.2026 (unix 1796286638)
**Источник:** владелец (чат 03.12.2026, во время деплоя `50b3587`):
«рамблер пока недоступен. mail.ru используем, рамблер делаем неактивным».
**Связано:** `with_lord/❗СДЕЛАТЬ-ВАМ-ключи-QR-Rambler.md` (п.2 — ключи Rambler),
`1792095104` (плитки OAuth), P20/P21 (authorize-цикл), `1795678493` (деплой).

---

## Что проверено чтением кода и живым продом

| Провайдер | Сервер (`authService.ts:938-963`) | Web (`OAuthGrid.tsx:37-44`) | Прод (замер 03.12) |
|---|---|---|---|
| Яндекс | в `OAUTH_PROVIDER_ENV` | `configured: true` | `302 → oauth.yandex.ru` |
| VK | в `OAUTH_PROVIDER_ENV` | `configured: true` | `302 → oauth.vk.com` |
| **Mail.ru** | в `OAUTH_PROVIDER_ENV` | `configured: true` | `302 → connect.mail.ru` (client `01a0671…`) |
| **Rambler** | **нет** в реестре | `configured: false` (серая, `aria-disabled`) | `302 → /#/login?oauth_error=not_configured` |
| Max / Госуслуги | нет | `configured: false` | — |

Тип входа (`authService.ts:866`) допускает `yandex | vk | mailru | max` — Rambler
в список не входит, то есть даже прямой запрос с `provider=rambler` не создаст
пользователя. **Web-часть требования уже выполнена, правки не требует.**

## Находка: мобильное приложение расходится с web

`packages/mobile-android/src/screens/auth/LoginScreen.tsx:124-131` — кнопка
«Войти через Rambler» отрисована **активной** (жёлтый фон `#ffcc00`, белый текст),
тогда как в web она серая и недоступная. Обработчик `handleOAuth` (`:74-77`) —
заглушка: показывает `Alert` «перенаправление на страницу авторизации» и не
делает запроса. То же и для Яндекса/Mail.ru (в mobile OAuth не реализован —
вне этого тикета).

Последствие для пользователя: в Android-приложении Rambler выглядит рабочим
способом входа, которым не является.

## План

- [x] M1. `mobile-android/src/screens/auth/LoginScreen.tsx`: кнопка Rambler
      сделана неактивной — серый фон `rgba(255,255,255,0.08)`, серый текст
      `#8b8b93`, по тапу `Alert` с текстом `oauth.validationNotice`
      («Проходим валидацию. Извините за неудобства.»). Паритет с `OAuthGrid.tsx`.
- [x] M2. VK переведён в неактивные (решение владельца 03.12.2026 в чате деплоя:
      «vk тоже делай не активной»): `OAuthGrid.tsx` `configured: false`,
      макеты `login.html`/`register.html` + `login.md`/`register.md`,
      тест `LoginScreen.test.tsx` (4 неактивных + отдельные кейсы VK и Mail.ru).
      Серверный провайдер VK и `/oauth/vk/callback` НЕ удаляем — плитка не
      редиректит, код остаётся для возможного возврата.
- [x] M3. Rambler остаётся неактивным (правок не потребовалось — был так).
- [x] M4. Проверки: web `tsc --noEmit` = 0; web `vitest LoginScreen` 11/11;
      web `vite build` = 0; mobile-android `tsc --noEmit` = 0.
- [x] M5. Ключи Mail.ru получены от владельца 03.12.2026 (скриншот кабинета) и
      записаны в `docker/prod/.env.production:112-113` (client_id
      `01a23c9f7f7170938da7bf6b42a43730`, секрет — там же). Callback URL в
      кабинете = `https://api.balloo.su/api/auth/oauth/mailru/callback` —
      совпадает с `MAILRU_REDIRECT_URI`. Осталось: применить на сервере +
      браузерная приёмка полного цикла.
- [x] M6. Чистка боевых секретов из отслеживаемых шаблонов: `.env.example`,
      `.env.production.example`, `apikeys.json.example` (OAuth-ключи, JWT,
      SETUP_PASSWORD, ADMIN_INSTALL_PASSWORD → пустые значения).
- [x] M7. Ротация секретов в кабинетах Яндекс/VK/Mail.ru + решение по
      `.env.production` / `docker/prod/.env.production` / `instruktion_get_keys.md`
      — **снято решением владельца 09.12.2026:** «ротацию секретов пока не
      делаем». Вход Mail.ru работает и без неё.

## Mail.ru: перевыпуск ключей (M5, владелец)

Прода на 03.12 отдаёт authorize с текущим клиентом:
`GET /api/auth/oauth/mailru` → `302 connect.mail.ru/oauth/authorize?client_id=01a06711…&redirect_uri=https://api.balloo.su/api/auth/oauth/mailru/callback&scope=userinfo`.

**Что НЕ удалось проверить терминалом:** живёт ли клиент `01a067110db474148019fe5602471858`.
`curl` на connect.mail.ru отвечает `200` и «Не указано приложение / не передан
client_id» и на боевой ключ, и на заведомо неверный `BOGUS123` — страница
рендерится JS-ом, параметры теряются. Вывод о нерабочем ключе — со слов
владельца (скриншот), не из моего замера. Диагноз в комментариях кода поэтому
не утверждается.

Код сервера под новые ключи менять не нужно: `OAUTH_PROVIDER_ENV.mailru`
(`authService.ts:952`) читает `MAILRU_CLIENT_ID` / `MAILRU_CLIENT_SECRET` /
`MAILRU_REDIRECT_URI`; обмен — `exchangeMailruCode` (`:1025`, POST
`connect.mail.ru/oauth/token`), профиль — `getMailruUser` (`:1051`, GET
`oauth.mail.ru/userinfo?access_token=`). Тип входа `OAuthProviderId` (`:936`)
`mailru` содержит.

Процедура для владельца:

1. Кабинет `oauth.mail.ru` → создать/перевыпустить приложение.
   Callback URL строго: `https://api.balloo.su/api/auth/oauth/mailru/callback`
   (проверить и `http://localhost`-вариант, если нужен dev).
2. Записать на сервере в `/data/balloo/repo/docker/prod/.env.production`
   (`MAILRU_CLIENT_ID`, `MAILRU_CLIENT_SECRET` — строки 109-110).
3. Перезапустить только server: `up -d --no-deps --force-recreate server`.
4. Приёмка: `https://balloo.su/#/login` → Mail.ru → полный цикл до чата.

## Находка 2: секреты в git — шире, чем OAuth

Замер 03.12 (`git ls-files` + grep по значениям):

| Файл | под git | что внутри | статус |
|---|---|---|---|
| `.env.example` | да | боевые OAuth/JWT/пароли | ✅ вычищен (M6) |
| `.env.production.example` | да | боевые OAuth-ключи | ✅ вычищен (M6) |
| `apikeys.json.example` | да | Yandex OAuth, JWT, SETUP/INSTALL пароли | ✅ вычищен (M6) |
| `.env.production` (корень) | **да** | JWT_SECRET, REDIS_PASSWORD, SMTP_PASSWORD, MINIO_SECRET_KEY, VAPID_PRIVATE_KEY, SETUP_PASSWORD, OAuth | ⚠️ не трогал |
| `docker/prod/.env.production` | **да** | то же (боевой прод) | ⚠️ не трогал |
| `instruktion_get_keys.md` | да | таблица ключей (строки 34/37/39/41) | ⚠️ не трогал |
| `tickets/archive/deploy-ready.md`, `tickets/Done/2026-10-16/1792092229-*.md` | да | client_id/секреты в текстах | ⚠️ история, не трогал |

Противоречие в документации: `KODA.md` §8 пишет, что `docker/prod/.env.production`
в git **не** попадает, а `.gitignore:21` прямо разрешает коммитить
`.env.production`. Фактически оба файла отслеживаются (коммиты `0342381`,
`454f30e`). Нужна команда владельца: либо оставить как есть осознанно, либо
`git rm --cached` + правка `.gitignore`/`KODA.md`. Сам не решаю — это меняет
процесс деплоя.

## Находка 3: пароли установки захардкожены в исходнике

`packages/server/src/controllers/installController.ts` — фолбэки вместо env:

- `:38`, `:153`, `:247` — `process.env.ADMIN_INSTALL_PASSWORD || '131013'`
- `:217` — `config.setupPassword || '06041996ОИА'`

Роут смонтирован безусловно (`routes/index.ts:74` → `/api/install`),
`routes/install.ts:2` — «Все endpoints НЕ требуют аутентификации».
Замер прода: `POST /api/install/verify-password` с заведомо неверным паролем
отвечает `401`, то есть роут **доступен из интернета**. `ADMIN_INSTALL_PASSWORD`
в `docker/prod/.env.production` задан (1 совпадение), поэтому замена фолбэка на
«нет env → отказ» прод не сломает. Не меняю в этом тикете: это серверная
auth-логика, нужна явная команда владельца (отдельная задача).

## M8. Корень бага Mail.ru найден и исправлен (08.12.2026)

Скриншот владельца на приёмке деплоя `8b6b33d`: Mail.ru показывает
«Не указано приложение / Не передан идентификатор приложения в параметре client_id».

**Диагноз (замер прода 08.12.2026):**

1. `GET https://api.balloo.su/api/auth/oauth/mailru` → `302` на
   `connect.mail.ru/oauth/authorize?client_id=01a23c9f…` — `client_id` в URL **есть**.
2. Но `connect.mail.ru/oauth/authorize` рендерит ту же ошибку для **любого**
   `client_id` (проверено: реальный ключ, фиктивный `deadbeef`, без scope, без
   redirect_uri — везде «Не указано приложение»). Legacy-эндпоинт **отключён**.
3. Живой эндпоинт — `https://oauth.mail.ru/login`. С нашим `client_id` + `state`
   + `scope` он принимает запрос и отдаёт `oauth.mail.ru/xlogin?...&client_id=01a23c9f…`
   (`client_id` сохраняется). С фиктивным ключом — `{"error":"bad client"}`.
   Без `state` — `{"error_description":"missing request parameter: state"}`.

**Вывод:** приложение зарегистрировано в новой консоли `oauth.mail.ru`, а код
слал authorize на старый `connect.mail.ru`. Обмен токена (`connect.mail.ru/oauth/token`)
и `userinfo` тоже были на разных доменах.

**Исправление (`packages/server/src/services/authService.ts`):**

| Что | Было | Стало |
|---|---|---|
| authorize | `connect.mail.ru/oauth/authorize` + PKCE | `oauth.mail.ru/login` + `state` (без PKCE) |
| token | `connect.mail.ru/oauth/token` | `oauth.mail.ru/token` |
| userinfo | `oauth.mail.ru/userinfo` | без изменений (уже новый домен) |

`authController.ts`: убран PKCE-цикл для mailru (`createPkcePair`/cookie не нужны —
новый поток на `state`); `getOAuthAuthorizeUrl` больше не принимает `pkce`.

**Проверки:**

- `tsc --noEmit` server → exit 0
- `test:server` → **66 suites / 923 tests / 0 failed** (тест `auth-service-depth`
  обновлён: ждёт `oauth.mail.ru/login`, `state`, отсутствие `code_challenge`)
- Прод-замер: итоговый URL `oauth.mail.ru/login?...&client_id=01a23c9f…&state=…`
  принимается, Mail.ru отдаёт `xlogin` с нашим `client_id`

**Осталось:** задеплоить server (батч F только `server`) + браузерная приёмка
полного цикла владельцем (пункт H4).

## M9. Второй слой бага: `userinfo` не отдаёт идентификатор (08.12.2026, `ac8bb7f`)

После деплоя `708c272` цикл дошёл до нашего callback, но падал:

```
[MAILRU CALLBACK] Error: Error: Mail.ru userinfo: нет идентификатора пользователя (sub/x_mailru_vid/user_id)
    at getMailruUser (dist/services/authService.js:920)
    at async mailruCallback (dist/controllers/authController.js:545)
```

Фронт в этот момент показывал «Не удалось войти через mailru».

**Причина:** `oauth.mail.ru/userinfo` отдаёт профиль в поле **`id`**
(`{ id, email, name, image }`), а `resolveMailruProviderId` читал только
`x_mailru_vid` (legacy `connect.mail.ru`) / `sub` / `user_id`. Профиль
приходил полный, но без одного из этих трёх ключей → идентификатор не найден.

**Исправление (`authService.ts`):**

| Что | Было | Стало |
| --- | --- | --- |
| `resolveMailruProviderId` | `x_mailru_vid, sub, user_id` | **`id`** первым, затем `sub, user_id, x_mailru_vid` |
| Источник `sub` | только `userinfo`/токен | + `subFromIdToken()` — читает `sub` из JWT `id_token` (OIDC fallback) |
| Диагностика | лог ключей только вне прода | лог ключей безусловно (без значений); текст ошибки содержит `keys: …` |

Проверка регистра `redirect_uri` на проде (замер 08.12): наш URL принимается,
чужой и `balloo.su` без `api.` → `bad redirect_uri`. То есть приложение в
кабинете настроено верно, проблема была только в разборе профиля.

**Проверки:** `tsc --noEmit` exit 0; `test:server` **66 suites / 926 tests / 0 failed**
(+3 новых: `providerId` из `id`, `sub` из `id_token`, `subFromIdToken` на мусоре).

**Осталось:** деплой `server` (`ac8bb7f`) + браузерная приёмка H4.

---

## ЗАКРЫТ 08.12.2026 — Mail.ru OAuth работает

Фиксы задеплоены: `708c272` (authorize/token → `oauth.mail.ru`) и `ba0401b`
(`userinfo` → поле `id`). Прод-лог после входа:

```
[oauth.mailru] userinfo keys: id,name,first_name,last_name,nickname,image,email,gender,birthday,locale,client_id
```

Строк `[MAILRU CALLBACK] Error` нет — callback проходит целиком.
**Подтверждение владельца 08.12.2026: «работает».**

Открытым оставался только **M7** (ротация секретов в кабинетах и решение по
`.env.production` в git). **Снят решением владельца 09.12.2026:** ротацию пока
не делаем — вход работает и без неё.

## Не входит в тикет

- Реализация OAuth в мобильном приложении (сейчас все три кнопки — заглушки).
- Удаление плитки Rambler из web — она остаётся как «в разработке» (решение
  владельца 1.2.6, вариант «б»).
- Санация `.env.production` / `instruktion_get_keys.md` и ротация секретов (M7) —
  действие владельца.
- Фикс хардкода паролей установки (Находка 3) — отдельная задача.
- Правки по чатам (правая панель, меню чата, приглашения, вложения, аватар при
  OAuth-входе) — записаны в `1796296946`, реализация не начата, ждут ответов
  владельца (Q1–Q6) и новых ключей Mail.ru.

## Критерии готовности

- Web: VK и Rambler неактивны, Mail.ru активен. ✅ (кроме приёмки цикла Mail.ru)
- Mobile: кнопка Rambler визуально неактивна, тап даёт подсказку, а не «успех». ✅
- Шаблоны env/анкеты без боевых ключей. ✅
- Mail.ru проходит полный цикл на проде новыми ключами. ⬳ (ждёт M5)

## Проблемы и решения

- `curl` не различает живой и мёртвый `client_id` Mail.ru (JS-страница) —
  проверку цикла можно сделать только браузером владельца. Решение: не
  заявлять диагноз в коде, зафиксировать источник (скриншот владельца).
- Параллельные прогоны тестов не запускал — одна тестовая БД (KODA.md §4).

## Результат

Web/mobile/макеты/тесты изменены, проверки зелёные (M4). Секреты вычищены из
трёх отслеживаемых шаблонов (M6). Mail.ru ждёт перевыпуска ключей владельцем
(M5); ротация остальных секретов и судьба `.env.production` в git — M7.

## Перенос в Done

Тикет закрыт 09.12.2026: Mail.ru OAuth работает на проде (подтверждение
владельца 08.12.2026), ротация секретов снята решением владельца 09.12.2026.
Перенесён в `tickets/Done/from_MVP0.5/2026-12-09/`.
