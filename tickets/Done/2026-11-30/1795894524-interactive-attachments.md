# Тикет 1795894524 — Интерактивные не-файловые вложения (активный список, опрос, квиз, персонали)

**Создан:** 29.11.2026 (unix 1795894524)
**Источник:** владелец (чат 29.11.2026): «активные текстовые вложения не активные. это САМАЯ КРИТИЧЕСКАЯ ошибка».
**Связано:** `Done/2026-11-28/1795888510` (там же — первая реализация не-файловых вложений), `mockups/balloo-su/poll-editor.md`.

## Диагноз (проверено чтением кода)

`MessageBubble.renderNonFileAttachment` рисует `<ul>` без обработчиков: опрос,
квиз, активный список, персонали — статичный текст. Кликнуть пункт, отметить
выполненное, проголосовать нельзя. По макету `poll-editor.md`:

| Тип | Что должно быть |
|---|---|
| `list_active` | отметка выполненных пунктов (чекбоксы, несколько) |
| `poll` | голосование, при `multiple` — несколько вариантов |
| `quiz` | один ответ, показывается верный/неверный |
| `personali` | выбор пунктов/людей, при `multiple` — несколько |
| `list_passive` | статичный список (интерактива нет) |

## План

- [x] Модель `AttachmentResponse` (`attachmentId`, `userId`, `selected Int[]`,
      unique по паре) + аддитивная миграция.
- [x] `attachmentResponseService`: `respondToAttachment` (toggle для
      list_active/multiple, замена для одиночного выбора), `getResponses`
      (counts + mine), `attachResponsesToMessages` для истории.
- [x] `POST /api/attachments/:id/respond` — только участник чата.
- [x] `messageService`: `responses` в каждом не-файловом вложении
      (`getMessages` и ответ `sendMessage`).
- [x] WS `attachment.responded` — обновление счётчиков у остальных участников.
- [x] `api.respondAttachment` + тип `AttachmentResponses` в `chatStore`.
- [x] `MessageBubble`: чекбоксы/кнопки, счётчики и проценты, состояние «мой
      выбор», disabled для `list_passive`.
- [x] Прокинуть `onRespondAttachment` через `MessageListVirtual` и
      `ChatViewScreen`, обработать WS-событие в сторе.
- [x] Тесты: сервер (toggle, права, агрегат), web (клик отмечает пункт).
- [x] Проверки: tsc, vitest web, jest server, vite build.

## Критерии готовности

- В активном списке пункты отмечаются и снимаются, состояние сохраняется после
  перезагрузки и видно другим участникам (счётчики).
- В опросе голос учитывается, проценты пересчитываются; при `multiple` можно
  выбрать несколько.
- В квизе после выбора видно, верно или нет.
- `list_passive` остаётся статичным.
- Проверки зелёные.

## Проблемы и решения

1. **Двойной вызов при клике на пункт (найдено приёмкой этого же тикета).**
   Строка `list_active`/`personali` была обёрнута в `<label>`; label нативно
   активирует вложенный чекбокс, на `<li>` всплывали два `click` — отметка
   ставилась и сразу снималась, пункт выглядел неактивным.
   Решение: `<label>` → `<span>`, чекбокс декоративный (`readOnly`,
   `tabIndex={-1}`, `aria-hidden`), единственный обработчик — на `<li>`.
   Регрессия: тест «list_active: один клик по строке = ровно один вызов
   (без label-двойника)» (`MessageBubble.test.tsx`). Доказательство дефекта
   до правки: клик по label давал `spy` 2 вызова (временный тест, удалён).
2. **`pnpm test:server` — `features.test.ts` 1 failed** («supports text payload
   and parentId for replies»): сортировка `createdAt: 'desc'` в
   `getFeatureComments` возвращает reply первым, когда комментарий создан в
   другую unix-секунду. Флак не связан с тикетом: в 5 последовательных
   прогонах — 5/5 зелёный, полный прогон после правок — 848/848. Заведён
   отдельный тикет `1795980000-features-comments-flaky.md`.

## Результат

Код: `AttachmentResponse` + миграция `20261129000000_attachment_responses`,
`attachmentResponseService` (toggle/replace, агрегат, IDOR-проверка участника),
`POST /api/attachments/:id/respond` (в `scripts/server_routes.txt`), `responses`
в истории и ответе `sendMessage`, WS `attachment.responded`, клиент
(`api.respondAttachment`, `chatStore.setAttachmentResponses`, приём WS в
`ChatViewScreen`, интерактив в `MessageBubble`, прокид через `MessageListVirtual`).

Проверки (прогон 30.11.2026, после label-фикса):

| Проверка | Результат |
|---|---|
| `tsc --noEmit` web / server | 0 / 0 |
| `pnpm test:web` (vitest) | 59 files / **462 passed** |
| `pnpm test:server` (jest, последовательно) | 57 suites / **848 passed** |
| `pnpm --filter @balloo/web build` (vite) | 0 |

Остаток: батч-деплой (команда владельца) + браузерная приёмка H
(отметка пункта, голос в опросе, верный/неверный в квизе, статичный
`list_passive`, счётчики у второго участника).

### Деплой 30.11.2026 (команда владельца «деплой», HEAD `13b521d`)

| Батч | Результат |
|---|---|
| C (read-only) | `HEAD=bc3c95d` до правки, 9 сервисов Up, миграций 29 |
| D (код) | `git checkout -B main origin/main` → `13b521d` |
| E (откат) | теги `balloo/server:rollback-20261130-002706`, `balloo/web:rollback-20261130-002706`; дамп `/data/balloo/backups/balloo-pre-13b521d-20261130-002706.sql`, symlink `LATEST.sql` |
| F (сборка) | `build server web` (203 с, COPY/vite НЕ cached), `up -d --no-deps --force-recreate server web` → server Healthy, web Started |
| G (доказательства) | web `200`; `Applying migration 20261129000000_attachment_responses` → `All migrations have been successfully applied`; роут найден: `dist/routes/messages.js:58`; в `_prisma_migrations` — `20261129000000_attachment_responses`, `finished_at 2026-11-29 19:31:13.979226+00` |

**Приёмка H:** проведена владельцем 30.11.2026 («результаты приёмки днём»,
затем «текущий отметь выполненным»). Тикет закрыт.

**Замечание владельца по сборке:** 203 с — долго; править не просил
(«пока не правим это — просто замечание»). Причина: `COPY packages/shared/prisma/`
меняется → слетает кэш начиная с 14-го шага, пересобираются все 5 frontend-пакетов
внутри одного `Dockerfile.web`.

**Развитие требований** → новый тикет `1796027870` (окно подробностей по
вложениям, реакции, панель ввода 3×3).
