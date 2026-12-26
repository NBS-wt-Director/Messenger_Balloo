// Тик. 1798282000 — медиастек групповых звонков (SFU mediasoup).
//
// Проверяется через реальное приложение (supertest), тестовую БД и реальный
// mediasoup-worker: возможности роутера, WebRTC-транспорты, публикация
// (produce) и подписка (consume) на поток, права участника звонка,
// WS-уведомления о новых/закрытых потоках, очистка при выходе/завершении.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, type TestUser } from './helpers';
import {
  closeAllGroupCallMedia,
  hasGroupCallMedia,
  listGroupCallProducers,
} from '../services/groupCallMediaService';
import { roomManager } from '../ws/room-manager';

const prisma = new PrismaClient();

/** Валидные RTP-параметры аудиопотока opus (как их отдаёт mediasoup-client). */
const audioRtpParameters = (ssrc = 12345678) => ({
  mid: '0',
  codecs: [
    {
      mimeType: 'audio/opus',
      payloadType: 111,
      clockRate: 48000,
      channels: 2,
      parameters: {},
      rtcpFeedback: [],
    },
  ],
  headerExtensions: [],
  encodings: [{ ssrc }],
  rtcp: { cname: 'test-cname' },
});

const DTLS_PARAMETERS = {
  role: 'auto',
  fingerprints: [{ algorithm: 'sha-256', value: 'AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99' }],
};

async function createGroup(ownerToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ type: 'group', name });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function addMember(ownerToken: string, chatId: string, memberId: string): Promise<void> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Групповые звонки — медиастек mediasoup (тик. 1798282000)', () => {
  const cleanupUsers: string[] = [];
  const cleanupChats: string[] = [];

  const newUser = async (): Promise<TestUser> => {
    const u = await registerTestUser();
    cleanupUsers.push(u.id);
    return u;
  };

  /**
   * Группа из 3 участников (owner, member, outsider), звонок начат owner,
   * member в звонке, outsider — в группе, но в звонок не входил.
   */
  const setupCall = async () => {
    const owner = await newUser();
    const member = await newUser();
    const outsider = await newUser();
    const chatId = await createGroup(owner.accessToken, `GCM-${Date.now()}`);
    cleanupChats.push(chatId);
    await addMember(owner.accessToken, chatId, member.id);
    await addMember(owner.accessToken, chatId, outsider.id);
    // Видимость «все» (37.3) — member может войти в звонок.
    await prisma.chatSettings.upsert({
      where: { chatId },
      create: { chatId, whoCanStartCall: 'admins', callVisibility: 'all' },
      update: { whoCanStartCall: 'admins', callVisibility: 'all' },
    });

    const start = await request(app)
      .post('/api/calls/group')
      .set(auth(owner.accessToken))
      .send({ chatId, type: 'audio' });
    expect(start.status).toBe(201);
    const callId = start.body.call.id as string;

    const join = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set(auth(member.accessToken));
    expect(join.status).toBe(200);

    return { owner, member, outsider, chatId, callId };
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await closeAllGroupCallMedia();
    if (cleanupChats.length) {
      await prisma.call.deleteMany({ where: { chatId: { in: cleanupChats } } });
      await prisma.chat.deleteMany({ where: { id: { in: cleanupChats } } });
    }
    if (cleanupUsers.length) {
      await prisma.user.deleteMany({ where: { id: { in: cleanupUsers } } });
    }
    await prisma.$disconnect();
  });

  it('GET /media: rtpCapabilities роутера, посторонний — 403', async () => {
    const { owner, outsider, callId } = await setupCall();

    const res = await request(app)
      .get(`/api/calls/group/${callId}/media`)
      .set(auth(owner.accessToken));
    expect(res.status).toBe(200);
    const mimeTypes = res.body.rtpCapabilities.codecs.map((c: any) => c.mimeType);
    expect(mimeTypes).toContain('audio/opus');
    expect(mimeTypes).toContain('video/VP8');
    expect(res.body.producers).toEqual([]);

    // outsider — участник группы, но НЕ участник звонка.
    const forbidden = await request(app)
      .get(`/api/calls/group/${callId}/media`)
      .set(auth(outsider.accessToken));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('CALL_FORBIDDEN');
  });

  it('POST /transports: send/recv транспорт с ICE и DTLS; неверное направление — 400', async () => {
    const { owner, callId } = await setupCall();

    const send = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'send' });
    expect(send.status).toBe(201);
    expect(send.body.transport.id).toBeTruthy();
    expect(send.body.transport.iceParameters.usernameFragment).toBeTruthy();
    expect(Array.isArray(send.body.transport.iceCandidates)).toBe(true);
    expect(send.body.transport.iceCandidates.length).toBeGreaterThan(0);
    expect(send.body.transport.dtlsParameters.fingerprints.length).toBeGreaterThan(0);

    const recv = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'recv' });
    expect(recv.status).toBe(201);
    expect(recv.body.transport.id).not.toBe(send.body.transport.id);

    const bad = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'both' });
    expect(bad.status).toBe(400);
  });

  it('produce → WS producer.new → consume/resume у другого участника', async () => {
    const { owner, member, outsider, callId } = await setupCall();

    const sentToUsers: Array<{ userId: string; message: any }> = [];
    jest.spyOn(roomManager, 'sendToUser').mockImplementation((userId: string, message: string) => {
      sentToUsers.push({ userId, message: JSON.parse(message) });
    });

    // member создаёт send-транспорт и публикует аудио
    const memberSend = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(member.accessToken))
      .send({ direction: 'send' });
    expect(memberSend.status).toBe(201);
    const sendTransportId = memberSend.body.transport.id;

    const produce = await request(app)
      .post(`/api/calls/group/${callId}/transports/${sendTransportId}/produce`)
      .set(auth(member.accessToken))
      .send({ kind: 'audio', rtpParameters: audioRtpParameters(), appData: { source: 'camera' } });
    expect(produce.status).toBe(201);
    const producerId = produce.body.id;
    expect(producerId).toBeTruthy();

    // Остальные участники получили WS-кадр call.group.producer.new
    const newEvents = sentToUsers.filter((e) => e.message.type === 'call.group.producer.new');
    expect(newEvents.some((e) => e.userId === owner.id)).toBe(true);
    expect(newEvents.find((e) => e.userId === owner.id)!.message.producerId).toBe(producerId);
    expect(newEvents.find((e) => e.userId === owner.id)!.message.kind).toBe('audio');
    expect(newEvents.find((e) => e.userId === owner.id)!.message.displayName).toBeTruthy();

    // owner видит producer в снимке медиа
    const media = await request(app)
      .get(`/api/calls/group/${callId}/media`)
      .set(auth(owner.accessToken));
    expect(media.status).toBe(200);
    expect(media.body.producers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ producerId, userId: member.id, kind: 'audio', source: 'camera' }),
      ])
    );

    // owner создаёт recv-транспорт и подписывается на поток member
    const ownerRecv = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'recv' });
    const recvTransportId = ownerRecv.body.transport.id;

    const consume = await request(app)
      .post(`/api/calls/group/${callId}/transports/${recvTransportId}/consume`)
      .set(auth(owner.accessToken))
      .send({ producerId, rtpCapabilities: media.body.rtpCapabilities });
    expect(consume.status).toBe(201);
    expect(consume.body.consumer.id).toBeTruthy();
    expect(consume.body.consumer.producerId).toBe(producerId);
    expect(consume.body.consumer.kind).toBe('audio');
    expect(consume.body.consumer.rtpParameters.codecs.length).toBeGreaterThan(0);

    const resume = await request(app)
      .post(`/api/calls/group/${callId}/consumers/${consume.body.consumer.id}/resume`)
      .set(auth(owner.accessToken));
    expect(resume.status).toBe(200);

    // Чужой транспорт: outsider не участник — 403; member не может
    // использовать recv-транспорт owner (403 TRANSPORT_FORBIDDEN).
    const foreign = await request(app)
      .post(`/api/calls/group/${callId}/transports/${recvTransportId}/consume`)
      .set(auth(member.accessToken))
      .send({ producerId, rtpCapabilities: media.body.rtpCapabilities });
    expect(foreign.status).toBe(403);
    expect(foreign.body.code).toBe('TRANSPORT_FORBIDDEN');

    // Публикация в recv-транспорт — 400 TRANSPORT_DIRECTION
    const wrongDirection = await request(app)
      .post(`/api/calls/group/${callId}/transports/${recvTransportId}/produce`)
      .set(auth(owner.accessToken))
      .send({ kind: 'audio', rtpParameters: audioRtpParameters(22222222) });
    expect(wrongDirection.status).toBe(400);
    expect(wrongDirection.body.code).toBe('TRANSPORT_DIRECTION');

    // Невалидные RTP-параметры — 400 PRODUCE_FAILED (а не 500)
    const invalid = await request(app)
      .post(`/api/calls/group/${callId}/transports/${sendTransportId}/produce`)
      .set(auth(member.accessToken))
      .send({ kind: 'audio', rtpParameters: { codecs: [], encodings: [] } });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('PRODUCE_FAILED');
  });

  it('close producer → WS producer.closed, consume закрытого — 404', async () => {
    const { owner, member, callId } = await setupCall();

    const sentToUsers: Array<{ userId: string; message: any }> = [];
    jest.spyOn(roomManager, 'sendToUser').mockImplementation((userId: string, message: string) => {
      sentToUsers.push({ userId, message: JSON.parse(message) });
    });

    const send = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(member.accessToken))
      .send({ direction: 'send' });
    const produce = await request(app)
      .post(`/api/calls/group/${callId}/transports/${send.body.transport.id}/produce`)
      .set(auth(member.accessToken))
      .send({ kind: 'audio', rtpParameters: audioRtpParameters() });
    const producerId = produce.body.id;

    // Чужой producer закрыть нельзя
    const forbidden = await request(app)
      .post(`/api/calls/group/${callId}/producers/${producerId}/close`)
      .set(auth(owner.accessToken));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('PRODUCER_FORBIDDEN');

    const close = await request(app)
      .post(`/api/calls/group/${callId}/producers/${producerId}/close`)
      .set(auth(member.accessToken));
    expect(close.status).toBe(200);

    const closedEvents = sentToUsers.filter((e) => e.message.type === 'call.group.producer.closed');
    expect(closedEvents.some((e) => e.userId === owner.id && e.message.producerId === producerId)).toBe(true);
    expect(listGroupCallProducers(callId)).toEqual([]);

    // Подписка на закрытый поток — 404
    const ownerRecv = await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'recv' });
    const media = await request(app)
      .get(`/api/calls/group/${callId}/media`)
      .set(auth(owner.accessToken));
    const consume = await request(app)
      .post(`/api/calls/group/${callId}/transports/${ownerRecv.body.transport.id}/consume`)
      .set(auth(owner.accessToken))
      .send({ producerId, rtpCapabilities: media.body.rtpCapabilities });
    expect(consume.status).toBe(404);
    expect(consume.body.code).toBe('PRODUCER_NOT_FOUND');
  });

  it('leave/end освобождают медиастек; после выхода — 403', async () => {
    const { owner, member, callId } = await setupCall();

    await request(app)
      .post(`/api/calls/group/${callId}/transports`)
      .set(auth(owner.accessToken))
      .send({ direction: 'send' });
    expect(hasGroupCallMedia(callId)).toBe(true);

    const leave = await request(app)
      .post(`/api/calls/group/${callId}/leave`)
      .set(auth(member.accessToken));
    expect(leave.status).toBe(200);

    // Вышедший участник медиа-доступ потерял
    const afterLeave = await request(app)
      .get(`/api/calls/group/${callId}/media`)
      .set(auth(member.accessToken));
    expect(afterLeave.status).toBe(403);

    const end = await request(app)
      .post(`/api/calls/group/${callId}/end`)
      .set(auth(owner.accessToken));
    expect(end.status).toBe(200);
    expect(hasGroupCallMedia(callId)).toBe(false);
  });
});
