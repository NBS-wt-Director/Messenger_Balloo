// Контекстная страница для агентов (тик. 1796999561): GET /agent-context.
//
// Контракт:
//   • 200 — только с ключом в заголовке Authorization: Bearer, отдаёт
//     docs/agent-context.md как text/plain;
//   • 401 — без ключа, с неверным ключом и при ключе в query-параметре
//     (ключ в URL не принимается), ответ без деталей;
//   • 404 — маршрут выключен (AGENT_CONTEXT_TOKEN пуст или короткий);
//   • Cache-Control: no-store (без max-age) и X-Robots-Tag: noindex на всех
//     ответах, включая ошибки.

import request from 'supertest';
import { app } from './helpers';
import { env } from '../config/env';

const TOKEN = env.AGENT_CONTEXT_TOKEN;

describe('GET /agent-context — контекстная страница агентов', () => {
  it('200 с верным ключом в заголовке, документ отдаётся как text/plain', async () => {
    const res = await request(app)
      .get('/agent-context')
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.headers['content-type']).toContain('charset=utf-8');
    // Документ — тот же файл, что лежит в репозитории
    expect(res.text).toContain('# Balloo — паспорт проекта для агентов');
    expect(res.text.length).toBeGreaterThan(1000);
  });

  it('анти-кэш и анти-индексация: no-store без max-age, X-Robots-Tag: noindex', async () => {
    const res = await request(app)
      .get('/agent-context')
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['cache-control']).not.toMatch(/max-age/i);
    expect(res.headers['x-robots-tag']).toBe('noindex');
  });

  it('401 без ключа, ответ без деталей', async () => {
    const res = await request(app).get('/agent-context');

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
    // Заголовки анти-кэша и анти-индексации ставятся до проверок
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-robots-tag']).toBe('noindex');
  });

  it('401 с неверным ключом той же длины (timing-safe сравнение)', async () => {
    const wrong = 'a'.repeat(TOKEN.length);
    const res = await request(app)
      .get('/agent-context')
      .set('Authorization', `Bearer ${wrong}`);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('401 с неверным ключом другой длины (сравнение длин до timingSafeEqual)', async () => {
    const res = await request(app)
      .get('/agent-context')
      .set('Authorization', `Bearer ${'a'.repeat(TOKEN.length + 1)}`);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Unauthorized' });
  });

  it('401 при ключе в query-параметре (ключ в URL не принимается)', async () => {
    const byKey = await request(app).get(`/agent-context?key=${TOKEN}`);
    const byToken = await request(app).get(`/agent-context?token=${TOKEN}`);

    expect(byKey.status).toBe(401);
    expect(byToken.status).toBe(401);
  });

  it('401, если Authorization не Bearer (ключ вне заголовка Bearer)', async () => {
    const raw = await request(app)
      .get('/agent-context')
      .set('Authorization', TOKEN);
    const basic = await request(app)
      .get('/agent-context')
      .set('Authorization', `Basic ${TOKEN}`);

    expect(raw.status).toBe(401);
    expect(basic.status).toBe(401);
  });

  it('ключ не попадает в тело ответа и в заголовки', async () => {
    const res = await request(app)
      .get('/agent-context')
      .set('Authorization', `Bearer ${TOKEN}`);

    expect(res.text).not.toContain(TOKEN);
    expect(JSON.stringify(res.headers)).not.toContain(TOKEN);
  });

  it('404 при выключенном маршруте: ключ пуст или короче 32 символов', async () => {
    const original = env.AGENT_CONTEXT_TOKEN;
    try {
      env.AGENT_CONTEXT_TOKEN = '';
      const empty = await request(app)
        .get('/agent-context')
        .set('Authorization', `Bearer ${original}`);
      expect(empty.status).toBe(404);

      env.AGENT_CONTEXT_TOKEN = 'short';
      const short = await request(app)
        .get('/agent-context')
        .set('Authorization', `Bearer ${original}`);
      expect(short.status).toBe(404);
    } finally {
      env.AGENT_CONTEXT_TOKEN = original;
    }
  });
});
