// Тик. 1796646000 J1 — страница приглашения /join/:code.
// Проверяет, что экран рендерится внутри общего PageChrome: подвал (.balloo-footer)
// присутствует и является последним элементом flex-колонки высотой 100vh
// (а не «прилипает» под контентом, как было с несуществующим классом .app-shell).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import JoinInviteScreen from '@/screens/invites/JoinInviteScreen';

const h = vi.hoisted(() => ({
  previewInvite: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    previewInvite: (...a: any[]) => h.previewInvite(...a),
    acceptInviteByCode: vi.fn(),
  },
}));

vi.mock('@/store/authStore', async () => {
  const actual = await vi.importActual<any>('@/store/authStore');
  const state = { isAuthenticated: false };
  return {
    ...actual,
    useAuthStore: (selector?: (s: any) => any) => (selector ? selector(state) : state),
  };
});

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/join/ABC123']}>
      <Routes>
        <Route path="/join/:code" element={<JoinInviteScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('JoinInviteScreen: подвал снизу экрана (J1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.previewInvite.mockResolvedValue({
      code: 'ABC123',
      messenger: 'Balloo',
      inviter: { id: 'u1', username: 'petr', displayName: 'Пётр', avatarUrl: null },
      groups: [{ id: 'g1', name: 'Команда', type: 'group', avatarUrl: null }],
      message: 'Привет!',
      addToContacts: true,
      expiresAt: null,
      active: true,
      reason: null,
    });
  });

  it('рендерит общий подвал .balloo-footer', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.previewInvite).toHaveBeenCalledWith('ABC123'));
    expect(container.querySelector('.balloo-footer')).toBeTruthy();
  });

  it('корневой контейнер — flex-колонка на всю высоту, подвал последний', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.previewInvite).toHaveBeenCalled());

    const root = container.firstElementChild as HTMLElement;
    expect(root.style.display).toBe('flex');
    expect(root.style.flexDirection).toBe('column');
    expect(root.style.height).toBe('100vh');

    // Подвал — последний ребёнок корня (снизу), а не в середине потока.
    const footer = container.querySelector('.balloo-footer')!;
    const lastChild = root.lastElementChild!;
    expect(lastChild.contains(footer) || lastChild === footer).toBe(true);
  });
});
