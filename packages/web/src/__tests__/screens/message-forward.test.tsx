// Тик. 1796458062 B — пересылка на клиенте.
// Покрывает: метку «Переслано от … · чат» с подробностями по клику (Q4) и
// модалку выбора чатов, которая зовёт api.forwardMessages (Q5, Q6).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { I18nProvider } from '@balloo/ui';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { ForwardModal } from '@/components/chat/ForwardModal';

// Фабрики vi.mock поднимаются выше объявлений, поэтому всё, что они читают,
// живёт внутри vi.hoisted (тот же приём, что в chat-reactions.test.tsx).
const h = vi.hoisted(() => {
  const chats = [
    { id: 'c1', name: 'Исходный чат', type: 'group', joinedAt: 0, pinned: false, muted: false, unreadCount: 0 },
    { id: 'c2', name: 'Команда', type: 'group', joinedAt: 0, pinned: false, muted: false, unreadCount: 0 },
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
  return { chats, store: { chats }, forwardMessages: vi.fn() };
});

vi.mock('@/services/api', () => ({
  api: {
    forwardMessages: (...args: any[]) => h.forwardMessages(...args),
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

vi.mock('@/store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (s: any) => any) => (selector ? selector({ user: { id: 'u1' } }) : { user: { id: 'u1' } }),
    { getState: () => ({ user: { id: 'u1' } }) },
  ),
}));

const forwardedMessage = {
  id: 'm1',
  chatId: 'c2',
  content: 'Перенесённое сообщение',
  type: 'text',
  senderId: 'u1',
  sender: { id: 'u1', username: 'me', displayName: 'Я' },
  forwardedFrom: {
    userId: 'u7',
    chatId: 'c1',
    at: '1796400000',
    sender: { id: 'u7', username: 'anna', displayName: 'Анна', avatarUrl: null },
    chatName: 'Исходный чат',
  },
};

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>);
}

describe('MessageBubble: метка пересылки (Q4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('по умолчанию показывает «от кого» и «из какого чата», но не время', () => {
    const { getByText, queryByText } = renderWithI18n(
      <MessageBubble message={forwardedMessage as any} isOwn={false} />
    );

    expect(getByText(/Переслано от/).textContent).toContain('Анна');
    expect(getByText(/Переслано от/).textContent).toContain('Исходный чат');
    // Время — только по клику
    expect(queryByText(/Когда:/)).toBeNull();
  });

  it('клик по метке раскрывает подробности: автор, чат, время', () => {
    const { getByText, getByTitle, queryByText } = renderWithI18n(
      <MessageBubble message={forwardedMessage as any} isOwn={false} />
    );

    fireEvent.click(getByTitle('Подробности пересылки'));

    expect(getByText(/От:/).textContent).toContain('anna');
    expect(getByText(/Из чата:/).textContent).toContain('Исходный чат');
    expect(queryByText(/Когда:/)).toBeTruthy();
    expect(getByText(/Переслано от/)).toBeTruthy();
  });

  it('сообщение без пересылки метки не имеет', () => {
    const { container } = renderWithI18n(
      <MessageBubble
        message={{ id: 'm2', chatId: 'c1', content: 'Обычное', type: 'text', senderId: 'u2' } as any}
        isOwn={false}
      />
    );
    expect(container.textContent).not.toContain('Переслано');
  });
});

describe('ForwardModal: выбор чатов и пересылка', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('не показывает чат-источник и шлёт выбранные чаты', async () => {
    h.forwardMessages.mockResolvedValue({ results: [{ chatId: 'c2', message: {} }] });
    const onSent = vi.fn();
    const onClose = vi.fn();

    const { queryByText, getByText, getByRole } = renderWithI18n(
      <ForwardModal messageIds={['m1']} sourceChatId="c1" onClose={onClose} onSent={onSent} />
    );

    // Чат-источник исключён из списка получателей
    expect(queryByText('Исходный чат')).toBeNull();
    expect(getByText('Команда')).toBeTruthy();

    fireEvent.click(getByText('Команда'));
    fireEvent.click(getByRole('button', { name: /Переслать/ }));

    await waitFor(() => {
      expect(h.forwardMessages).toHaveBeenCalledWith(['m1'], ['c2']);
    });
    expect(onSent).toHaveBeenCalledWith(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('direct-чат подписан именем собеседника, поиск фильтрует список', () => {
    const { getByText, queryByText, getByPlaceholderText } = renderWithI18n(
      <ForwardModal messageIds={['m1']} sourceChatId="c1" onClose={() => {}} />
    );

    expect(getByText('Пётр')).toBeTruthy();

    fireEvent.change(getByPlaceholderText('Поиск по чатам…'), { target: { value: 'Команда' } });
    expect(getByText('Команда')).toBeTruthy();
    expect(queryByText('Пётр')).toBeNull();
  });

  it('кнопка «Переслать» заблокирована, пока ничего не выбрано', () => {
    const { getByRole } = renderWithI18n(
      <ForwardModal messageIds={['m1']} sourceChatId="c1" onClose={() => {}} />
    );
    const send = getByRole('button', { name: 'Переслать' });
    expect(send).toBeDisabled();
  });

  it('403 «пересылка запрещена» показывается текстом сервера (Q6)', async () => {
    h.forwardMessages.mockRejectedValue(new Error('Пересылка из этого чата запрещена'));

    const { getByText, getByRole, findByText } = renderWithI18n(
      <ForwardModal messageIds={['m1']} sourceChatId="c1" onClose={() => {}} />
    );

    fireEvent.click(getByText('Команда'));
    fireEvent.click(getByRole('button', { name: /Переслать/ }));

    expect(await findByText('Пересылка из этого чата запрещена')).toBeTruthy();
  });
});
