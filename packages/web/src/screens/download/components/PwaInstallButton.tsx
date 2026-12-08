// PwaInstallButton — установка PWA из браузера (тик. 1796646000 I4).
//
// Ловит событие beforeinstallprompt, сохраняет его и по клику вызывает prompt().
// Где события нет (iOS/Safari, уже установлено) — показывает инструкцию
// «На экран Домой» либо сообщение «уже установлено».

import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  return /iphone|ipad|ipod/.test(ua);
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    // iOS Safari
    (navigator as any).standalone === true
  );
}

export function PwaInstallButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone());

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      // Не даём браузеру показать мини-баннер сам — установку запускаем по кнопке.
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    try {
      await promptEvent.userChoice;
    } finally {
      setPromptEvent(null);
    }
  };

  if (installed) {
    return (
      <div className="text-sm text-muted mt-4">✓ Приложение уже установлено</div>
    );
  }

  if (promptEvent) {
    return (
      <button className="btn btn--primary btn--block mt-4" onClick={handleInstall}>
        Установить приложение
      </button>
    );
  }

  // iOS/Safari (и браузеры без beforeinstallprompt) — ручная инструкция.
  if (isIos()) {
    return (
      <div className="text-xs text-muted mt-4" style={{ lineHeight: 1.6 }}>
        Нажмите «Поделиться» <strong>⎋</strong> → «На экран Домой», чтобы установить Balloo.
      </div>
    );
  }

  return (
    <div className="text-xs text-muted mt-4">
      Откройте сайт в Chrome/Edge и выберите «Установить приложение».
    </div>
  );
}
