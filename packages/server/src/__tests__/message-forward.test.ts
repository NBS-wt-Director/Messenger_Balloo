// Тик. 1796458062 B: пересылка сообщений.
// Правила (решения Q4–Q6): 1..N сообщений в 1..N чатов, метка источника,
// ChatSettings.allowForward=false у исходного чата → 403 с chatId причины.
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

async function sendMessage(accessToken: string, chatId: string, content: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'text', content });
  if (res.status !== 201) throw new Error(`send failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

async function addMember(accessToken: string, chatId: string, memberId: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

describe('Пересылка сообщений (тик. 1796458062 B)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('пересылает сообщение и ставит метку источника (от кого + из какого чата)', async () => {
    const alice = await registerTestUser();
    const bob = await registerTestUser();
    const sourceChat = await createGroup(alice.accessToken, 'Источник пересылки');
    const targetChat = await createGroup(alice.accessToken, 'Приёмник пересылки');
    // Боб видит исходное сообщение (состоит в источнике) и пересылает его.
    await addMember(alice.accessToken, sourceChat, bob.id);
    await addMember(alice.accessToken, targetChat, bob.id);

    const original = await sendMessage(alice.accessToken, sourceChat, 'Важные слова');

    const res = await request(app)
      .post(`/api/messages/${original.id}/forward`)
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ toChatId: targetChat });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(1);

    const forwarded = res.body.results[0].message;
    expect(forwarded.content).toBe('Важные слова');
    expect(forwarded.chatId).toBe(targetChat);
    // Отправителем копии становится тот, кто переслал
    expect(forwarded.senderId).toBe(bob.id);
    // Метка: от Алисы и из sourceChat (решение Q4)
    expect(forwarded.forwardedFrom).toMatchObject({
      userId: alice.id,
      chatId: sourceChat,
    });
    expect(Number(forwarded.forwardedFrom.at)).toBeGreaterThan(0);
  });

  it('несколько сообщений в несколько чатов за один запрос (Q5)', async () => {
    const alice = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Пакет: источник');
    const t1 = await createGroup(alice.accessToken, 'Пакет: чат 1');
    const t2 = await createGroup(alice.accessToken, 'Пакет: чат 2');

    const m1 = await sendMessage(alice.accessToken, src, 'Первое');
    const m2 = await sendMessage(alice.accessToken, src, 'Второе');

    const res = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: [m1.id, m2.id], chatIds: [t1, t2] });

    expect(res.status).toBe(200);
    // 2 сообщения × 2 чата
    expect(res.body.results).toHaveLength(4);
    const byChat = res.body.results.reduce((acc: Record<string, number[]>, r: any) => {
      acc[r.chatId] = acc[r.chatId] || [];
      acc[r.chatId].push(r.message.content);
      return acc;
    }, {});
    // Сортировка по code units: localeCompare для кириллицы даёт свой порядок.
    const sorted = (arr: string[]) => [...arr].sort((a, b) => (a < b ? -1 : 1));
    expect(sorted(byChat[t1])).toEqual(sorted(['Первое', 'Второе']));
    expect(sorted(byChat[t2])).toEqual(sorted(['Первое', 'Второе']));
  });

  it('копирует вложения: файл тем же url, не-файловое — тем же data', async () => {
    const alice = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Вложения: источник');
    const dst = await createGroup(alice.accessToken, 'Вложения: приёмник');

    const sent = await request(app)
      .post(`/api/chats/${src}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        type: 'poll',
        content: 'Голосование',
        attachments: [
          { type: 'file', url: 'https://cdn.test/files/doc.pdf', name: 'doc.pdf', size: 1234 },
          { type: 'poll', data: { question: 'Куда?', options: ['Море', 'Горы'], multiple: false } },
        ],
      });
    expect(sent.status).toBe(201);

    const res = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: [sent.body.id], chatIds: [dst] });

    expect(res.status).toBe(200);
    const atts = res.body.results[0].message.attachments;
    expect(atts).toHaveLength(2);
    const file = atts.find((a: any) => a.type === 'file');
    const poll = atts.find((a: any) => a.type === 'poll');
    expect(file.url).toBe('https://cdn.test/files/doc.pdf');
    expect(poll.data).toMatchObject({ question: 'Куда?' });
    // Копия — новое вложение с новым id (своя история ответов)
    expect(poll.id).not.toBe(sent.body.attachments[1].id);
  });

  it('allowForward=false у исходного чата → 403 с chatId причины (Q6)', async () => {
    const alice = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Канал без пересылки');
    const dst = await createGroup(alice.accessToken, 'Приёмник без пересылки');
    const msg = await sendMessage(alice.accessToken, src, 'Только для канала');

    // ChatSettings создаётся вместе с группой — поэтому update, а не create.
    await prisma.chatSettings.update({
      where: { chatId: src },
      data: { allowForward: false },
    });

    const res = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: [msg.id], chatIds: [dst] });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forwarding disabled');
    expect(res.body.chatId).toBe(src);
  });

  it('нельзя переслать в чат, где ты не участник', async () => {
    const alice = await registerTestUser();
    const stranger = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Видимый источник');
    const privateChat = await createGroup(stranger.accessToken, 'Чужой чат');
    const msg = await sendMessage(alice.accessToken, src, 'Секрет не для всех');

    const res = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: [msg.id], chatIds: [privateChat] });

    expect(res.status).toBe(403);
    expect(res.body.message).toContain('участником');
  });

  it('нельзя переслать сообщение из чата, где ты не участник', async () => {
    const owner = await registerTestUser();
    const outsider = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Закрытый источник');
    const own = await createGroup(outsider.accessToken, 'Свой чат');
    const msg = await sendMessage(owner.accessToken, chat, 'Из закрытого');

    const res = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${outsider.accessToken}`)
      .send({ messageIds: [msg.id], chatIds: [own] });

    expect(res.status).toBe(403);
  });

  it('пустые массивы → 400', async () => {
    const alice = await registerTestUser();
    const chat = await createGroup(alice.accessToken, 'Пустые массивы');

    const emptyMessages = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: [], chatIds: [chat] });
    expect(emptyMessages.status).toBe(400);

    const emptyChats = await request(app)
      .post('/api/messages/forward')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ messageIds: ['x'], chatIds: [] });
    expect(emptyChats.status).toBe(400);
  });

  it('история чата отдаёт метку с именем источника и названием чата', async () => {
    const alice = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Название источника');
    const dst = await createGroup(alice.accessToken, 'Название приёмника');
    const msg = await sendMessage(alice.accessToken, src, 'Метка в истории');

    await request(app)
      .post(`/api/messages/${msg.id}/forward`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ toChatId: dst });

    const history = await request(app)
      .get(`/api/chats/${dst}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`);

    expect(history.status).toBe(200);
    const forwarded = history.body.messages.find((m: any) => m.forwardedFrom);
    expect(forwarded).toBeTruthy();
    expect(forwarded.forwardedFrom.chatName).toBe('Название источника');
    expect(forwarded.forwardedFrom.sender.displayName).toBeTruthy();
  });

  it('копия переживает удаление исходного сообщения', async () => {
    const alice = await registerTestUser();
    const src = await createGroup(alice.accessToken, 'Живучесть: источник');
    const dst = await createGroup(alice.accessToken, 'Живучесть: приёмник');
    const msg = await sendMessage(alice.accessToken, src, 'Переживёт удаление');

    await request(app)
      .post(`/api/messages/${msg.id}/forward`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ toChatId: dst });

    await request(app)
      .delete(`/api/messages/${msg.id}`)
      .set('Authorization', `Bearer ${alice.accessToken}`);

    const history = await request(app)
      .get(`/api/chats/${dst}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`);

    const copy = history.body.messages.find((m: any) => m.content === 'Переживёт удаление');
    expect(copy).toBeTruthy();
    expect(copy.forwardedFrom).toBeTruthy();
  });
});
