// BugReportButton — кнопка 🐞 в шапке (тик. 1796805236).
//
// Живёт в правом блоке AppTopbar, поэтому видна на всех экранах web без правок
// самих экранов. Открывает BugReportModal. Доступна и гостю: баги онбординга
// и логина иначе теряются.

import React, { lazy, Suspense, useState } from 'react';

const BugReportModal = lazy(() =>
  import('./BugReportModal').then((m) => ({ default: m.BugReportModal }))
);

export const BugReportButton: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="topbar__actions-btn"
        title="Сообщить о баге"
        aria-label="Сообщить о баге"
        onClick={() => setOpen(true)}
      >
        🐞
      </button>
      {open && (
        <Suspense fallback={null}>
          <BugReportModal onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
};