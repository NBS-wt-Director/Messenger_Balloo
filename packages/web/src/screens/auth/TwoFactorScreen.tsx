// Two Factor Screen — экран двухфакторной аутентификации
// Макет: mockups/balloo-su/two-factor.html
// Два сценария:
// 1. Вход с 2FA (ввод TOTP кода после логина)
// 2. Настройка 2FA в настройках (QR + verification + backup codes)

import React, { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import QRCodeLib from 'qrcode';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/services/api';
import { CodeInput } from '@/components/auth/CodeInput';
import { PageChrome } from '@/components/chrome/PageChrome';

// Длина кода входа — 13 цифр (тик. 1795101593): приходит push'ом на доверенное
// устройство или письмом на email.
const LOGIN_CODE_LENGTH = 13;

type TwoFactorMode = 'login' | 'setup' | 'disable';

interface TwoFactorScreenProps {
  mode?: TwoFactorMode;
}

function TwoFactorScreen({ mode = 'login' }: TwoFactorScreenProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const setUser = useAuthStore((s) => s.setUser);
  const updateUser = useAuthStore((s) => s.updateUser);

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Вход по коду (тик. 1795101593): email приходит из LoginScreen (state),
  // канал доставки (push/email) определяет сервер.
  const emailFromState = ((location.state as { email?: string } | null)?.email) || '';
  const [codeChannel, setCodeChannel] = useState<'push' | 'email' | null>(null);
  const [sending, setSending] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  // Setup mode state
  // Тик. 1798490800: сервер отдаёт otpauth://-URL (`qrCodeUrl`); QR кодируем
  // на клиенте через `qrcode` (SVG — работает и в jsdom-тестах).
  const [otpauthUrl, setOtpauthUrl] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [showBackupCodes, setShowBackupCodes] = useState(false);

  // Disable mode state
  const [disablePassword, setDisablePassword] = useState('');

  // Отправка кода входа (13 цифр): сервер сам выбирает канал — push на
  // доверенное устройство или email (тик. 1795101593).
  const sendCode = useCallback(async () => {
    if (!emailFromState) return;
    setSending(true);
    setError('');
    try {
      const res = await api.send2FACode(emailFromState);
      setCodeChannel(res.channel);
      setResendIn(30);
    } catch (e: any) {
      setError(e?.message || 'Не удалось отправить код');
    } finally {
      setSending(false);
    }
  }, [emailFromState]);

  // Автоотправка при открытии экрана входа
  useEffect(() => {
    if (mode === 'login' && emailFromState) {
      sendCode();
    }
  }, [mode, emailFromState, sendCode]);

  // Таймер повторной отправки
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // Настоящий QR из otpauth://-URL (тик. 1798490800): раньше на экране была
  // canvas-заглушка со случайным узором, которую сканеры не читали.
  // Кодируем SVG через `qrcode` — тот же паттерн, что в screens/auth/AddDeviceScreen.tsx.
  useEffect(() => {
    if (!otpauthUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCodeLib.toString(otpauthUrl, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    })
      .then((svg) => {
        if (!cancelled) setQrDataUrl(`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [otpauthUrl]);

  // Setup 2FA
  const handleEnable2FA = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.enable2FA();
      setOtpauthUrl(data.qrCodeUrl);
      setSecret(data.secret);
      setBackupCodes(data.backupCodes);
      setStep(2);
    } catch (err: any) {
      setError(err.message || 'Ошибка включения 2FA');
    } finally {
      setLoading(false);
    }
  };

  // Verify 2FA code
  const handleVerify = async () => {
    const expectedLength = mode === 'login' ? LOGIN_CODE_LENGTH : 6;
    if (code.length !== expectedLength) {
      setError(mode === 'login' ? 'Введите 13-значный код' : 'Введите 6-значный код');
      return;
    }

    setLoading(true);
    setError('');
    try {
      if (mode === 'login') {
        // Вход: verify-код на /2fa/verify (13-значный код входа).
        await api.verify2FA(code, emailFromState);
        navigate('/chat', { replace: true });
      } else if (mode === 'setup') {
        // Тик. 1798490800: включение подтверждается на /2fa/verify-enable
        // (ранее setup звал /2fa/verify — эндпоинт входа — и включение
        // физически не завершалось). Backup-коды приходят из /2fa/enable.
        const res = await api.verify2FAEnable(code);
        if (res.enabled) {
          updateUser({ isTwoFAEnabled: true });
          setStep(4);
        }
      }
    } catch (err: any) {
      setError(err.message || 'Неверный код');
    } finally {
      setLoading(false);
    }
  };

  // Disable 2FA
  const handleDisable2FA = async () => {
    if (!disablePassword.trim()) {
      setError('Введите пароль для подтверждения');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await api.disable2FA(disablePassword);
      updateUser({ isTwoFAEnabled: false });
      setSuccess('2FA отключена');
      setTimeout(() => navigate('/settings', { replace: true }), 1500);
    } catch (err: any) {
      setError(err.message || 'Ошибка отключения 2FA');
    } finally {
      setLoading(false);
    }
  };

  // Regenerate backup codes
  const handleRegenerateCodes = () => {
    // In real app, call API
    const newCodes = Array.from({ length: 10 }, () =>
      Math.random().toString(36).substring(2, 6).toUpperCase() +
      '-' +
      Math.random().toString(36).substring(2, 6).toUpperCase()
    );
    setBackupCodes(newCodes);
  };

  // Copy backup code to clipboard
  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
  };

  if (mode === 'login') {
    // Login 2FA screen — simple TOTP input
    // Тик. DBG___-web-chrome-scroll-regress: общий каркас (шапка + левая панель
    // + подвал) даёт PageChrome; прокрутка — внутри .auth-container.
    return (
      <PageChrome title="Двухфакторная аутентификация">
        <div className="auth-container">
        <div className="auth-card">
          {/* Title */}
          <div
            style={{
              width: '64px',
              height: '64px',
              margin: '0 auto 16px',
              clipPath: 'var(--octagon-clip)',
              background: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '32px',
            }}
          >
            🔐
          </div>
          <h1 className="auth-title">Подтверждение входа</h1>
          <p className="auth-subtitle">
            {codeChannel === 'push'
              ? 'Мы отправили код на ваше доверенное устройство (push-уведомление)'
              : codeChannel === 'email'
                ? `Мы отправили код на ${emailFromState || 'ваш email'}`
                : sending
                  ? 'Отправляем код…'
                  : 'Введите код подтверждения входа'}
          </p>

          {/* Code input — 13 цифр */}
          <div className="form-group">
            <label className="form-label" htmlFor="twofa-code">13-значный код</label>
            <input
              id="twofa-code"
              data-testid="twofa-code"
              type="text"
              inputMode="numeric"
              className="form-input"
              placeholder="0000000000000"
              maxLength={LOGIN_CODE_LENGTH}
              style={{
                textAlign: 'center',
                fontSize: '18px',
                letterSpacing: '4px',
                fontFamily: 'monospace',
              }}
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value.replace(/\s/g, '').replace(/[^0-9]/g, '').slice(0, LOGIN_CODE_LENGTH)
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleVerify();
              }}
              autoFocus
            />
          </div>

          {/* Error */}
          {error && (
            <p className="text-sm" style={{ color: 'var(--danger)', marginBottom: '12px', textAlign: 'center' }}>
              {error}
            </p>
          )}

          {/* Submit */}
          <button
            data-testid="twofa-submit"
            className="btn btn--primary btn--block"
            onClick={handleVerify}
            disabled={loading || code.length !== LOGIN_CODE_LENGTH}
            style={{ opacity: loading || code.length !== LOGIN_CODE_LENGTH ? 0.6 : 1 }}
          >
            {loading ? 'Проверка...' : 'Подтвердить'}
          </button>

          <div className="divider" />

          {/* Resend */}
          <p className="text-center text-sm text-secondary mb-3">
            Не пришёл код?
          </p>
          <button
            type="button"
            data-testid="twofa-resend"
            className="btn btn--secondary btn--block"
            onClick={sendCode}
            disabled={sending || resendIn > 0 || !emailFromState}
            style={{ opacity: sending || resendIn > 0 || !emailFromState ? 0.6 : 1 }}
          >
            {sending ? 'Отправляем…' : resendIn > 0 ? `Отправить снова (${resendIn})` : 'Отправить код снова'}
          </button>

          <div className="divider" />

          {/* Backup code */}
          <p className="text-center text-xs text-muted">
            Есть backup-код или TOTP-код? Введите его в поле выше — сервер примет любой из них.
          </p>
        </div>
        </div>
      </PageChrome>
    );
  }

  if (mode === 'disable') {
    // Disable 2FA screen
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h1 className="auth-title" style={{ color: 'var(--danger)' }}>Отключение 2FA</h1>
          <p className="auth-subtitle">
            Отключение 2FA снизит безопасность аккаунта
          </p>

          <div className="form-group">
            <label className="form-label">Пароль для подтверждения</label>
            <input
              type="password"
              className="form-input"
              placeholder="••••••••"
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="text-sm" style={{ color: 'var(--danger)', marginBottom: '12px' }}>
              {error}
            </p>
          )}
          {success && (
            <p className="text-sm" style={{ color: 'var(--accent)', marginBottom: '12px' }}>
              {success}
            </p>
          )}

          <button
            className="btn btn--danger btn--block"
            onClick={handleDisable2FA}
            disabled={loading}
            style={{ opacity: loading ? 0.6 : 1 }}
          >
            {loading ? 'Отключение...' : 'Отключить 2FA'}
          </button>

          <div className="divider" />

          <button
            className="btn btn--tertiary btn--block"
            onClick={() => navigate('/settings')}
          >
            ← Назад к настройкам
          </button>
        </div>
      </div>
    );
  }

  // Setup 2FA screen (in settings)
  return (
    <div className="auth-container">
      <div className="auth-card" style={{ maxWidth: '520px' }}>
        <h1 className="auth-title">🔐 Двухфакторная аутентификация</h1>
        <p className="auth-subtitle">
          Защитите аккаунт с помощью TOTP-кода из приложения-аутентификатора
        </p>

        {/* Status card */}
        <div
          className="card mb-6"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '16px',
            background: 'var(--bg-glass)',
            backdropFilter: 'blur(var(--blur))',
            border: '1px solid var(--border-color)',
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              clipPath: 'var(--octagon-clip)',
              background: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '24px',
            }}
          >
            🔐
          </div>
          <div style={{ flex: 1 }}>
            <div className="font-bold" style={{ color: 'var(--text-primary)' }}>
              {step >= 4 ? '2FA включена' : 'Настройка 2FA'}
            </div>
            <div className="text-sm text-secondary">
              Коды обновляются каждые 30 секунд
            </div>
          </div>
          <span
            className="chip chip--accent"
            style={{
              padding: '4px 12px',
              fontSize: '12px',
              borderRadius: '4px',
              background: step >= 4 ? 'var(--accent)' : 'var(--bg-tertiary)',
              color: step >= 4 ? '#fff' : 'var(--text-secondary)',
            }}
          >
            {step >= 4 ? 'Активна' : 'Не активна'}
          </span>
        </div>

        {/* Step 1: Enable 2FA */}
        {step === 1 && (
          <div>
            <div className="section-title">Шаг 1. Включите двухфакторную аутентификацию</div>
            <div className="card mb-6" style={{ padding: '16px' }}>
              <p className="text-sm text-secondary mb-4">
                Нажмите кнопку ниже, чтобы создать QR-код и секретный ключ
              </p>
              <button
                className="btn btn--primary btn--block"
                onClick={handleEnable2FA}
                disabled={loading}
                style={{ opacity: loading ? 0.6 : 1 }}
              >
                {loading ? 'Создание...' : 'Создать QR-код'}
              </button>
            </div>
          </div>
        )}

        {/* Step 2: QR Code */}
        {step === 2 && otpauthUrl && (
          <div>
            <div className="section-title">Шаг 2. Отсканируйте QR-код</div>
            <div className="card mb-6" style={{ textAlign: 'center' }}>
              <div
                style={{
                  width: '200px',
                  height: '200px',
                  margin: '0 auto 16px',
                  background: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {qrDataUrl ? (
                  <img
                    data-testid="twofa-qr"
                    src={qrDataUrl}
                    alt="QR Code"
                    style={{ width: '180px', height: '180px' }}
                  />
                ) : (
                  <span style={{ color: '#000', fontSize: '12px', padding: '8px' }}>
                    Не удалось построить QR — введите секрет вручную
                  </span>
                )}
              </div>
              {secret && (
                <>
                  <div className="text-sm text-secondary mb-2">
                    Или введите секрет вручную:
                  </div>
                  <code
                    style={{
                      display: 'block',
                      padding: '10px',
                      background: 'var(--bg-tertiary)',
                      color: 'var(--accent)',
                      fontSize: '13px',
                      letterSpacing: '1px',
                      fontFamily: 'monospace',
                    }}
                  >
                    {secret}
                  </code>
                </>
              )}
            </div>
            <button
              className="btn btn--primary btn--block mb-4"
              onClick={() => setStep(3)}
            >
              Далее →
            </button>
          </div>
        )}

        {/* Step 3: Verify code */}
        {step === 3 && (
          <div>
            <div className="section-title">Шаг 3. Введите код из приложения</div>
            <div className="card mb-6">
              <CodeInput
                value={code}
                onChange={setCode}
                maxLength={6}
                placeholder="000 000"
                autoFocus
              />
              {error && (
                <p className="text-sm" style={{ color: 'var(--danger)', marginTop: '8px', textAlign: 'center' }}>
                  {error}
                </p>
              )}
              <button
                className="btn btn--primary btn--block mt-4"
                onClick={handleVerify}
                disabled={loading || code.length !== 6}
                style={{ opacity: loading || code.length !== 6 ? 0.6 : 1 }}
              >
                {loading ? 'Проверка...' : 'Подтвердить'}
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Backup codes */}
        {step === 4 && (
          <div>
            <div className="section-title">Шаг 4. Backup-коды</div>
            <div className="card mb-6">
              <div className="text-sm text-secondary mb-4">
                Сохраните эти коды в надёжном месте. Каждый можно использовать один раз.
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '8px',
                  fontFamily: 'monospace',
                  marginBottom: '16px',
                }}
              >
                {backupCodes.slice(0, 6).map((bc, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px',
                      background: 'var(--bg-tertiary)',
                      color: 'var(--text-primary)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                    onClick={() => handleCopyCode(bc)}
                    title="Нажмите, чтобы скопировать"
                  >
                    <span>{bc}</span>
                    <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>📋</span>
                  </div>
                ))}
              </div>
              <div className="text-xs text-muted mt-4">
                Сохраните все 10 кодов в безопасном месте
              </div>
              <button
                className="btn btn--secondary btn--sm mt-4"
                onClick={handleRegenerateCodes}
              >
                🔄 Перегенерировать коды
              </button>
            </div>

            {/* Done */}
            <div className="card" style={{ padding: '16px', borderLeft: '4px solid var(--accent)' }}>
              <p className="text-sm" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                ✅ 2FA успешно включена!
              </p>
              <button
                className="btn btn--primary btn--block mt-4"
                onClick={() => navigate('/settings', { replace: true })}
              >
                Готово
              </button>
            </div>
          </div>
        )}

        {/* Disable section */}
        {step >= 4 && (
          <>
            <div className="divider mt-6" />
            <div className="section-title" style={{ color: 'var(--danger)' }}>
              Отключение
            </div>
            <div
              className="card"
              style={{
                border: '1px solid var(--danger)',
                padding: '16px',
              }}
            >
              <div className="text-sm text-secondary mb-4">
                Отключение 2FA снизит безопасность аккаунта.
              </div>
              <button
                className="btn btn--danger btn--block"
                onClick={() => navigate('/settings/2fa/disable')}
              >
                Отключить 2FA
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default TwoFactorScreen;
