// Тик. 1797603501 — Звонки 1-на-1: статусы, отмена, таймер missed, IDOR-фильтр.
//
// Проверяет серверную часть модели статусов звонка:
//  1. вызываемый не онлайн → 409 CALLEE_OFFLINE (ответ 39);
//  2. звонок создаётся в статусе `ringing`;
//  3. отмена инициатором до ответа → `cancelled`, повторная отмена → 409;
//  4. нет ответа 90 с → `missed` (markMissed, тик. 1797603501 п.5);
//  5. история звонков видна только участникам (тик. 1797603507, ответ 43).

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';
import { roomManager } from '../ws/room-manager';
import {
  __clearAllRingTimers,
  __markMissedCall,
  RING_TIMEOUT_MS,
  answerCall,
  noteCallActivity,
  checkOngoingWatchdogs,
  ONGOING_TIMEOUT_MS,
} from '../services/callService';

const prisma = new PrismaClient();

const goOnline = (userId: string, username?: string) =>
  roomManager.setUserPresence(userId, username, 'online');

describe('Звонки 1-на-1: статусы и сигнализация (тик. 1797603501)', () => {
  afterAll(async () => {
    __clearAllRingTimers();
    await prisma.$disconnect();
  });

  it('вызываемый не онлайн → 409 CALLEE_OFFLINE (ответ 39)', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    // callee намеренно НЕ онлайн.

    const res = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('CALLEE_OFFLINE');
  });

  it('звонок создаётся в статусе ringing (не ongoing)', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const res = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'video' });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ringing');

    const call = await prisma.call.findUnique({ where: { id: res.body.id } });
    expect(call?.status).toBe('ringing');
    expect(call?.type).toBe('video');
  });

  it('отмена инициатором до ответа → cancelled; повторная отмена → 409', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    const cancel = await request(app)
      .post(`/api/calls/${created.body.id}/cancel`)
      .set('Authorization', `Bearer ${caller.accessToken}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('cancelled');

    const db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('cancelled');

    // Повторная отмена невозможна.
    const repeat = await request(app)
      .post(`/api/calls/${created.body.id}/cancel`)
      .set('Authorization', `Bearer ${caller.accessToken}`);
    expect(repeat.status).toBe(409);
  });

  it('отменить звонок может только участник', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    const stranger = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    const res = await request(app)
      .post(`/api/calls/${created.body.id}/cancel`)
      .set('Authorization', `Bearer ${stranger.accessToken}`);
    expect(res.status).toBe(403);
  });

  it(`нет ответа за ${RING_TIMEOUT_MS / 1000} с → missed`, async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    // Таймер ringing в тесте не ждём 90 с — вызываем обработку напрямую
    // (та же функция, что стоит в setTimeout в createCall).
    await __markMissedCall(created.body.id);

    const db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('missed');
    expect(db?.endedAt).not.toBeNull();
  });

  it('missed не перезаписывает уже обработанный звонок (ongoing/ended)', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    // Звонок принят → статус ongoing; поздний missed не должен его менять.
    await prisma.call.update({ where: { id: created.body.id }, data: { status: 'ongoing' } });
    await __markMissedCall(created.body.id);

    const db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('ongoing');
  });

  it('история звонков видна только участникам (IDOR, тик. 1797603507)', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    const stranger = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    const callerHistory = await request(app)
      .get('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`);
    expect(callerHistory.status).toBe(200);
    expect(callerHistory.body.calls.map((c: any) => c.id)).toContain(created.body.id);

    const calleeHistory = await request(app)
      .get('/api/calls')
      .set('Authorization', `Bearer ${callee.accessToken}`);
    expect(calleeHistory.body.calls.map((c: any) => c.id)).toContain(created.body.id);

    const strangerHistory = await request(app)
      .get('/api/calls')
      .set('Authorization', `Bearer ${stranger.accessToken}`);
    expect(strangerHistory.status).toBe(200);
    expect(strangerHistory.body.calls.map((c: any) => c.id)).not.toContain(created.body.id);
  });

  it('завершение звонка → ended с длительностью', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    const end = await request(app)
      .post(`/api/calls/${created.body.id}/end`)
      .set('Authorization', `Bearer ${callee.accessToken}`);
    expect(end.status).toBe(200);
    expect(end.body.status).toBe('ended');

    const db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('ended');
  });

  // Тик. 1797603504 — зависание: серверный watchdog ongoing.
  it(`зависший ongoing закрывается таймером (${ONGOING_TIMEOUT_MS / 1000} с без активности)`, async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    // Звонок принят → ongoing + startOngoingWatch.
    await answerCall(created.body.id, caller.id);
    let db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('ongoing');

    // Активности не было: watchdog с «будущим» now закрывает звонок.
    await checkOngoingWatchdogs(Date.now() + ONGOING_TIMEOUT_MS + 1000);

    db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('failed');
    expect(db?.endedAt).not.toBeNull();
  });

  it('heartbeat продлевает жизнь ongoing-звонку (watchdog не закрывает)', async () => {
    const caller = await registerTestUser();
    const callee = await registerTestUser();
    goOnline(callee.id, callee.username);

    const created = await request(app)
      .post('/api/calls')
      .set('Authorization', `Bearer ${caller.accessToken}`)
      .send({ calleeId: callee.id, type: 'audio' });
    expect(created.status).toBe(201);

    await answerCall(created.body.id, caller.id);

    // Активность прямо перед проверкой — до таймаута не доходит.
    noteCallActivity(created.body.id);
    await checkOngoingWatchdogs(Date.now() + ONGOING_TIMEOUT_MS - 10_000);

    const db = await prisma.call.findUnique({ where: { id: created.body.id } });
    expect(db?.status).toBe('ongoing');
  });
});