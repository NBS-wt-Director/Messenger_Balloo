// ChatReactionsSection — секция «Реакции» в настройках группы/канала
// (тик. 1797324754): набор чата, статистика по периоду, права админов.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mocks = vi.hoisted(() => ({
  getChatReactions: vi.fn(),
  addChatReaction: vi.fn(),
  deleteChatReaction: vi.fn(),
  getChatReactionStats: vi.fn(),
  getChatReactionAdmins: vi.fn(),
  setChatReactionAdminPermissions: vi.fn(),
}));

vi.mock('@/services/api', () => ({ api: mocks }));

import { ChatReactionsSection } from '@/components/chat/ChatReactionsSection';

const reactionsResponse = (overrides: Record<string, unknown> = {}) => ({
  source: 'chat',
  emojis: [
    { id: 'r1', emoji: '👍', position: 0, usageCount: 3 },
    { id: 'r2', emoji: '🆕', position: 1, usageCount: 0 },
  ],
  canManage: true,
  myPermissions: ['reactions.manage'],
  myRole: 'owner',
  ...overrides,
});

describe('ChatReactionsSection', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((fn) => fn.mockReset());
    mocks.getChatReactions.mockResolvedValue(reactionsResponse());
    mocks.getChatReactionStats.mockResolvedValue({
      period: 'day',
      items: [{ emoji: '👍', count: 5, growth: 2 }],
    });
    mocks.getChatReactionAdmins.mockResolvedValue({
      admins: [
        { userId: 'u1', username: 'owner', displayName: 'Владелец', avatarUrl: null, role: 'owner', permissions: ['reactions.manage'] },
        { userId: 'u2', username: 'adm', displayName: 'Админ', avatarUrl: null, role: 'admin', permissions: ['reactions.manage'] },
      ],
      modules: ['reactions.manage', 'members.manage'],
    });
    mocks.addChatReaction.mockResolvedValue({ id: 'r3', emoji: '🔥', position: 2, usageCount: 0 });
    mocks.deleteChatReaction.mockResolvedValue({ emoji: '🆕' });
  });

  it('загружает набор, статистику и админов; удаление только неиспользованных', async () => {
    render(<ChatReactionsSection chatId="c1" />);

    await waitFor(() => expect(screen.getByText('🆕')).toBeTruthy());
    expect(mocks.getChatReactions).toHaveBeenCalledWith('c1');
    expect(mocks.getChatReactionStats).toHaveBeenCalledWith('c1', 'day');
    expect(mocks.getChatReactionAdmins).toHaveBeenCalledWith('c1');

    // 👍 использовали 3 раза — кнопки удаления нет; 🆕 — можно удалить
    expect(screen.queryByLabelText('Удалить 👍')).toBeNull();
    fireEvent.click(screen.getByLabelText('Удалить 🆕'));
    await waitFor(() => expect(mocks.deleteChatReaction).toHaveBeenCalledWith('c1', 'r2'));

    // Статистика: количество и прирост
    expect(screen.getByText('+2')).toBeTruthy();
    // Владелец — все права без чекбоксов, админ — чекбоксы модулей
    expect(screen.getByText('Владелец всегда имеет все права.')).toBeTruthy();
    expect(screen.getByText('Админ')).toBeTruthy();
  });

  it('добавление эмодзи вызывает POST и перечитывает набор', async () => {
    render(<ChatReactionsSection chatId="c1" />);
    await waitFor(() => expect(screen.getByText('🆕')).toBeTruthy());

    const input = screen.getByPlaceholderText('Эмодзи');
    fireEvent.change(input, { target: { value: '🔥' } });
    fireEvent.click(screen.getByText('Добавить'));

    await waitFor(() => expect(mocks.addChatReaction).toHaveBeenCalledWith('c1', '🔥'));
    expect(mocks.getChatReactions).toHaveBeenCalledTimes(2);
  });

  it('смена периода перечитывает статистику', async () => {
    render(<ChatReactionsSection chatId="c1" />);
    await waitFor(() => expect(screen.getByText('🆕')).toBeTruthy());

    fireEvent.click(screen.getByText('Неделя'));
    await waitFor(() => expect(mocks.getChatReactionStats).toHaveBeenCalledWith('c1', 'week'));
  });

  it('без права управления набор не редактируется', async () => {
    mocks.getChatReactions.mockResolvedValue(
      reactionsResponse({ canManage: false, myRole: 'member', myPermissions: [] })
    );
    render(<ChatReactionsSection chatId="c1" />);
    await waitFor(() => expect(screen.getByText('🆕')).toBeTruthy());

    expect(screen.queryByText('Добавить')).toBeNull();
    expect(screen.queryByLabelText('Удалить 🆕')).toBeNull();
  });
});
