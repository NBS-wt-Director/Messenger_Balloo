// Тик. 1796458062 E — контакт-вложение на клиенте.
// Покрывает: карточку в пузыре (имя + @username + «Написать» → onCreateChat),
// выбор контакта в пикере (поиск + возврат ContactData).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent, screen } from '@testing-library/react';
import { I18nProvider } from '@balloo/ui';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { ContactPickerModal } from '@/components/chat/ContactPickerModal';

const h = vi.hoisted(() => ({
  contacts: [
    { id: 'u2', username: 'petr', displayName: 'Пётр Первых', avatarUrl: null, status: 'active', online: true },
    { id: 'u3', username: 'anna', displayName: 'Анна Смирнова', avatarUrl: null, status: 'active', online: false },
  ],
  getContacts: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    getContacts: (...args: any[]) => h.getContacts(...args),
  },
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: Object.assign(
    (selector?: (s: any) => any) => (selector ? selector({ user: { id: 'u1' } }) : { user: { id: 'u1' } }),
    { getState: () => ({ user: { id: 'u1' } }) },
  ),
}));

const contactMessage = {
  id: 'm1',
  chatId: 'c1',
  content: '',
  type: 'contact',
  senderId: 'u1',
  editCount: 0,
  deleted: false,
  status: 'sent',
  createdAt: 1796458062,
  attachments: [
    {
      id: 'a1',
      type: 'contact',
      url: '',
      data: { userId: 'u2', username: 'petr', displayName: 'Пётр Первых', avatarUrl: null },
    },
  ],
};

describe('MessageBubble: карточка контакта (Q11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('рисует имя, @username и кнопку «Написать»', () => {
    const { container } = render(
      <I18nProvider>
        <MessageBubble message={contactMessage as any} isOwn={false} onCreateChat={() => {}} />
      </I18nProvider>,
    );

    const card = container.querySelector('[data-testid="nonfile-contact"]');
    expect(card).toBeTruthy();
    expect(card!.textContent).toContain('Пётр Первых');
    expect(card!.textContent).toContain('@petr');
    expect(screen.getByRole('button', { name: 'Написать' })).toBeTruthy();
    // общего тела опроса («Нет данных») у контакта быть не должно
    expect(card!.textContent).not.toContain('Нет данных');
  });

  it('кнопка «Написать» зовёт onCreateChat с userId контакта', () => {
    const onCreateChat = vi.fn();
    render(
      <I18nProvider>
        <MessageBubble message={contactMessage as any} isOwn={false} onCreateChat={onCreateChat} />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Написать' }));
    expect(onCreateChat).toHaveBeenCalledWith({ userId: 'u2' });
  });
});

describe('ContactPickerModal: выбор контакта (E2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getContacts.mockResolvedValue(h.contacts);
  });

  it('грузит контакты и возвращает ContactData по клику', async () => {
    const onPick = vi.fn();
    const onClose = vi.fn();
    render(<ContactPickerModal onClose={onClose} onPick={onPick} />);

    await waitFor(() => expect(h.getContacts).toHaveBeenCalled());
    expect(await screen.findByText('Пётр Первых')).toBeTruthy();
    expect(screen.getByText('Анна Смирнова')).toBeTruthy();

    fireEvent.click(screen.getByText('Пётр Первых'));

    expect(onPick).toHaveBeenCalledWith({
      userId: 'u2',
      username: 'petr',
      displayName: 'Пётр Первых',
      avatarUrl: null,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('фильтрует по нику и имени', async () => {
    render(<ContactPickerModal onClose={() => {}} onPick={() => {}} />);

    const search = await screen.findByPlaceholderText('Поиск по контактам…');
    await waitFor(() => expect(screen.getByText('Пётр Первых')).toBeTruthy());

    fireEvent.change(search, { target: { value: 'anna' } });

    expect(await screen.findByText('Анна Смирнова')).toBeTruthy();
    expect(screen.queryByText('Пётр Первых')).toBeNull();
  });
});
