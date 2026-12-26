// Тик. 1798282000 — медиастек группового звонка на web-клиенте.
//
// WebRTC/mediasoup в jsdom нет: `mediasoup-client` подменён фейковым Device
// (транспорты с записью вызовов), `getUserMedia`/`MediaStream` — фейками.
// Проверяем логику движка: загрузка Device, send/recv транспорты, публикация
// своих потоков, подписка на producers, mute/камера/демонстрация экрана,
// очистка при выходе и понятная ошибка при отказе в доступе.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useGroupCallStore } from '@/store/groupCallStore';
import { useAuthStore } from '@/store/authStore';

// ── Фейковый mediasoup-client ──
const fakes = vi.hoisted(() => {
  const fakeTrack = (kind: 'audio' | 'video') => ({
    kind,
    enabled: true,
    stopped: false,
    stop: vi.fn(function (this: any) {
      this.stopped = true;
    }),
  });

  class FakeTransport {
    static send: FakeTransport[] = [];
    static recv: FakeTransport[] = [];

    id: string;
    handlers: Record<string, (...args: any[]) => any> = {};
    produced: any[] = [];
    consumed: any[] = [];
    closed = false;

    constructor(id: string, kind: 'send' | 'recv') {
      this.id = id;
      if (kind === 'send') FakeTransport.send.push(this);
      else FakeTransport.recv.push(this);
    }

    on(event: string, cb: (...args: any[]) => any): void {
      this.handlers[event] = cb;
    }

    async produce(options: any): Promise<{ id: string }> {
      this.produced.push(options);
      return { id: `producer-${this.produced.length}-${this.id}` };
    }

    async consume(params: any): Promise<{ id: string; track: any }> {
      this.consumed.push(params);
      return { id: `consumer-${this.consumed.length}`, track: fakeTrack(params.kind) };
    }

    close(): void {
      this.closed = true;
    }
  }

  class FakeDevice {
    rtpCapabilities = { codecs: [{ mimeType: 'audio/opus' }] };
    loaded: any = null;
    sends: FakeTransport[] = [];
    recvs: FakeTransport[] = [];

    async load(routerOrParams: any): Promise<void> {
      this.loaded = routerOrParams;
    }

    createSendTransport(options: any): FakeTransport {
      const t = new FakeTransport(options.id, 'send');
      this.sends.push(t);
      return t as any;
    }

    createRecvTransport(options: any): FakeTransport {
      const t = new FakeTransport(options.id, 'recv');
      this.recvs.push(t);
      return t as any;
    }
  }

  return { FakeDevice, FakeTransport, fakeTrack };
});

vi.mock('mediasoup-client', () => ({ Device: fakes.FakeDevice }));

// ── Фейковый API ──
const apiMock = vi.hoisted(() => ({
  getGroupCallMedia: vi.fn(),
  createGroupCallTransport: vi.fn(),
  connectGroupCallTransport: vi.fn(),
  produceGroupCall: vi.fn(),
  consumeGroupCall: vi.fn(),
  resumeGroupCallConsumer: vi.fn(),
  closeGroupCallProducer: vi.fn(),
}));

vi.mock('@/services/api', () => ({ api: apiMock }));

// ── Фейковые MediaStream/getUserMedia ──
class FakeMediaStream {
  tracks: any[];
  constructor(tracks: any[] = []) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  addTrack(track: any) {
    this.tracks.push(track);
  }
}

let gUMResult: any = null;
let gUMError: any = null;
let gUMCalls: any[] = [];

beforeEach(async () => {
  // Движок живёт в модуле: сбрасываем медиа предыдущего теста.
  await leaveGroupCallMedia();
  vi.clearAllMocks();
  gUMCalls = [];
  gUMResult = null;
  gUMError = null;
  fakes.FakeTransport.send = [];
  fakes.FakeTransport.recv = [];

  (globalThis as any).MediaStream = FakeMediaStream;
  (globalThis as any).navigator.mediaDevices = {
    getUserMedia: vi.fn(async (constraints: any) => {
      gUMCalls.push(constraints);
      if (gUMError) throw gUMError;
      const tracks: any[] = [];
      if (constraints.audio) tracks.push(fakes.fakeTrack('audio'));
      if (constraints.video) tracks.push(fakes.fakeTrack('video'));
      return gUMResult ?? new FakeMediaStream(tracks);
    }),
    getDisplayMedia: vi.fn(async () => new FakeMediaStream([fakes.fakeTrack('video')])),
  };

  apiMock.getGroupCallMedia.mockResolvedValue({
    rtpCapabilities: { codecs: [{ mimeType: 'audio/opus' }] },
    producers: [],
  });
  apiMock.createGroupCallTransport.mockImplementation(async (_callId: string, direction: string) => ({
    transport: {
      id: `transport-${direction}`,
      iceParameters: { usernameFragment: 'u' },
      iceCandidates: [{ candidate: 'c' }],
      dtlsParameters: { fingerprints: [] },
    },
  }));
  apiMock.connectGroupCallTransport.mockResolvedValue({ success: true });
  apiMock.produceGroupCall.mockResolvedValue({ id: 'producer-rest' });
  apiMock.consumeGroupCall.mockResolvedValue({
    consumer: {
      id: 'consumer-rest',
      producerId: 'p-other',
      kind: 'audio',
      rtpParameters: { codecs: [] },
    },
  });
  apiMock.resumeGroupCallConsumer.mockResolvedValue({ success: true });
  apiMock.closeGroupCallProducer.mockResolvedValue({ success: true });

  // Сброс состояния движка и сторов между тестами.
  useGroupCallStore.getState().reset();
  useAuthStore.setState({ user: { id: 'u1', displayName: 'Я' } as any, isAuthenticated: true });
});

import {
  joinGroupCallMedia,
  leaveGroupCallMedia,
  setAudioEnabled,
  setVideoEnabled,
  toggleScreenShare,
  stopScreenShare,
  handleProducerNew,
  handleProducerClosed,
  isGroupCallMediaActive,
  getMyProducers,
} from '@/services/groupCallEngine';

const store = () => useGroupCallStore.getState();

describe('groupCallEngine — медиастек группового звонка (тик. 1798282000)', () => {
  it('join: Device.load(rtpCapabilities), send+recv транспорты, публикация аудио и видео', async () => {
    const res = await joinGroupCallMedia('call-1', 'video');

    expect(res.ok).toBe(true);
    expect(isGroupCallMediaActive()).toBe(true);
    expect(apiMock.getGroupCallMedia).toHaveBeenCalledWith('call-1');
    expect(apiMock.createGroupCallTransport.mock.calls.map((c: any[]) => c[1])).toEqual([
      'send',
      'recv',
    ]);

    const send = fakes.FakeTransport.send[0];
    const recv = fakes.FakeTransport.recv[0];
    expect(send.id).toBe('transport-send');
    expect(recv.id).toBe('transport-recv');
    // Аудио + видео опубликованы через send-транспорт.
    expect(send.produced.map((p: any) => p.appData.source)).toEqual(['camera', 'camera']);
    expect(send.produced).toHaveLength(2);
    expect(store().mediaReady).toBe(true);
    expect(store().localStream).not.toBeNull();
    expect(getMyProducers().audio).toBeTruthy();
    expect(getMyProducers().video).toBeTruthy();
  });

  it('join: подписывается на чужие producers и resume; свой поток не потребляем', async () => {
    apiMock.getGroupCallMedia.mockResolvedValue({
      rtpCapabilities: { codecs: [] },
      producers: [
        { producerId: 'p-other', userId: 'u2', kind: 'audio', displayName: 'Мария', source: 'camera' },
        { producerId: 'p-mine', userId: 'u1', kind: 'audio', displayName: 'Я' },
      ],
    });

    await joinGroupCallMedia('call-1', 'audio');

    expect(apiMock.consumeGroupCall).toHaveBeenCalledTimes(1);
    expect(apiMock.consumeGroupCall.mock.calls[0][1]).toBe('transport-recv');
    expect(apiMock.consumeGroupCall.mock.calls[0][2].producerId).toBe('p-other');
    expect(apiMock.resumeGroupCallConsumer).toHaveBeenCalledWith('call-1', 'consumer-rest');
    expect(Object.keys(store().remoteStreams)).toEqual(['p-other']);
    expect(store().remoteProducers['p-other'].displayName).toBe('Мария');
  });

  it('отказ в доступе к микрофону: понятная ошибка, медиа сброшено', async () => {
    gUMError = Object.assign(new Error('denied'), { name: 'NotAllowedError' });

    const res = await joinGroupCallMedia('call-1', 'audio');

    expect(res.ok).toBe(false);
    expect(res.error).toContain('Нет доступа к микрофону/камере');
    expect(store().mediaError).toContain('Нет доступа');
    expect(isGroupCallMediaActive()).toBe(false);
    expect(fakes.FakeTransport.send[0].closed).toBe(true);
    expect(fakes.FakeTransport.recv[0].closed).toBe(true);
  });

  it('setAudioEnabled(false) выключает дорожку; setVideoEnabled поднимает камеру в аудио-звонке', async () => {
    await joinGroupCallMedia('call-1', 'audio');

    setAudioEnabled(false);
    const audioTrack = (store().localStream as any).getAudioTracks()[0];
    expect(audioTrack.enabled).toBe(false);

    const res = await setVideoEnabled(true);
    expect(res.ok).toBe(true);
    expect(gUMCalls.some((c: any) => c.video && !c.audio)).toBe(true);
    expect(getMyProducers().video).toBeTruthy();

    const again = await setVideoEnabled(false);
    expect(again.ok).toBe(true);
    expect((store().localStream as any).getVideoTracks()[0].enabled).toBe(false);
  });

  it('демонстрация экрана: producer камеры закрывается, экран публикуется, возврат камеры', async () => {
    await joinGroupCallMedia('call-1', 'video');
    const cameraProducer = getMyProducers().video;

    const res = await toggleScreenShare();
    expect(res.ok).toBe(true);
    expect(getMyProducers().screen).toBe(true);
    expect(apiMock.closeGroupCallProducer).toHaveBeenCalledWith('call-1', cameraProducer);
    const send = fakes.FakeTransport.send[0];
    expect(send.produced.at(-1).appData.source).toBe('screen');

    await stopScreenShare();
    expect(getMyProducers().screen).toBe(false);
    // Камера возвращена в эфир (новый producer).
    expect(getMyProducers().video).toBeTruthy();
    expect(getMyProducers().video).not.toBe(cameraProducer);
  });

  it('WS producer.new → consume; producer.closed → поток убран из стора', async () => {
    await joinGroupCallMedia('call-1', 'audio');

    await handleProducerNew('call-1', {
      producerId: 'p-new',
      userId: 'u2',
      kind: 'video',
      displayName: 'Мария',
      source: 'camera',
    });
    expect(apiMock.consumeGroupCall.mock.calls.at(-1)?.[2].producerId).toBe('p-new');
    expect(store().remoteProducers['p-new']).toMatchObject({ userId: 'u2', kind: 'video' });

    await handleProducerClosed('call-1', 'p-new');
    expect(store().remoteProducers['p-new']).toBeUndefined();
    expect(store().remoteStreams['p-new']).toBeUndefined();

    // События чужого звонка игнорируются.
    await handleProducerNew('call-other', { producerId: 'p-x', userId: 'u3', kind: 'audio' });
    expect(Object.keys(store().remoteStreams)).not.toContain('p-x');
  });

  it('leave: закрывает producers, треки и транспорты', async () => {
    await joinGroupCallMedia('call-1', 'video');
    const localStream = store().localStream as any;
    const send = fakes.FakeTransport.send[0];
    const recv = fakes.FakeTransport.recv[0];
    const audioProducer = getMyProducers().audio;

    await leaveGroupCallMedia();

    expect(apiMock.closeGroupCallProducer).toHaveBeenCalledWith('call-1', audioProducer);
    expect(send.closed).toBe(true);
    expect(recv.closed).toBe(true);
    expect(localStream.getTracks().every((t: any) => t.stopped)).toBe(true);
    expect(isGroupCallMediaActive()).toBe(false);
    expect(store().mediaReady).toBe(false);
    expect(Object.keys(store().remoteStreams)).toEqual([]);
  });

  it('DTLS: колбэк transport.on("connect") зовёт REST connect с dtlsParameters', async () => {
    await joinGroupCallMedia('call-1', 'audio');
    const send = fakes.FakeTransport.send[0];
    const dtlsParameters = { role: 'auto', fingerprints: [{ algorithm: 'sha-256', value: 'AA' }] };

    let called = false;
    await send.handlers.connect(
      { dtlsParameters },
      () => {
        called = true;
      },
      () => undefined
    );

    expect(called).toBe(true);
    expect(apiMock.connectGroupCallTransport).toHaveBeenCalledWith(
      'call-1',
      'transport-send',
      dtlsParameters
    );
  });
});