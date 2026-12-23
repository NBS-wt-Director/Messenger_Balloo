// Тик. 1797603508 (37.1) — модалка «Групповой звонок» на экране /calls:
// список групп/каналов, выбор, «Начать звонок». startGroupCall мок.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const startGroupCall = vi.fn();
vi.mock('@/services/groupCallService', () => ({
  startGroupCall: (...args: unknown[]) => startGroupCall(...args),
}));

vi.mock('@/services/api', () => ({
  api: {
    getChats: vi.fn(() =>
      Promise.resolve({
        chats: [
          { id: 'g1', type: 'group', name: 'Команда' },
          { id: 'c1', type: 'channel', name: 'Новости' },
          { id: 'd1', type: 'direct', name: 'Личный' },
        ],
      })
    ),
  },
}));

import { GroupCallStartModal } from '../../screens/calls/GroupCallStartModal';

beforeEach(() => {
  vi.clearAllMocks();
  startGroupCall.mockResolvedValue({ ok: true, callId: 'g-call-1' });
});

describe('GroupCallStartModal — выбор группы (тик. 1797603508, 37.1)', () => {
  it('показывает только группы и каналы (личный чат исключён)', async () => {
    render(<GroupCallStartModal open onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('Команда')).toBeInTheDocument();
    });
    expect(screen.getByText('Новости')).toBeInTheDocument();
    expect(screen.queryByText('Личный')).not.toBeInTheDocument();
  });

  it('«Начать звонок» без выбора неактивна', () => {
    render(<GroupCallStartModal open onClose={() => {}} />);
    const button = screen.getByRole('button', { name: 'Начать звонок' });
    expect(button).toBeDisabled();
  });

  it('выбор группы и запуск звонка', async () => {
    const onStarted = vi.fn();
    render(<GroupCallStartModal open onClose={() => {}} onStarted={onStarted} />);

    await waitFor(() => {
      expect(screen.getByText('Команда')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Команда'));
    fireEvent.click(screen.getByRole('button', { name: '📹 Видео' }));
    fireEvent.click(screen.getByRole('button', { name: 'Начать звонок' }));

    await waitFor(() => {
      expect(startGroupCall).toHaveBeenCalledWith('g1', 'video');
      expect(onStarted).toHaveBeenCalledWith('g-call-1');
    });
  });

  it('ошибка запуска показывается в модалке', async () => {
    startGroupCall.mockResolvedValue({ ok: false, error: 'В группе уже идёт звонок' });
    render(<GroupCallStartModal open onClose={() => {}} />);

    await waitFor(() => {
      expect(screen.getByText('Команда')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Команда'));
    fireEvent.click(screen.getByRole('button', { name: 'Начать звонок' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('В группе уже идёт звонок');
    });
  });
});
