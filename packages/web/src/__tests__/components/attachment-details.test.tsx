// Тик. 1796027870 A6: модалка AttachmentDetailsModal
//
// Проверяет: сводку, участников поимённо и их выбор, пустое состояние,
// закрытие и живой рефетч по WS (refreshSignal — шаг A5).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nProvider } from '@balloo/ui';
import { AttachmentDetailsModal } from '@/components/chat/AttachmentDetailsModal';
import { api } from '@/services/api';

vi.mock('@/services/api', () => ({
  api: { getAttachmentDetails: vi.fn() },
}));

const DETAILS: any = {
  attachmentId: 'att1',
  messageId: 'm1',
  chatId: 'c1',
  type: 'poll',
  title: 'Какой цвет?',
  options: ['Зелёный', 'Мятный', 'Бирюзовый'],
  correctIndex: null,
  multiple: false,
  stats: { responded: 2, viewed: 3, totalMembers: 5, used: 2 },
  participants: [
    {
      userId: 'u1',
      username: 'alice',
      displayName: 'Алиса',
      avatarUrl: 'https://cdn/a.png',
      selected: [0, 2],
      respondedAt: 1700000000,
    },
    {
      userId: 'u2',
      username: 'bob',
      displayName: 'Боб',
      avatarUrl: null,
      selected: [1],
      respondedAt: 1700000050,
    },
  ],
  breakdown: [
    { index: 0, count: 1, percent: 50, names: ['alice'] },
    { index: 1, count: 1, percent: 50, names: ['bob'] },
    { index: 2, count: 1, percent: 50, names: ['alice'] },
  ],
};

const EMPTY_DETAILS: any = {
  ...DETAILS,
  stats: { responded: 0, viewed: 0, totalMembers: 5, used: 0 },
  participants: [],
  breakdown: [],
};

function renderModal(props: Partial<React.ComponentProps<typeof AttachmentDetailsModal>> = {}) {
  const onClose = vi.fn();
  const utils = render(
    <I18nProvider>
      <AttachmentDetailsModal attachmentId="att1" onClose={onClose} {...props} />
    </I18nProvider>
  );
  return { ...utils, onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AttachmentDetailsModal (тик. 1796027870 A)', () => {
  it('показывает сводку, участников поимённо и их отмеченные пункты', async () => {
    vi.mocked(api.getAttachmentDetails).mockResolvedValue(DETAILS);
    renderModal();

    await waitFor(() => expect(screen.getByTestId('details-participants')).toBeInTheDocument());

    const summary = screen.getByTestId('details-summary');
    expect(summary).toHaveTextContent('Viewed');
    expect(summary).toHaveTextContent('3 / 5');

    expect(screen.getByText('Алиса')).toBeInTheDocument();
    expect(screen.getByText('@alice')).toBeInTheDocument();
    expect(screen.getByText('✅ Зелёный')).toBeInTheDocument();
    expect(screen.getByText('✅ Мятный')).toBeInTheDocument();
    expect(screen.getByText('✅ Бирюзовый')).toBeInTheDocument();

    expect(screen.getByTestId('details-breakdown')).toBeInTheDocument();
  });

  it('квиз: неверный ответ — ❌, правильный — ✅', async () => {
    vi.mocked(api.getAttachmentDetails).mockResolvedValue({
      ...DETAILS,
      type: 'quiz',
      correctIndex: 0,
      participants: [{ ...DETAILS.participants[0], selected: [0, 1] }],
    });
    renderModal();

    await waitFor(() => expect(screen.getByTestId('details-participants')).toBeInTheDocument());
    expect(screen.getByText('✅ Зелёный')).toBeInTheDocument();
    expect(screen.getByText('❌ Мятный')).toBeInTheDocument();
  });

  it('пустое вложение — пустое состояние', async () => {
    vi.mocked(api.getAttachmentDetails).mockResolvedValue(EMPTY_DETAILS);
    renderModal();

    await waitFor(() => expect(screen.getByTestId('details-empty')).toBeInTheDocument());
    expect(screen.queryByTestId('details-participants')).toBeNull();
  });

  it('закрытие по кнопке вызывает onClose', async () => {
    vi.mocked(api.getAttachmentDetails).mockResolvedValue(EMPTY_DETAILS);
    const { onClose } = renderModal();

    await waitFor(() => expect(screen.getByTestId('details-close')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('details-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('refreshSignal (WS attachment.responded) — рефетч без закрытия (шаг A5)', async () => {
    vi.mocked(api.getAttachmentDetails).mockResolvedValue(DETAILS);
    const { rerender, onClose } = renderModal();

    await waitFor(() => expect(api.getAttachmentDetails).toHaveBeenCalledTimes(1));

    rerender(
      <I18nProvider>
        <AttachmentDetailsModal attachmentId="att1" onClose={onClose} refreshSignal={1} />
      </I18nProvider>
    );

    await waitFor(() => expect(api.getAttachmentDetails).toHaveBeenCalledTimes(2));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ошибка запроса — сообщение в теле', async () => {
    vi.mocked(api.getAttachmentDetails).mockRejectedValue(new Error('boom'));
    renderModal();

    await waitFor(() => expect(screen.getByText(/boom/)).toBeInTheDocument());
  });
});
