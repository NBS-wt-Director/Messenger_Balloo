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
// Тик. 1797603508: групповые события синхронизируются через groupCallService.
const refreshGroupCallMock = vi.fn();
vi.mock('@/services/groupCallService', () => ({
  refreshGroupCall: (...args: unknown[]) => refreshGroupCallMock(...args),
}));

import { handleCallWsEvent } from '@/services/callSignaling';
import { useCallStore } from '@/store/callStore';
import { useGroupCallStore } from '@/store/groupCallStore';

beforeEach(() => {
  vi.clearAllMocks();
  useCallStore.getState().reset();
  useGroupCallStore.getState().reset();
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

// Тик. 1797603508 — WS-события групповых звонков (call.group.*).
describe('callSignaling — события групповых звонков', () => {
  it('call.group.incoming → store.invite (оверлей приглашения)', () => {
    handleCallWsEvent({
      type: 'call.group.incoming',
      callId: 'g-1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Мария',
      callType: 'video',
      participantLimit: 30,
    });

    const invite = useGroupCallStore.getState().invite;
    expect(invite).not.toBeNull();
    expect(invite!.callId).toBe('g-1');
    expect(invite!.initiatorName).toBe('Мария');
    expect(invite!.callType).toBe('video');
    expect(invite!.participantLimit).toBe(30);
  });

  it('call.group.incoming игнорируется при активном групповом звонке', () => {
    useGroupCallStore.getState().setActive({
      callId: 'g-0',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u1',
      startedAt: Date.now(),
      participants: [],
    });

    handleCallWsEvent({
      type: 'call.group.incoming',
      callId: 'g-1',
      chatId: 'chat-1',
      initiatorId: 'u2',
      initiatorName: 'Мария',
      callType: 'audio',
      participantLimit: 30,
    });

    expect(useGroupCallStore.getState().invite).toBeNull();
  });

  it('call.group.joined/left/muted → синхронизация активного звонка', () => {
    useGroupCallStore.getState().setActive({
      callId: 'g-1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u1',
      startedAt: Date.now(),
      participants: [],
    });

    handleCallWsEvent({ type: 'call.group.joined', callId: 'g-1', userId: 'u2' });
    handleCallWsEvent({ type: 'call.group.left', callId: 'g-1', userId: 'u2' });
    handleCallWsEvent({ type: 'call.group.muted', callId: 'g-1', userId: 'u2', muted: true });

    expect(refreshGroupCallMock).toHaveBeenCalledTimes(3);
    expect(refreshGroupCallMock).toHaveBeenCalledWith('g-1');
  });

  it('call.group.ended → status ended, invite закрывается', () => {
    useGroupCallStore.getState().setActive({
      callId: 'g-1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u1',
      startedAt: Date.now(),
      participants: [],
    });
    useGroupCallStore.getState().setInvite({
      callId: 'g-2',
      chatId: 'chat-2',
      initiatorId: 'u2',
      initiatorName: 'Оля',
      callType: 'audio',
      participantLimit: 30,
    });

    handleCallWsEvent({ type: 'call.group.ended', callId: 'g-1', endedBy: 'u1' });

    expect(useGroupCallStore.getState().active!.status).toBe('ended');
    expect(useGroupCallStore.getState().invite).toBeNull();
  });
});