// Тик. 1796458062 D — экран профиля.
// Покрывает: «Дата регистрации» из me.createdAt (была literal «1 января 2026»),
// поле «Никнейм» и показ 409 «ник занят» вместо silent fail.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent, screen } from '@testing-library/react';
import { renderScreen } from '../helpers/screenTestUtils';

// Класс нужен, чтобы `err instanceof ApiError` в экране работал на моке.
const h = vi.hoisted(() => {
  class ApiError extends Error {
    status?: number;
    transient: boolean;
    constructor(message: string, status?: number, transient = false) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.transient = transient;
    }
  }
  return {
    ApiError,
    getMe: vi.fn(),
    updateMe: vi.fn(),
    updateUser: vi.fn(),
    getMyDevices: vi.fn(),
    getBlockedUsers: vi.fn(),
    getAccounts: vi.fn(),
  };
});

vi.mock('@/services/api', () => ({
  ApiError: h.ApiError,
  api: {
    getMe: (...args: any[]) => h.getMe(...args),
    updateMe: (...args: any[]) => h.updateMe(...args),
    getMyDevices: (...args: any[]) => h.getMyDevices(...args),
    getBlockedUsers: (...args: any[]) => h.getBlockedUsers(...args),
    getAccounts: (...args: any[]) => h.getAccounts(...args),
  },
}));

vi.mock('@/store/authStore', () => {
  const state = {
    user: { id: 'u1', username: 'old_nick', displayName: 'Анна', language: 'ru' },
    updateUser: (...args: any[]) => h.updateUser(...args),
    setLanguage: () => {},
    logout: () => {},
  };
  return {
    useAuthStore: Object.assign((selector?: (s: any) => any) => (selector ? selector(state) : state), {
      getState: () => state,
    }),
  };
});

import ProfileScreen from '@/screens/profile/ProfileScreen';

/**
 * Поле по подписи: в экране `<label class="form-label">` не связан с input через
 * htmlFor/id, поэтому label-*-запросы не работают — идём через .form-group.
 */
function fieldByLabel(container: HTMLElement, label: string): HTMLInputElement {
  const labelEl = Array.from(container.querySelectorAll('label.form-label')).find(
    (l) => l.textContent?.trim() === label,
  );
  if (!labelEl) throw new Error(`label not found: ${label}`);
  const field = labelEl.parentElement?.querySelector('input, textarea') as HTMLInputElement;
  if (!field) throw new Error(`field not found for label: ${label}`);
  return field;
}

const meResponse = () => ({
  id: 'u1',
  username: 'old_nick',
  statusText: 'На работе',
  birthDate: '1990-05-14',
  // BigInt уходит строкой (сериализатор app.ts:75) — 14.03.2025
  createdAt: '1741910400',
  publicProfile: { username: 'old_nick', displayName: 'Анна', bio: null },
  profile: { bio: 'Тест', website: '' },
});

describe('ProfileScreen: дата регистрации, ник, статус (тик. 1796458062 D)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getMe.mockResolvedValue(meResponse());
    h.updateMe.mockResolvedValue({ user: {}, publicProfile: {} });
    h.getMyDevices.mockResolvedValue({ devices: [] });
    h.getBlockedUsers.mockResolvedValue({ blocked: [] });
    h.getAccounts.mockResolvedValue({ accounts: [] });
  });

  it('показывает реальную дату регистрации вместо «1 января 2026»', async () => {
    const { container } = renderScreen(<ProfileScreen />);

    let regField = fieldByLabel(container, 'Дата регистрации');
    await waitFor(() => expect(regField.value).toContain('2025'));
    expect(regField.value).not.toBe('1 января 2026');
    expect(regField.disabled).toBe(true);
  });

  it('подтягивает ник, статус и дату рождения из /users/me', async () => {
    const { container } = renderScreen(<ProfileScreen />);

    await waitFor(() => expect(h.getMe).toHaveBeenCalled());
    await waitFor(() => expect(fieldByLabel(container, 'Никнейм').value).toBe('old_nick'));

    expect(fieldByLabel(container, 'Статус').value).toBe('На работе');
    expect(fieldByLabel(container, 'Дата рождения').value).toBe('1990-05-14');
  });

  it('сохраняет ник, статус и дату рождения через PUT /users/me', async () => {
    const { container } = renderScreen(<ProfileScreen />);

    await waitFor(() => expect(fieldByLabel(container, 'Никнейм').value).toBe('old_nick'));
    fireEvent.change(fieldByLabel(container, 'Никнейм'), { target: { value: 'new_nick' } });
    fireEvent.change(fieldByLabel(container, 'Статус'), { target: { value: 'Свободен' } });

    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    await waitFor(() => expect(h.updateMe).toHaveBeenCalled());
    expect(h.updateMe.mock.calls[0][0]).toMatchObject({
      username: 'new_nick',
      statusText: 'Свободен',
      birthDate: '1990-05-14',
    });
    await waitFor(() => expect(h.updateUser).toHaveBeenCalledWith(
      expect.objectContaining({ username: 'new_nick' }),
    ));
  });

  it('409 от сервера показывается как «никнейм уже занят»', async () => {
    h.updateMe.mockRejectedValue(new h.ApiError('Username уже занят', 409));

    const { container } = renderScreen(<ProfileScreen />);

    await waitFor(() => expect(fieldByLabel(container, 'Никнейм').value).toBe('old_nick'));
    fireEvent.change(fieldByLabel(container, 'Никнейм'), { target: { value: 'taken_nick' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));

    expect(await screen.findByText('Этот никнейм уже занят')).toBeTruthy();
  });
});
