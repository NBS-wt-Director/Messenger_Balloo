import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getRedis } from './cacheService';
import { env } from '../config/env';
import { PrismaClient } from '@prisma/client';
import { setAuthCookies, clearAuthCookies } from '../middleware/auth';
import { revokeAllSessions, isSessionRevoked, isFamilyRevoked } from './sessionRevocation';
import { sendWelcomeEmail, sendVerificationEmail, sendResetPasswordEmail } from './emailService';
import {
  issueLoginCode,
  verifyLoginCode,
  LoginCodeError,
  LOGIN_CODE_TTL_SECONDS,
  type LoginCodeChannel,
} from './loginCodeService';
import { applyInviteOnRegister } from './inviteService';
import { paths } from '../config/paths';
import { REGISTRATION_BONUS } from '@balloo/shared';

const prisma = new PrismaClient();

// ============================================================
// Утилиты
// ============================================================

// Проверка: есть ли в системе хотя бы один администратор.
// Тик. 1795888510: superadmin — надмножество admin, поэтому учитываем обе роли.
// Иначе при наличии только суперадмина система считала бы, что админов нет,
// и раздавала бы роль первому новому пользователю.
export const hasAdmin = async (): Promise<boolean> => {
  const count = await prisma.user.count({
    where: { role: { in: ['admin', 'superadmin'] } },
  });
  return count > 0;
};

/**
 * Роль нового пользователя по числу администраторов в системе (тик. 1795888510).
 * Первый зарегистрированный (админов ещё нет) становится суперадминистратором —
 * иначе админку некому открыть, а заявки в команду некому принимать.
 */
export const registrationRole = (adminCount: number): 'superadmin' | 'user' =>
  adminCount === 0 ? 'superadmin' : 'user';

/** Число администраторов (admin + superadmin) — вход для registrationRole. */
export const countAdmins = async (): Promise<number> =>
  prisma.user.count({ where: { role: { in: ['admin', 'superadmin'] } } });

// ============================================================
// Авто-вступление в новостной канал (NEWS_CHAT_ID)
// ============================================================

// Идемпотентная функция: если канал не настроен или пользователь уже в нём —
// просто пропускаем. Не блокирует регистрацию при ошибке (fire-and-forget).
export const joinNewsChannel = async (userId: string): Promise<void> => {
  const chatId = env.NEWS_CHAT_ID;
  if (!chatId) return;
  try {
    const existing = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
      select: { id: true },
    });
    if (existing) return;
    const now = BigInt(Math.floor(Date.now() / 1000));
    await prisma.userChat.create({
      data: { userId, chatId, role: 'member', joinedAt: now, lastRead: now },
    });
  } catch (err) {
    console.error('[JOIN_NEWS] Failed to auto-join news channel:', err);
  }
};

const randomString = (length: number = 32): string =>
  crypto.randomBytes(length).toString('hex');

const generateBackupCodes = (count: number = 10): string[] =>
  Array.from({ length: count }, () => randomString(8).slice(0, 8));

const generateTOTPSecret = (): string =>
  crypto.randomBytes(20).toString('hex').slice(0, 32);

const totpAuthUrl = (secret: string, email: string): string => {
  const issuer = 'Balloo Messenger';
  return `otpauth://totp/${issuer}:${email}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
};

const verifyTOTP = (secret: string, token: string, window: number = 1): boolean => {
  try {
    const secretBuffer = Buffer.from(secret, 'hex');
    const tokenNum = parseInt(token, 10);
    if (isNaN(tokenNum)) return false;

    const now = Math.floor(Date.now() / 1000);
    const period = 30;
    const currentStep = Math.floor(now / period);

    // Timing-safe сравнение: оба значения всегда ровно 6 цифр (padStart)
    const tokenBuf = Buffer.from(String(tokenNum).padStart(6, '0'));

    for (let i = -window; i <= window; i++) {
      const step = currentStep + i;
      const stepBuffer = Buffer.from(step.toString());
      const hmac = crypto
        .createHmac('sha1', secretBuffer)
        .update(stepBuffer)
        .digest();
      const offset = hmac[hmac.length - 1] & 0x0f;
      const code =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
      const totpCode = code % 1000000;
      const totpBuf = Buffer.from(String(totpCode).padStart(6, '0'));
      if (crypto.timingSafeEqual(totpBuf, tokenBuf)) return true;
    }
    return false;
  } catch {
    return false;
  }
};

// ============================================================
// JWT токены
// ============================================================

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

// Тик. 1798490803: контекст сессии для экрана «Мои устройства». Пишется в
// таблицу sessions (модель Session) при выдаче пары токенов — это единственная
// точка, через которую проходят все входы (логин, 2FA, регистрация, OAuth,
// ротация refresh, QR-привязка), поэтому сессия не теряется ни на одном пути.
export interface TokenSessionContext {
  deviceId?: string; // devices.id, если вход создал/знал устройство
  ip?: string;
  userAgent?: string;
}

const REFRESH_TTL_FALLBACK_SEC = 2592000; // 30 дней — дефолт схемы env

// Запись/обновление строки сессии. Fail-soft: экран устройств не должен ронять
// вход, если таблица недоступна (как и сохранение refresh-токена выше).
// Ключ строки — familyId (sessions.sessionToken): при ротации refresh
// обновляется ТА ЖЕ строка, а не создаётся новая на каждый поворот токена.
const persistSession = async (
  userId: string,
  familyId: string,
  ctx?: TokenSessionContext
): Promise<void> => {
  const now = Math.floor(Date.now() / 1000);
  const ttlSec = Number(env.JWT_REFRESH_EXPIRES_IN) || REFRESH_TTL_FALLBACK_SEC;
  const expires = BigInt(now + ttlSec);

  try {
    await prisma.session.upsert({
      where: { sessionToken: familyId },
      create: {
        userId,
        deviceId: ctx?.deviceId ?? null,
        sessionToken: familyId,
        ipAddress: ctx?.ip ? ctx.ip.slice(0, 45) : null,
        userAgent: ctx?.userAgent ? ctx.userAgent.slice(0, 500) : null,
        expires,
        isActive: true,
        createdAt: BigInt(now),
        updatedAt: BigInt(now),
      },
      update: {
        // undefined = поле не трогаем: при ротации deviceId/IP остаются
        // прежними, если новый вход их не прислал
        deviceId: ctx?.deviceId,
        ipAddress: ctx?.ip ? ctx.ip.slice(0, 45) : undefined,
        userAgent: ctx?.userAgent ? ctx.userAgent.slice(0, 500) : undefined,
        expires,
        isActive: true,
        updatedAt: BigInt(now),
      },
    });
  } catch (e) {
    console.warn('[auth] Failed to persist session to DB:', (e as Error).message);
  }
};

// Экспортируется для QR pair-flow (deviceService): подтверждение на втором
// устройстве выдаёт новой устройству ту же пару токенов, что и обычный вход
export const generateTokens = async (
  userId: string,
  email: string,
  username?: string,
  role?: string,
  familyId?: string,
  sessionCtx?: TokenSessionContext
): Promise<TokenPair> => {
  const jti = crypto.randomUUID();
  const fid = familyId || crypto.randomUUID();
  // Тик. 1798490803: familyId в access-токене — по нему middleware отклоняет
  // отозванную сессию («Выйти» на конкретном устройстве). Без этого access-
  // токен был бы stateless и отзывался только целиком по пользователю.
  const accessPayload: Record<string, unknown> = { userId, email, username, role, type: 'access', familyId: fid };
  const refreshPayload: Record<string, unknown> = { userId, email, username, role, type: 'refresh', jti, familyId: fid };

  // А-02: сохраняем refresh-токен в БД для family-revocation
  try {
    await prisma.refreshToken.create({
      data: { jti, userId, familyId: fid, createdAt: BigInt(Date.now()) },
    });
  } catch (e) {
    console.warn('[auth] Failed to persist refresh token to DB:', (e as Error).message);
  }

  await persistSession(userId, fid, sessionCtx);

  return {
    accessToken: jwt.sign(accessPayload, env.JWT_ACCESS_SECRET, {
      algorithm: 'HS256',
      expiresIn: Number(env.JWT_ACCESS_EXPIRES_IN),
    }),
    refreshToken: jwt.sign(refreshPayload, env.JWT_REFRESH_SECRET, {
      algorithm: 'HS256',
      expiresIn: Number(env.JWT_REFRESH_EXPIRES_IN),
    }),
  };
};

// Хеширование пароля — bcrypt (cost factor 12)
const BCRYPT_ROUNDS = 12;

// Dummy-хеш для тайминг-безопасности (тик. «исправить-timing-unknown-email-login»):
// при неизвестном email bcrypt.compare выполняется на этом хеше, чтобы ответ
// «пользователя нет» не приходил заметно быстрее ответа «неверный пароль».
// Сгенерирован bcrypt.hash('balloo-dummy-password', 12).
const DUMMY_PASSWORD_HASH = '$2a$12$YQOlf8NxXYh58j7kLWejTu9Ejl4L/VGsnCvCC1FJiEW.MrdAbI0VS';

// Нормализация email: PostgreSQL @unique чувствителен к регистру, из-за чего
// User@Gmail.com и user@gmail.com стали бы двумя пользователями (тик.
// «исправить-email-normalization»). Нормализуем на входе в сервисы — покрыты
// все вызывающие (контроллеры, OAuth, тесты).
const normalizeEmail = (email: string): string => email.trim().toLowerCase();

// Одноразовые токены (сброс пароля, верификация email) храним хешем SHA-256, а
// не открытым текстом (тик. исправить-forgot-password-timing-i-token): утечка БД
// больше не отдаёт живые ссылки смены пароля. Сырой токен уходит только в письме.
// Колонка VerificationToken.token — VarChar(255), hex(64) влезает без миграции.
const tokenHash = (token: string): string =>
  crypto.createHash('sha256').update(token, 'utf8').digest('hex');

// Pre-hash SHA-256 → base64 перед bcrypt (тик. а-08): bcrypt обрезает вход на
// 72 байтах, у длинных паролей терялся хвост (два разных длинных пароля давали
// один хеш). SHA-256 даёт фиксированные 44 байта base64 — обрезки нет никогда.
// Формат хеша меняется только для новых записей; старые bcrypt-хеши
// принимаются и перезаписываются при входе (needsRehash).
const preHashPassword = (password: string): string =>
  crypto.createHash('sha256').update(password, 'utf8').digest('base64');

const hashPassword = (password: string): Promise<string> =>
  bcrypt.hash(preHashPassword(password), BCRYPT_ROUNDS);

// Легаси-хеш (SHA-256 с хардкод-солью) — только для миграции старых паролей
const legacyHash = (password: string): string =>
  crypto.createHash('sha256').update(password + 'balloo-salt-2024').digest('hex');

const isLegacyHash = (hash: string): boolean => /^[a-f0-9]{64}$/i.test(hash);

// Constant-time сравнение hex-хешей одинаковой длины.
// timingSafeEqual кидает на разной длине, а legacyHash всегда даёт ровно 64 hex-символа,
// поэтому длина совпадает по построению (isLegacyHash уже проверил форматStored-хеша).
const safeLegacyCompare = (candidateHex: string, storedHex: string): boolean => {
  const candidate = Buffer.from(candidateHex, 'hex');
  const stored = Buffer.from(storedHex, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
};

// Проверка пароля: легаси SHA-256, bcrypt старого формата (пароль напрямую) и
// нового формата (pre-hash SHA-256). needsRehash = true → хеш устарел и при
// успешном входе должен быть перезаписан актуальным (тик. а-08).
const verifyPassword = async (
  password: string,
  hash: string
): Promise<{ valid: boolean; needsRehash: boolean }> => {
  if (isLegacyHash(hash)) {
    const valid = safeLegacyCompare(legacyHash(password), hash);
    return { valid, needsRehash: valid };
  }
  try {
    // Новый формат: pre-hash. Формат хеша в строке не различим (оба $2a$12$…),
    // поэтому пробуем оба входа: сначала актуальный, потом старый сырой.
    const valid = await bcrypt.compare(preHashPassword(password), hash);
    if (valid) return { valid: true, needsRehash: false };
    const legacyBcryptValid = await bcrypt.compare(password, hash);
    if (legacyBcryptValid) return { valid: true, needsRehash: true };
    return { valid: false, needsRehash: false };
  } catch {
    return { valid: false, needsRehash: false };
  }
};

// ============================================================
// Регистрация
// ============================================================

interface RegisterInput {
  email: string;
  password: string;
  username?: string;
  // id-метка приглашения (тик. 1795270823): по ссылке /join/:code.
  inviteCode?: string;
}

export const register = async (input: RegisterInput) => {
  const email = normalizeEmail(input.email);
  console.log('[REGISTER] Service: starting, email:', email);

  // Валидация пароля (серверная — 152-ФЗ / docs/12 §6.2)
  if (!input.password || input.password.length < 8) {
    throw new Error('Пароль должен содержать минимум 8 символов');
  }

  // Проверка уникальности email
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });
  console.log('[REGISTER] Service: existing user check done');
  
  if (existingUser) {
    throw new Error('Email уже зарегистрирован');
  }

  if (input.username) {
    const existingUsername = await prisma.user.findUnique({
      where: { username: input.username },
    });
    if (existingUsername) {
      throw new Error('Username уже занят');
    }
  }

  const passwordHash = await hashPassword(input.password);

  // Гонка между findUnique и create (параллельная регистрация одного email)
  // спасает только БД-индекс @unique: P2002 превращаем в штатный конфликт,
  // а не в 500 (тик. а-04, п.1).
  let user;
  try {
    // Тик. 1795888510: первый пользователь в системе — суперадминистратор.
    // Считаем до create(): после создания пользователь уже существует.
    const role = registrationRole(await countAdmins());
    user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        username: input.username || null,
        language: 'ru',
        status: 'active',
        role,
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
        balancePoints: REGISTRATION_BONUS,
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
  } catch (e: any) {
    if (e?.code === 'P2002') {
      const target = JSON.stringify(e?.meta?.target ?? '');
      throw new Error(target.includes('username') ? 'Username уже занят' : 'Email уже зарегистрирован');
    }
    throw e;
  }

  await prisma.publicProfile.create({
    data: {
      userId: user.id,
      username: input.username || user.email!.split('@')[0],
      displayName: input.username || user.email!.split('@')[0],
    },
  });

  // Тик. 1797932025: роль в JWT обязательна — adminOnly/superadminOnly и
  // hasAdminPermission читают её из токена. Без role админка получала 403
  // «Доступ разрешён только администраторам» у любого пользователя.
  const tokens = await generateTokens(user.id, user.email!, user.username || undefined, user.role);

  // Отправка welcome-письма (не блокирует регистрацию)
  const username = input.username || user.email!.split('@')[0];
  sendWelcomeEmail(user.email!, username).catch((err: unknown) => {
    console.error('[REGISTER] Failed to send welcome email:', err);
  });

  // Отправка verification email (не блокирует регистрацию)
  const verificationToken = randomString(32);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000)) + 86400n; // 24 часа

  prisma.verificationToken
    .create({
      data: {
        userId: user.id,
        type: 'email_verification',
        token: tokenHash(verificationToken),
        expiresAt,
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    })
    .then(() => {
      sendVerificationEmail(user.email!, verificationToken).catch((err: unknown) => {
        console.error('[REGISTER] Failed to send verification email:', err);
      });
    })
    .catch((err: unknown) => {
      console.error('[REGISTER] Failed to create verification token:', err);
    });

  // Авто-вступление в новостной канал (идемпотентно, fail-safe)
  joinNewsChannel(user.id);

  // Обработка приглашения по ссылке (тик. 1795270823): вступление в группы,
  // контакты пригласившего, реферал. Не блокирует регистрацию.
  if (input.inviteCode) {
    applyInviteOnRegister(input.inviteCode, user.id).catch((err: unknown) => {
      console.error('[REGISTER] Failed to apply invite:', err);
    });
  }

  return { user, tokens };
};

// ============================================================
// Логин
// ============================================================

interface LoginInput {
  email: string;
  password: string;
  deviceInfo?: {
    type: string;
    name?: string;
    platform?: string;
    lastIp?: string;
  };
}

export const login = async (input: LoginInput) => {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(input.email) },
    include: { twoFASecrets: true },
  });

  if (!user) {
    // Тайминг как при неверном пароле: тот же verifyPassword, те же два
    // bcrypt.compare (pre-hash + сырой), что делает проверка реального хеша
    await verifyPassword(input.password, DUMMY_PASSWORD_HASH);
    throw new Error('Неверный email или пароль');
  }

  if (user.status === 'banned') {
    throw new Error('Аккаунт заблокирован');
  }
  if (user.status === 'deleted') {
    throw new Error('Аккаунт удалён');
  }
  if (user.status === 'suspended') {
    throw new Error('Аккаунт временно приостановлен');
  }

  const { valid: validPassword, needsRehash } = await verifyPassword(
    input.password,
    user.passwordHash!
  );
  if (!validPassword) {
    throw new Error('Неверный email или пароль');
  }

  // Прозрачная миграция: перезаписываем легаси SHA-256 хеш на bcrypt
  if (needsRehash) {
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(input.password) },
    });
  }

  const has2FA = user.twoFASecrets.length > 0 && user.twoFASecrets[0].enabled;

  if (has2FA) {
    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        status: user.status,
        language: user.language,
        avatarUrl: user.avatarUrl,
        needs2FA: true,
      },
    };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { status: 'active', updatedAt: BigInt(Math.floor(Date.now() / 1000)) },
  });

  let createdDeviceId: string | undefined;
  if (input.deviceInfo) {
    const device = await prisma.device.create({
      data: {
        userId: user.id,
        type: input.deviceInfo.type as any,
        name: input.deviceInfo.name || null,
        platform: input.deviceInfo.platform || null,
        lastIp: input.deviceInfo.lastIp || null,
        lastActive: BigInt(Math.floor(Date.now() / 1000)),
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
    createdDeviceId = device.id;
  }

  // Тик. 1797932025: роль в JWT обязательна — adminOnly/superadminOnly и
  // hasAdminPermission читают её из токена. Без role админка получала 403
  // «Доступ разрешён только администраторам» у любого пользователя.
  // Тик. 1798490803: контекст сессии — устройство и IP для экрана «Мои устройства».
  const tokens = await generateTokens(
    user.id,
    user.email!,
    user.username || undefined,
    user.role,
    undefined,
    { deviceId: createdDeviceId, ip: input.deviceInfo?.lastIp }
  );

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      status: user.status,
      language: user.language,
      avatarUrl: user.avatarUrl,
      balancePoints: user.balancePoints,
      needs2FA: false,
    },
    tokens,
    deviceId: createdDeviceId,
  };
};

// ============================================================
// Верификация 2FA
// ============================================================

interface Verify2FAInput {
  email: string;
  code: string;
  deviceInfo?: {
    type: string;
    name?: string;
    platform?: string;
    lastIp?: string;
  };
}

export const verify2FA = async (input: Verify2FAInput) => {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(input.email) },
    include: { twoFASecrets: true },
  });

  if (!user || user.twoFASecrets.length === 0 || !user.twoFASecrets[0].enabled) {
    throw new Error('2FA не включена для этого аккаунта');
  }

  const twoFA = user.twoFASecrets[0];

  // Код входа (13 цифр) из push/email проверяется первым (тик. 1795101593):
  // он одноразовый, живёт 5 минут и является основным путём второго фактора.
  // TOTP и backup-коды остаются рабочим фолбэком.
  const loginCodeValid = await verifyLoginCode(user.id, input.code);

  const totpValid = loginCodeValid || verifyTOTP(twoFA.secret, input.code);
  if (totpValid) {
    // TOTP OK
  } else {
    const backupCodes = JSON.parse(twoFA.backupCodes) as string[];
    // Timing-safe поиск кода (indexOf может быть уязвим к timing-атаке)
    let matchedIndex = -1;
    const inputBuf = Buffer.from(input.code);
    for (let i = 0; i < backupCodes.length; i++) {
      const codeBuf = Buffer.from(backupCodes[i]);
      if (inputBuf.length === codeBuf.length && crypto.timingSafeEqual(inputBuf, codeBuf)) {
        matchedIndex = i;
      }
    }
    if (matchedIndex === -1) {
      throw new Error('Неверный код подтверждения');
    }
    backupCodes.splice(matchedIndex, 1);
    await prisma.twoFASecret.update({
      where: { userId: user.id },
      data: { backupCodes: JSON.stringify(backupCodes) },
    });
  }

  let createdDeviceId: string | undefined;
  if (input.deviceInfo) {
    const device = await prisma.device.create({
      data: {
        userId: user.id,
        type: input.deviceInfo.type as any,
        name: input.deviceInfo.name || null,
        platform: input.deviceInfo.platform || null,
        lastIp: input.deviceInfo.lastIp || null,
        lastActive: BigInt(Math.floor(Date.now() / 1000)),
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
    createdDeviceId = device.id;
  }

  // Тик. 1797932025: роль в JWT обязательна — adminOnly/superadminOnly и
  // hasAdminPermission читают её из токена. Без role админка получала 403
  // «Доступ разрешён только администраторам» у любого пользователя.
  // Тик. 1798490803: контекст сессии — устройство и IP для экрана «Мои устройства».
  const tokens = await generateTokens(
    user.id,
    user.email!,
    user.username || undefined,
    user.role,
    undefined,
    { deviceId: createdDeviceId, ip: input.deviceInfo?.lastIp }
  );

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      status: user.status,
      language: user.language,
      avatarUrl: user.avatarUrl,
      balancePoints: user.balancePoints,
      needs2FA: false,
    },
    tokens,
    deviceId: createdDeviceId,
  };
};

// ============================================================
// Код входа (13 цифр) — push на доверенное устройство или email
// (тик. 1795101593)
// ============================================================

/**
 * Запросить код входа для аккаунта по email. Вызывается после того, как
 * login вернул needs2FA (пароль уже проверен), а также по кнопке «Отправить
 * код повторно». Не раскрывает существование аккаунта: для неизвестного или
 * заблокированного email отвечает тем же контрактом, но код не отправляет.
 */
export const requestLoginCode = async (
  email: string
): Promise<{ channel: LoginCodeChannel; expiresIn: number }> => {
  const user = await prisma.user.findUnique({ where: { email: normalizeEmail(email) } });

  if (!user || user.status === 'banned' || user.status === 'deleted') {
    // Анти-enumeration: не подтверждаем существование аккаунта
    return { channel: 'email', expiresIn: LOGIN_CODE_TTL_SECONDS };
  }

  return issueLoginCode({ userId: user.id, email: user.email! });
};

// ============================================================
// Refresh token
// ============================================================

export const refreshTokens = async (refreshToken: string) => {
  let decoded: Record<string, unknown>;
  try {
    decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET, {
      algorithms: ['HS256'],
    }) as Record<string, unknown>;
  } catch {
    throw new Error('Недействительный refresh токен');
  }

  if ((decoded.type as string) !== 'refresh') {
    throw new Error('Недействительный тип токена');
  }

  const jti = decoded.jti as string | undefined;
  const userId = decoded.userId as string;
  const iat = decoded.iat as number | undefined;
  const redis = getRedis();
  const ttl = Number(env.JWT_REFRESH_EXPIRES_IN);

  if (!redis && jti) {
    // Blacklist недоступен → replay-защита ротации не работает. Не молчим.
    console.warn('[auth] REDIS_URL не задан: blacklist refresh-токенов отключён');
  }

  // 1. Replay-защита: этот JTI уже был отозван при прошлой ротации
  if (jti && redis) {
    const revoked = await redis.get(`revoked-jti:${jti}`);
    if (revoked) {
      // Повторное использование отозванного refresh-токена = кража.
      // Отзываем ВСЕ сессии пользователя — украденный токен переживает
      // ротацию, пока не будет полностью обезврежен (тик. а-02).
      console.warn(`[AUTH] Token reuse detected for user ${userId}, revoking all sessions`);
      // А-02: отзываем всю family токенов в БД
      const reuseFamilyId = decoded.familyId as string | undefined;
      if (reuseFamilyId) {
        await prisma.refreshToken.updateMany({
          where: { familyId: reuseFamilyId, revoked: false },
          data: { revoked: true },
        });
      }
      await revokeAllSessions(userId);
      throw new Error('Refresh токен отозван');
    }
  }

  // 2. «Выйти на всех устройствах» / смена пароля: отзыв по iat
  if (iat) {
    const revokedBySession = await isSessionRevoked(userId, iat);
    if (revokedBySession) {
      if (jti && redis) {
        await redis.setex(`revoked-jti:${jti}`, ttl, '1');
      }
      throw new Error('Refresh токен отозван');
    }
  }

  // 2а. Тик. 1798490803: отзыв ОДНОЙ сессии («Мои устройства» → «Выйти»).
  // Метка по familyId гасит refresh этой выдачи; проверка флага revoked в БД
  // нужна для случая, когда метка в Redis протухла/потерялась, а токен ещё жив.
  const currentFamilyId = decoded.familyId as string | undefined;
  if (currentFamilyId && (await isFamilyRevoked(currentFamilyId))) {
    throw new Error('Refresh токен отозван');
  }
  if (jti) {
    const stored = await prisma.refreshToken
      .findUnique({ where: { jti }, select: { revoked: true } })
      .catch(() => null);
    if (stored?.revoked) {
      throw new Error('Refresh токен отозван');
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user || user.status !== 'active') {
    throw new Error('Пользователь не найден или неактивен');
  }

  // 3. Ротация: текущий JTI в blacklist (TTL = TTL старого токена)
  if (jti && redis) {
    await redis.setex(`revoked-jti:${jti}`, ttl, '1');
  }

  // А-02: помечаем старый токен как revoked в БД, новый получает ту же family
  if (jti) {
    await prisma.refreshToken.update({
      where: { jti },
      data: { revoked: true },
    }).catch(() => {}); // toke may not exist in DB if persisted before migration
  }

  const rotFamilyId = decoded.familyId as string | undefined;
  // Тик. 1797932025: роль берём из БД (актуальную), а не из старого токена —
  // иначе выданная роль не попадала в новую сессию.
  return generateTokens(user.id, user.email!, user.username || undefined, user.role, rotFamilyId);
};

// ============================================================
// Logout
// ============================================================

export const logout = async (refreshToken: string, allDevices = false): Promise<void> => {
  try {
    const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET, {
      algorithms: ['HS256'],
    }) as Record<string, unknown>;
    if ((decoded.type as string) === 'refresh') {
      // Blacklist JTI (rotating refresh tokens)
      const jti = decoded.jti as string | undefined;
      if (jti) {
        const redis = getRedis();
        if (redis) {
          const ttl = Number(env.JWT_REFRESH_EXPIRES_IN);
          await redis.setex(`revoked-jti:${jti}`, ttl, '1');
        }
      }
      // allDevices — отзываем и остальные устройства. Блокировка по jti гасит
      // только этот refresh, а метка revoked-at по userId выбрасывает в том
      // числе уже выданные access-токены других сессий.
      if (allDevices && decoded.userId) {
        await revokeAllSessions(String(decoded.userId));
      }
      console.log(`Refresh token revoked for user ${decoded.userId}`);
    }
  } catch {
    // Токен уже истёк
  }
};

// ============================================================
// Верификация email
// ============================================================

export const verifyEmail = async (input: { token: string }): Promise<{ success: boolean; message: string }> => {
  // Только по хешу (см. resetPassword): сырой фолбэк принял бы хеш из БД за токен.
  const tokenRecord = await prisma.verificationToken.findUnique({
    where: { token: tokenHash(input.token) },
  });

  if (!tokenRecord) {
    return { success: false, message: 'Недействительный токен верификации' };
  }

  if (tokenRecord.used) {
    return { success: false, message: 'Токен уже был использован' };
  }

  if (tokenRecord.expiresAt < BigInt(Math.floor(Date.now() / 1000))) {
    return { success: false, message: 'Токен верификации истёк' };
  }

  if (tokenRecord.type !== 'email_verification') {
    return { success: false, message: 'Неверный тип токена' };
  }

  // Отмечаем токен как использованный
  await prisma.verificationToken.update({
    where: { id: tokenRecord.id },
    data: { used: true },
  });

  console.log(`[VERIFY] Email verified for user ${tokenRecord.userId}`);
  return { success: true, message: 'Email успешно верифицирован' };
};

// ============================================================
// Сброс пароля
// ============================================================

export const requestPasswordReset = async (input: { email: string }) => {
  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(input.email) },
  });

  if (!user) {
    return { success: true, message: 'Если пользователь существует, письмо будет отправлено' };
  }

  // Удаляем старые неиспользованные токены сброса
  await prisma.verificationToken.deleteMany({
    where: {
      userId: user.id,
      type: 'password_reset',
      used: false,
    },
  });

  const resetToken = randomString(32);
  const expiresAt = BigInt(Math.floor(Date.now() / 1000)) + 900n; // 15 минут (тик. а-02)

  // Сохраняем токен в БД хешем (тик. исправить-forgot-password-timing-i-token)
  await prisma.verificationToken.create({
    data: {
      userId: user.id,
      type: 'password_reset',
      token: tokenHash(resetToken),
      expiresAt,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  // Отправка НЕ блокирует ответ (тик. исправить-forgot-password-timing-i-token):
  // `await sendResetPasswordEmail` делал ветку «email есть» на сотни мс медленнее
  // ветки «email нет» — timing-оракул существования аккаунта. Как welcome/verification.
  sendResetPasswordEmail(user.email!, resetToken).catch((err: unknown) => {
    console.error('[RESET] Failed to send reset email:', err);
  });

  return {
    success: true,
    message: 'Если пользователь существует, письмо будет отправлено',
  };
};

export const resetPassword = async (input: { token: string; newPassword: string }) => {
  // Токен хранится хешем SHA-256 (тик. исправить-forgot-password-timing-i-token).
  // Сырого фолбэка НЕТ намеренно: поиск по сырому значению принял бы украденный
  // из БД хеш как валидный токен. Незавершённые ссылки сброса на момент деплоя
  // (живут 15 минут) просто протухают — пользователь запросит новую.
  const tokenRecord = await prisma.verificationToken.findUnique({
    where: { token: tokenHash(input.token) },
  });

  if (!tokenRecord) {
    throw new Error('Недействительный токен сброса пароля');
  }

  if (tokenRecord.used) {
    throw new Error('Токен уже был использован');
  }

  if (tokenRecord.expiresAt < BigInt(Math.floor(Date.now() / 1000))) {
    throw new Error('Токен сброса пароля истёк');
  }

  if (tokenRecord.type !== 'password_reset') {
    throw new Error('Неверный тип токена');
  }

  // Одноразовость раньше смены пароля (тик. а-02, п.2): если процесс упадёт
  // между операциями, токен уже помечен использованным и переиспользован не
  // будет; пользователь запросит новый. Обратный порядок оставлял токен живым
  // после успешной смены пароля.
  await prisma.verificationToken.update({
    where: { id: tokenRecord.id },
    data: { used: true },
  });

  // Обновляем пароль
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.user.update({
    where: { id: tokenRecord.userId },
    data: { passwordHash },
  });

  // Сброс пароля обычно делают, когда доступ к аккаунту могли перехватить,
  // поэтому старые сессии отзываем — иначе украденный токен переживает смену
  // пароля и у злоумышленника остаётся рабочий вход.
  // А-02: отзываем все refresh-токены пользователя в БД
  await prisma.refreshToken.updateMany({
    where: { userId: tokenRecord.userId, revoked: false },
    data: { revoked: true },
  });
  await revokeAllSessions(tokenRecord.userId);

  console.log(`[RESET] Password reset for user ${tokenRecord.userId}`);
  return { success: true, message: 'Пароль успешно сброшен' };
};

// ============================================================
// OAuth
// ============================================================

// ============================================================
// OAuth
// ============================================================

// P33 (2026-09-21, приёмка владельца): oauthLogin привязывал OAuth-аккаунт
// к существующему пользователю по email БЕЗ проверки статуса — вход прошёл
// под мягко удалённым тестовым аккаунтом (email совпал с Яндекс-ящиком
// владельца). login/refresh статусы проверяют, OAuth-путь — нет. Этой
// ошибкой помечаем отказ: контроллеры отличают её от callback_failed и
// редиректят с oauth_error=account_inactive (дружелюбный текст на фронте).
export class OAuthAccountInactiveError extends Error {
  constructor(public readonly status: string) {
    const messages: Record<string, string> = {
      banned: 'Аккаунт заблокирован',
      deleted: 'Аккаунт удалён',
      suspended: 'Аккаунт временно приостановлен',
    };
    super(messages[status] || `Аккаунт неактивен (${status})`);
    this.name = 'OAuthAccountInactiveError';
  }
}

interface OAuthLoginInput {
  provider: 'yandex' | 'vk' | 'mailru' | 'max';
  providerId: string;
  email?: string;
  username?: string;
  avatarUrl?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  deviceInfo?: {
    type: string;
    name?: string;
    platform?: string;
    lastIp?: string;
  };
}

// Получение данных пользователя из Яндекс OAuth
export const getYandexUser = async (accessToken: string) => {
  const response = await fetch('https://login.yandex.ru/info', {
    headers: { Authorization: `OAuth ${accessToken}` },
  });

  if (!response.ok) {
    throw new Error(`Yandex OAuth error: ${response.status}`);
  }

  const data = (await response.json()) as { id: string; default_email: string; login: string; default_avatar_id: string };

  return {
    providerId: data.id,
    email: data.default_email,
    username: data.login || undefined,
    // Яндекс отдаёт портрет только суффиксом из своей линейки: islands-50 / -150 /
    // -200 / -300 / -small. Прежний «/200» без префикса islands- отвечал 404,
    // поэтому аватарка не грузилась (замерено на проде). Линейка неполная:
    // islands-100 тоже 404 — брать можно только проверенные значения.
    // ID портрета сам содержит слэш («62162/v5e99…»), суффикс — третий сегмент пути.
    avatarUrl: data.default_avatar_id
      ? `https://avatars.yandex.net/get-yapic/${data.default_avatar_id}/islands-200`
      : undefined,
  };
};

// Обмен authorization code на access token (Яндекс)
export const exchangeYandexCode = async (code: string) => {
  const response = await fetch('https://oauth.yandex.ru/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.YANDEX_CLIENT_ID || '',
      client_secret: process.env.YANDEX_CLIENT_SECRET || '',
      grant_type: 'authorization_code',
      code,
    }),
  });

  if (!response.ok) {
    throw new Error(`Yandex token exchange failed: ${response.status}`);
  }

  return await response.json();
};

// ============================================================
// OAuth: authorize URL (P21) — GET /api/auth/oauth/:provider
// Возвращает URL страницы авторизации провайдера или null,
// если провайдер не настроен (нет CLIENT_ID/SECRET в env).
// Rambler/Max — OAuth-приложений нет → не настроены.
// ============================================================

export type OAuthProviderId = 'yandex' | 'vk' | 'mailru' | 'rambler' | 'max';

const OAUTH_PROVIDER_ENV: Record<
  string,
  { clientId: string; clientSecret: string; redirectUri: string }
> = {
  yandex: {
    clientId: 'YANDEX_CLIENT_ID',
    clientSecret: 'YANDEX_CLIENT_SECRET',
    redirectUri: 'YANDEX_REDIRECT_URI',
  },
  vk: {
    clientId: 'VK_CLIENT_ID',
    clientSecret: 'VK_CLIENT_SECRET',
    redirectUri: 'VK_REDIRECT_URI',
  },
  mailru: {
    clientId: 'MAILRU_CLIENT_ID',
    clientSecret: 'MAILRU_CLIENT_SECRET',
    redirectUri: 'MAILRU_REDIRECT_URI',
  },
};

export const isOAuthProviderConfigured = (provider: string): boolean => {
  const env = OAUTH_PROVIDER_ENV[provider];
  if (!env) return false; // rambler/max — не настроены (нет OAuth-приложений)
  return Boolean(process.env[env.clientId] && process.env[env.clientSecret]);
};

// PKCE (тик. 1796458062 A4, решение Q3 «временно да»): RFC 7636 code_verifier —
// 43..128 символов из [A-Za-z0-9-._~]. Mail.ru требует code_challenge_method=S256,
// поэтому verifier случайный, а в authorize URL уходит BASE64URL(SHA256(verifier)).
export const createPkcePair = (): { codeVerifier: string; codeChallenge: string } => {
  const codeVerifier = crypto.randomBytes(32).toString('base64url'); // 43 символа
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier, 'ascii')
    .digest('base64url');
  return { codeVerifier, codeChallenge };
};

export const getOAuthAuthorizeUrl = (
  provider: string
): string | null => {
  const env = OAUTH_PROVIDER_ENV[provider];
  if (!env) return null;

  const clientId = process.env[env.clientId];
  const clientSecret = process.env[env.clientSecret];
  const redirectUri = process.env[env.redirectUri];

  if (!clientId || !clientSecret || !redirectUri) return null;

  switch (provider) {
    case 'yandex':
      // https://yandex.ru/dev/id/doc (OAuth-код)
      return `https://oauth.yandex.ru/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}`;
    case 'vk':
      // Классический VK OAuth (oauth.vk.com), scope=email даёт email в ответе
      return `https://oauth.vk.com/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=email&v=5.131`;
    case 'mailru': {
      // connect.mail.ru (legacy) полностью отключён — теперь OAuth на
      // oauth.mail.ru. Новый эндпоинт принимает state и redirect_uri,
      // редиректит на oauth.mail.ru/xlogin?client_id=…&scope=…&state=….
      // PKCE не нужен: новый поток — классический Authorization Code Flow
      // с state-защитой CSRF (state в query-параметре, проверяется в callback).
      let url =
        `https://oauth.mail.ru/login?client_id=${encodeURIComponent(clientId)}` +
        `&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&scope=${encodeURIComponent('openid email profile')}`;
      return url;
    }
    default:
      return null;
  }
};

// Обмен authorization code на access token (VK) —
// https://oauth.vk.com/access_token возвращает access_token, user_id, email
export const exchangeVkCode = async (code: string) => {
  const redirectUri = process.env.VK_REDIRECT_URI || '';
  const url =
    `https://oauth.vk.com/access_token?client_id=${encodeURIComponent(process.env.VK_CLIENT_ID || '')}` +
    `&client_secret=${encodeURIComponent(process.env.VK_CLIENT_SECRET || '')}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}&code=${encodeURIComponent(code)}`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`VK token exchange failed: ${response.status}`);
  }

  const data = (await response.json()) as {
    access_token: string;
    user_id: number;
    email?: string;
    error?: string;
  };

  if (data.error || !data.access_token) {
    throw new Error(`VK token exchange error: ${data.error || 'no access_token'}`);
  }

  return {
    accessToken: data.access_token,
    providerId: String(data.user_id),
    email: data.email,
  };
};

// Обмен authorization code на access token (Mail.ru) —
// POST https://oauth.mail.ru/token (form-urlencoded).
// Домен переведён с connect.mail.ru на oauth.mail.ru (тик. 1796286638): OAuth-приложение
// зарегистрировано в новой консоли oauth.mail.ru, и legacy-эндпоинт authorize
// отвергал наш client_id («Не указано приложение» — скриншот владельца 08.12.2026).
// Token-эндпоинт должен быть того же издательства, что authorize и userinfo.
// codeVerifier — PKCE-верификатор: в новом потоке не участвует (authorize без
// code_challenge), параметр оставлен для явных вызовов с PKCE.
export const exchangeMailruCode = async (code: string, codeVerifier?: string) => {
  const body: Record<string, string> = {
    client_id: process.env.MAILRU_CLIENT_ID || '',
    client_secret: process.env.MAILRU_CLIENT_SECRET || '',
    grant_type: 'authorization_code',
    code,
    redirect_uri: process.env.MAILRU_REDIRECT_URI || '',
  };
  if (codeVerifier) body.code_verifier = codeVerifier;

  const response = await fetch('https://oauth.mail.ru/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });

  if (!response.ok) {
    // Тело ответа Mail.ru содержит причину (invalid_request / invalid_grant …),
    // без него причину падения цикла восстановить невозможно — тик. 1796286638
    // месяцами не мог её найти именно поэтому.
    const detail = await response.text().catch(() => '');
    throw new Error(`Mail.ru token exchange failed: ${response.status} ${detail.slice(0, 300)}`);
  }

  return (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    x_mailru_vid?: string;
    sub?: string;
    id_token?: string;
  };
};

/**
 * Идентификатор пользователя Mail.ru.
 *
 * Исторический контекст: legacy `connect.mail.ru` отдавал `x_mailru_vid`,
 * новый OIDC-ответ — `sub`, а `oauth.mail.ru/userinfo` — **`id`**.
 * Раньше читалось только `x_mailru_vid`, затем добавили `sub`/`user_id`;
 * на проде 08.12.2026 userinfo вернул профиль без этих полей — вход падал
 * с «нет идентификатора пользователя» (тик. 1796286638). `id` — первичный
 * ключ нового API, поэтому он идёт первым в списке кандидатов.
 */
export const resolveMailruProviderId = (data: {
  x_mailru_vid?: string | number;
  sub?: string | number;
  user_id?: string | number;
  id?: string | number;
}): string | undefined => {
  for (const candidate of [data.id, data.sub, data.user_id, data.x_mailru_vid]) {
    if (candidate !== undefined && candidate !== null && String(candidate).trim() !== '') {
      return String(candidate);
    }
  }
  return undefined;
};

/**
 * Достаёт `sub` из OIDC `id_token` (JWT): payload — второй сегмент
 * base64url. Подпись не проверяем: токен получен нашим сервером напрямую
 * от провайдера по TLS, а нам нужен только идентификатор. Нужен как
 * fallback, если userinfo вернул профиль без явного id-поля.
 */
export const subFromIdToken = (idToken?: string): string | undefined => {
  if (!idToken) return undefined;
  try {
    const payload = idToken.split('.')[1];
    if (!payload) return undefined;
    const json = Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    const parsed = JSON.parse(json) as { sub?: string | number };
    return parsed.sub !== undefined && parsed.sub !== null && String(parsed.sub).trim() !== ''
      ? String(parsed.sub)
      : undefined;
  } catch {
    return undefined;
  }
};

// Данные пользователя Mail.ru — GET https://oauth.mail.ru/userinfo
// Поля зависят от scope: `email` приходит только со scope=email, имя и фото —
// с profile (замер документации 05.12.2026).
export const getMailruUser = async (
  accessToken: string,
  tokenData?: { x_mailru_vid?: string; sub?: string; id_token?: string }
) => {
  const response = await fetch(
    `https://oauth.mail.ru/userinfo?access_token=${encodeURIComponent(accessToken)}`
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Mail.ru userinfo failed: ${response.status} ${detail.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    id?: string | number;
    email?: string;
    first_name?: string;
    last_name?: string;
    name?: string;
    image?: string;
    pic?: string;
    pic_big?: string;
    user_id?: string | number;
    x_mailru_vid?: string | number;
    sub?: string | number;
  };

  // Диагностика «причина не найдена» (тик. 1796286638): форма ответа нигде
  // не фиксировалась, из-за чего вход падал без объяснения. Логируем ТОЛЬКО
  // имена ключей (без значений — ни email, ни id в лог не попадают).
  console.log('[oauth.mailru] userinfo keys:', Object.keys(data).join(','));

  const providerId = resolveMailruProviderId({
    id: data.id,
    sub: data.sub ?? tokenData?.sub ?? subFromIdToken(tokenData?.id_token),
    user_id: data.user_id,
    x_mailru_vid: data.x_mailru_vid ?? tokenData?.x_mailru_vid,
  });
  if (!providerId) {
    // Ключи уже в логе выше — по ним видно, какое поле провайдер вернул.
    throw new Error(
      `Mail.ru userinfo: нет идентификатора пользователя (keys: ${Object.keys(data).join(',')})`
    );
  }

  return {
    providerId,
    email: data.email,
    username:
      data.name ||
      (data.first_name ? `${data.first_name} ${data.last_name || ''}`.trim() : undefined),
    avatarUrl: data.image || data.pic_big || data.pic || undefined,
  };
};

/**
 * Аватар провайдера подтягивается при КАЖДОМ OAuth-входе (требование 5
 * тик. 1796296946, решение Q4), но не перетирает аватар, загруженный
 * пользователем. Признак «загружен пользователем» — URL на нашем CDN
 * (загрузка идёт через POST /api/upload/avatar → cdnUrl()). Ссылки провайдеров
 * (avatars.yandex.net, *.imgsmail.ru) внешние, поэтому перезаписываются.
 *
 * Fail-safe: сбой обновления аватара не должен отменять успешный вход.
 */
export const syncOAuthAvatar = async (userId: string, avatarUrl?: string): Promise<void> => {
  if (!avatarUrl) return;
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    });
    if (!user || user.avatarUrl === avatarUrl) return;

    const cdnBase = paths.cdn.baseUrl;
    if (user.avatarUrl && user.avatarUrl.startsWith(cdnBase)) return;

    const now = BigInt(Math.floor(Date.now() / 1000));
    await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl, updatedAt: now },
    });
    await prisma.publicProfile.updateMany({
      where: { userId },
      data: { avatarUrl, updatedAt: now },
    });
  } catch (err) {
    console.warn('[oauth] Failed to sync provider avatar:', (err as Error).message);
  }
};

export const oauthLogin = async (input: OAuthLoginInput) => {
  let oAuthAccount = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerId: {
        provider: input.provider,
        providerId: input.providerId,
      },
    },
  });

  let user: any;

  if (oAuthAccount) {
    user = await prisma.user.findUnique({
      where: { id: oAuthAccount.userId },
      include: { twoFASecrets: true },
    });

    // P33: привязка есть, но пользователь неактивен (deleted/banned/suspended)
    // — вход отклоняем, как это делают login/refresh
    if (user && user.status !== 'active') {
      throw new OAuthAccountInactiveError(user.status);
    }
  } else if (input.email) {
    // P2002-фикс (живой вход Яндекс, 2026-09-20): пользователь с таким email
    // уже есть (зарегистрировался по email раньше) — ПРИВЯЗЫВАЕМ OAuth-аккаунт
    // к существующему пользователю, а не создаём дубликат (create падал на
    // @unique email). Email от провайдера верифицирован им самим — привязка
    // по email стандартна для OAuth.
    const existing = await prisma.user.findUnique({
      where: { email: normalizeEmail(input.email!) },
      include: { twoFASecrets: true },
    });

    // P33 (2026-09-21): НЕ привязываем и НЕ впускаем, если аккаунт неактивен
    // (deleted/banned/suspended) — иначе OAuth-вход тихо проходит под
    // удалённым/заблокированным аккаунтом с тем же email. Отказ, не привязка.
    if (existing && existing.status !== 'active') {
      throw new OAuthAccountInactiveError(existing.status);
    }

    if (existing) {
      await prisma.oAuthAccount.create({
        data: {
          userId: existing.id,
          provider: input.provider,
          providerId: input.providerId,
          accessToken: input.accessToken || null,
          refreshToken: input.refreshToken || null,
          expiresAt: input.expiresAt ? BigInt(input.expiresAt) : null,
          createdAt: BigInt(Math.floor(Date.now() / 1000)),
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      });
      user = existing;
    }
  }

  if (!user) {
    const passwordHash = crypto.randomBytes(32).toString('hex');

    // Первый пользователь через OAuth становится суперадминистратором,
    // если администраторов ещё нет (тик. 1795888510).
    const role = registrationRole(await countAdmins());

    // username @unique: логин провайдера может совпадать с существующим —
    // проверяем и добавляем суффикс (иначе create падает P2002)
    let username = input.username || undefined;
    if (username) {
      const taken = await prisma.user.findUnique({ where: { username } });
      if (taken) username = `${username}_${input.providerId.slice(0, 4)}`;
    }

    user = await prisma.user.create({
      data: {
        email: input.email ? normalizeEmail(input.email) : null,
        username,
        passwordHash,
        avatarUrl: input.avatarUrl || null,
        language: 'ru',
        status: 'active',
        role,
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
        balancePoints: REGISTRATION_BONUS,
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        oAuthAccounts: {
          create: {
            provider: input.provider,
            providerId: input.providerId,
            accessToken: input.accessToken || null,
            refreshToken: input.refreshToken || null,
            expiresAt: input.expiresAt ? BigInt(input.expiresAt) : null,
            createdAt: BigInt(Math.floor(Date.now() / 1000)),
            updatedAt: BigInt(Math.floor(Date.now() / 1000)),
          },
        },
        publicProfile: {
          create: {
            username: username || (input.email ? input.email.split('@')[0] : `user_${input.providerId.slice(0, 6)}`),
            displayName: username || input.email?.split('@')[0] || 'User',
          },
        },
      },
    });

    user = await prisma.user.findUnique({
      where: { id: user.id },
      include: { twoFASecrets: true },
    });
  }

  if (!user) {
    throw new Error('Пользователь не найден');
  }

  if (oAuthAccount) {
    await prisma.oAuthAccount.update({
      where: { id: oAuthAccount.id },
      data: {
        accessToken: input.accessToken || null,
        refreshToken: input.refreshToken || null,
        expiresAt: input.expiresAt ? BigInt(input.expiresAt) : null,
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });

    // Тик. 1796296946 (требование 5): вход через OAuth обновляет аватар.
    // Ранее аватар ставился только при первичном создании аккаунта.
    await syncOAuthAvatar(user.id, input.avatarUrl);
  }

  let oauthDeviceId: string | undefined;
  if (input.deviceInfo) {
    const device = await prisma.device.create({
      data: {
        userId: user.id,
        type: input.deviceInfo.type as any,
        name: input.deviceInfo.name || null,
        platform: input.deviceInfo.platform || null,
        lastIp: input.deviceInfo.lastIp || null,
        lastActive: BigInt(Math.floor(Date.now() / 1000)),
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
    oauthDeviceId = device.id;
  }

  // Тик. 1797932025: роль в JWT обязательна — adminOnly/superadminOnly и
  // hasAdminPermission читают её из токена. Без role админка получала 403
  // «Доступ разрешён только администраторам» у любого пользователя.
  // Тик. 1798490803: контекст сессии — устройство и IP для экрана «Мои устройства».
  const tokens = await generateTokens(
    user.id,
    user.email!,
    user.username || undefined,
    user.role,
    undefined,
    { deviceId: oauthDeviceId, ip: input.deviceInfo?.lastIp }
  );

  // Авто-вступление в новостной канал (идемпотентно, fail-safe)
  joinNewsChannel(user.id);

  return {
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      status: user.status,
      language: user.language,
      avatarUrl: user.avatarUrl,
      balancePoints: user.balancePoints,
      needs2FA: false,
    },
    tokens,
  };
};

// ============================================================
// 2FA управление
// ============================================================

interface Enable2FAInput {
  userId: string;
  method?: 'totp' | 'sms' | 'email';
}

export const enable2FA = async (input: Enable2FAInput) => {
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
  });

  if (!user) {
    throw new Error('Пользователь не найден');
  }

  const secret = generateTOTPSecret();
  const backupCodes = generateBackupCodes();

  await prisma.twoFASecret.upsert({
    where: { userId: user.id },
    update: {
      secret,
      backupCodes: JSON.stringify(backupCodes),
      method: (input.method || 'totp') as any,
      enabled: true,
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
    create: {
      userId: user.id,
      secret,
      backupCodes: JSON.stringify(backupCodes),
      method: (input.method || 'totp') as any,
      enabled: true,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  return {
    secret,
    qrCodeUrl: totpAuthUrl(secret, user.email || ''),
    backupCodes,
  };
};

interface Verify2FAEnableInput {
  userId: string;
  code: string;
}

export const verify2FAEnable = async (input: Verify2FAEnableInput) => {
  const twoFASecret = await prisma.twoFASecret.findUnique({
    where: { userId: input.userId },
  });

  if (!twoFASecret) {
    throw new Error('2FA не настроена');
  }

  const valid = verifyTOTP(twoFASecret.secret, input.code);
  if (!valid) {
    throw new Error('Неверный код подтверждения');
  }

  return { enabled: true };
};

interface Disable2FAInput {
  userId: string;
}

export const disable2FA = async (input: Disable2FAInput) => {
  await prisma.twoFASecret.upsert({
    where: { userId: input.userId },
    update: {
      enabled: false,
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
    create: {
      userId: input.userId,
      secret: '',
      backupCodes: '[]',
      method: 'totp',
      enabled: false,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  return { disabled: true };
};

// ============================================================
// Получение device info
// ============================================================

export const getUserDevices = async (userId: string) => {
  const devices = await prisma.device.findMany({
    where: { userId },
    orderBy: { lastActive: 'desc' },
  });
  return devices;
};

export const revokeDevice = async (userId: string, deviceId: string) => {
  const device = await prisma.device.findFirst({
    where: { id: deviceId, userId },
  });
  if (!device) {
    throw new Error('Устройство не найдено');
  }
  await prisma.device.delete({ where: { id: deviceId } });
  return { revoked: true };
};

// ============================================================
// Временный токен для WebSocket
// ============================================================

export const getWsToken = async (accessToken: string): Promise<string> => {
  try {
    const decoded = jwt.verify(accessToken, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as any;
    if (decoded.type !== 'access') {
      throw new Error('Invalid token type');
    }
    const wsPayload: Record<string, unknown> = { 
      userId: decoded.userId, 
      email: decoded.email, 
      username: decoded.username, 
      role: decoded.role, 
      type: 'access',
      ws: true,
    };
    return jwt.sign(wsPayload, env.JWT_ACCESS_SECRET, { expiresIn: 300 });
  } catch {
    throw new Error('Invalid access token');
  }
};
