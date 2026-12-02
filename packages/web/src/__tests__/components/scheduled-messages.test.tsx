// Тик. 1796027870 C7: модалка ScheduledMessagesModal + кнопка ⏱ в панели ввода.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nProvider, useUIStore } from '@balloo/ui';
import { ScheduledMessagesModal } from '@/components/chat/ScheduledMessagesModal';
import { MessageInput } from '@/components/chat/MessageInput';
import { api } from '@/services/api';

vi.mock('@/services/api', () => ({
  api: {
    getScheduledMessages: vi.fn(),
    createScheduledMessage: vi.fn(),
    cancelScheduledMessage: vi.fn(),
  },
}));

const PENDING: any = [
  {
    id: 'sm1',
    chatId: 'c1',
    authorId: 'u1',
    content: 'Не забудь про встречу',
    type: 'text',
    attachments: null,
    replyToId: null,
    sendAt: Math.floor(Date.now() / 1000) + 3600,
    status: 'pending',
    sentMessageId: null,
    createdAt: 0,
    updatedAt: 0,
  },
];

function renderModal(props: Partial<React.ComponentProps<typeof ScheduledMessagesModal>> = {}) {
  const onClose = vi.fn();
  const onChanged = vi.fn();
  const utils = render(
    <I18nProvider>
      <ScheduledMessagesModal
        chatId="c1"
        draftContent="Привет!"
        onClose={onClose}
        onChanged={onChanged}
        {...props}
      />
    </I18nProvider>
  );
  return { ...utils, onClose, onChanged };
}

beforeEach(() => {
  vi.clearAllMocks();
  useUIStore.getState().setLanguage('ru');
  vi.mocked(api.getScheduledMessages).mockResolvedValue([]);
  vi.mocked(api.createScheduledMessage).mockResolvedValue({ id: 'sm1' } as any);
  vi.mocked(api.cancelScheduledMessage).mockResolvedValue({ success: true });
});

describe('ScheduledMessagesModal (тик. 1796027870 C7)', () => {
  it('показывает превью текста из поля ввода', async () => {
    renderModal();
    await waitFor(() => expect(screen.getByTestId('scheduled-modal')).toBeInTheDocument());
    expect(screen.getByTestId('scheduled-draft-preview')).toHaveTextContent('Привет!');
  });

  it('пустой список — пустое состояние', async () => {
    renderModal();
    await waitFor(() => expect(screen.getByTestId('scheduled-empty')).toBeInTheDocument());
    expect(screen.queryAllByTestId('scheduled-item')).toHaveLength(0);
  });

  it('список отложенных рендерится с текстом и кнопкой отмены', async () => {
    vi.mocked(api.getScheduledMessages).mockResolvedValue(PENDING);
    renderModal();

    await waitFor(() => expect(screen.getAllByTestId('scheduled-item')).toHaveLength(1));
    expect(screen.getByText('Не забудь про встречу')).toBeInTheDocument();
    expect(screen.getByTestId('scheduled-remove-sm1')).toBeInTheDocument();
  });

  it('«Запланировать» отправляет content и sendAt, затем зовёт onChanged', async () => {
    const { onChanged } = renderModal();
    await waitFor(() => expect(screen.getByTestId('scheduled-create')).toBeEnabled());

    fireEvent.click(screen.getByTestId('scheduled-create'));

    await waitFor(() => expect(api.createScheduledMessage).toHaveBeenCalledTimes(1));
    const [chatId, payload] = vi.mocked(api.createScheduledMessage).mock.calls[0];
    expect(chatId).toBe('c1');
    expect(payload.content).toBe('Привет!');
    expect(payload.sendAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(onChanged).toHaveBeenCalled();
  });

  it('кнопка создания неактивна без текста', async () => {
    renderModal({ draftContent: '' });
    await waitFor(() => expect(screen.getByTestId('scheduled-create')).toBeInTheDocument());
    expect(screen.getByTestId('scheduled-create')).toBeDisabled();
  });

  it('отмена вызывает api.cancelScheduledMessage с id записи', async () => {
    vi.mocked(api.getScheduledMessages).mockResolvedValue(PENDING);
    const { onChanged } = renderModal();

    await waitFor(() => expect(screen.getByTestId('scheduled-remove-sm1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('scheduled-remove-sm1'));

    await waitFor(() => expect(api.cancelScheduledMessage).toHaveBeenCalledWith('c1', 'sm1'));
    expect(onChanged).toHaveBeenCalled();
  });
});

describe('MessageInput — кнопка ⏱ (тик. 1796027870 C7)', () => {
  it('клик по ⏱ передаёт текущий текст поля родителю', () => {
    const onScheduleClick = vi.fn();
    render(
      <I18nProvider>
        <MessageInput onSend={vi.fn()} onScheduleClick={onScheduleClick} />
      </I18nProvider>
    );

    const field = screen.getByPlaceholderText(/напишите сообщение/i);
    fireEvent.change(field, { target: { value: 'Дraft текст' } });
    fireEvent.click(screen.getByTestId('scheduled-btn'));

    expect(onScheduleClick).toHaveBeenCalledWith('Дraft текст');
  });

  it('бейдж показывает число отложенных', () => {
    render(
      <I18nProvider>
        <MessageInput onSend={vi.fn()} scheduledCount={2} />
      </I18nProvider>
    );
    expect(screen.getByTestId('scheduled-badge')).toHaveTextContent('2');
  });
});
