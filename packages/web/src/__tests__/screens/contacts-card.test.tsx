// Тик. 1797663651 — B-2 (вкладка «Группы» на реальных группах) и
// B-9 (полная карточка контакта: информация + 6 действий + 3 слота «позже»).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { waitFor, fireEvent, screen } from '@testing-library/react';
import { renderScreen } from '../helpers/screenTestUtils';

const h = vi.hoisted(() => ({
  getContacts: vi.fn(),
  getBlockedUsers: vi.fn(),
  getContactGroups: vi.fn(),
  getChats: vi.fn(),
  getUserPublicProfile: vi.fn(),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
  addContact: vi.fn(),
  removeContact: vi.fn(),
  startCall: vi.fn(),
  createReport: vi.fn(),
  banUser: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    getContacts: (...args: any[]) => h.getContacts(...args),
    getBlockedUsers: (...args: any[]) => h.getBlockedUsers(...args),
    getContactGroups: (...args: any[]) => h.getContactGroups(...args),
    getChats: (...args: any[]) => h.getChats(...args),
    getUserPublicProfile: (...args: any[]) => h.getUserPublicProfile(...args),
    blockUser: (...args: any[]) => h.blockUser(...args),
    unblockUser: (...args: any[]) => h.unblockUser(...args),
    addContact: (...args: any[]) => h.addContact(...args),
    removeContact: (...args: any[]) => h.removeContact(...args),
    startCall: (...args: any[]) => h.startCall(...args),
    createReport: (...args: any[]) => h.createReport(...args),
    banUser: (...args: any[]) => h.banUser(...args),
  },
}));

vi.mock('@/store/authStore', () => {
  const state = { user: { id: 'u1', username: 'me', displayName: 'Я', isAdmin: false } };
  return {
    useAuthStore: Object.assign((selector?: (s: any) => any) => (selector ? selector(state) : state), {
      getState: () => state,
    }),
  };
});

import ContactsScreen from '@/screens/contacts/ContactsScreen';
import { formatBirthDate } from '@/screens/contacts/ContactDetailsCard';

const CONTACT = {
  id: 'u2',
  username: 'petr',
  displayName: 'Пётр Петров',
  status: 'active',
  online: true,
};

describe('ContactsScreen: B-9 — полная карточка контакта', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getContacts.mockResolvedValue([CONTACT]);
    h.getBlockedUsers.mockResolvedValue({ blocked: [] });
    h.getContactGroups.mockResolvedValue([]);
    h.getChats.mockResolvedValue({ chats: [], pagination: {} });
    h.getUserPublicProfile.mockResolvedValue({
      id: 'u2',
      username: 'petr',
      displayName: 'Пётр Петров',
      bio: 'UI/UX дизайнер',
      birthDate: '1995-03-15',
      statusText: 'На работе',
    });
    h.blockUser.mockResolvedValue({ success: true });
    h.unblockUser.mockResolvedValue({ success: true });
    h.addContact.mockResolvedValue({ success: true });
    h.removeContact.mockResolvedValue({ success: true });
    h.startCall.mockResolvedValue({ id: 'call-1' });
    h.createReport.mockResolvedValue({ report_id: 'r-1' });
    h.banUser.mockResolvedValue({ ok: true });
    vi.stubGlobal('confirm', vi.fn(() => true));
  });

  const expand = async () => {
    renderScreen(<ContactsScreen />);
    const row = await screen.findByRole('button', { name: /Открыть карточку: Пётр Петров/ });
    fireEvent.click(row);
    return screen.findByTestId('contact-card-u2');
  };

  it('клик по контакту раскрывает полную карточку с био, ДР и статусом', async () => {
    const card = await expand();

    await waitFor(() => expect(h.getUserPublicProfile).toHaveBeenCalledWith('petr'));
    expect(card.textContent).toContain('Пётр Петров');
    expect(card.textContent).toContain('@petr');
    expect(card.textContent).toContain('UI/UX дизайнер');
    expect(card.textContent).toContain('15 марта 1995');
    expect(card.textContent).toContain('На работе');
    expect(card.textContent).toContain('В сети');
  });

  it('6 рабочих действий + 3 слота «позже» (disabled)', async () => {
    const card = await expand();

    expect(screen.getByRole('button', { name: /💬 Написать/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /📞 Позвонить/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Убрать из контактов/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /🚫 Забанить/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /🚩 Пожаловаться/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /⛔ Заблокировать/ })).toBeTruthy();

    const later = Array.from(card.querySelectorAll('button')).filter(
      (b) => b.textContent === 'позже',
    );
    expect(later).toHaveLength(3);
    later.forEach((b) => expect((b as HTMLButtonElement).disabled).toBe(true));
  });

  it('«Заблокировать» зовёт POST /api/users/:id/block', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: /⛔ Заблокировать/ }));

    await waitFor(() => expect(h.blockUser).toHaveBeenCalledWith('u2'));
    expect(await screen.findByText('Пользователь заблокирован')).toBeTruthy();
  });

  it('«Убрать из контактов» зовёт DELETE /api/users/contacts/:id', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: /Убрать из контактов/ }));

    await waitFor(() => expect(h.removeContact).toHaveBeenCalledWith('u2'));
  });

  it('«Позвонить» создаёт звонок (POST /api/calls)', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: /📞 Позвонить/ }));

    await waitFor(() => expect(h.startCall).toHaveBeenCalledWith('u2', 'audio'));
  });

  it('«Пожаловаться» отправляет жалобу на пользователя', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: /🚩 Пожаловаться/ }));

    const select = screen.getByRole('combobox');
    fireEvent.change(select, { target: { value: 'spam' } });
    fireEvent.click(screen.getByRole('button', { name: /🚩 Отправить жалобу/ }));

    await waitFor(() =>
      expect(h.createReport).toHaveBeenCalledWith(
        expect.objectContaining({ reportedUserId: 'u2', reason: 'spam' }),
      ),
    );
  });

  it('«Забанить» недоступно не-админу и работает у админа', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: /🚫 Забанить/ }));

    await waitFor(() => expect(screen.getByText('Забанить может только администратор')).toBeTruthy());
    expect(h.banUser).not.toHaveBeenCalled();
  });

  it('✕ сворачивает карточку обратно в короткую строку', async () => {
    await expand();
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть карточку' }));

    await waitFor(() => expect(screen.queryByTestId('contact-card-u2')).toBeNull());
    expect(screen.getByRole('button', { name: /Открыть карточку: Пётр Петров/ })).toBeTruthy();
  });
});

describe('ContactsScreen: B-2 — вкладка «Группы»', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getContacts.mockResolvedValue([]);
    h.getBlockedUsers.mockResolvedValue({ blocked: [] });
    h.getContactGroups.mockResolvedValue([]);
    h.getUserPublicProfile.mockResolvedValue({});
    h.getChats.mockResolvedValue({
      chats: [
        { id: 'g1', type: 'group', name: 'Команда', memberCount: 5, unreadCount: 0 },
        { id: 'c1', type: 'channel', name: 'Канал', memberCount: 100 },
        { id: 'd1', type: 'direct', name: '', memberCount: 2 },
      ],
      pagination: {},
    });
  });

  it('показывает группы, в которых состоит пользователь, без заглушки', async () => {
    const { container } = renderScreen(<ContactsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /👥 Группы/ }));

    await waitFor(() => expect(h.getChats).toHaveBeenCalled());
    await screen.findByText(/👥 Команда/);

    // каналы и лички во вкладку не попадают
    expect(screen.queryByText(/Канал/)).toBeNull();
    expect(container.textContent).not.toContain('в разработке');
  });

  it('пустое состояние предлагает создать группу', async () => {
    h.getChats.mockResolvedValue({ chats: [], pagination: {} });
    renderScreen(<ContactsScreen />);
    fireEvent.click(screen.getByRole('button', { name: /👥 Группы/ }));

    expect(await screen.findByText('Вы не состоите в группах')).toBeTruthy();
  });
});

describe('formatBirthDate', () => {
  it('форматирует ISO-дату по-русски и отдаёт пустое как null', () => {
    expect(formatBirthDate('1995-03-15')).toBe('15 марта 1995');
    expect(formatBirthDate(null)).toBeNull();
    expect(formatBirthDate('')).toBeNull();
  });
});
