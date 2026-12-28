// bot-api.test.ts — Боты, этап 1 (тик. 1798401132, шаги 2–3):
//  - привязка бота к группе 1:1 (уникальность по groupId → 409);
//  - права: бота создаёт только админ группы (owner/admin; moderator — нет);
//  - Bot API: sendMessage бота пишет реальное сообщение в привязанную группу,
//    чтение — история привязанной группы;
//  - updates = webhook-доставка: новое сообщение в группе → POST на webhookUrl.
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

async function addMember(ownerToken: string, chatId: string, memberId: string, role?: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
  if (role) {
    await prisma.userChat.update({
      where: { userId_chatId: { userId: memberId, chatId } },
      data: { role },
    });
  }
}

interface CreatedBot {
  id: string;
  token: string;
  groupId: string;
  webhookUrl: string | null;
}

async function createBot(
  creatorToken: string,
  groupId: string,
  name: string,
  webhookUrl?: string
): Promise<CreatedBot> {
  const res = await request(app)
    .post('/api/bots')
    .set('Authorization', `Bearer ${creatorToken}`)
    .send({ name, groupId, webhookUrl });
  if (res.status !== 201) throw new Error(`bot create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

describe('Боты, этап 1: привязка 1:1 и права (тик. 1798401132)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('второй бот к той же группе → 409 (один бот на группу)', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot 1:1 conflict');

    const first = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'FirstBot', groupId });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'SecondBot', groupId });
    expect(second.status).toBe(409);
  });

  it('права (решение 31): member → 403, moderator → 403, admin → 201', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot rights');
    const member = await registerTestUser();
    const mod = await registerTestUser();
    const admin = await registerTestUser();
    await addMember(owner.accessToken, groupId, member.id, 'member');
    await addMember(owner.accessToken, groupId, mod.id, 'moderator');
    await addMember(owner.accessToken, groupId, admin.id, 'admin');

    const byMember = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: 'MemberBot', groupId });
    expect(byMember.status).toBe(403);

    const byMod = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${mod.accessToken}`)
      .send({ name: 'ModBot', groupId });
    expect(byMod.status).toBe(403);

    const byAdmin = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'AdminBot', groupId });
    expect(byAdmin.status).toBe(201);
    expect(byAdmin.body.groupId).toBe(groupId);
  });

  it('создание для несуществующей группы → 404', async () => {
    const owner = await registerTestUser();

    const res = await request(app)
      .post('/api/bots')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'GhostBot', groupId: 'nonexistent-group-id' });
    expect(res.status).toBe(404);
  });
});

describe('Боты, этап 1: Bot API (шаг 2)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('sendMessage бота создаёт сообщение в привязанной группе (видно в истории)', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot sendMessage');
    const bot = await createBot(owner.accessToken, groupId, 'SenderBot');

    const res = await request(app)
      .post(`/api/v1/bots/${bot.token}/sendMessage`)
      .send({ content: 'Привет от бота' });
    expect(res.status).toBe(201);
    expect(res.body.chatId).toBe(groupId);
    expect(res.body.content).toBe('Привет от бота');

    // Реальное сообщение: строка Message от User-учётки бота
    const botRow = await prisma.bot.findUnique({ where: { id: bot.id } });
    expect(botRow?.botUserId).toBeTruthy();
    expect(res.body.senderId).toBe(botRow!.botUserId);

    // Сообщение дошло WS-клиентам как обычное: лежит в истории группы
    const history = await request(app)
      .get(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(history.status).toBe(200);
    const found = history.body.messages.find((m: { id: string }) => m.id === res.body.id);
    expect(found).toBeDefined();
    expect(found.content).toBe('Привет от бота');
  });

  it('sendMessage с чужим chatId → 403 (бот работает только в своей группе)', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot own group');
    const otherGroupId = await createGroup(owner.accessToken, 'Bot foreign group');
    const bot = await createBot(owner.accessToken, groupId, 'GuardedBot');

    const res = await request(app)
      .post(`/api/v1/bots/${bot.token}/sendMessage`)
      .send({ content: 'Мимо', chatId: otherGroupId });
    expect(res.status).toBe(403);
  });

  it('sendMessage без content → 400', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot empty content');
    const bot = await createBot(owner.accessToken, groupId, 'EmptyBot');

    const res = await request(app)
      .post(`/api/v1/bots/${bot.token}/sendMessage`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('неверный токен бота → 401 (и по пути, и по Bearer)', async () => {
    const res1 = await request(app)
      .post('/api/v1/bots/wrong-token/sendMessage')
      .send({ content: 'x' });
    expect(res1.status).toBe(401);

    const res2 = await request(app)
      .post('/api/v1/bots/sendMessage')
      .set('Authorization', 'Bearer wrong-token')
      .send({ content: 'x' });
    expect(res2.status).toBe(401);
  });

  it('чтение: бот получает историю привязанной группы (Bearer и токен в пути)', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot reading');
    const bot = await createBot(owner.accessToken, groupId, 'ReaderBot');

    const sent = await request(app)
      .post(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ type: 'text', content: 'Сообщение для бота' });
    expect(sent.status).toBe(201);

    const viaPath = await request(app)
      .get(`/api/v1/bots/${bot.token}/messages`)
      .send();
    expect(viaPath.status).toBe(200);
    expect(viaPath.body.messages.some((m: { id: string }) => m.id === sent.body.id)).toBe(true);

    const viaBearer = await request(app)
      .get('/api/v1/bots/messages')
      .set('Authorization', `Bearer ${bot.token}`);
    expect(viaBearer.status).toBe(200);
    expect(viaBearer.body.messages.some((m: { id: string }) => m.id === sent.body.id)).toBe(true);
  });
});

describe('Боты, этап 1: webhook-доставка updates (шаг 2б)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('новое сообщение в группе → POST на webhookUrl бота (event message.received)', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot webhook');
    const webhookUrl = 'https://bot.example.test/hooks/update';
    const bot = await createBot(owner.accessToken, groupId, 'HookBot', webhookUrl);

    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true, status: 200 } as Response);

    const sent = await request(app)
      .post(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ type: 'text', content: 'Триггер webhook' });
    expect(sent.status).toBe(201);

    // Доставка асинхронная (fire-and-forget) — ждём вызова fetch до 3 сек
    const deadline = Date.now() + 3000;
    while (fetchMock.mock.calls.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25));
    }

    expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(webhookUrl);
    expect(init.method).toBe('POST');
    const body = JSON.parse(String(init.body));
    expect(body.event).toBe('message.received');
    expect(body.botId).toBe(bot.id);
    expect(body.chatId).toBe(groupId);
    expect(body.message.id).toBe(sent.body.id);
  });

  it('без webhookUrl бота fetch не вызывается', async () => {
    const owner = await registerTestUser();
    const groupId = await createGroup(owner.accessToken, 'Bot no webhook');
    await createBot(owner.accessToken, groupId, 'SilentBot');

    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true, status: 200 } as Response);

    const sent = await request(app)
      .post(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ type: 'text', content: 'Без вебхука' });
    expect(sent.status).toBe(201);

    // Даём отложенной доставке шанс сработать (не должна)
    await new Promise((r) => setTimeout(r, 300));
    expect(fetchMock.mock.calls.length).toBe(0);
  });
});
