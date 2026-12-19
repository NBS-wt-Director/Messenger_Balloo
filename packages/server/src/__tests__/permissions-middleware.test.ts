/**
 * Unit tests for middleware/permissions.ts — requireAdminPermission (ticket
 * 1797603512: 7 new admin modules, granted by superadmin only).
 *
 * The middleware is invoked directly with fake req/res/next — no DB and no
 * HTTP server. `@prisma/client` is mocked, so the real hasAdminPermission
 * logic runs: superadmin bypasses the check, admin is resolved against the
 * admin_permissions row (mocked findUnique).
 */

// Mock handle assigned per test before the middleware runs. The name starts
// with `mock` so jest.mock hoisting allows the closure reference below.
let mockFindUnique: jest.Mock;

jest.mock('@prisma/client', () => {
  const base: Record<string, unknown> = {
    adminPermission: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  };
  // Lenient proxy for any other delegate: modules only construct the client
  // at import time, but a stray delegate access must not crash the suite.
  const instance = new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return new Proxy(() => Promise.resolve(null), {
        get: () => () => Promise.resolve(null),
      });
    },
  });
  return {
    __esModule: true,
    PrismaClient: jest.fn(() => instance),
  };
});

import { requireAdminPermission } from '../middleware/permissions';

type FakeUser = { id: string; email: string; role?: string };

type FakeRes = {
  statusCode: number;
  body: any;
  status(code: number): FakeRes;
  json(payload: any): FakeRes;
};

function makeRes(): FakeRes {
  const res: any = { statusCode: 0, body: null };
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload: any) => {
    res.body = payload;
    return res;
  };
  return res as FakeRes;
}

// Runs the middleware; the fake `next` marks the allowed path with 200,
// mirroring a downstream route handler. `findUniqueImpl` overrides the
// admin_permissions row lookup (default: a bare jest.fn() -> undefined).
async function run(code: string, user?: FakeUser, findUniqueImpl?: jest.Mock) {
  mockFindUnique = findUniqueImpl ?? jest.fn();
  const req = user ? ({ user } as any) : ({} as any);
  const res = makeRes();
  let nextCalled = false;
  const next = () => {
    nextCalled = true;
    res.status(200).json({ ok: true });
  };
  await requireAdminPermission(code)(req as any, res as any, next as any);
  return { res, nextCalled };
}

const superadmin: FakeUser = { id: 'u-super', email: 'super@test.balloo', role: 'superadmin' };
const admin: FakeUser = { id: 'u-admin', email: 'admin@test.balloo', role: 'admin' };
const plainUser: FakeUser = { id: 'u-user', email: 'user@test.balloo', role: 'user' };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('requireAdminPermission (ticket 1797603512 modules)', () => {
  it('no user -> 401', async () => {
    const { res, nextCalled } = await run('chats.read', undefined);
    expect(res.statusCode).toBe(401);
    expect(nextCalled).toBe(false);
  });

  it('superadmin passes every module without a DB lookup -> 200', async () => {
    for (const code of [
      'chats.read',
      'chats.moderate',
      'stories.moderate',
      'calls.read',
      'payments.read',
      'invites.read',
      'devices.read',
    ]) {
      const { res, nextCalled } = await run(code, superadmin);
      expect(res.statusCode).toBe(200);
      expect(nextCalled).toBe(true);
    }
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it('admin with the module in admin_permissions -> 200', async () => {
    const find = jest
      .fn()
      .mockResolvedValue({ permissions: ['chats.read', 'calls.read'] });
    const { res, nextCalled } = await run('chats.read', admin, find);
    expect(nextCalled).toBe(true);
    expect(res.statusCode).toBe(200);
    expect(find).toHaveBeenCalledWith({ where: { userId: 'u-admin' } });
  });

  it('admin without the module (no row) -> 403 permission_required', async () => {
    const find = jest.fn().mockResolvedValue(null);
    const { res, nextCalled } = await run('payments.read', admin, find);
    expect(res.statusCode).toBe(403);
    expect(nextCalled).toBe(false);
    expect(res.body).toMatchObject({
      error: 'Forbidden',
      code: 'permission_required',
      module: 'payments.read',
    });
  });

  it('admin with an empty permissions list -> 403', async () => {
    const find = jest.fn().mockResolvedValue({ permissions: [] });
    const { res, nextCalled } = await run('devices.read', admin, find);
    expect(res.statusCode).toBe(403);
    expect(nextCalled).toBe(false);
  });

  it('admin granted only other modules -> 403 for the missing one', async () => {
    const find = jest.fn().mockResolvedValue({ permissions: ['reactions.manage'] });
    const { res, nextCalled } = await run('invites.read', admin, find);
    expect(res.statusCode).toBe(403);
    expect(nextCalled).toBe(false);
  });

  it('plain user -> 403 without a DB lookup', async () => {
    const { res, nextCalled } = await run('chats.read', plainUser);
    expect(res.statusCode).toBe(403);
    expect(nextCalled).toBe(false);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});