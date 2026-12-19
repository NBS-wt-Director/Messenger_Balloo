// Registry of the shared screens (узел `shared`) — one entry per mockup in
// `mockups/shared/`. Mockups are the source of truth; this file is derived
// from them and only records *where* each screen is implemented.
//
// The React implementations live in the node packages, NOT here:
// `packages/shared` is a CommonJS package without React (see ./README.md).

export interface SharedScreenSpec {
  /** Mockup id (1_00_01 … 1_00_08). */
  id: string;
  /** Mockup markdown — source of truth for the layout. */
  mockup: string;
  /** Hash route of the web node (null = catch-all route). */
  route: string | null;
  /** Russian heading rendered on the screen. */
  title: string;
  /** Path of the React implementation (web node). */
  implementation: string;
}

export const SHARED_SCREENS: readonly SharedScreenSpec[] = [
  {
    id: '1_00_01',
    mockup: 'mockups/shared/error-404.md',
    route: null,
    title: 'Страница не найдена',
    implementation: 'packages/web/src/screens/shared/NotFoundScreen.tsx',
  },
  {
    id: '1_00_02',
    mockup: 'mockups/shared/error-403.md',
    route: '/403',
    title: 'Нет доступа',
    implementation: 'packages/web/src/pages/ForbiddenPage.tsx',
  },
  {
    id: '1_00_03',
    mockup: 'mockups/shared/error-500.md',
    route: '/500',
    title: 'Внутренняя ошибка сервера',
    implementation: 'packages/web/src/pages/ServerErrorPage.tsx',
  },
  {
    id: '1_00_04',
    mockup: 'mockups/shared/error-503.md',
    route: '/503',
    title: 'Сервис недоступен',
    implementation: 'packages/web/src/screens/shared/Error503Screen.tsx',
  },
  {
    id: '1_00_05',
    mockup: 'mockups/shared/offline-authed.md',
    route: '/offline',
    title: 'Нет соединения с интернетом',
    implementation: 'packages/web/src/screens/shared/OfflineAuthedScreen.tsx',
  },
  {
    id: '1_00_06',
    mockup: 'mockups/shared/offline-guest.md',
    route: '/offline-guest',
    title: 'Нет соединения с интернетом',
    implementation: 'packages/web/src/screens/shared/OfflineGuestScreen.tsx',
  },
  {
    id: '1_00_07',
    mockup: 'mockups/shared/error-555.md',
    route: '/555',
    title: 'Аккаунт заблокирован',
    implementation: 'packages/web/src/screens/shared/Error555Screen.tsx',
  },
  {
    id: '1_00_08',
    mockup: 'mockups/shared/ban-appeal.md',
    route: '/ban-appeal',
    title: 'Обжалование бана',
    implementation: 'packages/web/src/screens/shared/BanAppealScreen.tsx',
  },
];

/** Lookup a shared screen by its mockup id. */
export function sharedScreenById(id: string): SharedScreenSpec | undefined {
  return SHARED_SCREENS.find((screen) => screen.id === id);
}