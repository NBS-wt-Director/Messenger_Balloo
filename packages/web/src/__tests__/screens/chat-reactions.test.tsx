// Тикет 1796027870 группа B — реакции на сообщения.
// Покрывает: оптимистичный toggle (клик ставит/снимает чип без перезагрузки),
// вызов api.reactToMessage / api.removeReaction, приём WS reaction.update.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const CURRENT_USER = 'u1';

// Vi.hoisted — фабрики vi.mock поднимаются выше всех переменных (hoisting),
// поэтому всё, что фабрики читают, нужно размещать внутри vi.hoisted.
const h = vi.hoisted(() => {
  const msg = {
    id: 'm1',
    chatId: 'c1',
    content: 'Привет',
    type: 'text',
    senderId: 'u1',
    sender: { id: 'u1', username: 'me', displayName: 'Я', avatarUrl: null },
    reactions: [] as Array<{ emoji: string; userId: string }>,
  };
  const chats: any[] = [
    { id: 'c1', name: 'Тестовый чат', type: 'private', joinedAt: 0, pinned: false, muted: false, unreadCount: 0 },
  ];
  const store: any = {
    chats,
    activeChat: chats[0],
    currentUserId: 'u1',
    messages: { c1: [msg] },
    typingUsers: {},
    setActiveChat: vi.fn(),
    setMessages: vi.fn(),
    addMessage: vi.fn(),
    updateMessage: vi.fn(),
    deleteMessage: vi.fn(),
    setTypingUsers: vi.fn(),
    addChat: vi.fn(),
    pinChat: vi.fn(),
    muteChat: vi.fn(),
    applyReactionUpdate: vi.fn(),
  };
  return {
    msg,
    store,
    reactToMessage: vi.fn().mockResolvedValue({}),
    removeReaction: vi.fn().mockResolvedValue({}),
  };
});

vi.mock('@/store/chatStore', () => ({
  useChatStore: Object.assign(
    (selector?: (s: any) => any) => (selector ? selector(h.store) : h.store),
    { getState: () => h.store },
  ),
}));

// MessageList использует react-virtuoso, который не рендерит элементы в jsdom
// (нет высоты скролла). Подменяем лёгким заглушечным компонентом, который
// вызывает onReact с тестовыми аргументами — так проверяем именно логику
// handleReact (toggle + оптимистичный стор), а не рендер пузыря.
vi.mock('@/components/chat/MessageList', () => ({
  MessageList: ({ onReact, onRespondAttachment, onOpenReactionPicker }: any) => (
    <div data-testid="message-list">
      <button
        data-testid="react-add"
        onClick={() => onReact?.('m1', '👍')}
      >
        add
      </button>
      <button
        data-testid="react-remove"
        onClick={() => onReact?.('m1', '🔥')}
      >
        remove
      </button>
      <button
        data-testid="open-reaction-picker"
        onClick={(e) => onOpenReactionPicker?.('m1', e.currentTarget)}
      >
        picker
      </button>
    </div>
  ),
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (s: any) => any) =>
      selector ? selector({ user: { id: CURRENT_USER } }) : { user: { id: CURRENT_USER } },
    { getState: () => ({ user: { id: CURRENT_USER } }) },
  ),
}));

vi.mock('@/services/api', () => ({
  api: {
    getChatInfo: vi.fn().mockResolvedValue({ id: 'c1', name: 'Тестовый чат', type: 'private' }),
    getMessages: vi.fn().mockResolvedValue([h.msg]),
    sendMessage: vi.fn(),
    reactToMessage: h.reactToMessage,
    removeReaction: h.removeReaction,
    updateMessage: vi.fn(),
    deleteMessage: vi.fn(),
    archiveChat: vi.fn(),
  },
}));

let sockets: MockWebSocket[] = [];

class MockWebSocket {
  static OPEN = 1;

  readyState = 1;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {
    sockets.push(this);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

async function openSocket(): Promise<MockWebSocket> {
  await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
  const sock = sockets[sockets.length - 1];
  sock.onopen?.();
  await waitFor(() => expect(sock.sent.length).toBeGreaterThan(0));
  return sock;
}

function deliver(sock: MockWebSocket, event: Record<string, unknown>) {
  sock.onmessage?.({ data: JSON.stringify(event) });
}

beforeEach(() => {
  vi.clearAllMocks();
  sockets = [];
  h.msg.reactions = [];
  h.store.messages = { c1: [h.msg] };
  vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ token: 'ws-token' }) }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

import ChatViewScreen from '../../screens/chat/ChatViewScreen';

function renderChat() {
  return render(
    <MemoryRouter initialEntries={['/chat/c1']}>
      <Routes>
        <Route path="/chat/:chatId" element={<ChatViewScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ChatViewScreen — реакции (тик. 1796027870 B)', () => {
  it('клик по реакции без существующей: оптимистичный add + POST reactToMessage', async () => {
    h.msg.reactions = [];
    const { getByTestId } = renderChat();
    await openSocket();

    fireEvent.click(getByTestId('react-add'));

    await waitFor(() => expect(h.reactToMessage).toHaveBeenCalledWith('m1', '👍'));
    expect(h.removeReaction).not.toHaveBeenCalled();
    expect(h.store.applyReactionUpdate).toHaveBeenCalledWith('c1', 'm1', CURRENT_USER, '👍', 'add');
  });

  it('клик по своей существующей реакции снимает её: remove + DELETE removeReaction', async () => {
    h.msg.reactions = [{ emoji: '🔥', userId: CURRENT_USER }];
    const { getByTestId } = renderChat();
    await openSocket();

    fireEvent.click(getByTestId('react-remove'));

    await waitFor(() => expect(h.removeReaction).toHaveBeenCalledWith('m1', '🔥'));
    expect(h.reactToMessage).not.toHaveBeenCalled();
    expect(h.store.applyReactionUpdate).toHaveBeenCalledWith('c1', 'm1', CURRENT_USER, '🔥', 'remove');
  });

  it('WS reaction.update от другого пользователя применяет add к стору', async () => {
    renderChat();
    const ws = await openSocket();

    deliver(ws, {
      type: 'reaction.update',
      chatId: 'c1',
      messageId: 'm1',
      userId: 'u2',
      emoji: '🔥',
      action: 'add',
    });

    await waitFor(() =>
      expect(h.store.applyReactionUpdate).toHaveBeenCalledWith('c1', 'm1', 'u2', '🔥', 'add')
    );
  });

  it('WS reaction.update action=remove применяет remove к стору', async () => {
    renderChat();
    const ws = await openSocket();

    deliver(ws, {
      type: 'reaction.update',
      chatId: 'c1',
      messageId: 'm1',
      userId: 'u2',
      emoji: '🔥',
      action: 'remove',
    });

    await waitFor(() =>
      expect(h.store.applyReactionUpdate).toHaveBeenCalledWith('c1', 'm1', 'u2', '🔥', 'remove')
    );
  });

  // Регресс: ReactionPicker никогда не открывался (setShowReactionPicker не
  // вызывался), а при рендере в messageId передавался chatId вместо id
  // сообщения. Кнопка «Реакция» должна открыть picker для m1.
  it('клик по «Реакция» открывает ReactionPicker и ставит реакцию для id сообщения', async () => {
    h.msg.reactions = [];
    const { getByTestId } = renderChat();
    await openSocket();

    fireEvent.click(getByTestId('open-reaction-picker'));

    // Picker отрисован с якорем (anchor ≠ null — guard не срабатывает)
    expect(document.querySelector('.reaction-float')).toBeInTheDocument();

    // Выбор эмодзи уходит в handleReact с messageId сообщения ('m1'), а не chatId
    // (ищем внутри picker — ❤ встречается и в emoji-panel ввода)
    const picker = document.querySelector('.reaction-float')!;
    const heart = Array.from(picker.querySelectorAll('button')).find(
      (b) => b.textContent === '❤'
    )!;
    fireEvent.click(heart);
    await waitFor(() => expect(h.reactToMessage).toHaveBeenCalledWith('m1', '❤'));
    expect(h.reactToMessage).not.toHaveBeenCalledWith('c1', '❤');
    expect(h.store.applyReactionUpdate).toHaveBeenCalledWith('c1', 'm1', CURRENT_USER, '❤', 'add');
  });
});
