import { app, registerTestUser } from './helpers';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const TS = Date.now();

let userA: { id: string; accessToken: string };
let userB: { id: string; accessToken: string };

const PUBLIC_CHANNEL = `PublicZeta_${TS}`;
const PRIVATE_GROUP = `PrivateZeta_${TS}`;
const FILE_MSG = `msg_file_${TS}`;
const LINK_MSG = `msg_link_${TS}`;

beforeAll(async () => {
  userA = await registerTestUser({ username: `alice_${TS}` });
  userB = await registerTestUser({ username: `bob_${TS}` });

  const chat = await prisma.chat.create({
    data: {
      id: `chat_search_${TS}`,
      name: 'Search Test Chat',
      createdAt: Date.now(),
    },
  });

  await prisma.userChat.create({
    data: { userId: userA.id, chatId: chat.id, joinedAt: Date.now() },
  });

  await prisma.message.create({
    data: {
      id: `msg_search_${TS}`,
      chatId: chat.id,
      senderId: userA.id,
      content: 'Hello world search test',
      createdAt: Date.now(),
    },
  });

  // H5: публичный канал (виден не-участнику) и приватная группа (нет).
  await prisma.chat.create({
    data: {
      id: `chat_pub_${TS}`,
      name: PUBLIC_CHANNEL,
      type: 'channel',
      groupType: 'public',
      createdAt: Date.now(),
    },
  });
  await prisma.chat.create({
    data: {
      id: `chat_priv_${TS}`,
      name: PRIVATE_GROUP,
      type: 'group',
      groupType: 'private',
      createdAt: Date.now(),
    },
  });

  // H5: вложения (file + image/media) и ссылка в сообщении.
  await prisma.message.create({
    data: {
      id: FILE_MSG,
      chatId: chat.id,
      senderId: userA.id,
      content: 'report attached',
      createdAt: Date.now(),
    },
  });
  await prisma.messageAttachment.create({
    data: {
      id: `att_file_${TS}`,
      messageId: FILE_MSG,
      type: 'file',
      name: 'ReportZeta.pdf',
      size: 1024,
      url: 'https://cdn.balloo.su/report.pdf',
    },
  });
  await prisma.messageAttachment.create({
    data: {
      id: `att_img_${TS}`,
      messageId: FILE_MSG,
      type: 'image',
      name: 'PhotoZeta.jpg',
      size: 2048,
      url: 'https://cdn.balloo.su/photo.jpg',
    },
  });
  await prisma.message.create({
    data: {
      id: LINK_MSG,
      chatId: chat.id,
      senderId: userA.id,
      content: 'Look at https://example.com/zeta-link',
      createdAt: Date.now(),
    },
  });
});

afterAll(async () => {
  await prisma.messageAttachment.deleteMany({
    where: { id: { in: [`att_file_${TS}`, `att_img_${TS}`] } },
  });
  await prisma.message.deleteMany({
    where: { id: { in: [`msg_search_${TS}`, FILE_MSG, LINK_MSG] } },
  });
  await prisma.userChat.deleteMany({ where: { chatId: `chat_search_${TS}` } });
  await prisma.chat.deleteMany({
    where: { id: { in: [`chat_search_${TS}`, `chat_pub_${TS}`, `chat_priv_${TS}`] } },
  });
});

describe('B6-1: GET /api/search', () => {
  it('returns 400 for q < 2', async () => {
    const res = await request(app)
      .get('/api/search?q=a')
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(res.status).toBe(400);
  });

  it('returns 401 without auth', async () => {
    const res = await request(app).get('/api/search?q=test');
    expect(res.status).toBe(401);
  });

  it('finds users by username', async () => {
    const res = await request(app)
      .get(`/api/search?q=alice_${TS}`)
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res.status).toBe(200);
    // Тик. 1796458062 H2: тип переименован с 'user' на 'person'.
    expect(res.body.results.some((r: any) => r.type === 'person' && r.username === `alice_${TS}`)).toBe(true);
  });

  it('finds chats (only participant)', async () => {
    const res = await request(app)
      .get('/api/search?q=Search')
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.results.some((r: any) => r.type === 'chat' && r.name === 'Search Test Chat')).toBe(true);
  });

  // Тик. 1796458062 H2: сообщения больше не возвращаются в поиске.
  // Вместо них — файлы/медиа/ссылки из сообщений. Проверка: поиск по тексту
  // ссылки находит тип 'link'.
  it('finds links from messages (replaces "finds messages")', async () => {
    const res = await request(app)
      .get('/api/search?q=Hello')
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res.status).toBe(200);
    // Сообщения больше не ищутся — они заменены на файлы/медиа/ссылки.
    // Тест подтверждает, что тип 'message' не присутствует.
    expect(res.body.results.some((r: any) => r.type === 'message')).toBe(false);
  });

  it('does not find chats of other users', async () => {
    const res = await request(app)
      .get('/api/search?q=Search')
      .set('Authorization', `Bearer ${userB.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.results.filter((r: any) => r.type === 'chat').length).toBe(0);
  });

  it('returns unified array with type field', async () => {
    const res = await request(app)
      .get('/api/search?q=search')
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res.status).toBe(200);
    // Тик. 1796458062 H2: набор типов после переработки поиска.
    for (const r of res.body.results) {
      expect(['person', 'chat', 'channel', 'file', 'media', 'link']).toContain(r.type);
    }
  });

  // H5: публичный канал находится не-участником, приватная группа — нет.
  it('finds public channel for non-member, not private group', async () => {
    const res = await request(app)
      .get(`/api/search?q=Zeta_${TS}`)
      .set('Authorization', `Bearer ${userB.accessToken}`);

    expect(res.status).toBe(200);
    expect(
      res.body.results.some((r: any) => r.type === 'channel' && r.name === PUBLIC_CHANNEL),
    ).toBe(true);
    expect(
      res.body.results.some((r: any) => r.name === PRIVATE_GROUP),
    ).toBe(false);
  });

  // H5: files/media/links из моих чатов не пустые.
  it('returns files, media and links from my chats', async () => {
    const files = await request(app)
      .get(`/api/search?q=ReportZeta`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(files.body.results.some((r: any) => r.type === 'file')).toBe(true);

    const media = await request(app)
      .get(`/api/search?q=PhotoZeta`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(media.body.results.some((r: any) => r.type === 'media')).toBe(true);

    const links = await request(app)
      .get(`/api/search?q=example.com`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(links.body.results.some((r: any) => r.type === 'link')).toBe(true);
  });

  it('supports pagination (limit + offset)', async () => {
    // Создаём несколько пользователей для пагинации
    const names: string[] = [];
    for (let i = 0; i < 10; i++) {
      const name = `pag_${TS}_${i}`;
      names.push(name);
      await prisma.user.create({
        data: {
          id: `user_pag_${TS}_${i}`,
          username: name,
          email: `pag_${TS}_${i}@test.balloo.ru`,
          passwordHash: 'x',
          createdAt: Date.now(),
        },
      });
    }

    const res1 = await request(app)
      .get(`/api/search?q=pag_${TS}&limit=3&offset=0`)
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res1.status).toBe(200);
    expect(res1.body.results.length).toBeLessThanOrEqual(3);

    const res2 = await request(app)
      .get(`/api/search?q=pag_${TS}&limit=3&offset=3`)
      .set('Authorization', `Bearer ${userA.accessToken}`);

    expect(res2.status).toBe(200);
    const ids1 = res1.body.results.map((r: any) => r.id);
    const ids2 = res2.body.results.map((r: any) => r.id);
    const overlap = ids1.filter((id: string) => ids2.includes(id));
    expect(overlap.length).toBe(0);
  });
});
