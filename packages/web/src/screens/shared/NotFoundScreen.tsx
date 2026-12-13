// Not Found Screen — страница 404
// Shared error screen (1_00_01) — макет mockups/shared/error-404.html:
// единый topbar (лого + «Ошибка 404» + маскот/язык/тема).
// P37-2 (решение владельца 2026-09-23): единый подвал добавлен на 404,
// несмотря на его отсутствие в макете — требование «шапка и подвал одни
// на всех страницах» приоритетнее.
// В-1 (30.09.2026): при монтировании отправляем событие на /api/client-errors.

import { useEffect } from 'react';
import { PageChrome } from '@/components/chrome/PageChrome';

function NotFoundScreen() {
  useEffect(() => {
    // Отправляем событие клиентской ошибки на сервер (тик. 1791975722)
    fetch('/api/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'not_found',
        url: window.location.href,
        referrer: document.referrer,
        userAgent: navigator.userAgent,
      }),
    }).catch(() => {
      // Не блокируем рендер — если сервер недоступен, молчим
    });
  }, []);
  return (
    // Тик. DBG___-web-chrome-scroll-regress: общий каркас (шапка + левая панель
    // + подвал) даёт PageChrome.
    <PageChrome title="Ошибка 404">
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          flex: 1,
          minHeight: 0,
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: '3rem', marginBottom: '1rem', color: 'var(--accent)' }}>404</h1>
        <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>Страница не найдена</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
          Запрашиваемая страница не существует.
        </p>
        <a
          href="/"
          style={{
            padding: '0.75rem 1.5rem',
            background: 'var(--accent)',
            color: '#fff',
            fontWeight: '600',
            borderRadius: '0',
          }}
        >
          На главную
        </a>
      </div>
    </PageChrome>
  );
}

export default NotFoundScreen;
