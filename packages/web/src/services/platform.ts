// Платформа клиента (тик. 1798105300, решение владельца 24.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
//
// Формат идентификатора: `kind-browser-os` для web/pwa, `desktop-electron`
// для Electron. Примеры: `web-chrome-android`, `pwa-safari-ios`,
// `desktop-electron`.
//
// MVP2 — вывод платформы в UI/админке; MVP3 — платное отключение или
// искусственная подмена отображаемой платформы (решение §35 п.7).

export type PlatformKind = 'web' | 'pwa' | 'desktop';
export type PlatformOs = 'android' | 'ios' | 'windows' | 'macos' | 'linux' | 'unknown';
export type PlatformBrowser = 'chrome' | 'safari' | 'firefox' | 'edge' | 'yandex' | 'opera' | 'unknown';

/** Приложение открыто как установленная PWA (standalone / iOS standalone). */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as any).standalone === true
  );
}

export function detectOs(ua: string): PlatformOs {
  const s = ua.toLowerCase();
  if (/android/.test(s)) return 'android';
  if (/iphone|ipad|ipod/.test(s)) return 'ios';
  if (/windows/.test(s)) return 'windows';
  if (/mac os x|macintosh/.test(s)) return 'macos';
  if (/linux/.test(s)) return 'linux';
  return 'unknown';
}

export function detectBrowser(ua: string): PlatformBrowser {
  const s = ua.toLowerCase();
  // Порядок важен: Chromium-браузеры содержат в UA и «Chrome/», и «Safari/».
  if (/yabrowser/.test(s)) return 'yandex';
  if (/opr\//.test(s)) return 'opera';
  if (/edg\//.test(s)) return 'edge';
  if (/firefox|fxios/.test(s)) return 'firefox';
  if (/chrome|crios/.test(s)) return 'chrome';
  if (/safari/.test(s)) return 'safari';
  return 'unknown';
}

/** Мобильное устройство (Android / iOS) — для предложения установки PWA. */
export function isMobileDevice(ua?: string): boolean {
  const s = (ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')).toLowerCase();
  return /android|iphone|ipad|ipod/.test(s);
}

export function detectPlatform(
  ua?: string,
  standalone: boolean = isStandalonePwa()
): string {
  const userAgent = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (/electron/i.test(userAgent)) return 'desktop-electron';
  const kind: PlatformKind = standalone ? 'pwa' : 'web';
  return `${kind}-${detectBrowser(userAgent)}-${detectOs(userAgent)}`;
}
