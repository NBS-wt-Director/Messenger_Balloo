# `packages/shared/src/components/` — каталог общих экранов

> Тикет `1797663657` (C-4, ответ 25 «а» владельца).
> Макеты — источник правды: `mockups/shared/*.md` (узел `shared`, экраны `1_00_01`…`1_00_08`).

## Что это за каталог

Каталог общих экранов монорепо: ошибки 403/404/500/503/555, офлайн, обжалование бана.
В нём живут **контракты и константы** этих экранов — то, что узлам нужно согласовать
между собой (DTO ответов API, пороги, реестр экранов и их маршрутов).

**React-компонентов здесь нет — и это не недоработка, а ограничение пакета:**

| Ограничение | Где видно |
|---|---|
| `packages/shared` собирается как **CommonJS** (`module: "commonjs"`) | `packages/shared/tsconfig.json` |
| В `lib` нет **DOM**, только `ES2022` | `packages/shared/tsconfig.json` |
| Нет зависимости **`react` / `@types/react`** | `packages/shared/package.json` |
| Не включён флаг **`jsx`** | `packages/shared/tsconfig.json` |

Следствие: `.tsx`-файл в `src/` ломает `tsc` самого shared (`Cannot find module 'react'`,
`'jsx' is not set`) — а shared потребляет сервер, то есть поломка уходит в `packages/server`.
Поэтому JSX остаётся в узлах, а сюда выносится общее без React.

## Состав

| Файл | Что содержит |
|---|---|
| `banAppeal.ts` | DTO `BanStatusDto` / `BanAppealStatusDto`, нормализаторы ответов API, константы апелляции (72 ч окно, 4 подтверждения, 2000 символов, 30 дней повтор), `formatCountdown`, `banTypeLabel` |
| `sharedScreens.ts` | Реестр `SHARED_SCREENS`: id макета → файл макета → hash-маршрут → заголовок → путь к React-реализации |
| `index.ts` | Barrel; экспортируется из `@balloo/shared` |

## Где живут React-реализации

| Экран | Макет | Реализация (узел `web`) |
|---|---|---|
| 404 | `mockups/shared/error-404.md` | `packages/web/src/screens/shared/NotFoundScreen.tsx` |
| 403 | `mockups/shared/error-403.md` | `packages/web/src/pages/ForbiddenPage.tsx` |
| 500 | `mockups/shared/error-500.md` | `packages/web/src/pages/ServerErrorPage.tsx` |
| 503 | `mockups/shared/error-503.md` | `packages/web/src/screens/shared/Error503Screen.tsx` |
| Офлайн (авторизован) | `mockups/shared/offline-authed.md` | `packages/web/src/screens/shared/OfflineAuthedScreen.tsx` |
| Офлайн (гость) | `mockups/shared/offline-guest.md` | `packages/web/src/screens/shared/OfflineGuestScreen.tsx` |
| 555 бан | `mockups/shared/error-555.md` | `packages/web/src/screens/shared/Error555Screen.tsx` |
| Апелляция (оверлей) | `mockups/shared/ban-appeal.md` | `packages/web/src/screens/shared/BanAppealScreen.tsx` |

Дублирования этих экранов между узлами сейчас нет: `web-admin`, `web-features`,
`web-history`, `web-download` собственных копий 403/500/555/офлайн не содержат
(проверено grep по `packages/*/src`), поэтому переносить в shared нечего —
вынесены только контракты и реестр.

## Правила пополнения

1. В каталог кладётся **только код без JSX**: типы, DTO, нормализаторы, константы,
   чистые хелперы. Файлы — `.ts`, компилируются текущим `tsconfig` shared.
2. Любое новое значение из макета (порог, лимит, текст-константа) добавляется сюда,
   а не копируется в узел — иначе экраны разъедутся.
3. React-компонент, который нужен **нескольким узлам**, идёт в `packages/ui`
   (там React уже есть и настроен), а не сюда.
4. Перенос `.tsx` в этот каталог возможен только отдельным тикетом, который
   добавляет в shared `react` + `@types/react`, `jsx: "react-jsx"` и `DOM` в `lib`,
   и проверяет `tsc --noEmit` у shared, server, web, web-admin.

## Проверки

```bash
ls packages/shared/src/components
pnpm --filter @balloo/shared exec tsc --noEmit
pnpm --filter @balloo/shared test
```