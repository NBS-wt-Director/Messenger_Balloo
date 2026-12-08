/**
 * Тикет 1796646000 S14 — push при приложении в фоне (серверная половина).
 *
 * Разведка показала три дефекта, из-за которых «push в фоне» не работал:
 *  1. presence: пока у клиента открыт WS, roomManager.isUserOnline() === true,
 *     и messageService НЕ слал VAPID-push — даже когда вкладка скрыта и
 *     показать сообщение нечем. Клиент теперь шлёт presence.update(away) по
 *     visibilitychange, поэтому статус «отошёл» должен выключать «онлайн»
 *     (иначе push так и не уходит).
 *  2. payload не содержал url/tag: клик по уведомлению не вёл в чат, а
 *     несколько сообщений складывались в стену одинаковых уведомлений.
 *  3. протухшая подписка (404/410) оставалась в БД навсегда — «мёртвый»
 *     endpoint гонялся в никуда при каждом новом сообщении.
 */
import webpush from 'web-push';
import { PrismaClient } from '@prisma/client';
import { registerTestUser } from './helpers';
import { RoomManager } from '../ws/room-manager';

const env = require('../config/env').env;
const dbUrl: string = env.DATABASE_URL;
const pooledUrl = `${dbUrl}${dbUrl.includes('?') ? '&' : '?'}connection_limit=2`;

const prisma = new PrismaClient({ datasources: { db: { url: pooledUrl } } });

const ENV_KEYS = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const;
const savedEnv: Record<string, string | undefined> = {};

type PushModule = typeof import('../services/pushService');

const VALID_KEYS = webpush.generateVAPIDKeys();

/**
 * Копия pushService под нужные VAPID-ключи.
 *
 * Грузится ОДИН раз на конфигурацию и кешируется: каждая изолированная
 * загрузка модуля создаёт СВОЙ `new PrismaClient()` на верхнем уровне, и
 * снаружи к нему не подступиться (его нельзя $disconnect). В полном прогоне
 * (--runInBand файлы идут последовательно в одном процессе) такие пулы
 * копились бы на каждый тест и отбирали соединения у следующих suites.
 */
const cache = new Map<string, { mod: PushModule; wp: typeof webpush }>();

const pushServiceWith = (config: 'valid' | 'none'): { mod: PushModule; wp: typeof webpush } => {
  const cached = cache.get(config);
  if (cached) return cached;

  if (config === 'valid') {
    process.env.VAPID_PUBLIC_KEY = VALID_KEYS.publicKey;
    process.env.VAPID_PRIVATE_KEY = VALID_KEYS.privateKey;
    process.env.VAPID_SUBJECT = 'mailto:admin@balloo.su';
  } else {
    for (const key of ENV_KEYS) delete process.env[key];
  }

  let mod!: PushModule;
  let wp!: typeof webpush;
  jest.isolateModules(() => {
    wp = require('web-push');
    mod = require('../services/pushService');
  });
  const loaded = { mod, wp };
  cache.set(config, loaded);
  return loaded;
};

beforeAll(() => {
  for (const key of ENV_KEYS) savedEnv[key] = process.env[key];
});

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

afterAll(async () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  await prisma.$disconnect();
});

describe('presence: «отошёл» больше не считается активным (S14)', () => {
  it('после presence.update(away) isUserOnline() === false → push уходит', () => {
    const rm = new RoomManager();
    try {
      rm.setUserPresence('u-bg', 'bg-user', 'online');
      expect(rm.isUserOnline('u-bg')).toBe(true);

      // Именно этот переход делает клиент при document.visibilityState='hidden'
      rm.setUserPresence('u-bg', 'bg-user', 'away');
      expect(rm.isUserOnline('u-bg')).toBe(false);

      // Возврат на вкладку — снова активен, push снова не нужен
      rm.setUserPresence('u-bg', 'bg-user', 'online');
      expect(rm.isUserOnline('u-bg')).toBe(true);
    } finally {
      rm.stop();
    }
  });
});

describe('buildMessagePushPayload — переход и группировка (S14)', () => {
  it('url ведёт прямо в чат (hash-роутер), tag группирует по чату', () => {
    const { mod } = pushServiceWith('valid');
    const payload = mod.buildMessagePushPayload({
      title: 'Анна',
      body: 'Привет',
      chatId: 'chat-77',
      messageId: 'msg-99',
      senderId: 'user-1',
    });

    expect(payload.url).toBe('/#/chat/chat-77');
    expect(payload.tag).toBe('chat:chat-77');
    expect(payload.icon).toBeTruthy();
    expect(payload.data).toMatchObject({ chatId: 'chat-77', messageId: 'msg-99' });
  });
});

describe('sendVapidPush — исходы отправки (S14)', () => {
  const SUB = { endpoint: 'https://push.example.com/x', keys: { p256dh: 'p', auth: 'a' } };

  it('успех → sent', async () => {
    const { mod, wp } = pushServiceWith('valid');
    expect(mod.isVapidReady()).toBe(true);
    jest.spyOn(wp, 'sendNotification').mockResolvedValue({} as any);

    await expect(mod.sendVapidPush(SUB, { title: 't', body: 'b' })).resolves.toBe('sent');
  });

  it('410 Gone → expired (подписку надо удалить)', async () => {
    const { mod, wp } = pushServiceWith('valid');
    jest.spyOn(wp, 'sendNotification').mockRejectedValue({ statusCode: 410 });

    await expect(mod.sendVapidPush(SUB, { title: 't', body: 'b' })).resolves.toBe('expired');
  });

  it('404 → expired', async () => {
    const { mod, wp } = pushServiceWith('valid');
    jest.spyOn(wp, 'sendNotification').mockRejectedValue({ statusCode: 404 });

    await expect(mod.sendVapidPush(SUB, { title: 't', body: 'b' })).resolves.toBe('expired');
  });

  it('иная ошибка (5xx/сеть) → skipped, подписку НЕ удаляем', async () => {
    const { mod, wp } = pushServiceWith('valid');
    jest.spyOn(wp, 'sendNotification').mockRejectedValue({ statusCode: 503 });

    await expect(mod.sendVapidPush(SUB, { title: 't', body: 'b' })).resolves.toBe('skipped');
  });

  it('VAPID не настроен → skipped без обращения к web-push', async () => {
    const { mod, wp } = pushServiceWith('none');
    expect(mod.isVapidReady()).toBe(false);
    const send = jest.spyOn(wp, 'sendNotification');

    await expect(mod.sendVapidPush(SUB, { title: 't', body: 'b' })).resolves.toBe('skipped');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('sendVapidPushToUsers — чистка протухших подписок (S14)', () => {
  it('410 на endpoint → запись удаляется из БД', async () => {
    const user = await registerTestUser();
    const endpoint = `https://push.example.com/expired/${user.id}`;

    await prisma.pushSubscription.create({
      data: { userId: user.id, endpoint, p256dh: 'p', auth: 'a' },
    });

    const { mod, wp } = pushServiceWith('valid');
    const send = jest.spyOn(wp, 'sendNotification').mockRejectedValue({ statusCode: 410 });

    await mod.sendVapidPushToUsers([user.id], { title: 't', body: 'b' });

    expect(send).toHaveBeenCalledTimes(1);
    const left = await prisma.pushSubscription.findMany({ where: { userId: user.id } });
    expect(left).toHaveLength(0);
  });

  it('временная ошибка (503) → подписка остаётся', async () => {
    const user = await registerTestUser();
    const endpoint = `https://push.example.com/keep/${user.id}`;

    await prisma.pushSubscription.create({
      data: { userId: user.id, endpoint, p256dh: 'p', auth: 'a' },
    });

    const { mod, wp } = pushServiceWith('valid');
    jest.spyOn(wp, 'sendNotification').mockRejectedValue({ statusCode: 503 });

    await mod.sendVapidPushToUsers([user.id], { title: 't', body: 'b' });

    const left = await prisma.pushSubscription.findMany({ where: { userId: user.id } });
    expect(left).toHaveLength(1);

    await prisma.pushSubscription.deleteMany({ where: { userId: user.id } });
  });
});
