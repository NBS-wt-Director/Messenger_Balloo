// deviceService.ts — Сервис для управления устройствами и сессиями
//
// Тик. 1798490803 (вопрос 3а): список устройств и отзыв сессий стали реальными.
//
// Источники данных:
//   - devices  (модель Device)   — «железо»: тип, имя, платформа, IP, активность;
//   - sessions (модель Session)  — активные выдачи токенов: familyId, IP,
//     User-Agent, срок жизни. Строку пишет authService.generateTokens (единственная
//     точка выдачи пары токенов), ключ строки — familyId в sessions.sessionToken.
//
// Отзыв: access-токен stateless, поэтому единственная рабочая инвалидация —
// серверная метка по familyId в Redis (sessionRevocation.revokeSessionFamily),
// которую middleware/auth проверяет на каждом запросе, + флаг revoked у
// refresh-токенов этой family в БД (переживает потерю метки в Redis).

import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'crypto';
import { getRedis } from './cacheService';
import { generateTokens } from './authService';
import { revokeSessionFamily } from './sessionRevocation';

const prisma = new PrismaClient();

const nowSec = (): number => Math.floor(Date.now() / 1000);

export interface SessionInfo {
  id: string;
  // familyId = sessions.sessionToken: по нему токен узнаётся как «эта сессия»
  familyId: string;
  isActive: boolean;
  isCurrent: boolean;
  expires: number;
  createdAt: number;
  updatedAt: number;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface DeviceInfo {
  id: string;
  name: string;
  type: string;
  platform?: string | null;
  lastActive: number;
  createdAt: number;
  isCurrent: boolean;
  // Есть ли у устройства живая сессия (не истекла и не отозвана)
  isActive: boolean;
  ipAddress?: string | null;
  os?: string | null;
  location?: string;
  sessions: SessionInfo[];
}

const toSessionInfo = (s: {
  id: string;
  sessionToken: string;
  isActive: boolean;
  expires: bigint;
  createdAt: bigint;
  updatedAt: bigint;
  ipAddress: string | null;
  userAgent: string | null;
}, currentFamilyId?: string): SessionInfo => ({
  id: s.id,
  familyId: s.sessionToken,
  isActive: s.isActive,
  isCurrent: !!currentFamilyId && s.sessionToken === currentFamilyId,
  expires: Number(s.expires),
  createdAt: Number(s.createdAt),
  updatedAt: Number(s.updatedAt),
  ipAddress: s.ipAddress,
  userAgent: s.userAgent,
});

// Получить список устройств пользователя: реальные строки devices + активные
// сессии из sessions. Сессия без строки устройства (например, регистрация,
// которая устройства не создаёт) отдаётся отдельной записью с id сессии —
// иначе вход только что зарегистрированного пользователя выглядел бы как
// «устройств нет».
export const getDevices = async (
  userId: string,
  ctx?: { familyId?: string }
): Promise<{ devices: DeviceInfo[]; currentDeviceId: string | null }> => {
  const now = nowSec();
  const currentFamilyId = ctx?.familyId;

  const [devices, sessions] = await Promise.all([
    prisma.device.findMany({
      where: { userId },
      orderBy: { lastActive: 'desc' },
    }),
    prisma.session.findMany({
      where: { userId, isActive: true, expires: { gt: BigInt(now) } },
      orderBy: { updatedAt: 'desc' },
    }),
  ]);

  const deviceIds = new Set(devices.map((d) => d.id));
  const currentSession = currentFamilyId
    ? sessions.find((s) => s.sessionToken === currentFamilyId)
    : undefined;
  const currentDeviceId =
    currentSession?.deviceId && deviceIds.has(currentSession.deviceId)
      ? currentSession.deviceId
      : null;

  const byDevice = new Map<string, SessionInfo[]>();
  const orphans: SessionInfo[] = [];
  for (const s of sessions) {
    const info = toSessionInfo(s, currentFamilyId);
    if (s.deviceId && deviceIds.has(s.deviceId)) {
      const list = byDevice.get(s.deviceId) ?? [];
      list.push(info);
      byDevice.set(s.deviceId, list);
    } else {
      orphans.push(info);
    }
  }

  const deviceItems: DeviceInfo[] = devices.map((d) => ({
    id: d.id,
    name: d.name || 'Без названия',
    type: d.type,
    platform: d.platform,
    lastActive: Number(d.lastActive),
    createdAt: Number(d.createdAt),
    isCurrent: d.id === currentDeviceId,
    isActive: (byDevice.get(d.id)?.length ?? 0) > 0,
    ipAddress: d.lastIp,
    os: d.platform,
    sessions: byDevice.get(d.id) ?? [],
  }));

  const sessionItems: DeviceInfo[] = orphans.map((s) => ({
    id: s.id,
    name: s.isCurrent ? 'Текущее устройство' : 'Другое устройство',
    type: 'session',
    platform: null,
    lastActive: s.updatedAt,
    createdAt: s.createdAt,
    isCurrent: s.isCurrent,
    isActive: s.isActive,
    ipAddress: s.ipAddress,
    os: null,
    sessions: [s],
  }));

  // Свежие сначала: текущее устройство — первым, затем по активности
  const all = [...deviceItems, ...sessionItems].sort((a, b) => {
    if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
    return b.lastActive - a.lastActive;
  });

  return { devices: all, currentDeviceId };
};

// Завершить сессию. Принимает любой из идентификаторов экрана «Мои устройства»:
//   - id сессии (sessions.id),
//   - familyId сессии (sessions.sessionToken),
//   - id устройства (devices.id) → отзываются все его активные сессии.
export const endSession = async (
  sessionId: string,
  userId: string
): Promise<{ message: string; revoked: number }> => {
  if (!sessionId) throw new Error('Сессия не найдена');
  const now = BigInt(nowSec());

  let session = await prisma.session.findFirst({ where: { id: sessionId, userId } });
  if (!session) {
    session = await prisma.session.findFirst({ where: { sessionToken: sessionId, userId } });
  }

  if (session) {
    await revokeSessionFamily(session.sessionToken);
    await prisma.refreshToken.updateMany({
      where: { familyId: session.sessionToken, revoked: false },
      data: { revoked: true },
    });
    await prisma.session.update({
      where: { id: session.id },
      data: { isActive: false, updatedAt: now },
    });
    return { message: 'Сессия завершена', revoked: 1 };
  }

  // Идентификатор может оказаться устройством — тогда гасим все его сессии
  const device = await prisma.device.findFirst({ where: { id: sessionId, userId } });
  if (!device) throw new Error('Сессия не найдена');

  const deviceSessions = await prisma.session.findMany({
    where: { userId, deviceId: device.id },
    select: { sessionToken: true },
  });
  for (const s of deviceSessions) {
    await revokeSessionFamily(s.sessionToken);
    await prisma.refreshToken.updateMany({
      where: { familyId: s.sessionToken, revoked: false },
      data: { revoked: true },
    });
  }
  await prisma.session.updateMany({
    where: { userId, deviceId: device.id },
    data: { isActive: false, updatedAt: now },
  });
  await prisma.device.delete({ where: { id: device.id } });

  return { message: 'Устройство отключено', revoked: deviceSessions.length };
};

// Завершить все сессии кроме текущей. Текущая определяется по familyId из
// access-токена; если токен выдан до тикета 1798490803 (familyId в payload нет)
// — ничего не отзываем: лучше не тронуть живую сессию пользователя, чем
// выбросить его из аккаунта собственным запросом.
export const endAllSessions = async (
  userId: string,
  currentFamilyId?: string
): Promise<{ message: string; revoked: number }> => {
  if (!currentFamilyId) {
    return { message: 'Текущая сессия не определена, сессии не завершены', revoked: 0 };
  }

  const now = BigInt(nowSec());
  const others = await prisma.session.findMany({
    where: { userId, isActive: true, sessionToken: { not: currentFamilyId } },
    select: { sessionToken: true },
  });

  for (const s of others) {
    await revokeSessionFamily(s.sessionToken);
    await prisma.refreshToken.updateMany({
      where: { familyId: s.sessionToken, revoked: false },
      data: { revoked: true },
    });
  }

  if (others.length > 0) {
    await prisma.session.updateMany({
      where: { userId, sessionToken: { not: currentFamilyId } },
      data: { isActive: false, updatedAt: now },
    });
  }

  return { message: 'Все остальные сессии завершены', revoked: others.length };
};

// Переименовать устройство (PATCH /api/devices/:id)
export const renameDevice = async (deviceId: string, userId: string, name: string) => {
  const device = await prisma.device.findFirst({
    where: { id: deviceId, userId },
  });

  if (!device) {
    throw new Error('Устройство не найдено');
  }

  const updated = await prisma.device.update({
    where: { id: deviceId },
    data: { name },
    select: { id: true, name: true, type: true, lastActive: true },
  });

  return {
    id: updated.id,
    name: updated.name,
    type: updated.type,
    lastActive: Number(updated.lastActive),
  };
};

// ============================================================
// QR pair-token — вход/привязка устройства по QR-коду
// (docs/04-api-websocket-spec.md, макет mockups/balloo-su/add-device.md)
//
// Поток: новое устройство показывает QR (POST /devices/pair-token),
// авторизованное устройство сканирует код и подтверждает вход
// (POST /devices/pair/confirm), новое устройство опрашивает статус
// (GET /devices/pair/:token/status) — при confirmed сервер сам ставит
// httpOnly auth-cookie в ответе статуса (токены не гуляют по body).
//
// Хранение: Redis, TTL 60 сек (макет: таймер 60 сек). Без Redis сервис
// честно отвечает 503 — коды одноразовые и живут только в Redis.
// ============================================================

const PAIR_TTL_SECONDS = 60; // время жизни кода (таймер на экране)
const PAIR_PICKUP_TTL = 120; // окно выдачи cookie после подтверждения
const PAIR_KEY = 'pair:';

export interface PairTokenInfo {
  token: string;
  code: string; // balloo://pair/<token>
  expiresIn: number;
}

export interface PairRecord {
  status: 'pending' | 'confirmed';
  createdAt: number;
  // Только при confirmed:
  userId?: string;
  username?: string | null;
  avatarUrl?: string | null;
  accessToken?: string;
  refreshToken?: string;
  deviceId?: string;
}

// Коды ошибок сервиса (контроллер мапит их в HTTP-статусы)
export type PairErrorCode = 'PAIR_UNAVAILABLE' | 'PAIR_NOT_FOUND' | 'PAIR_ALREADY_CONFIRMED';
export class PairError extends Error {
  code: PairErrorCode;
  constructor(code: PairErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// POST /devices/pair-token — сгенерировать код (без авторизации:
// новое устройство по определению ещё не вошло)
export const createPairToken = async (): Promise<PairTokenInfo> => {
  const redis = getRedis();
  if (!redis) throw new PairError('PAIR_UNAVAILABLE', 'Сервис привязки устройств недоступен');

  const token = randomBytes(24).toString('hex'); // 48 hex-символов, одноразовый
  const record: PairRecord = { status: 'pending', createdAt: Math.floor(Date.now() / 1000) };
  await redis.set(PAIR_KEY + token, JSON.stringify(record), 'EX', PAIR_TTL_SECONDS);

  return { token, code: `balloo://pair/${token}`, expiresIn: PAIR_TTL_SECONDS };
};

// GET /devices/pair/:token/status — текущий статус кода (null = истёк/нет)
export const getPairRecord = async (token: string): Promise<PairRecord | null> => {
  const redis = getRedis();
  if (!redis) throw new PairError('PAIR_UNAVAILABLE', 'Сервис привязки устройств недоступен');

  const raw = await redis.get(PAIR_KEY + token);
  if (!raw) return null;
  return JSON.parse(raw) as PairRecord;
};

// Одноразовое потребление: после выдачи cookie код удаляется
export const deletePairRecord = async (token: string): Promise<void> => {
  const redis = getRedis();
  if (!redis) throw new PairError('PAIR_UNAVAILABLE', 'Сервис привязки устройств недоступен');
  await redis.del(PAIR_KEY + token);
};

// POST /devices/pair/confirm — подтверждение с АВТОРИЗОВАННОГО устройства:
// генерирует пару токенов для пользователя, создаёт запись Device и кладёт
// подтверждённую запись в Redis (новое устройство заберёт её через статус)
export const confirmPair = async (
  token: string,
  user: { id: string; email: string; username?: string | null; role?: string; avatarUrl?: string | null },
  device: { type: 'web' | 'desktop' | 'android' | 'ios'; name?: string; platform?: string; ip?: string }
): Promise<{ deviceId: string }> => {
  const redis = getRedis();
  if (!redis) throw new PairError('PAIR_UNAVAILABLE', 'Сервис привязки устройств недоступен');

  const raw = await redis.get(PAIR_KEY + token);
  if (!raw) throw new PairError('PAIR_NOT_FOUND', 'Код не найден или истёк');
  const record = JSON.parse(raw) as PairRecord;
  if (record.status === 'confirmed') throw new PairError('PAIR_ALREADY_CONFIRMED', 'Код уже подтверждён');

  const now = Math.floor(Date.now() / 1000);
  const deviceRow = await prisma.device.create({
    data: {
      userId: user.id,
      type: device.type,
      name: device.name || null,
      platform: device.platform || null,
      lastIp: device.ip || null,
      lastActive: BigInt(now),
      createdAt: BigInt(now),
    },
  });

  const tokens = await generateTokens(
    user.id,
    user.email,
    user.username || undefined,
    user.role,
    undefined,
    // Тик. 1798490803: сессия привязывается к созданному устройству —
    // экран «Мои устройства» показывает её в карточке этого устройства
    { deviceId: deviceRow.id, ip: device.ip }
  );

  const confirmed: PairRecord = {
    status: 'confirmed',
    createdAt: record.createdAt,
    userId: user.id,
    username: user.username ?? null,
    avatarUrl: user.avatarUrl ?? null,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    deviceId: deviceRow.id,
  };
  // TTL продлеваем на окно выдачи: новое устройство должно успеть опросить статус
  await redis.set(PAIR_KEY + token, JSON.stringify(confirmed), 'EX', PAIR_PICKUP_TTL);

  return { deviceId: deviceRow.id };
};
