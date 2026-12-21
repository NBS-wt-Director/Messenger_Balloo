// Тик. 1797841140 — экран входящего звонка: оверлей по дизайн-системе
// (@balloo/ui chrome.css + .incoming-call* в design-system.css web).
// Логика accept/decline проверяется (sendCallMessage мок), WebRTC — нет.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const sendCallMessage = vi.fn();
const acceptIncomingCall = vi.fn();

vi.mock('@/services/callEngine', () => ({
  acceptIncomingCall: (...args: unknown[]) => acceptIncomingCall(...args),
  sendCallMessage: (...args: unknown[]) => sendCallMessage(...args),
}));

import { IncomingCallOverlay } from '../../components/call/IncomingCallOverlay';
import { useCallStore } from '@/store/callStore';

beforeEach(() => {
  vi.clearAllMocks();
  useCallStore.getState().reset();
  acceptIncomingCall.mockResolvedValue(undefined);
});

describe('IncomingCallOverlay — входящий звонок', () => {
  it('без входящего звонка ничего не рендерит', () => {
    const { container } = render(<IncomingCallOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it('имя, тип звонка и кнопки «Отклонить» / «Ответить»', () => {
    useCallStore.getState().setIncoming({
      callId: 'c1',
      callerId: 'u2',
      callerName: 'Мария Андреева',
      callType: 'video',
      receivedAt: Date.now(),
    });

    const { container } = render(<IncomingCallOverlay />);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Мария Андреева')).toBeInTheDocument();
    expect(screen.getByText('📹 Входящий видеозвонок')).toBeInTheDocument();
    // Кнопки — примитивы дизайн-системы (.btn), а не самодельные цветные блоки
    expect(container.querySelector('.btn--danger')).not.toBeNull();
    expect(container.querySelector('.btn--primary')).not.toBeNull();
    expect(container.querySelector('.incoming-call__dialog')).not.toBeNull();
    // Аватар — октагон дизайн-системы
    expect(container.querySelector('.incoming-call__avatar.avatar--lg')).not.toBeNull();
    // Инлайн-стилей (в т.ч. захардкоженных #e74c3c / #2db84d) в оверлее нет
    expect(container.querySelectorAll('[style]').length).toBe(0);
  });

  it('«Отклонить» отправляет call.decline и закрывает оверлей', () => {
    useCallStore.getState().setIncoming({
      callId: 'c1',
      callerId: 'u2',
      callerName: 'Ольга',
      callType: 'audio',
      receivedAt: Date.now(),
    });

    render(<IncomingCallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Отклонить' }));

    expect(sendCallMessage).toHaveBeenCalledWith({ type: 'call.decline', callId: 'c1' });
    expect(useCallStore.getState().incoming).toBeNull();
  });

  it('«Ответить» принимает звонок и ведёт на экран активного звонка', async () => {
    useCallStore.getState().setIncoming({
      callId: 'c1',
      callerId: 'u2',
      callerName: 'Ольга',
      callType: 'audio',
      receivedAt: Date.now(),
    });

    render(<IncomingCallOverlay />);
    fireEvent.click(screen.getByRole('button', { name: 'Ответить' }));

    expect(acceptIncomingCall).toHaveBeenCalled();
    // handleAnswer асинхронный: hash выставляется после await acceptIncomingCall
    await waitFor(() => expect(window.location.hash).toBe('#/active-call'));
  });
});