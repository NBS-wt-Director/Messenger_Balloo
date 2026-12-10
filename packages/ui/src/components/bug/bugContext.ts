// bugContext.ts — сборщик техснимка для канала «Сообщить о баге»
// (тик. 1796805236; в @balloo/ui с тик. 1796900310, чтобы канал работал в
// каждом SPA-узле, а не только в web).
//
// Буферы пишутся ПОСТОЯННО, а не по клику на кнопку: ошибка или запрос,
// случившиеся ДО открытия формы, иначе в отчёт не попадут — а именно они
// чаще всего и объясняют баг.
//
// Персональных данных здесь нет: маршрут обрезается до шаблона, query
// вырезается, id заменяются. Текст ошибок прогоняется через sanitizeText
// ещё в форме (и повторно на сервере).

import { sanitizeText, sanitizeUrl } from '@balloo/shared';

const MAX_ERRORS = 20;
const MAX_REQUESTS = 20;

export interface CapturedError {
  kind: 'error' | 'unhandledrejection' | 'console.error' | 'console.warn';
  message: string;
  source?: string;
  line?: number;
  column?: number;
  at: number;
}

export interface CapturedRequest {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  at: number;
}

const errors: CapturedError[] = [];
const requests: CapturedRequest[] = [];

let installed = false;

const pushCapped = <T>(list: T[], item: T, max: number): void => {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
};

const pickMessage = (value: unknown): string => {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value).slice(0, 500);
  } catch {
    return String(value);
  }
};

/**
 * Установить перехваты. Идемпотентно: повторный вызов ничего не делает
 * (StrictMode дублирует эффекты — не должно давать двойных записей).
 */
export function installBugContext(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  window.addEventListener('error', (event) => {
    pushCapped(
      errors,
      {
        kind: 'error',
        message: sanitizeText(pickMessage(event.error ?? event.message)).slice(0, 800),
        source: event.filename ? sanitizeUrl(event.filename) : undefined,
        line: event.lineno || undefined,
        column: event.colno || undefined,
        at: Date.now(),
      },
      MAX_ERRORS
    );
  });

  window.addEventListener('unhandledrejection', (event) => {
    pushCapped(
      errors,
      {
        kind: 'unhandledrejection',
        message: sanitizeText(pickMessage(event.reason)).slice(0, 800),
        at: Date.now(),
      },
      MAX_ERRORS
    );
  });

  // console.error/warn — перехватываем поверх исходных, не ломая их вывода.
  (['error', 'warn'] as const).forEach((level) => {
    const original = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      pushCapped(
        errors,
        {
          kind: `console.${level}` as CapturedError['kind'],
          message: sanitizeText(args.map(pickMessage).join(' ')).slice(0, 800),
          at: Date.now(),
        },
        MAX_ERRORS
      );
      original(...args);
    };
  });

  // fetch: только метод, путь без query и статус. Тело запроса не трогаем.
  if (typeof window.fetch === 'function') {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const started = Date.now();
      const method =
        init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET');
      const rawUrl =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const safeUrl = sanitizeUrl(rawUrl);
      try {
        const response = await originalFetch(input, init);
        pushCapped(
          requests,
          { method, url: safeUrl, status: response.status, durationMs: Date.now() - started, at: Date.now() },
          MAX_REQUESTS
        );
        return response;
      } catch (error) {
        pushCapped(
          requests,
          { method, url: safeUrl, status: 0, durationMs: Date.now() - started, at: Date.now() },
          MAX_REQUESTS
        );
        throw error;
      }
    };
  }
}

/**
 * Маршрут для отчёта: hash-путь без query и без id-сегментов.
 * `#/chat?userId=cm…` → `/chat`; `#/profile/vasya` → `/profile`: имени в
 * техснимке не нужно, только экран.
 */
export function currentRouteForReport(): string {
  if (typeof window === 'undefined') return '/';
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const path = hash.split('?')[0] || '/';
  return path
    .split('/')
    .map((seg, index) => {
      if (index === 0) return seg;
      if (/^[a-z0-9]{20,}$/i.test(seg) || /^\d{6,}$/.test(seg)) return ':id';
      if (index === 2 && /^[^/]+$/.test(seg)) return ':id'; // /profile/<username>
      return seg;
    })
    .join('/');
}

/** Версия клиента: sha сборки из Vite (фолбэк — неизвестно). */
function appVersion(): string | null {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string> }).env;
    return env?.VITE_APP_VERSION ?? env?.VITE_BUILD_SHA ?? null;
  } catch {
    return null;
  }
}

function describeBrowser(ua: string): { browser: string; os: string } {
  const browser =
    /Edg\//.test(ua) ? 'Edge'
      : /OPR\//.test(ua) ? 'Opera'
        : /Firefox\//.test(ua) ? 'Firefox'
          : /Chrome\//.test(ua) ? 'Chrome'
            : /Safari\//.test(ua) ? 'Safari'
              : 'unknown';
  const versionMatch =
    ua.match(/Edg\/(\d+)/) ??
    ua.match(/OPR\/(\d+)/) ??
    ua.match(/Firefox\/(\d+)/) ??
    ua.match(/Chrome\/(\d+)/) ??
    ua.match(/Version\/(\d+)/);
  const os =
    /Windows NT/.test(ua) ? 'Windows'
      : /Android/.test(ua) ? 'Android'
        : /(iPhone|iPad|iPod)/.test(ua) ? 'iOS'
          : /Mac OS X/.test(ua) ? 'macOS'
            : /Linux/.test(ua) ? 'Linux'
              : 'unknown';
  return {
    browser: versionMatch ? `${browser} ${versionMatch[1]}` : browser,
    os,
  };
}

export interface BugClientMeta extends Record<string, unknown> {}

/** Окружение — то, что обычно выпрашивают в переписке («а какой браузер?»). */
export function collectClientMeta(
  isAuthenticated: boolean,
  /** Узел экосистемы: web, admin, features, history, download, desktop… */
  node?: string
): BugClientMeta {
  const nav = (typeof navigator === 'undefined' ? {} : navigator) as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; downlink?: number; saveData?: boolean };
  };
  const ua = nav.userAgent ?? '';
  const { browser, os } = describeBrowser(ua);

  return {
    node: node ?? null,
    browser,
    os,
    userAgent: sanitizeText(ua).slice(0, 300),
    platform: nav.platform ?? null,
    language: nav.language ?? null,
    timezoneOffsetMin: new Date().getTimezoneOffset(),
    viewport: typeof window === 'undefined' ? null : `${window.innerWidth}x${window.innerHeight}`,
    screen: typeof window === 'undefined' ? null : `${window.screen.width}x${window.screen.height}`,
    dpr: typeof window === 'undefined' ? null : window.devicePixelRatio,
    hardwareConcurrency: nav.hardwareConcurrency ?? null,
    deviceMemory: nav.deviceMemory ?? null,
    connection: nav.connection
      ? {
          effectiveType: nav.connection.effectiveType ?? null,
          downlink: nav.connection.downlink ?? null,
          saveData: nav.connection.saveData ?? null,
        }
      : null,
    online: nav.onLine ?? null,
    cookiesEnabled: nav.cookieEnabled ?? null,
    displayMode:
      typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches
        ? 'standalone'
        : 'browser',
    route: currentRouteForReport(),
    referrerHost:
      typeof document !== 'undefined' && document.referrer
        ? (() => {
            try {
              return new URL(document.referrer).hostname;
            } catch {
              return null;
            }
          })()
        : null,
    appVersion: appVersion(),
    isAuthenticated,
  };
}

/** Последние ошибки и запросы + тайминги — уже обезличенные. */
export function collectTechInfo(): Record<string, unknown> {
  const perf =
    typeof performance !== 'undefined'
      ? {
          ttfbMs: Math.round(performance.timing?.responseStart
            ? performance.timing.responseStart - performance.timing.navigationStart
            : 0),
          domContentLoadedMs: Math.round(performance.timing?.domContentLoadedEventEnd
            ? performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart
            : 0),
          loadMs: Math.round(performance.timing?.loadEventEnd
            ? performance.timing.loadEventEnd - performance.timing.navigationStart
            : 0),
        }
      : null;

  const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;

  return {
    errors: errors.slice(-MAX_ERRORS),
    requests: requests.slice(-MAX_REQUESTS),
    timings: perf,
    usedJSHeapSize: memory?.usedJSHeapSize ?? null,
    serviceWorker:
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker.controller?.state ?? 'none'
        : 'unsupported',
  };
}