// Тик. 1797841100 — кнопка «Обновить сессию» в шапке админки.
//
// Роль/права выдали после входа — панель держит старую сессию до перезагрузки
// страницы. Кнопка вызывает loadSession(true) → повторный GET /api/users/me,
// после чего меню перестраивается под новую роль (superadmin видит «Метрики»).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api');
  return {
    ...actual,
    adminApi: {
      getMe: vi.fn(),
    },
  };
});

vi.mock('@/services/api', async () => {
  const { createUniversalApiMock } = await import(
    '../../../web/src/__tests__/helpers/apiSpyMock'
  );
  return { api: createUniversalApiMock(), clearAuthCookies: vi.fn() };
});

import { adminApi } from '../api';
import { AdminLayout } from '../screens/AdminLayout';
import { useSessionStore } from '../sessionStore';

const renderLayout = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <AdminLayout />
    </MemoryRouter>
  );

describe('AdminLayout — кнопка «Обновить сессию» (тик. 1797841100)', () => {
  beforeEach(() => {
    vi.mocked(adminApi.getMe).mockReset();
  });

  it('повторно запрашивает /api/users/me и показывает пункты superadmin после смены роли', async () => {
    useSessionStore.setState({
      user: { id: 'u-owner', role: 'admin', isAdmin: true },
      status: 'ready',
      error: null,
    });
    vi.mocked(adminApi.getMe).mockResolvedValue({
      id: 'u-owner',
      role: 'superadmin',
      isAdmin: true,
    } as any);

    renderLayout();
    expect(screen.queryByTestId('nav-item-/analytics')).toBeNull();

    fireEvent.click(screen.getByTestId('refresh-session'));

    await waitFor(() => {
      expect(screen.getByTestId('nav-item-/analytics')).toBeTruthy();
    });
    expect(adminApi.getMe).toHaveBeenCalledTimes(1);
    expect(useSessionStore.getState().user?.role).toBe('superadmin');

    useSessionStore.setState({ user: null, status: 'idle', error: null });
  });

  it('кнопка имеет доступное имя «Обновить сессию»', () => {
    useSessionStore.setState({
      user: { id: 'u-admin', role: 'admin', isAdmin: true },
      status: 'ready',
      error: null,
    });
    renderLayout();
    expect(screen.getByRole('button', { name: 'Обновить сессию' })).toBeTruthy();
    useSessionStore.setState({ user: null, status: 'idle', error: null });
  });
});
