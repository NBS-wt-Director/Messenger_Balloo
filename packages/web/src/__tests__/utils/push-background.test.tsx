// Тикет 1796646000 S14 — push при приложении в фоне.
//
// Причина появления: push-уведомление в фоне не доходило по трём разрывам.
//  1. PresenceProvider держал WS открытым, сервер считал пользователя
//     «онлайн» (roomManager.isUserOnline) и НЕ слал VAPID-push, хотя
//     скрытая вкладка ничего показать не могла.
//  2. Rотация endpoint браузером не перевыпускалась: sw.js умеет только
//     попросить страницу, слушателя сообщения на стороне приложения не было.
//  3. notificationclick всегда делал focus() первого окна (условие
//     `client.url.includes('/')` истинно для любого URL) — клик по
//     уведомлению не переносил в чат, о котором сообщили.
//
// Пункт 3 проверяется по исходнику sw.js: в jsdom нет ServiceWorkerGlobalScope,
// и единственный честный способ проверить обработчик — что файл компилируется
// и содержит нужный контракт (тот же приём, что в sw.test.ts тик. 1795152410).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// ── Мок авторизации: PresenceProvider подключает сокет только для войти ──
vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

// ── Мок WebSocket: как в chat-realtime.test.ts (открыт, пишет send в массив) ──
class MockWebSocket {
  static OPEN = 1;
  readyState = 1;
  sent: any[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(public url: string) {
    sockets.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

let sockets: MockWebSocket[] = [];

/** visibilityState в jsdom недоступен для записи — подменяем геттер. */
let visibility = 'visible';
function setVisibility(state: 'visible' | 'hidden') {
  visibility = state;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  sockets = [];
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ token: 'ws-token' }) })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PresenceProvider — статус при скрытой вкладке (S14)', () => {
  it('уход в фон → presence.update(away): сервер перестаёт считать пользователя активным', async () => {
    const { PresenceProvider } = await import('@/components/providers/PresenceProvider');
    render(<PresenceProvider>{null}</PresenceProvider>);

    await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
    const sock = sockets[sockets.length - 1];
    sock.onopen?.();

    setVisibility('hidden');

    await waitFor(() =>
      expect(sock.sent).toContainEqual({ type: 'presence.update', status: 'away' })
    );
  });

  it('возврат на вкладку → presence.update(online): push снова не нужен', async () => {
    const { PresenceProvider } = await import('@/components/providers/PresenceProvider');
    render(<PresenceProvider>{null}</PresenceProvider>);

    await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
    const sock = sockets[sockets.length - 1];
    sock.onopen?.();

    setVisibility('hidden');
    setVisibility('visible');

    await waitFor(() =>
      expect(sock.sent).toContainEqual({ type: 'presence.update', status: 'online' })
    );
  });

  it('сокет поднялся при уже скрытой вкладке — сразу сообщает away', async () => {
    const { PresenceProvider } = await import('@/components/providers/PresenceProvider');
    // Скрываем ДО монтирования: onopen обязан отправить away без visibilitychange
    visibility = 'hidden';
    render(<PresenceProvider>{null}</PresenceProvider>);

    await waitFor(() => expect(sockets.length).toBeGreaterThan(0));
    const sock = sockets[sockets.length - 1];
    sock.onopen?.();

    await waitFor(() =>
      expect(sock.sent).toContainEqual({ type: 'presence.update', status: 'away' })
    );
  });
});

// ============================================================
// Перевыпуск push-подписки по сообщению от Service Worker
// ============================================================

const mockSubscription = {
  endpoint: 'https://push.example.com/rotated',
  keys: { p256dh: 'p', auth: 'a' },
  toJSON() {
    return { endpoint: this.endpoint, keys: this.keys };
  },
};

const mockPushManager = {
  subscribe: vi.fn().mockResolvedValue(mockSubscription),
  getSubscription: vi.fn().mockResolvedValue(null),
};

let swMessageHandler: ((event: MessageEvent) => void) | null = null;
const mockPost = vi.fn().mockResolvedValue({});

describe('listenForPushResubscribe — ответ на pushsubscriptionchange (S14)', () => {
  beforeEach(() => {
    swMessageHandler = null;
    mockPost.mockResolvedValue({});
    mockPushManager.subscribe.mockResolvedValue(mockSubscription);

    Object.defineProperty(window, 'location', {
      value: { hostname: 'balloo.su' },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, 'Notification', {
      value: { permission: 'granted', requestPermission: vi.fn().mockResolvedValue('granted') },
      writable: true,
      configurable: true,
    });
    (window as any).PushManager = class {};
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve({ pushManager: mockPushManager }),
        addEventListener: (_: string, h: (e: MessageEvent) => void) => {
          swMessageHandler = h;
        },
        removeEventListener: () => {
          swMessageHandler = null;
        },
      },
      writable: true,
      configurable: true,
    });
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BPublicVapidKeyTest1234567890abcdefghij');
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('сообщение push:resubscribe → новая подписка и POST на сервер', async () => {
    const { listenForPushResubscribe } = await import('@/service-worker-registration');
    listenForPushResubscribe(mockPost as any);

    expect(swMessageHandler).toBeTypeOf('function');
    swMessageHandler!({ data: { type: 'push:resubscribe' } } as MessageEvent);

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/api/devices/browser-push', {
        endpoint: mockSubscription.endpoint,
        keys: mockSubscription.keys,
      })
    );
  });

  it('чужие сообщения SW игнорируются', async () => {
    const { listenForPushResubscribe } = await import('@/service-worker-registration');
    listenForPushResubscribe(mockPost as any);

    swMessageHandler!({ data: { type: 'something:else' } } as MessageEvent);
    await Promise.resolve();

    expect(mockPost).not.toHaveBeenCalled();
  });

  it('отписка прекращает слушателя', async () => {
    const { listenForPushResubscribe } = await import('@/service-worker-registration');
    const dispose = listenForPushResubscribe(mockPost as any);

    dispose();
    expect(swMessageHandler).toBeNull();
  });
});

// ============================================================
// sw.js — клик по уведомлению и перевыпуск подписки
// ============================================================

const swSrc = readFileSync(path.resolve(__dirname, '../../../public/sw.js'), 'utf8');

describe('public/sw.js — переход по клику и ротация подписки (S14)', () => {
  it('клик ведёт на адрес уведомления, а не просто focus первого окна', () => {
    // Регрессия: `if (client.url.includes('/'))` было истиной для любого окна,
    // поэтому data.url не использовался вовсе (проверяем именно код, а не
    // пояснение к нему — текст условия намеренно остался в комментарии).
    expect(swSrc).not.toMatch(/if\s*\(\s*client\.url\.includes\(/);
    expect(swSrc).toContain('event.notification.data?.url');
    expect(swSrc).toContain('client.navigate(');
  });

  it('есть обработчик pushsubscriptionchange, просящий страницу перевыпустить подписку', () => {
    expect(swSrc).toContain("addEventListener('pushsubscriptionchange'");
    expect(swSrc).toContain("'push:resubscribe'");
  });

  it('push показывает уведомление с заголовком из payload (фон — только SW)', () => {
    expect(swSrc).toContain('showNotification');
    expect(swSrc).toContain("addEventListener('push'");
  });
});
