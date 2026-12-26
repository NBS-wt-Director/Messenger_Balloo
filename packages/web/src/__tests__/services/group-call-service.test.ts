// Тик. 1798281147 — групповой звонок: маппинг ответа сервера в стор.
// Сервер отдаёт startedAt в unix-СЕКундах (Call.startedAt — BigInt), а экран
// считает таймер как Date.now() - startedAt (миллисекунды): без перевода
// таймер показывал абсурдные значения.

import { describe, it, expect, vi, beforeEach } from 'vitest';

const startGroupCallApi = vi.fn();
const getGroupCallApi = vi.fn();
vi.mock('@/services/api', () => ({
  api: {
    startGroupCall: (...args: unknown[]) => startGroupCallApi(...args),
    getGroupCall: (...args: unknown[]) => getGroupCallApi(...args),
  },
}));

import { startGroupCall, refreshGroupCall } from '@/services/groupCallService';
import { useGroupCallStore } from '@/store/groupCallStore';

const STARTED_SEC = 1798280000; // unix-секунды, как их отдаёт сервер

const view = {
  id: 'g1',
  chatId: 'chat-1',
  type: 'audio',
  status: 'ongoing',
  initiatorId: 'u1',
  startedAt: STARTED_SEC,
  participants: [
    { userId: 'u1', displayName: 'Я', isMuted: false, videoOn: false, joinedAt: STARTED_SEC },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  useGroupCallStore.getState().reset();
});

describe('groupCallService — startedAt: секунды сервера → миллисекунды стора', () => {
  it('startGroupCall приводит startedAt к миллисекундам', async () => {
    startGroupCallApi.mockResolvedValue({ call: view });

    const res = await startGroupCall('chat-1', 'audio');

    expect(res.ok).toBe(true);
    expect(useGroupCallStore.getState().active?.startedAt).toBe(STARTED_SEC * 1000);
  });

  it('refreshGroupCall (WS-события/возврат на экран) — тот же перевод', async () => {
    getGroupCallApi.mockResolvedValue({ call: view });

    await refreshGroupCall('g1');

    expect(useGroupCallStore.getState().active?.startedAt).toBe(STARTED_SEC * 1000);
  });

  it('без startedAt — текущее время (таймер не «уезжает»)', async () => {
    getGroupCallApi.mockResolvedValue({ call: { ...view, startedAt: undefined } });
    const before = Date.now();

    await refreshGroupCall('g1');

    const startedAt = useGroupCallStore.getState().active?.startedAt ?? 0;
    expect(startedAt).toBeGreaterThanOrEqual(before);
    expect(startedAt).toBeLessThanOrEqual(Date.now());
  });
});
