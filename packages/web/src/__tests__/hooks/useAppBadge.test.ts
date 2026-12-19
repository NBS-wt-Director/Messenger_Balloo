// Тик. 1797663660 (H-6): бейдж непрочитанных на иконке PWA.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAppBadge } from '@/hooks/useAppBadge';
import { useChatStore } from '@/store/chatStore';

const setAppBadge = vi.fn().mockResolvedValue(undefined);
const clearAppBadge = vi.fn().mockResolvedValue(undefined);

const chat = (id: string, unreadCount: number) =>
  ({ id, unreadCount, joinedAt: 0, pinned: false, muted: false }) as any;

describe('useAppBadge (тик. 1797663660)', () => {
  beforeEach(() => {
    setAppBadge.mockClear();
    clearAppBadge.mockClear();
    (navigator as any).setAppBadge = setAppBadge;
    (navigator as any).clearAppBadge = clearAppBadge;
    useChatStore.setState({ chats: [] });
  });

  it('ставит бейдж с суммой непрочитанных', () => {
    useChatStore.setState({ chats: [chat('c1', 3), chat('c2', 2)] });
    renderHook(() => useAppBadge());
    expect(setAppBadge).toHaveBeenCalledWith(5);
    expect(clearAppBadge).not.toHaveBeenCalled();
  });

  it('сбрасывает бейдж, когда непрочитанных нет', () => {
    useChatStore.setState({ chats: [chat('c1', 0)] });
    renderHook(() => useAppBadge());
    expect(clearAppBadge).toHaveBeenCalled();
    expect(setAppBadge).not.toHaveBeenCalled();
  });

  it('не падает, если API бейджа не поддерживается', () => {
    delete (navigator as any).setAppBadge;
    useChatStore.setState({ chats: [chat('c1', 4)] });
    expect(() => renderHook(() => useAppBadge())).not.toThrow();
  });
});