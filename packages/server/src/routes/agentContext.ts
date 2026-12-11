import { Router, Request, Response } from 'express';
import fs from 'fs/promises';
import rateLimit from 'express-rate-limit';
import { agentContextAuth } from '../middleware/agentContextAuth';
import { getClientId } from '../middleware/rateLimit';
import { paths } from '../config/paths';

// ============================================================
// Контекстная страница для агентов (тик. 1796999561).
//
// GET /agent-context отдаёт документ-паспорт проекта (docs/agent-context.md)
// как есть, text/plain. Доступ — только по ключу в заголовке
// Authorization: Bearer (middleware/agentContextAuth.ts).
//
// Дополнительный лимит 30 запросов/минуту на клиента — барьер против
// перебора ключа. Глобальный apiLimiter (3000/15мин) тоже считает эти
// запросы, но для закрытой страницы нужен потолок строже.
// ============================================================

const AGENT_CONTEXT_WINDOW_MS = 60 * 1000;
const AGENT_CONTEXT_MAX = 30;

export const agentContextLimiter = rateLimit({
  windowMs: AGENT_CONTEXT_WINDOW_MS,
  max: AGENT_CONTEXT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  // Лимитер навешен прямо в маршруте, а не через applyRateLimit, поэтому
  // тестовый режим проверяем здесь же — иначе jest-прогон упрётся в 429.
  skip: () => process.env.NODE_ENV === 'test',
  message: {
    error: 'Too Many Requests',
    retryAfter: '1 minute',
  },
  keyGenerator: getClientId,
});

// as import('express').Router — иначе tsc при сборке (declaration emit) падает
// на TS2742: выведенный тип router не именуется без ссылки на @types/express.
const router = Router() as import('express').Router;

router.get('/', agentContextLimiter, agentContextAuth, async (_req: Request, res: Response) => {
  try {
    const document = await fs.readFile(paths.agentContextDoc, 'utf8');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(document);
  } catch (e) {
    // Наружу — без деталей (путь файла остаётся в логе сервера).
    console.error('[agent-context] document read failed:', (e as Error).message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

export { router };
