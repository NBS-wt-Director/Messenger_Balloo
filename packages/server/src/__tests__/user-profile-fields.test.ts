// Тик. 1796458062 D: профиль — никнейм, статус, дата рождения, дата регистрации.
// Правила (Q9, Q10): statusText/birthDate необязательные, ник — переиспользуем
// User.username (Q16), занятый ник → 409.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

describe('Профиль: статус, дата рождения, ник (тик. 1796458062 D)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /api/users/me отдаёт createdAt, statusText и birthDate', async () => {
    const alice = await registerTestUser();

    const res = await request(app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${alice.accessToken}`);

    expect(res.status).toBe(200);
    // Дата регистрации уже была в ответе — экран её просто не читал.
    // BigInt уходит строкой (сериализатор app.ts:75), клиент приводит Number().
    expect(res.body.createdAt).toMatch(/^\d+$/);
    expect(Number(res.body.createdAt)).toBeGreaterThan(0);
    expect(res.body.statusText).toBeNull();
    expect(res.body.birthDate).toBeNull();
  });

  it('PUT /api/users/me сохраняет статус и дату рождения, GET возвращает их (round-trip)', async () => {
    const alice = await registerTestUser();
    const auth = { Authorization: `Bearer ${alice.accessToken}` };

    const put = await request(app)
      .put('/api/users/me')
      .set(auth)
      .send({ statusText: 'На работе', birthDate: '1990-05-14' });

    expect(put.status).toBe(200);
    expect(put.body.user.statusText).toBe('На работе');
    expect(put.body.user.birthDate).toBe('1990-05-14');

    const me = await request(app).get('/api/users/me').set(auth);
    expect(me.body.statusText).toBe('На работе');
    expect(me.body.birthDate).toBe('1990-05-14');

    const row = await prisma.user.findUnique({ where: { id: alice.id } });
    expect(row?.statusText).toBe('На работе');
    expect(row?.birthDate).toBe('1990-05-14');
  });

  it('частичное обновление не затирает остальные поля и допускает null', async () => {
    const alice = await registerTestUser();
    const auth = { Authorization: `Bearer ${alice.accessToken}` };

    await request(app)
      .put('/api/users/me')
      .set(auth)
      .send({ statusText: 'Свободен', birthDate: '2000-01-01' });

    // Только статус — дата рождения остаётся
    await request(app).put('/api/users/me').set(auth).send({ statusText: 'Занят' });
    let me = await request(app).get('/api/users/me').set(auth);
    expect(me.body.statusText).toBe('Занят');
    expect(me.body.birthDate).toBe('2000-01-01');

    // null — очищает поле
    await request(app).put('/api/users/me').set(auth).send({ statusText: null, birthDate: null });
    me = await request(app).get('/api/users/me').set(auth);
    expect(me.body.statusText).toBeNull();
    expect(me.body.birthDate).toBeNull();
  });

  it('отклоняет некорректные значения (70 символов, формат даты)', async () => {
    const alice = await registerTestUser();
    const auth = { Authorization: `Bearer ${alice.accessToken}` };

    const tooLong = await request(app)
      .put('/api/users/me')
      .set(auth)
      .send({ statusText: 'х'.repeat(71) });
    expect(tooLong.status).toBe(400);

    const badDate = await request(app)
      .put('/api/users/me')
      .set(auth)
      .send({ birthDate: '14.05.1990' });
    expect(badDate.status).toBe(400);

    const row = await prisma.user.findUnique({ where: { id: alice.id } });
    expect(row?.statusText).toBeNull();
    expect(row?.birthDate).toBeNull();
  });

  it('смена ника обновляет User и PublicProfile, занятый ник → 409', async () => {
    // Ники уникальны на прогон: БД тестов не чистится между запусками.
    const uniq = `${Date.now()}_${process.pid}`;
    const alice = await registerTestUser({ username: `nick_a_${uniq}` });
    const bob = await registerTestUser({ username: `nick_b_${uniq}` });
    const taken = `nick_new_${uniq}`;

    const ok = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ username: taken });
    expect(ok.status).toBe(200);
    expect(ok.body.user.username).toBe(taken);
    expect(ok.body.publicProfile.username).toBe(taken);

    // Повторная установка того же ника не считается конфликтом
    const same = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ username: taken });
    expect(same.status).toBe(200);

    const conflict = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${bob.accessToken}`)
      .send({ username: taken });
    expect(conflict.status).toBe(409);

    const bobRow = await prisma.user.findUnique({ where: { id: bob.id } });
    expect(bobRow?.username).toBe(`nick_b_${uniq}`);
  });
});
