// Тик. 1798281147 — callEngine: сигналы звонящего, пришедшие до «Ответить»,
// не должны теряться (симптом «дозвон идёт, соединения нет»).
//
// WebRTC в jsdom нет — RTCPeerConnection и getUserMedia подменены фейками;
// проверяем логику буферизации/применения offer и ICE-кандидатов.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** SDP-объект с non-enumerable toJSON (как у RTCSessionDescription). */
const asDescription = (d: RTCSessionDescriptionInit): RTCSessionDescriptionInit => {
  const obj = { ...d };
  Object.defineProperty(obj, 'toJSON', {
    value: () => ({ type: d.type, sdp: d.sdp }),
    enumerable: false,
  });
  return obj;
};

// ── Фейковый RTCPeerConnection ──
class FakePeerConnection {
  static instances: FakePeerConnection[] = [];

  localDescription: RTCSessionDescriptionInit | null = null;
  remoteDescription: RTCSessionDescriptionInit | null = null;
  connectionState = 'new';
  onicecandidate: ((event: any) => void) | null = null;
  ontrack: ((event: any) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;

  addTrack = vi.fn(() => ({ track: {} }));
  createOffer = vi.fn(async () => ({ type: 'offer', sdp: 'v=0 offer' }));
  createAnswer = vi.fn(async () => ({ type: 'answer', sdp: 'v=0 answer' }));
  setLocalDescription = vi.fn(async (d: RTCSessionDescriptionInit) => {
    this.localDescription = asDescription(d);
  });
  setRemoteDescription = vi.fn(async (d: RTCSessionDescriptionInit) => {
    this.remoteDescription = asDescription(d);
  });
  addIceCandidate = vi.fn(async (_c: RTCIceCandidateInit) => {});
  getSenders = vi.fn(() => []);
  restartIce = vi.fn();
  close = vi.fn();

  constructor(_config?: unknown) {
    FakePeerConnection.instances.push(this);
  }
}

const fakeTrack = () => ({ kind: 'audio', enabled: true, stop: vi.fn() });
const fakeStream = () => ({
  getTracks: () => [fakeTrack()],
  getAudioTracks: () => [fakeTrack()],
  getVideoTracks: () => [],
});

/** Управляемый getUserMedia — чтобы поймать гонку «сигнал во время accept». */
let mediaGate: Promise<unknown> | null = null;
const getUserMedia = vi.fn(() => mediaGate ?? Promise.resolve(fakeStream()));

vi.mock('@/services/permissions', () => ({
  ensurePermissionsOrForm: vi.fn(async () => true),
}));

const sent: any[] = [];
const fakeSocket = {
  readyState: 1, // WebSocket.OPEN
  send: (payload: string) => {
    sent.push(JSON.parse(payload));
  },
} as unknown as WebSocket;

import {
  attachCallSocket,
  handleCallSignal,
  acceptIncomingCall,
  startOutgoingCall,
  resetEngine,
} from '@/services/callEngine';
import { useCallStore } from '@/store/callStore';

const OFFER = { type: 'offer', sdp: 'v=0 offer-from-caller' } as RTCSessionDescriptionInit;
const CANDIDATE = { candidate: 'candidate:1 1 udp 211 1.2.3.4', sdpMid: '0' } as RTCIceCandidateInit;

function setIncoming(callId = 'call-1') {
  useCallStore.getState().setIncoming({
    callId,
    callerId: 'u2',
    callerName: 'Мария',
    callType: 'audio',
    receivedAt: Date.now(),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  FakePeerConnection.instances = [];
  sent.length = 0;
  mediaGate = null;
  useCallStore.getState().reset();
  (globalThis as any).RTCPeerConnection = FakePeerConnection;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  attachCallSocket(fakeSocket);
});

afterEach(() => {
  resetEngine();
  attachCallSocket(null);
});

describe('callEngine — входящий звонок: сигналы до «Ответить»', () => {
  it('offer, пришедший до принятия, применяется → уходит answer', async () => {
    setIncoming();

    // Звонящий прислал offer и ICE, пока вызываемый ещё не нажал «Ответить».
    await handleCallSignal('call-1', 'u2', { sdp: OFFER });
    await handleCallSignal('call-1', 'u2', { candidate: CANDIDATE });
    expect(sent).toHaveLength(0); // до принятия ничего не отправлено

    await acceptIncomingCall();

    const pc = FakePeerConnection.instances[0];
    expect(pc).toBeDefined();
    // offer применён как remote description, ICE-кандидат добавлен
    expect(pc.remoteDescription).toEqual(OFFER);
    expect(pc.addIceCandidate).toHaveBeenCalledWith(CANDIDATE);
    // call.answer + call.signal с answer звонящему
    expect(sent.map((m) => m.type)).toEqual(['call.answer', 'call.signal']);
    expect(sent[1].data.sdp.type).toBe('answer');
    expect(useCallStore.getState().active?.status).toBe('connecting');
  });

  it('сигналы чужого callId игнорируются (даже до принятия)', async () => {
    setIncoming('call-1');

    await handleCallSignal('call-OTHER', 'u2', { sdp: OFFER });
    await acceptIncomingCall();

    const pc = FakePeerConnection.instances[0];
    expect(pc.remoteDescription).toBeNull();
    expect(pc.createAnswer).not.toHaveBeenCalled();
    expect(sent.map((m) => m.type)).toEqual(['call.answer']);
  });

  it('offer во время accept не создаёт «пустой» PC без локальных дорожек', async () => {
    setIncoming();
    let resolveMedia: (v: unknown) => void = () => {};
    mediaGate = new Promise((resolve) => {
      resolveMedia = resolve;
    });

    const accepting = acceptIncomingCall();
    // Пока getUserMedia не завершился (pc ещё null) приходит offer.
    await handleCallSignal('call-1', 'u2', { sdp: OFFER });
    resolveMedia(fakeStream());
    await accepting;

    // Ровно один PC (не «пустой» из handleCallSignal), offer применён.
    expect(FakePeerConnection.instances).toHaveLength(1);
    const pc = FakePeerConnection.instances[0];
    expect(pc.remoteDescription).toEqual(OFFER);
    expect(pc.addTrack).toHaveBeenCalled();
    expect(sent.map((m) => m.type)).toEqual(['call.answer', 'call.signal']);
  });

  it('принятие без раннего offer: answer не отправляется, звонок ждёт offer', async () => {
    setIncoming();
    await acceptIncomingCall();

    const pc = FakePeerConnection.instances[0];
    expect(pc.remoteDescription).toBeNull();
    expect(sent.map((m) => m.type)).toEqual(['call.answer']);

    // Offer пришёл уже после принятия — обрабатывается штатно.
    await handleCallSignal('call-1', 'u2', { sdp: OFFER });
    expect(pc.remoteDescription).toEqual(OFFER);
    expect(sent.map((m) => m.type)).toEqual(['call.answer', 'call.signal']);
  });
});

describe('callEngine — исходящий звонок', () => {
  it('offer отправляется, ответ вызываемого применяется', async () => {
    await startOutgoingCall({
      callId: 'call-9',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
    });

    const pc = FakePeerConnection.instances[0];
    expect(sent.map((m) => m.type)).toEqual(['call.signal']);
    expect(sent[0].data.sdp.type).toBe('offer');

    const answer = { type: 'answer', sdp: 'v=0 answer-from-callee' } as RTCSessionDescriptionInit;
    await handleCallSignal('call-9', 'u2', { sdp: answer });
    expect(pc.remoteDescription).toEqual(answer);
    expect(useCallStore.getState().active?.status).toBe('ringing');
  });
});
