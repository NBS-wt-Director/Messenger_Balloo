// Личные чаты (тик. 1795369072): раньше direct-чат создавался только звонком,
// кнопки «Новый чат»/клик по контакту вели в никуда (navigate('/chat') = no-op),
// а сервер отклонял type='direct' («Поле type обязательно»).
import request from 'supertest';
import { app, registerTestUser } from './helpers';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('POST /api/chats — личный чат (direct)', () => {
  it('создаёт direct-чат и добавляет собеседника', async () => {
    const me = await registerTestUser();
    const peer = await registerTestUser();

    const res = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [peer.id] });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('direct');
    expect(res.body.id).toBeTruthy();
    expect(res.body.memberCount).toBe(2);
  });

  it('идемпотентен: повторный вызов отдаёт тот же чат', async () => {
    const me = await registerTestUser();
    const peer = await registerTestUser();

    const first = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [peer.id] });

    const second = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [peer.id] });

    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
  });

  it('без собеседника — 400', async () => {
    const me = await registerTestUser();

    const res = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [] });

    expect(res.status).toBe(400);
  });

  // Тик. 1796583994: self-chat стал легальным — это чат «Заметки».
  // Прежнее ожидание 400 закрепляло отсутствие self-chat как контракт.
  it('сам с собой — 201, чат «Заметки», идемпотентен', async () => {
    const me = await registerTestUser();

    const res = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [me.id] });

    expect(res.status).toBe(201);
    expect(res.body.type).toBe('direct');
    expect(res.body.name).toContain('Заметки');
    expect(res.body.memberCount).toBe(1);

    // Повторный вызов отдаёт тот же чат (find-or-create).
    const again = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [me.id] });

    expect(again.status).toBe(201);
    expect(again.body.id).toBe(res.body.id);
  });

  // Регресс (найдено на проде 26.11.2026): уборка оставила direct-чат с 0
  // участников. Поиск через `members: { every: … }` матчил его (для пустого
  // списка условие истинно vacuously), клиент попадал в чат без membership:
  // GET /api/chats/:id → 404, POST .../messages → 403 «Вы не являетесь
  // участником». Ожидаем НОВЫЙ чат с двумя участниками, а не сироту.
  it('не переиспользует direct-чат-сироту с 0 участников', async () => {
    const { PrismaClient } = require('@prisma/client');
    const prisma = new PrismaClient();
    const now = BigInt(Math.floor(Date.now() / 1000));

    const orphan = await prisma.chat.create({
      data: { type: 'direct', createdAt: now, updatedAt: now },
    });

    try {
      const me = await registerTestUser();
      const peer = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set(auth(me.accessToken))
        .send({ type: 'direct', memberIds: [peer.id] });

      expect(res.status).toBe(201);
      expect(res.body.id).not.toBe(orphan.id);
      expect(res.body.memberCount).toBe(2);

      // Созданный чат действительно открывается участнику.
      const info = await request(app)
        .get(`/api/chats/${res.body.id}`)
        .set(auth(me.accessToken));
      expect(info.status).toBe(200);
    } finally {
      await prisma.chat.delete({ where: { id: orphan.id } }).catch(() => {});
    }
  });
});

describe('GET /api/chats/notes — self-chat «Заметки»', () => {
  it('создаёт self-chat и повторный вызов отдаёт тот же id', async () => {
    const me = await registerTestUser();

    const first = await request(app)
      .get('/api/chats/notes')
      .set(auth(me.accessToken));

    expect(first.status).toBe(200);
    expect(first.body.id).toBeTruthy();
    expect(first.body.type).toBe('direct');
    expect(first.body.name).toContain('Заметки');

    const second = await request(app)
      .get('/api/chats/notes')
      .set(auth(me.accessToken));

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
  });
});

describe('GET /api/chats — direct-чат отдаёт peer и memberIds', () => {
  it('в списке есть собеседник и его id', async () => {
    const me = await registerTestUser();
    const peer = await registerTestUser();

    const created = await request(app)
      .post('/api/chats')
      .set(auth(me.accessToken))
      .send({ type: 'direct', memberIds: [peer.id] });

    const res = await request(app)
      .get('/api/chats')
      .set(auth(me.accessToken));

    expect(res.status).toBe(200);
    const chat = res.body.chats.find((c: any) => c.id === created.body.id);
    expect(chat).toBeTruthy();
    expect(chat.type).toBe('direct');
    expect(chat.peer).toBeTruthy();
    expect(chat.peer.id).toBe(peer.id);
    expect(chat.memberIds).toContain(peer.id);
    expect(chat.memberIds).toContain(me.id);
  });
});
