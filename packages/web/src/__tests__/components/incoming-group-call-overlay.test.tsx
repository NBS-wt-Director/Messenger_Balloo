// Тик. 1797603508 — оверлей приглашения в групповой звонок: рендер и
// действия «Войти» / «Отклонить». joinGroupCall мок (REST/WS не проверяются).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const joinGroupCall = vi.fn();
vi.mock('@/services/groupCallService', () => ({
  joinGroupCall: (...args: unknown[]) => joinGroupCall(...args),
}));

import { IncomingGroupCallOverlay } from '../../components/call/IncomingGroupCallOverlay';
import { useGroupCallStore } from '@/store/groupCallStore';

beforeEach(() => {
  vi.clearAllMocks();
  useGroupCallStore.getState().reset();
  joinGroupCall.mockResolvedValue({ ok: true, callId: 'g1' });
});

describe('IncomingGroupCallOverlay — приглашение в групповой звонок', () => {
  it('без приглашения ничего не рендерит', () => {
    const { container } = render(<IncomingGroupCallOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it('имя инициатора, тип звонка и кнопки «Отклонить» / «Войти»', () => {
    useGroupCallStore.getState().setInvite({
      callId: 'g1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Мария',
      callType: 'video',
      participantLimit: 30,
    });

    const { container } = render(<IncomingGroupCallOverlay />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Мария')).toBeInTheDocument();
    expect(screen.getByText('📹 Приглашает в групповой видеозвонок')).toBeInTheDocument();
    expect(screen.getByText('До 30 участников')).toBeInTheDocument();
    expect(container.querySelector('.incoming-call__dialog')).not.toBeNull();
    // Инлайн-стилей в оверлее нет — оформление классами дизайн-системы
    expect(container.querySelectorAll('[style]').length).toBe(0);
  });

  it('«Отклонить» закрывает приглашение', () => {
    useGroupCallStore.getState().setInvite({
      callId: 'g1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Ольга',
      callType: 'audio',
      participantLimit: 30,
    });

    render(<IncomingGroupCallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Отклонить' }));

    expect(useGroupCallStore.getState().invite).toBeNull();
    expect(joinGroupCall).not.toHaveBeenCalled();
  });

  it('«Войти» выполняет join и ведёт на экран звонка', async () => {
    useGroupCallStore.getState().setInvite({
      callId: 'g1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Ольга',
      callType: 'audio',
      participantLimit: 30,
    });

    render(<IncomingGroupCallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => {
      expect(joinGroupCall).toHaveBeenCalledWith('g1');
    });
    await waitFor(() => {
      expect(window.location.hash).toBe('#/group-call');
    });
  });

  it('ошибка входа показывается в оверлее', async () => {
    joinGroupCall.mockResolvedValue({ ok: false, error: 'Вход в этот звонок вам недоступен' });
    useGroupCallStore.getState().setInvite({
      callId: 'g1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Ольга',
      callType: 'audio',
      participantLimit: 30,
    });

    render(<IncomingGroupCallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Вход в этот звонок вам недоступен');
    });
    // Приглашение остаётся — пользователь может попробовать снова
    expect(useGroupCallStore.getState().invite).not.toBeNull();
  });
});
