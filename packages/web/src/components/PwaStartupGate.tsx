// PwaStartupGate — проверка прав и предложение установки PWA при запуске
// (тик. 1798105300, решение владельца 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
//
// 1. При каждом запуске проверяем все права из WEB_PERMISSIONS. Если есть
//    невыданные (prompt/denied) — показываем модалку со списком и кнопкой
//    «Разрешить» (сам запрос — по жесту). Для `denied` — инструкция
//    «Разрешить в настройках сайта». Закрытие запоминаем на сессию вкладки.
// 2. На мобильном устройстве, если PWA не установлено, один раз предлагаем
//    установить: Android — через beforeinstallprompt, iOS — инструкцией
//    «Поделиться → На экран Домой». Отказ запоминаем в localStorage.
import { useCallback, useEffect, useState } from 'react';
import {
  WEB_PERMISSIONS,
  checkAllPermissions,
  requestPermission,
  permissionFailureMessage,
  type PermissionState,
  type WebPermission,
} from '@/services/permissions';
import { isMobileDevice, isStandalonePwa } from '@/services/platform';

const PERMISSIONS_DISMISSED_KEY = 'balloo-permissions-dismissed';
const INSTALL_DISMISSED_KEY = 'balloo-pwa-install-dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PermissionRow {
  permission: WebPermission;
  state: PermissionState;
}

const PERMISSION_STATE_LABELS: Record<PermissionState, string> = {
  granted: 'Разрешено',
  denied: 'Запрещено в браузере',
  prompt: 'Не выдано',
  busy: 'Занято другим устройством',
  unsupported: 'Не поддерживается',
};

export function PwaStartupGate() {
  const [permRows, setPermRows] = useState<PermissionRow[]>([]);
  const [permOpen, setPermOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);

  // ── Права при запуске ────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const rows = await checkAllPermissions();
      if (cancelled) return;
      setPermRows(rows);
      const needsAction = rows.some(
        (r) => r.state === 'prompt' || r.state === 'denied' || r.state === 'busy'
      );
      let dismissed = false;
      try {
        dismissed = sessionStorage.getItem(PERMISSIONS_DISMISSED_KEY) === '1';
      } catch {
        dismissed = false;
      }
      if (needsAction && !dismissed) setPermOpen(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAllow = useCallback(async (permission: WebPermission) => {
    const state = await requestPermission(permission.name);
    setPermRows((prev) =>
      prev.map((r) => (r.permission.name === permission.name ? { ...r, state } : r))
    );
  }, []);

  const closePermissions = useCallback(() => {
    setPermOpen(false);
    try {
      sessionStorage.setItem(PERMISSIONS_DISMISSED_KEY, '1');
    } catch {
      // sessionStorage недоступен — просто закрываем.
    }
  }, []);

  // ── Предложение установки PWA на мобильном ──────────────────────
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const ua = navigator.userAgent;
    if (!isMobileDevice(ua) || isStandalonePwa()) return;
    try {
      if (localStorage.getItem(INSTALL_DISMISSED_KEY) === '1') return;
    } catch {
      // localStorage недоступен — всё равно предлагаем.
    }
    setIsIos(/iphone|ipad|ipod/i.test(ua));
    setInstallOpen(true);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallOpen(false);
      try {
        localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
      } catch {
        // ignore
      }
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismissInstall = useCallback(() => {
    setInstallOpen(false);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const handleInstall = useCallback(async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // Браузер отклонил prompt — считаем, что пользователь отказался.
    } finally {
      dismissInstall();
    }
  }, [installPrompt, dismissInstall]);

  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.6)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1100,
    padding: 16,
  };

  return (
    <>
      {permOpen && permRows.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Права приложения"
          style={overlayStyle}
        >
          <div
            className="card"
            style={{ width: 480, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>🔐 Права приложения</h3>
            <p className="text-sm text-muted" style={{ marginBottom: 16 }}>
              Для работы Balloo не хватает некоторых разрешений браузера.
            </p>
            {permRows.map(({ permission, state }) => (
              <div
                key={permission.name}
                className="flex items-center justify-between"
                style={{ marginBottom: 10, gap: 12 }}
              >
                <div>
                  <strong>{permission.label}</strong>
                  <div className="text-xs text-muted">{permission.purpose}</div>
                  {state === 'denied' && (
                    <div className="text-xs text-muted">
                      Запрещено — разрешите в настройках сайта (значок слева от адреса).
                    </div>
                  )}
                  {state === 'busy' && (
                    <div className="text-xs text-muted">
                      {permissionFailureMessage(permission.name, state)}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="chip chip--outline">{PERMISSION_STATE_LABELS[state]}</span>
                  {(state === 'prompt' || state === 'busy') && (
                    <button
                      className="btn btn--primary btn--sm"
                      onClick={() => void handleAllow(permission)}
                    >
                      {state === 'busy' ? 'Повторить' : 'Разрешить'}
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div className="flex gap-2" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
              <button className="btn btn--tertiary" onClick={closePermissions}>
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {installOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Установить приложение"
          style={overlayStyle}
        >
          <div
            className="card"
            style={{ width: 420, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
          >
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>📲 Установить Balloo</h3>
            {installPrompt ? (
              <p className="text-sm text-muted" style={{ marginBottom: 16 }}>
                Установите приложение на телефон — быстрый запуск и уведомления.
              </p>
            ) : isIos ? (
              <p className="text-sm text-muted" style={{ marginBottom: 16, lineHeight: 1.6 }}>
                Нажмите «Поделиться» <strong>⎋</strong> → «На экран Домой», чтобы установить
                Balloo.
              </p>
            ) : (
              <p className="text-sm text-muted" style={{ marginBottom: 16 }}>
                Откройте меню браузера → «Установить приложение» (или «На главный экран»).
              </p>
            )}
            <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--tertiary" onClick={dismissInstall}>
                Не сейчас
              </button>
              {installPrompt && (
                <button className="btn btn--primary" onClick={() => void handleInstall()}>
                  Установить
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
