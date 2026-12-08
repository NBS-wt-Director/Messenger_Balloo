// Тик. 1796458062 F — вкладка «Группы» в контактах на реальных данных.
// Раньше здесь была заглушка «Управление группами — в разработке (тикет #29)».

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { waitFor, fireEvent, screen } from '@testing-library/react';
import { renderScreen } from '../helpers/screenTestUtils';

const h = vi.hoisted(() => ({
  getContacts: vi.fn(),
  getBlockedUsers: vi.fn(),
  getContactGroups: vi.fn(),
  addMemberToGroup: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    getContacts: (...args: any[]) => h.getContacts(...args),
    getBlockedUsers: (...args: any[]) => h.getBlockedUsers(...args),
    getContactGroups: (...args: any[]) => h.getContactGroups(...args),
    addMemberToGroup: (...args: any[]) => h.addMemberToGroup(...args),
  },
}));

vi.mock('@/store/authStore', () => {
  const state = { user: { id: 'u1', username: 'me', displayName: 'Я' } };
  return {
    useAuthStore: Object.assign((selector?: (s: any) => any) => (selector ? selector(state) : state), {
      getState: () => state,
    }),
  };
});

import ContactsScreen from '@/screens/contacts/ContactsScreen';

describe('ContactsScreen: вкладка «Группы» (тик. 1796458062 F)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getContacts.mockResolvedValue([
      { id: 'u2', username: 'petr', displayName: 'Пётр', status: 'active', online: true },
    ]);
    h.getBlockedUsers.mockResolvedValue({ blocked: [] });
    h.getContactGroups.mockResolvedValue([
      { id: 'g1', name: 'Семья', emoji: '❤️', description: null, memberCount: 3, previewMemberIds: [], createdAt: 1796000000, updatedAt: 1796400000 },
      { id: 'g2', name: 'Коллеги', emoji: '💼', description: null, memberCount: 7, previewMemberIds: [], createdAt: 1796000000, updatedAt: 1796400000 },
    ]);
    h.addMemberToGroup.mockResolvedValue({ ok: true });
  });

  it('рендерит реальные группы вместо заглушки «тикет #29»', async () => {
    const { container } = renderScreen(<ContactsScreen />);

    fireEvent.click(screen.getByRole('button', { name: /👥 Группы/ }));

    await waitFor(() => expect(h.getContactGroups).toHaveBeenCalled());

    expect(screen.getByText(/❤️ Семья/)).toBeTruthy();
    expect(screen.getByText(/💼 Коллеги/)).toBeTruthy();
    expect(container.textContent).not.toContain('тикет #29');
    expect(container.textContent).not.toContain('в разработке');
  });

  it('«Добавить в группу контактов» шлёт POST /contact-groups/:id/members', async () => {
    renderScreen(<ContactsScreen />);

    // карточка единственного контакта
    const addBtn = await screen.findByTitle('Добавить в группу контактов');
    fireEvent.click(addBtn);

    const dialog = await screen.findByRole('dialog', { name: 'Добавить в группу контактов' });
    expect(dialog.textContent).toContain('Пётр');
    expect(dialog.textContent).toContain('Семья');

    fireEvent.click(screen.getByText('❤️ Семья'));

    await waitFor(() => expect(h.addMemberToGroup).toHaveBeenCalledWith('g1', 'u2'));
  });
});
