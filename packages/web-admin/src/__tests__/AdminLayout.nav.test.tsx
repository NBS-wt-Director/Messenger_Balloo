// Тик. 1797603517 (блоки меню) и 1797603519 (моки скрыты из меню).

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/services/api', async () => {
  const { createUniversalApiMock } = await import(
    '../../../web/src/__tests__/helpers/apiSpyMock'
  );
  return { api: createUniversalApiMock(), clearAuthCookies: vi.fn() };
});

import { AdminLayout } from '../screens/AdminLayout';
import { useSessionStore } from '../sessionStore';

const renderLayout = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AdminLayout />
    </MemoryRouter>
  );

describe('AdminLayout — меню по блокам (тик. 1797603517)', () => {
  it('показывает 4 блока и Дашборд', () => {
    renderLayout();
    for (const title of ['Пользователи', 'Клиент', 'Контент', 'Система']) {
      expect(screen.getByTestId(`nav-group-${title}`)).toBeTruthy();
    }
    expect(screen.getByTestId('nav-item-/')).toBeTruthy();
  });

  it('заголовок блока сворачивает и разворачивает его пункты', () => {
    renderLayout();
    expect(screen.getByTestId('nav-item-/users')).toBeTruthy();

    fireEvent.click(screen.getByTestId('nav-group-Пользователи'));
    expect(screen.queryByTestId('nav-item-/users')).toBeNull();

    fireEvent.click(screen.getByTestId('nav-group-Пользователи'));
    expect(screen.getByTestId('nav-item-/users')).toBeTruthy();
  });
});

describe('AdminLayout — скрытие экранов на моках (тик. 1797603519)', () => {
  it('не рекламирует пункты без реального API', () => {
    renderLayout();
    for (const path of ['/bots', '/groups', '/files-stats', '/service-status']) {
      expect(screen.queryByTestId(`nav-item-${path}`)).toBeNull();
    }
  });

  it('показывает пункты с реальным API', () => {
    renderLayout();
    // Тик. 1797603516: «Звонки» — экран с реальным API (GET /api/admin/calls).
    // Тик. 1797603515: «Чаты и сообщения» — GET /api/admin/chats/stats.
    for (const path of ['/users', '/reports', '/bans', '/reactions', '/admin-permissions', '/calls', '/chats']) {
      expect(screen.getByTestId(`nav-item-${path}`)).toBeTruthy();
    }
  });

  // Тик. 1797603518: «Метрики» — реальный экран, но только для superadmin.
  it('«Метрики» видны только superadmin (меню)', () => {
    // Аноним — пункта нет (рендер сразу снимаем, чтобы не накапливать DOM).
    const anonymous = renderLayout();
    expect(screen.queryByTestId('nav-item-/analytics')).toBeNull();
    anonymous.unmount();

    // Обычный admin — пункта нет.
    useSessionStore.setState({
      user: { id: 'u-admin', role: 'admin', isAdmin: true },
      status: 'ready',
      error: null,
    });
    const asAdmin = renderLayout();
    expect(screen.queryByTestId('nav-item-/analytics')).toBeNull();
    asAdmin.unmount();

    // Superadmin — пункт виден.
    useSessionStore.setState({
      user: { id: 'u-super', role: 'superadmin', isAdmin: true },
      status: 'ready',
      error: null,
    });
    renderLayout();
    expect(screen.getByTestId('nav-item-/analytics')).toBeTruthy();

    useSessionStore.setState({ user: null, status: 'idle', error: null });
  });

  it('ставит «Чаты и сообщения» перед «Звонками» (порядок — ответ 19)', () => {
    renderLayout();
    const chats = screen.getByTestId('nav-item-/chats');
    const calls = screen.getByTestId('nav-item-/calls');
    // Пункты идут подряд в блоке «Система».
    expect(chats.compareDocumentPosition(calls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});