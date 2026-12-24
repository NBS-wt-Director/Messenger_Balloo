// Тик. 1798105300 — определение платформы PWA (решение владельца
// 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
import { describe, it, expect } from 'vitest';
import {
  detectPlatform,
  detectOs,
  detectBrowser,
  isMobileDevice,
} from '@/services/platform';

const UA_ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const UA_IOS_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_ELECTRON =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Balloo/1.0.0 Chrome/120.0.0.0 Electron/28.0.0 Safari/537.36';

describe('platform: detectPlatform (тик. 1798105300)', () => {
  it('web-chrome-android для мобильного Chrome', () => {
    expect(detectPlatform(UA_ANDROID_CHROME, false)).toBe('web-chrome-android');
    expect(detectOs(UA_ANDROID_CHROME)).toBe('android');
    expect(detectBrowser(UA_ANDROID_CHROME)).toBe('chrome');
  });

  it('pwa-safari-ios для установленной PWA на iOS', () => {
    expect(detectPlatform(UA_IOS_SAFARI, true)).toBe('pwa-safari-ios');
    expect(detectOs(UA_IOS_SAFARI)).toBe('ios');
    expect(detectBrowser(UA_IOS_SAFARI)).toBe('safari');
  });

  it('desktop-electron для Electron', () => {
    expect(detectPlatform(UA_ELECTRON, false)).toBe('desktop-electron');
  });

  it('isMobileDevice различает мобильные и десктоп', () => {
    expect(isMobileDevice(UA_ANDROID_CHROME)).toBe(true);
    expect(isMobileDevice(UA_IOS_SAFARI)).toBe(true);
    expect(isMobileDevice(UA_ELECTRON)).toBe(false);
  });
});
