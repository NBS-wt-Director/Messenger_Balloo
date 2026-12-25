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
  checkAllPermissions,
  requestPermission,
  type WebPermission,
} from '@/services/permissions';
import { isMobileDevice, isStandalonePwa } from '@/services/platform';
import { PermissionListModal, type PermissionRow } from './PermissionListModal';

const PERMISSIONS_SHOWN_KEY = 'balloo-permissions-shown';
const INSTALL_DISMISSED_KEY = 'balloo-pwa-install-dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Права, окно по которым уже показывалось при запуске (тик. 1798208484). */
function getShownPermissions(): string[] {
  try {
    const raw = localStorage.getItem(PERMISSIONS_SHOWN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function markPermissionsShown(names: string[]): void {
  try {
    const current = new Set(getShownPermissions());
    names.forEach((n) => current.add(n));
    localStorage.setItem(PERMISSIONS_SHOWN_KEY, JSON.stringify([...current]));
  } catch {
    // localStorage недоступен — не страшно.
  }
}

export function PwaStartupGate() {
  const [permRows, setPermRows] = useState<PermissionRow[]>([]);
  const [permOpen, setPermOpen] = useState(false);
  const [permHighlight, setPermHighlight] = useState<string[]>([]);
  const [installOpen, setInstallOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);

  // ── Права при запуске (тик. 1798208484) ──────────────────────────
  // Окно показываем ТОЛЬКО для прав, по которым пользователь ещё не принимал
  // решения (state === 'prompt') и которые мы ещё не показывали. Если все права
  // решены (granted/denied) — не показываем: одно и то же окно при каждом
  // запуске раздражает. Недостающее право функция запросит сама (форма).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const rows = await checkAllPermissions();
      if (cancelled) return;
      setPermRows(rows);
      const undecided = rows
        .filter((r) => r.state === 'prompt')
        .map((r) => r.permission.name);
      const shown = getShownPermissions();
      const toShow = undecided.filter((n) => !shown.includes(n));
      if (toShow.length > 0) {
        markPermissionsShown(toShow);
        setPermHighlight(toShow);
        setPermOpen(true);
      }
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
        <PermissionListModal
          rows={permRows}
          highlight={permHighlight}
          onAllow={(permission) => void handleAllow(permission)}
          onClose={closePermissions}
        />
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
