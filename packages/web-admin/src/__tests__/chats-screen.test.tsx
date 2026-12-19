// Тик. 1797603515 (подзадача 4): раздел «Чаты и сообщения» в админке.
//
// Проверяет три правила ответа владельца 17:
//   • метрики берутся из GET /api/admin/chats/stats (без текста сообщений);
//   • текст переписки показывается только из GET /api/admin/chats/reports/:id/context
//     и только при праве chats.moderate (кнопка «Контекст» иначе скрыта);
//   • 403 на статистике = состояние отказа, список жалоб не запрашивается.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

vi.mock('../api', async () => {
  const actual = await vi.importActual<typeof import('../api')>('../api');
  return {
    ...actual,
    adminApi: {
      chatStats: vi.fn(),
      listChatReports: vi.fn(),
      reportContext: vi.fn(),
      listAdminPermissions: vi.fn(),
    },
  };
});

import { adminApi, type ChatStatsPeriod } from '../api';
import { ChatsScreen } from '../screens/ChatsScreen';
import { useSessionStore } from '../sessionStore';

const statsFixture = {
  period: 'all' as const,
  range: { from: null, to: 1797603515 },
  messages: { total: 1234, perDayAvg: 12.3, perDay: [{ date: '2026-12-19', count: 10 }] },
  chats: { active: 7, total: 42 },
  reports: { total: 1, open: 1, reviewing: 0, resolved: 0, dismissed: 0 },
  reactions: { total: 55, top: [{ emoji: '👍', count: 30 }] },
  periods: ['day', 'week', 'month', 'year', 'all'] as ChatStatsPeriod[],
  contextWindowSize: 15,
};

const reportsFixture = {
  reports: [
    {
      id: 'rep-1',
      reporterId: 'u-reporter',
      targetId: 'msg-1',
      targetType: 'message',
      reason: 'spam',
      content: null,
      status: 'open',
      resolvedBy: null,
      resolvedAt: null,
      action: null,
      comment: null,
      createdAt: '1797600000',
      updatedAt: '1797600000',
      reporter: { id: 'u-reporter', username: 'ivan' },
    },
  ],
  pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
};

const contextFixture = {
  report: {
    id: 'rep-1',
    targetType: 'message',
    targetId: 'msg-1',
    reason: 'spam',
    content: null,
    status: 'open',
    action: null,
    createdAt: 1797600000,
  },
  chat: { id: 'chat-1', name: 'Общий', type: 'chat' },
  anchorMessageId: 'msg-1',
  windowAvailable: true,
  windowReason: null,
  window: { size: 15, before: 1, after: 1 },
  messages: [
    {
      id: 'msg-0',
      chatId: 'chat-1',
      senderId: 'u-other',
      senderName: 'Пётр',
      type: 'text',
      isReported: false,
      deleted: false,
      createdAt: 1797599000,
      content: 'Сообщение до жалобы',
    },
    {
      id: 'msg-1',
      chatId: 'chat-1',
      senderId: 'u-target',
      senderName: 'Мария',
      type: 'text',
      isReported: true,
      deleted: false,
      createdAt: 1797599500,
      content: 'Сообщение, на которое подана жалоба',
    },
  ],
  reporter: {
    id: 'u-reporter',
    username: 'ivan',
    displayName: 'Иван',
    avatarUrl: null,
    status: 'active',
    createdAt: 1700000000,
  },
  target: {
    id: 'u-target',
    username: 'mariya',
    displayName: 'Мария',
    avatarUrl: null,
    status: 'active',
    createdAt: 1700000001,
  },
  targetReports: [
    { id: 'rep-0', reason: 'toxicity', status: 'resolved', reporterName: 'Иван', createdAt: 1797500000 },
  ],
  targetReportsTotal: 1,
};

const asSuperadmin = () =>
  useSessionStore.setState({
    user: { id: 'a-1', username: 'admin', role: 'superadmin', isAdmin: true },
    status: 'ready',
    error: null,
  });

const asRegularAdmin = (permissions: string[]) =>
  useSessionStore.setState({
    user: { id: 'a-2', username: 'admin2', role: 'admin', isAdmin: true },
    status: 'ready',
    error: null,
  });

describe('ChatsScreen (тик. 1797603515)', () => {
  beforeEach(() => {
    vi.mocked(adminApi.chatStats).mockReset();
    vi.mocked(adminApi.listChatReports).mockReset();
    vi.mocked(adminApi.reportContext).mockReset();
    vi.mocked(adminApi.listAdminPermissions).mockReset();
  });

  it('показывает метрики из /chats/stats и список жалоб', async () => {
    vi.mocked(adminApi.chatStats).mockResolvedValue(statsFixture);
    vi.mocked(adminApi.listChatReports).mockResolvedValue(reportsFixture);
    asSuperadmin();

    render(<ChatsScreen />);

    await waitFor(() => {
      // Число форматируется Intl.NumberFormat('ru-RU') — разделитель нерушимый.
      expect(screen.getByText(/^1[\s\u00a0\u202f]234$/)).toBeTruthy();
    });
    expect(screen.getByText('Активных чатов')).toBeTruthy();
    expect(screen.getByText('Жалоб')).toBeTruthy();
    expect(screen.getByText('Реакций')).toBeTruthy();
    expect(screen.getByText('spam')).toBeTruthy();
    expect(adminApi.chatStats).toHaveBeenCalledWith('all');
  });

  it('показывает «Контекст» при chats.moderate и грузит переписку из эндпоинта контекста', async () => {
    vi.mocked(adminApi.chatStats).mockResolvedValue(statsFixture);
    vi.mocked(adminApi.listChatReports).mockResolvedValue(reportsFixture);
    vi.mocked(adminApi.reportContext).mockResolvedValue(contextFixture);
    vi.mocked(adminApi.listAdminPermissions).mockResolvedValue({
      admins: [],
      modules: [],
      myPermissions: ['chats.read', 'chats.moderate'],
    });
    asRegularAdmin(['chats.read', 'chats.moderate']);

    render(<ChatsScreen />);

    const button = await waitFor(() => screen.getByTestId('context-button-rep-1'));
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByTestId('chat-context-modal')).toBeTruthy();
    });
    expect(adminApi.reportContext).toHaveBeenCalledWith('rep-1');
    await waitFor(() => {
      expect(screen.getByText('Сообщение, на которое подана жалоба')).toBeTruthy();
    });
    // «Иван» встречается дважды: карточка заявителя и история жалоб на нарушителя.
    expect(screen.getAllByText('Иван').length).toBeGreaterThan(0);
    expect(screen.getByText('Мария')).toBeTruthy();
  });

  it('скрывает «Контекст» без права chats.moderate', async () => {
    vi.mocked(adminApi.chatStats).mockResolvedValue(statsFixture);
    vi.mocked(adminApi.listChatReports).mockResolvedValue(reportsFixture);
    vi.mocked(adminApi.listAdminPermissions).mockResolvedValue({
      admins: [],
      modules: [],
      myPermissions: ['chats.read'],
    });
    asRegularAdmin(['chats.read']);

    render(<ChatsScreen />);

    await waitFor(() => {
      expect(screen.getByText('spam')).toBeTruthy();
    });
    expect(screen.queryByTestId('context-button-rep-1')).toBeNull();
    expect(screen.getByText('нет права')).toBeTruthy();
  });

  it('на 403 показывает отказ и не запрашивает список жалоб', async () => {
    const { AdminApiError } = await import('../api');
    vi.mocked(adminApi.chatStats).mockRejectedValue(
      new AdminApiError('permission_required', 403)
    );
    asSuperadmin();

    render(<ChatsScreen />);

    await waitFor(() => {
      expect(screen.getByText(/chats\.read/)).toBeTruthy();
    });
    expect(adminApi.listChatReports).not.toHaveBeenCalled();
  });
});