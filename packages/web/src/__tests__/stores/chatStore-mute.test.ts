// Тик. 1796458062 C4 — mute чата живёт на сервере, а не только в Zustand.
// Отдельный файл: здесь нужен НАСТОЯЩИЙ chatStore (в notification-mute.test.tsx
// стор подменён заглушкой ради экрана).

import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ setChatMuted: vi.fn() }));

vi.mock('@/services/api', () => ({
  api: {
    setChatMuted: (...args: any[]) => h.setChatMuted(...args),
  },
}));

import { useChatStore, type UserChat } from '@/store/chatStore';

const chat: UserChat = {
  id: 'c1',
  type: 'group',
  name: 'Команда',
  createdAt: 0,
  updatedAt: 0,
  joinedAt: 0,
  pinned: false,
  muted: false,
  unreadCount: 0,
};

describe('chatStore.muteChat: mute живёт на сервере (C4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.setChatMuted.mockResolvedValue({ chatId: 'c1', muted: true });
    useChatStore.setState({ chats: [{ ...chat }] });
  });

  it('оптимистично глушит и вызывает PATCH /api/chats/:id/mute', () => {
    useChatStore.getState().muteChat('c1');

    expect(useChatStore.getState().chats[0].muted).toBe(true);
    expect(h.setChatMuted).toHaveBeenCalledWith('c1', true);
  });

  it('повторный вызов снимает mute', async () => {
    useChatStore.getState().muteChat('c1');
    await waitForResolved();
    useChatStore.getState().muteChat('c1');

    expect(useChatStore.getState().chats[0].muted).toBe(false);
    expect(h.setChatMuted).toHaveBeenLastCalledWith('c1', false);
  });

  it('откатывает mute, если сервер ответил ошибкой', async () => {
    h.setChatMuted.mockRejectedValueOnce(new Error('boom'));

    useChatStore.getState().muteChat('c1');
    expect(useChatStore.getState().chats[0].muted).toBe(true);

    await waitForResolved(3);
    expect(useChatStore.getState().chats[0].muted).toBe(false);
  });
});

/** Дождаться завершения микрозадач (промисы без таймеров). */
async function waitForResolved(ticks = 1) {
  for (let i = 0; i < ticks; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}
