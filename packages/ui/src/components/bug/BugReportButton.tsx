// BugReportButton — кнопка 🐞 «Сообщить о баге» (тик. 1796805236).
//
// С тик. 1796900310 живёт в @balloo/ui и рендерится единой шапкой Topbar,
// поэтому появляется ВО ВСЕХ узлах с общей шапкой: web, web-admin (берёт
// шапку web), web-features, web-history, web-download, desktop (оборачивает
// web). Мобильные приложения — React Native без DOM, там канал не работает.
//
// Узел ничего не обязан подключать: по умолчанию отчёт уходит публичным
// POST /api/bug-reports на VITE_API_URL (запекается в бандль при сборке).
// Свой клиент нужен только там, где важны свои заголовки (web передаёт
// api.createBugReport).

import React, { lazy, Suspense, useState } from 'react';
import type { BugReportSubmit } from './BugReportModal';

const BugReportModal = lazy(() =>
  import('./BugReportModal').then((m) => ({ default: m.BugReportModal }))
);

export interface BugReportButtonProps {
  /** Отправка отчёта. Нет — дефолтный fetch на VITE_API_URL. */
  submit?: BugReportSubmit;
  /** true — авторизован, false — гость, null/undefined — узел не знает. */
  isAuthenticated?: boolean | null;
  /** Узел экосистемы для техснимка. Нет — определяется по хосту. */
  node?: string;
  /** Класс кнопки (по умолчанию — стиль кнопок шапки). */
  className?: string;
  title?: string;
}

/** Узел по хосту: admin.balloo.su → admin, features.balloo.su → features… */
function detectNode(): string {
  if (typeof window === 'undefined') return 'unknown';
  const host = window.location.hostname;
  const match = host.match(/^([a-z0-9-]+)\.balloo\./);
  if (match && match[1] !== 'www') return match[1];
  if (host === 'balloo.su' || host === 'www.balloo.su') return 'web';
  return host;
}

export const BugReportButton: React.FC<BugReportButtonProps> = ({
  submit,
  isAuthenticated,
  node,
  className = 'topbar__actions-btn',
  title = 'Сообщить о баге',
}) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className={className}
        title={title}
        aria-label={title}
        onClick={() => setOpen(true)}
      >
        🐞
      </button>
      {open && (
        <Suspense fallback={null}>
          <BugReportModal
            onClose={() => setOpen(false)}
            submit={submit}
            isAuthenticated={isAuthenticated}
            node={node ?? detectNode()}
          />
        </Suspense>
      )}
    </>
  );
};
