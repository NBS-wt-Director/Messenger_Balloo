// Тик. 1798105300 — права браузера/PWA (решение владельца 24.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  WEB_PERMISSIONS,
  queryPermission,
  requestPermission,
  permissionFailureMessage,
} from '@/services/permissions';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('permissions: список прав и запросы (тик. 1798105300)', () => {
  it('список прав содержит 5 прав из решения владельца', () => {
    expect(WEB_PERMISSIONS.map((p) => p.name)).toEqual([
      'notifications',
      'microphone',
      'camera',
      'geolocation',
      'clipboard-read',
    ]);
  });

  it('queryPermission(notifications): prompt по умолчанию, granted после выдачи', async () => {
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission: vi.fn().mockResolvedValue('granted'),
    });
    expect(await queryPermission('notifications')).toBe('prompt');
    expect(await requestPermission('notifications')).toBe('granted');

    vi.stubGlobal('Notification', { permission: 'granted' });
    expect(await queryPermission('notifications')).toBe('granted');
  });

  it('requestPermission(microphone): granted при успешном getUserMedia', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    expect(await requestPermission('microphone')).toBe('granted');
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(stop).toHaveBeenCalled();
  });

  it('requestPermission(camera): denied при NotAllowedError', async () => {
    const err = Object.assign(new Error('denied'), { name: 'NotAllowedError' });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(err) },
    });
    expect(await requestPermission('camera')).toBe('denied');
  });

  // Тик. 1798197418: занятое устройство — не «запрещено».
  it('requestPermission(camera): busy при NotReadableError (устройство занято)', async () => {
    const err = Object.assign(new Error('Could not start video source'), {
      name: 'NotReadableError',
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(err) },
    });
    expect(await requestPermission('camera')).toBe('busy');
    expect(permissionFailureMessage('camera', 'busy')).toContain('занят');
  });

  it('requestPermission(microphone): busy при TrackStartError', async () => {
    const err = Object.assign(new Error('track start failed'), { name: 'TrackStartError' });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(err) },
    });
    expect(await requestPermission('microphone')).toBe('busy');
  });
});
