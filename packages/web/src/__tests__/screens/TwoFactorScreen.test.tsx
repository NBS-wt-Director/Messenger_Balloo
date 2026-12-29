// Тесты экрана подтверждения входа (13-значный код) — тик. 1795101593.
// Проверяем: автоотправку кода при открытии, подсказку канала, ввод ровно
// 13 цифр, вызов verify2FA с email и повторную отправку.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const send2FACode = vi.fn().mockResolvedValue({ channel: 'email', expiresIn: 300, message: '' });
const verify2FA = vi.fn().mockResolvedValue({ success: true });
// Тик. 1798490800: setup-сценарий — enable2FA отдаёт qrCodeUrl (otpauth://),
// включение подтверждается отдельным verify2FAEnable (/2fa/verify-enable).
const enable2FA = vi.fn().mockResolvedValue({
  qrCodeUrl:
    'otpauth://totp/Balloo Messenger:user@test.balloo.ru?secret=AABBCCDDEE&issuer=Balloo Messenger&algorithm=SHA1&digits=6&period=30',
  secret: 'AABBCCDDEE',
  backupCodes: ['AAAA-1111', 'BBBB-2222'],
});
const verify2FAEnable = vi.fn().mockResolvedValue({ enabled: true });

vi.mock('@/services/api', () => ({
  api: {
    send2FACode: (...args: unknown[]) => send2FACode(...args),
    verify2FA: (...args: unknown[]) => verify2FA(...args),
    enable2FA: (...args: unknown[]) => enable2FA(...args),
    verify2FAEnable: (...args: unknown[]) => verify2FAEnable(...args),
  },
}));

vi.mock('@/components/chrome/AppTopbar', () => ({
  AppTopbar: ({ title }: { title: string }) => <div data-testid="topbar">{title}</div>,
}));

vi.mock('@/components/chrome/AppFooter', () => ({
  AppFooter: () => <div data-testid="footer" />,
}));

import TwoFactorScreen from '../../screens/auth/TwoFactorScreen';

function renderLogin(email = 'user@test.balloo.ru') {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/two-factor', state: { email } }]}>
      <TwoFactorScreen />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  send2FACode.mockResolvedValue({ channel: 'email', expiresIn: 300, message: '' });
});

describe('TwoFactorScreen (login, 13-значный код)', () => {
  it('при открытии автоматически запрашивает код на email из state', async () => {
    renderLogin('user@test.balloo.ru');
    await waitFor(() => expect(send2FACode).toHaveBeenCalledWith('user@test.balloo.ru'));
    expect(await screen.findByText(/Мы отправили код на user@test.balloo.ru/)).toBeInTheDocument();
  });

  it('показывает push-подсказку, если сервер выбрал канал push', async () => {
    send2FACode.mockResolvedValue({ channel: 'push', expiresIn: 300, message: '' });
    renderLogin();
    expect(await screen.findByText(/доверенное устройство/)).toBeInTheDocument();
  });

  it('кнопка «Подтвердить» активна только при 13 цифрах', async () => {
    renderLogin();
    const input = screen.getByTestId('twofa-code') as HTMLInputElement;
    const submit = screen.getByTestId('twofa-submit') as HTMLButtonElement;

    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: '123456789012' } });
    expect(submit).toBeDisabled();

    fireEvent.change(input, { target: { value: '1234567890123' } });
    expect(input.value).toBe('1234567890123');
    expect(submit).not.toBeDisabled();
  });

  it('не пропускает нецифровые символы и обрезает до 13', async () => {
    renderLogin();
    const input = screen.getByTestId('twofa-code') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ab12 34-567890123456' } });
    expect(input.value).toBe('1234567890123');
  });

  it('по «Подтвердить» шлёт verify2FA с кодом и email', async () => {
    renderLogin('user@test.balloo.ru');
    const input = screen.getByTestId('twofa-code');
    fireEvent.change(input, { target: { value: '1234567890123' } });
    fireEvent.click(screen.getByTestId('twofa-submit'));

    await waitFor(() =>
      expect(verify2FA).toHaveBeenCalledWith('1234567890123', 'user@test.balloo.ru')
    );
  });

  it('после отправки кнопка повторной отправки уходит в обратный отсчёт (disabled)', async () => {
    renderLogin();
    await waitFor(() => expect(send2FACode).toHaveBeenCalledTimes(1));
    const resend = await screen.findByTestId('twofa-resend');
    expect(resend).toBeDisabled();
    expect(resend.textContent).toMatch(/Отправить снова \(\d+\)/);
  });
});

// Тик. 1798490800: setup-сценарий включения 2FA.
describe('TwoFactorScreen (setup, включение 2FA)', () => {
  function renderSetup() {
    return render(
      <MemoryRouter initialEntries={['/settings/2fa']}>
        <TwoFactorScreen mode="setup" />
      </MemoryRouter>
    );
  }

  beforeEach(() => {
    enable2FA.mockResolvedValue({
      qrCodeUrl:
        'otpauth://totp/Balloo Messenger:user@test.balloo.ru?secret=AABBCCDDEE&issuer=Balloo Messenger&algorithm=SHA1&digits=6&period=30',
      secret: 'AABBCCDDEE',
      backupCodes: ['AAAA-1111', 'BBBB-2222'],
    });
    verify2FAEnable.mockResolvedValue({ enabled: true });
  });

  it('по «Создать QR-код» рисует настоящий QR (svg из otpauth URL), не canvas-заглушку', async () => {
    renderSetup();
    fireEvent.click(screen.getByText('Создать QR-код'));
    await waitFor(() => expect(enable2FA).toHaveBeenCalledTimes(1));
    const img = await screen.findByTestId('twofa-qr');
    // Старая заглушка давала data:image/png с canvas (случайный узор);
    // настоящий QR — SVG, построенный из otpauth://-URL (viewBox с модулями).
    const src = img.getAttribute('src') || '';
    expect(src).toContain('data:image/svg+xml');
    expect(decodeURIComponent(src)).toContain('<svg');
    expect(src).not.toContain('image/png');
  });

  it('показывает секрет для ручного ввода', async () => {
    renderSetup();
    fireEvent.click(screen.getByText('Создать QR-код'));
    expect(await screen.findByText('AABBCCDDEE')).toBeInTheDocument();
  });

  it('подтверждение кода зовёт verify2FAEnable и показывает backup-коды', async () => {
    renderSetup();
    fireEvent.click(screen.getByText('Создать QR-код'));
    await screen.findByTestId('twofa-qr');
    fireEvent.click(screen.getByText('Далее →'));

    const input = screen.getByPlaceholderText('000 000');
    fireEvent.change(input, { target: { value: '123456' } });
    fireEvent.click(screen.getByText('Подтвердить'));

    await waitFor(() => expect(verify2FAEnable).toHaveBeenCalledWith('123456'));
    // verify-код для входа (/2fa/verify) в setup-режиме не вызывается.
    expect(verify2FA).not.toHaveBeenCalled();
    expect(await screen.findByText(/2FA успешно включена/)).toBeInTheDocument();
    expect(screen.getByText('AAAA-1111')).toBeInTheDocument();
    expect(screen.getByText('BBBB-2222')).toBeInTheDocument();
  });
});
