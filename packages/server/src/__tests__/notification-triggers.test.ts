// Триггеры notification.new (тикет 1796817226 B1, остаток 1795677854 шаг 6).
//
// До этого уведомления в БД+WS писал только текст в неактивном чате
// (`messageService`). Здесь проверяются три недостающих источника:
//  1) приглашение принято (ссылка чата и принятие по коду /api/invites);
//  2) входящий звонок (POST /api/calls);
//  3) «заявка в контакт» — POST /api/users/contacts/:userId
//     (в модели Contact нет статуса заявки, поэтому уведомляем добавленного).

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';
import { roomManager } from '../ws/room-manager';
import { __clearAllRingTimers } from '../services/callService';

const prisma = new PrismaClient();

const kindsOf = async (userId: string) =>
  prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: { type: true, preview: true },
  });

describe('Триггеры notification.new (тик. 1796817226 B1)', () => {
  afterAll(async () => {
    // Тик. 1797603501: ringing-таймеры не должны переживать тест.
    __clearAllRingTimers();
    await prisma.$disconnect();
  });

  it('ссылка-приглашение чата: создатель получает уведомление invite', async () => {
    const owner = await registerTestUser();
    const guest = await registerTestUser();

    const group = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ type: 'group', name: `Notify invite ${Date.now()}` });
    expect(group.status).toBe(201);

    const link = await request(app)
      .post(`/api/chats/${group.body.id}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({});
    expect(link.status).toBe(201);

    const join = await request(app)
      .post(`/api/chats/invite/${link.body.code}`)
      .set('Authorization', `Bearer ${guest.accessToken}`);
    expect(join.status).toBe(200);

    const rows = await kindsOf(owner.id);
    const invite = rows.find((r) => r.type === 'invite');
    expect(invite).toBeDefined();
    expect(invite!.preview).toContain(guest.username);
  });

  it('принятие приглашения по коду (/api/invites/accept/:code) тоже уведомляет', async () => {
    const owner = await registerTestUser();
    const guest = await registerTestUser();

    const group = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ type: 'group', name: `Notify accept ${Date.now()}` });

    const invite = await request(app)
      .post('/api/invites')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ chatId: group.body.id });
    expect(invite.status).toBe(201);

    const accept = await request(app)
      .post(`/api/invites/accept/${invite.body.code}`)
      .set('Authorization', `Bearer ${guest.accessToken}`);
    expect(accept.status).toBe(200);

    const rows = await kindsOf(owner.id);
    expect(rows.some((r) => r.type === 'invite')).toBe(true);
  });

  it('POST /api/calls: вызываемый получает уведомление call', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();

    // Тик. 1797603501: вызываемый должен быть онлайн (presence WS-сервера),
    // иначе звонок отклоняется с CALLEE_OFFLINE (ответ 39).
    roomManager.setUserPresence(callee.id, callee.username, 'online');

    const res = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'video' });
    expect(res.status).toBe(201);

    const rows = await kindsOf(callee.id);
    const call = rows.find((r) => r.type === 'call');
    expect(call).toBeDefined();
    expect(call!.preview).toContain('видеозвонок');
  });

  it('POST /api/users/contacts/:userId: добавленный получает уведомление contact', async () => {
    const adder = await registerTestUser();
    const added = await registerTestUser();

    const res = await request(app)
      .post(`/api/users/contacts/${added.id}`)
      .set('Authorization', `Bearer ${adder.accessToken}`);
    expect(res.status).toBe(200);

    const rows = await kindsOf(added.id);
    const contact = rows.find((r) => r.type === 'contact');
    expect(contact).toBeDefined();
    expect(contact!.preview).toContain(adder.username);
  });
});
