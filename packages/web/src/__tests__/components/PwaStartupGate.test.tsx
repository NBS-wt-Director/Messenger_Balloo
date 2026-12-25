// Тик. 1798105300 — PwaStartupGate: проверка прав при запуске и предложение
// установки PWA на мобильном (решение владельца 24.12.2026, §35).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  checkAllPermissions: vi.fn(),
  requestPermission: vi.fn(),
  isMobileDevice: vi.fn(),
  isStandalonePwa: vi.fn(),
}));

vi.mock('@/services/permissions', () => ({
  WEB_PERMISSIONS: [{ name: 'notifications', label: 'Уведомления', purpose: 'Сообщения' }],
  checkAllPermissions: (...a: any[]) => h.checkAllPermissions(...a),
  requestPermission: (...a: any[]) => h.requestPermission(...a),
  permissionFailureMessage: (name: string, state: string) =>
    state === 'busy' ? `${name} занят другим устройством.` : null,
}));

vi.mock('@/services/platform', () => ({
  isMobileDevice: (...a: any[]) => h.isMobileDevice(...a),
  isStandalonePwa: (...a: any[]) => h.isStandalonePwa(...a),
}));

import { PwaStartupGate } from '@/components/PwaStartupGate';

const permission = { name: 'notifications', label: 'Уведомления', purpose: 'Сообщения' };

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  h.isMobileDevice.mockReturnValue(false);
  h.isStandalonePwa.mockReturnValue(false);
  h.requestPermission.mockResolvedValue('granted');
});

describe('PwaStartupGate (тик. 1798105300)', () => {
  it('показывает модалку прав при невыданном праве и запрашивает по кнопке', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'prompt' }]);
    const { getByRole, queryByRole } = render(<PwaStartupGate />);

    await waitFor(() => expect(getByRole('dialog', { name: 'Права приложения' })).toBeTruthy());
    expect(queryByRole('dialog', { name: 'Установить приложение' })).toBeNull();

    fireEvent.click(getByRole('button', { name: 'Разрешить' }));
    await waitFor(() =>
      expect(h.requestPermission).toHaveBeenCalledWith('notifications')
    );
  });

  it('не показывает модалку прав, если всё выдано', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'granted' }]);
    const { queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(h.checkAllPermissions).toHaveBeenCalled());
    expect(queryByRole('dialog', { name: 'Права приложения' })).toBeNull();
  });

  it('на мобильном предлагает установить PWA один раз', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'granted' }]);
    h.isMobileDevice.mockReturnValue(true);
    h.isStandalonePwa.mockReturnValue(false);

    const { getByRole, queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(getByRole('dialog', { name: 'Установить приложение' })).toBeTruthy());

    fireEvent.click(getByRole('button', { name: 'Не сейчас' }));
    await waitFor(() =>
      expect(queryByRole('dialog', { name: 'Установить приложение' })).toBeNull()
    );
    expect(localStorage.getItem('balloo-pwa-install-dismissed')).toBe('1');
  });

  it('после отказа предложение установки не повторяется', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'granted' }]);
    h.isMobileDevice.mockReturnValue(true);
    h.isStandalonePwa.mockReturnValue(false);
    localStorage.setItem('balloo-pwa-install-dismissed', '1');

    const { queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(h.checkAllPermissions).toHaveBeenCalled());
    expect(queryByRole('dialog', { name: 'Установить приложение' })).toBeNull();
  });

  it('в установленной PWA предложение не показывается', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'granted' }]);
    h.isMobileDevice.mockReturnValue(true);
    h.isStandalonePwa.mockReturnValue(true);

    const { queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(h.checkAllPermissions).toHaveBeenCalled());
    expect(queryByRole('dialog', { name: 'Установить приложение' })).toBeNull();
  });

  // Тик. 1798208484: окно при запуске только для нерешённых прав.
  it('не показывает окно, если все права решены (denied)', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'denied' }]);
    const { queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(h.checkAllPermissions).toHaveBeenCalled());
    expect(queryByRole('dialog', { name: 'Права приложения' })).toBeNull();
  });

  it('не показывает окно повторно, если право уже показано при запуске', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'prompt' }]);
    const { unmount, findByRole } = render(<PwaStartupGate />);
    await findByRole('dialog', { name: 'Права приложения' });
    unmount();

    // Второй запуск: право уже в balloo-permissions-shown → окно не показываем.
    const { queryByRole } = render(<PwaStartupGate />);
    await waitFor(() => expect(h.checkAllPermissions).toHaveBeenCalledTimes(2));
    expect(queryByRole('dialog', { name: 'Права приложения' })).toBeNull();
  });
});
