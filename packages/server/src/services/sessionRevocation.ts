// Отзыв активных сессий пользователя («logout everywhere»).
//
// Access-токен — stateless JWT, поэтому отозвать уже выданные токены можно
// только по серверной метке: храним unix-время отзыва пользователя и
// отклоняем любые токены, выпущенные раньше него (iat <= revokedAt).
//
// Redis — общий клиент из cacheService, чтобы на каждый запрос не открывать
// новое соединение (проверка стоит в authRequired, это самый горячий путь).
//
// Fail-open: если Redis недоступен, запрос пропускается. Отзыв — защита от
// токена, украденного до logout; полная недоступность Redis не должна
// превращаться в недоступность всего API.

import { getRedis } from './cacheService';
import { env } from '../config/env';

const KEY_PREFIX = 'revoked-at:';

const revokedAtKey = (userId: string): string => `${KEY_PREFIX}${userId}`;

// Тик. 1798490803: отзыв ОДНОЙ сессии («Мои устройства» → «Выйти»).
//
// Ключ сессии — familyId refresh-токена (crypto.randomUUID при выдаче пары).
// Все токены одной выдачи (access + refresh и все последующие ротации) носят
// один familyId, поэтому одной метки хватает, чтобы погасить сессию целиком.
// familyId кладётся и в refresh- (уже был), и в access-payload (добавлен в
// тик. 1798490803) — middleware сверяет его на каждом запросе.
const FAMILY_KEY_PREFIX = 'revoked-family:';

const familyKey = (familyId: string): string => `${FAMILY_KEY_PREFIX}${familyId}`;

// fallback на дефолт схемы env (30 дней), если значение не распарсилось
const REFRESH_TTL_FALLBACK_SEC = 2592000;

/**
 * Отзвает все выпущенные ранее сессии пользователя: access-токены (живут
 * до JWT_ACCESS_EXPIRES_IN) и refresh-токены (до JWT_REFRESH_EXPIRES_IN).
 *
 * Ключ живёт столько же, сколько refresh-токен: позже этого срока отзывать
 * нечего — все токены уже истекли сами.
 */
export const revokeAllSessions = async (userId: string): Promise<void> => {
  const client = getRedis();
  if (!client) {
    console.warn('[auth] revokeAllSessions: Redis недоступен, сессии не отозваны');
    return;
  }

  const ttlSec = Number(env.JWT_REFRESH_EXPIRES_IN) || REFRESH_TTL_FALLBACK_SEC;

  try {
    await client.setex(revokedAtKey(userId), ttlSec, String(Math.floor(Date.now() / 1000)));
  } catch (error) {
    console.warn('[auth] revokeAllSessions: запись в Redis не удалась:', (error as Error).message);
  }
};

/**
 * true — токен выдан до отзыва сессий, использовать его нельзя.
 * false — отзыва нет, Redis недоступен или метка повреждена (fail-open).
 */
export const isSessionRevoked = async (
  userId: string,
  issuedAtSec: number
): Promise<boolean> => {
  const client = getRedis();
  if (!client) return false;

  try {
    const raw = await client.get(revokedAtKey(userId));
    if (!raw) return false;

    const revokedAt = Number(raw);
    if (!Number.isFinite(revokedAt)) return false;

    // <= а не <: logout происходит уже после выдачи токена, поэтому токен,
    // попавший в ту же секунду, тоже считается отозванным.
    return issuedAtSec <= revokedAt;
  } catch (error) {
    console.warn('[auth] isSessionRevoked: Redis недоступен:', (error as Error).message);
    return false;
  }
};

/**
 * Отзывает одну сессию (тик. 1798490803): все её access- и refresh-токены,
 * включая уже выданные до отзыва. В отличие от revokeAllSessions задевает
 * только указанную выдачу токенов, остальные устройства пользователя живут.
 *
 * TTL тот же, что у refresh-токена: позже все токены сессии истекут сами.
 */
export const revokeSessionFamily = async (familyId: string): Promise<void> => {
  if (!familyId) return;
  const client = getRedis();
  if (!client) {
    console.warn('[auth] revokeSessionFamily: Redis недоступен, сессия не отозвана');
    return;
  }

  const ttlSec = Number(env.JWT_REFRESH_EXPIRES_IN) || REFRESH_TTL_FALLBACK_SEC;

  try {
    await client.setex(familyKey(familyId), ttlSec, String(Math.floor(Date.now() / 1000)));
  } catch (error) {
    console.warn('[auth] revokeSessionFamily: запись в Redis не удалась:', (error as Error).message);
  }
};

/**
 * true — токен принадлежит отозванной сессии.
 * Fail-open по тем же причинам, что и у isSessionRevoked.
 */
export const isFamilyRevoked = async (familyId: string): Promise<boolean> => {
  if (!familyId) return false;
  const client = getRedis();
  if (!client) return false;

  try {
    const raw = await client.get(familyKey(familyId));
    return raw !== null && raw !== undefined && raw !== '';
  } catch (error) {
    console.warn('[auth] isFamilyRevoked: Redis недоступен:', (error as Error).message);
    return false;
  }
};
