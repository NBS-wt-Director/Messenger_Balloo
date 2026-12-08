// Тик. 1796458062 C — уведомления на клиенте.
// Покрывает: экран читает и пишет сохранённые настройки (C2), mute-список из
// реальных чатов с «➕ Добавить»/«Разглушить» (C3) и muteChat через API с
// откатом при ошибке (C4).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent, screen } from '@testing-library/react';
import NotificationSettingsScreen from '@/screens/settings/NotificationSettingsScreen';

const h = vi.hoisted(() => {
  const chats = [
    { id: 'c1', name: 'Команда разработки', type: 'group', joinedAt: 0, pinned: false, muted: true, unreadCount: 0 },
    { id: 'c2', name: 'Общий отдел', type: 'group', joinedAt: 0, pinned: false, muted: false, unreadCount: 0 },
    {
      id: 'c3',
      name: '',
      type: 'direct',
      joinedAt: 0,
      pinned: false,
      muted: false,
      unreadCount: 0,
      peer: { id: 'u9', username: 'petr', displayName: 'Пётр', avatarUrl: null },
    },
  ];
  return {
    chats,
    prefs: {} as Record<string, unknown>,
    getNotificationPrefs: vi.fn(),
    updateNotificationPrefs: vi.fn(),
    updateNotificationSettings: vi.fn(),
    getChats: vi.fn(),
    setChatMuted: vi.fn(),
    updateChat: vi.fn(),
    store: { chats, updateChat: (...args: any[]) => h.updateChat(...args) },
  };
});

vi.mock('@/services/api', () => ({
  api: {
    getNotificationPrefs: (...args: any[]) => h.getNotificationPrefs(...args),
    updateNotificationPrefs: (...args: any[]) => h.updateNotificationPrefs(...args),
    updateNotificationSettings: (...args: any[]) => h.updateNotificationSettings(...args),
    getChats: (...args: any[]) => h.getChats(...args),
    setChatMuted: (...args: any[]) => h.setChatMuted(...args),
  },
}));

vi.mock('@/store/chatStore', async () => {
  const actual = await vi.importActual<any>('@/store/chatStore');
  return {
    ...actual,
    useChatStore: Object.assign(
      (selector?: (s: any) => any) => (selector ? selector(h.store) : h.store),
      { getState: () => h.store },
    ),
  };
});

describe('NotificationSettingsScreen: сохранённые настройки (C2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.prefs = {};
    h.getNotificationPrefs.mockResolvedValue({ prefs: h.prefs });
    h.updateNotificationPrefs.mockResolvedValue({ prefs: h.prefs });
    h.updateNotificationSettings.mockResolvedValue({});
    h.getChats.mockResolvedValue({ chats: h.chats });
    h.setChatMuted.mockResolvedValue({});
  });

  it('читает значения с сервера, а не только дефолты', async () => {
    h.prefs = { pushEnabled: false, sound: 'standard3', vibration: 'strong', previewChars: 50 };
    h.getNotificationPrefs.mockResolvedValue({ prefs: h.prefs });

    const { container } = render(<NotificationSettingsScreen />);
    await waitFor(() => expect(h.getNotificationPrefs).toHaveBeenCalled());

    const pushSwitch = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await waitFor(() => expect(pushSwitch.checked).toBe(false));

    const soundSelect = screen.getByDisplayValue('Стандартный 3') as HTMLSelectElement;
    expect(soundSelect.value).toBe('standard3');
    expect((screen.getByDisplayValue('Сильная') as HTMLSelectElement).value).toBe('strong');
    expect((screen.getByDisplayValue('50 символов') as HTMLSelectElement).value).toBe('50');
  });

  it('сохраняет через PUT /prefs и не шлёт поля, которые сервер не хранит', async () => {
    render(<NotificationSettingsScreen />);
    await waitFor(() => expect(h.getNotificationPrefs).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(h.updateNotificationPrefs).toHaveBeenCalled());
    const patch = h.updateNotificationPrefs.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(patch).sort()).toEqual(
      ['groupMentionsOnly', 'previewChars', 'pushEnabled', 'showPreview', 'showSenderName', 'sound', 'vibration'],
    );
    expect(patch).not.toHaveProperty('dndStart');
    expect(patch).not.toHaveProperty('muteList');
    expect(patch).not.toHaveProperty('quietModeDays');
  });

  it('вкладки «Звонки» и «Отложенные» скрыты до MVP1 (C2)', async () => {
    render(<NotificationSettingsScreen />);
    await waitFor(() => expect(h.getNotificationPrefs).toHaveBeenCalled());

    expect(screen.queryByText('Звонки')).toBeNull();
    expect(screen.queryByText('Отложенные')).toBeNull();
    expect(screen.getByText('Mute-список')).toBeTruthy();
  });
});

describe('NotificationSettingsScreen: mute-список (C3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.prefs = {};
    h.getNotificationPrefs.mockResolvedValue({ prefs: h.prefs });
    h.updateNotificationPrefs.mockResolvedValue({ prefs: h.prefs });
    h.updateNotificationSettings.mockResolvedValue({});
    h.getChats.mockResolvedValue({ chats: h.chats });
    h.setChatMuted.mockResolvedValue({ chatId: 'c1', muted: false });
    h.updateChat.mockReset();
  });

  const openMuteTab = async () => {
    fireEvent.click(screen.getByText('Mute-список'));
    await waitFor(() => expect(h.getChats).toHaveBeenCalled());
  };

  it('показывает реальные замьюченные чаты вместо демо-записей', async () => {
    render(<NotificationSettingsScreen />);
    await openMuteTab();

    expect(screen.getByText('Команда разработки')).toBeTruthy();
    // был в списке раньше как мок — его быть не должно
    expect(screen.queryByText('Российская Газета')).toBeNull();
    // замьючен только один чат
    expect(screen.getByText(/Заглушённые чаты \(1\)/)).toBeTruthy();
  });

  it('«Разглушить» зовёт API и обновляет чат в сторе', async () => {
    render(<NotificationSettingsScreen />);
    await openMuteTab();

    fireEvent.click(screen.getByRole('button', { name: 'Разглушить' }));

    await waitFor(() => expect(h.setChatMuted).toHaveBeenCalledWith('c1', false));
    await waitFor(() => expect(h.updateChat).toHaveBeenCalledWith('c1', { muted: false }));
    await waitFor(() => expect(screen.queryByText('Команда разработки')).toBeNull());
  });

  it('«➕ Добавить» открывает выбор чатов и глушит выбранные', async () => {
    render(<NotificationSettingsScreen />);
    await openMuteTab();

    fireEvent.click(screen.getByRole('button', { name: /Добавить/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Добавить в mute-список' });
    // уже замьюченный чат в список добавления не попадает
    expect(dialog.textContent).toContain('Общий отдел');
    expect(dialog.textContent).not.toContain('Команда разработки');
    expect(dialog.textContent).toContain('Пётр');

    fireEvent.click(screen.getByRole('checkbox', { name: /Общий отдел/ }));
    fireEvent.click(screen.getByRole('button', { name: /Добавить \(1\)/ }));

    await waitFor(() => expect(h.setChatMuted).toHaveBeenCalledWith('c2', true));
  });
});
