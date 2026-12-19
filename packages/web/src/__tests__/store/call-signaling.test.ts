// Тик. 1797603501 — callSignaling: раскладка WS-событий call.* по callStore.
// callEngine мокается (WebRTC в jsdom нет) — проверяем только маршрутизацию.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const handleCallSignalMock = vi.fn();
vi.mock('@/services/callEngine', () => ({
  handleCallSignal: (...args: unknown[]) => handleCallSignalMock(...args),
  resetEngine: vi.fn(),
  attachCallSocket: vi.fn(),
  sendCallMessage: vi.fn(),
}));

import { handleCallWsEvent } from '@/services/callSignaling';
import { useCallStore } from '@/store/callStore';

beforeEach(() => {
  vi.clearAllMocks();
  useCallStore.getState().reset();
});

describe('callSignaling — WS-события звонков', () => {
  it('call.incoming → store.incoming (экран входящего, тик. 1797603503)', () => {
    handleCallWsEvent({
      type: 'call.incoming',
      callId: 'call-1',
      callerId: 'u2',
      callerName: 'Мария',
      callType: 'video',
    });

    const incoming = useCallStore.getState().incoming;
    expect(incoming).not.toBeNull();
    expect(incoming!.callId).toBe('call-1');
    expect(incoming!.callerName).toBe('Мария');
    expect(incoming!.callType).toBe('video');
  });

  it('call.incoming игнорируется, когда уже есть активный звонок', () => {
    useCallStore.getState().setActive({
      callId: 'call-0',
      peerId: 'u2',
      peerName: 'Ольга',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });

    handleCallWsEvent({
      type: 'call.incoming',
      callId: 'call-1',
      callerId: 'u3',
      callerName: 'Пётр',
      callType: 'audio',
    });

    expect(useCallStore.getState().incoming).toBeNull();
  });

  it('call.answered → ongoing + startedAt (таймер разговора)', () => {
    useCallStore.getState().setActive({
      callId: 'call-1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    handleCallWsEvent({ type: 'call.answered', callId: 'call-1', answeredBy: 'u2' });

    const active = useCallStore.getState().active!;
    expect(active.status).toBe('ongoing');
    expect(active.startedAt).not.toBeNull();
  });

  it('call.declined → статус declined (звонящему, ответ 39)', () => {
    useCallStore.getState().setActive({
      callId: 'call-1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    handleCallWsEvent({ type: 'call.declined', callId: 'call-1', declinedBy: 'u2' });

    const active = useCallStore.getState().active!;
    expect(active.status).toBe('declined');
    expect(active.statusMessage).toContain('отклонил');
  });

  it('call.cancelled → входящий экран закрывается, активный получает cancelled', () => {
    useCallStore.getState().setIncoming({
      callId: 'call-1',
      callerId: 'u2',
      callerName: 'Мария',
      callType: 'audio',
      receivedAt: Date.now(),
    });

    handleCallWsEvent({ type: 'call.cancelled', callId: 'call-1', cancelledBy: 'u2' });
    expect(useCallStore.getState().incoming).toBeNull();

    useCallStore.getState().setActive({
      callId: 'call-2',
      peerId: 'u3',
      peerName: 'Ольга',
      callType: 'audio',
      direction: 'incoming',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });
    handleCallWsEvent({ type: 'call.cancelled', callId: 'call-2', cancelledBy: 'u3' });
    expect(useCallStore.getState().active!.status).toBe('cancelled');
  });

  it('call.missed → статус missed (нет ответа 90 с, ответ 39)', () => {
    useCallStore.getState().setActive({
      callId: 'call-1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    handleCallWsEvent({ type: 'call.missed', callId: 'call-1' });

    expect(useCallStore.getState().active!.status).toBe('missed');
  });

  it('call.signal → handleCallSignal(callId, from, data)', () => {
    handleCallWsEvent({
      type: 'call.signal',
      callId: 'call-1',
      from: 'u2',
      data: { sdp: { type: 'offer', sdp: 'v=...' } },
    });

    expect(handleCallSignalMock).toHaveBeenCalledWith('call-1', 'u2', {
      sdp: { type: 'offer', sdp: 'v=...' },
    });
  });

  it('чужие callId игнорируются', () => {
    useCallStore.getState().setActive({
      callId: 'call-1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    handleCallWsEvent({ type: 'call.ended', callId: 'call-OTHER', endedBy: 'u3' });
    expect(useCallStore.getState().active!.status).toBe('ringing');
  });
});