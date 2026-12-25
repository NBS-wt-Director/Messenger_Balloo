// Тик. 1798208484 — PermissionRequestModal: форма прав, которую вызывает
// функция при нехватке права; недостающее право выделяется рамкой.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  checkAllPermissions: vi.fn(),
  requestPermission: vi.fn(),
}));

vi.mock('@/services/permissions', () => ({
  checkAllPermissions: (...a: any[]) => h.checkAllPermissions(...a),
  requestPermission: (...a: any[]) => h.requestPermission(...a),
  permissionFailureMessage: () => null,
}));

import { PermissionRequestModal } from '@/components/PermissionRequestModal';
import { usePermissionRequestStore } from '@/store/permissionRequestStore';

const permission = { name: 'microphone', label: 'Микрофон', purpose: 'Голосовые сообщения' };

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  usePermissionRequestStore.getState().close();
  h.requestPermission.mockResolvedValue('granted');
});

describe('PermissionRequestModal (тик. 1798208484)', () => {
  it('открывается и выделяет недостающее право рамкой', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'prompt' }]);
    render(<PermissionRequestModal />);
    usePermissionRequestStore.getState().openRequest(['microphone']);

    const dialog = await waitFor(() => {
      const d = document.querySelector('[role="dialog"][aria-label="Права приложения"]');
      if (!d) throw new Error('нет диалога');
      return d as HTMLElement;
    });
    const missing = dialog.querySelector('[data-missing="true"]');
    expect(missing).not.toBeNull();
    expect(missing?.textContent).toContain('Микрофон');
  });

  it('кнопка «Разрешить» вызывает requestPermission', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'prompt' }]);
    render(<PermissionRequestModal />);
    usePermissionRequestStore.getState().openRequest(['microphone']);

    const btn = await waitFor(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Разрешить');
      if (!b) throw new Error('нет кнопки');
      return b as HTMLElement;
    });
    fireEvent.click(btn);
    await waitFor(() => expect(h.requestPermission).toHaveBeenCalledWith('microphone'));
  });

  it('закрытие сбрасывает форму', async () => {
    h.checkAllPermissions.mockResolvedValue([{ permission, state: 'prompt' }]);
    render(<PermissionRequestModal />);
    usePermissionRequestStore.getState().openRequest(['microphone']);

    const closeBtn = await waitFor(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent === 'Закрыть');
      if (!b) throw new Error('нет кнопки');
      return b as HTMLElement;
    });
    fireEvent.click(closeBtn);
    await waitFor(() =>
      expect(
        document.querySelector('[role="dialog"][aria-label="Права приложения"]')
      ).toBeNull()
    );
  });
});
