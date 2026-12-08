// Тик. 1796458062 C: mute чата и настройки уведомлений.
// Правила (решение Q8): mute убирает уведомления, но НЕ право писать;
// настройки уведомлений переживают перезагрузку (C1 — partial-merge prefs).
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

async function createGroup(accessToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function addMember(accessToken: string, chatId: string, memberId: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

async function sendMessage(accessToken: string, chatId: string, content: string) {
  return request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'text', content });
}

/** Уведомления пишутся fire-and-forget после отправки — даём цикл доставки завершиться. */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Mute чата (тик. 1796458062 C4, Q8)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('PATCH /api/chats/:id/mute пишет UserChat.muted и возвращает состояние', async () => {
    const alice = await registerTestUser();
    const chat = await createGroup(alice.accessToken, 'Mute mute чат');

    const on = await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ muted: true });

    expect(on.status).toBe(200);
    expect(on.body).toEqual({ chatId: chat, muted: true });

    const row = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: alice.id, chatId: chat } },
    });
    expect(row?.muted).toBe(true);

    const off = await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ muted: false });
    expect(off.body.muted).toBe(false);
  });

  it('требует авторизации, участника и boolean-поля', async () => {
    const alice = await registerTestUser();
    const stranger = await registerTestUser();
    const chat = await createGroup(alice.accessToken, 'Mute чужой чат');

    const noAuth = await request(app).patch(`/api/chats/${chat}/mute`).send({ muted: true });
    expect(noAuth.status).toBe(401);

    const notMember = await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${stranger.accessToken}`)
      .send({ muted: true });
    expect(notMember.status).toBe(403);

    const badBody = await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ muted: 'yes' });
    expect(badBody.status).toBe(400);
  });

  it('замьюченный чат остаётся доступным для отправки (решение Q8)', async () => {
    const alice = await registerTestUser();
    const chat = await createGroup(alice.accessToken, 'Mute но пишем');

    await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ muted: true });

    const res = await sendMessage(alice.accessToken, chat, 'Пишу из замьюченного чата');
    expect(res.status).toBe(201);
    expect(res.body.content).toBe('Пишу из замьюченного чата');
  });

  it('mute гасит Notification получателя, остальным участникам — приходит', async () => {
    const alice = await registerTestUser();
    const mutedBob = await registerTestUser();
    const carol = await registerTestUser();
    const chat = await createGroup(alice.accessToken, 'Mute группа уведомлений');
    await addMember(alice.accessToken, chat, mutedBob.id);
    await addMember(alice.accessToken, chat, carol.id);

    await request(app)
      .patch(`/api/chats/${chat}/mute`)
      .set('Authorization', `Bearer ${mutedBob.accessToken}`)
      .send({ muted: true });

    const marker = `Проверка mute ${Date.now()}`;
    const sent = await sendMessage(alice.accessToken, chat, marker);
    expect(sent.status).toBe(201);
    await wait(600);

    const forMuted = await prisma.notification.findMany({
      where: { userId: mutedBob.id, preview: marker },
    });
    expect(forMuted).toHaveLength(0);

    const forCarol = await prisma.notification.findMany({
      where: { userId: carol.id, preview: marker },
    });
    expect(forCarol).toHaveLength(1);
  });
});

describe('Настройки уведомлений (тик. 1796458062 C1)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /prefs требует авторизации и отдаёт значения по умолчанию', async () => {
    const alice = await registerTestUser();

    const noAuth = await request(app).get('/api/notifications/prefs');
    expect(noAuth.status).toBe(401);

    const res = await request(app)
      .get('/api/notifications/prefs')
      .set('Authorization', `Bearer ${alice.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.prefs).toMatchObject({
      pushEnabled: true,
      showSenderName: true,
      showPreview: true,
      previewChars: 20,
      sound: 'standard1',
      vibration: 'weak',
      groupMentionsOnly: false,
    });
  });

  it('PUT /prefs сохраняет поля и делает partial-merge', async () => {
    const alice = await registerTestUser();
    const auth = { Authorization: `Bearer ${alice.accessToken}` };

    const first = await request(app)
      .put('/api/notifications/prefs')
      .set(auth)
      .send({ pushEnabled: false, sound: 'standard3' });
    expect(first.status).toBe(200);
    expect(first.body.prefs.pushEnabled).toBe(false);
    expect(first.body.prefs.sound).toBe('standard3');

    // Второй вызов меняет только vibration — остальные поля остаются
    const second = await request(app)
      .put('/api/notifications/prefs')
      .set(auth)
      .send({ vibration: 'strong' });
    expect(second.body.prefs).toMatchObject({
      pushEnabled: false,
      sound: 'standard3',
      vibration: 'strong',
    });

    // Настройки читаются заново (переживают «перезагрузку экрана»)
    const reload = await request(app).get('/api/notifications/prefs').set(auth);
    expect(reload.body.prefs).toMatchObject({
      pushEnabled: false,
      sound: 'standard3',
      vibration: 'strong',
    });
  });

  it('PUT /prefs отбрасывает неизвестные ключи и непринятые тела', async () => {
    const alice = await registerTestUser();
    const auth = { Authorization: `Bearer ${alice.accessToken}` };

    const res = await request(app)
      .put('/api/notifications/prefs')
      .set(auth)
      .send({ previewChars: 50, dndStart: '00:00', isAdmin: true });
    expect(res.status).toBe(200);
    expect(res.body.prefs.previewChars).toBe(50);
    expect(res.body.prefs).not.toHaveProperty('dndStart');
    expect(res.body.prefs).not.toHaveProperty('isAdmin');

    const badBody = await request(app)
      .put('/api/notifications/prefs')
      .set(auth)
      .send([1, 2, 3]);
    expect(badBody.status).toBe(400);
  });
});
