import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../config/env';

// ============================================================
// Agent context page auth (тик. 1796999561) — доступ к
// GET /agent-context по длинному секрету в заголовке.
//
// Ключ передаётся ТОЛЬКО заголовком `Authorization: Bearer <key>`
// (решение владельца 11.12.2026). Ключ в query-параметре не
// принимается: URL попадает в логи nginx и в историю браузера.
// Значение — переменная окружения AGENT_CONTEXT_TOKEN; в git не
// попадает, дефолта в коде нет.
//
// Сравнение — timing-safe (crypto.timingSafeEqual), чтобы по времени
// ответа нельзя было побайтово подобрать ключ. Ошибка доступа —
// одинаковый 401 без деталей: «нет ключа» и «ключ неверный»
// неразличимы, ответа о состоянии маршрута не даём.
//
// Анти-сканеры/анти-кэш заголовки ставятся ДО всех проверок, чтобы
// они были и на 401/404.
// ============================================================

const MIN_KEY_LENGTH = 32;

// Ключ из заголовка Authorization: Bearer <key>. Иной формат = ключа нет.
const extractBearerKey = (req: Request): string => {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return '';
  }
  return header.slice(7).trim();
};

export const agentContextAuth = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');

  const expected = env.AGENT_CONTEXT_TOKEN;

  // Маршрут выключен, если ключ не задан или слишком короткий: отвечаем 404,
  // чтобы не подтверждать существование страницы при случайном деплое.
  if (!expected || expected.length < MIN_KEY_LENGTH) {
    res.status(404).json({ error: 'Not Found' });
    return;
  }

  const provided = extractBearerKey(req);

  // Один и тот же ответ и для «ключа нет», и для «ключ неверный».
  if (!provided) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  // Длины сравниваем отдельно: timingSafeEqual падает на буферах разной длины.
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  next();
};
