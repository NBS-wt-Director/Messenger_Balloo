// ComingSoon — заглушка «Позже» для разделов админки, чья клиентская часть
// ещё не реализована (правило владельца 22.12.2026, тик. 1797932025:
// «ни одна мок-вкладка не должна остаться; если клиентская часть не написана,
// но запланирована — заглушка "Позже"»). Выдуманных данных не показывает.

import React from 'react';

export interface ComingSoonProps {
  title: string;
  description?: string;
}

export function ComingSoon({ title, description }: ComingSoonProps) {
  return (
    <div className="admin-page" data-testid="coming-soon">
      <div className="admin-page__header">
        <h1 className="admin-page__title">{title}</h1>
        <p className="admin-page__subtitle">
          {description || 'Раздел запланирован — будет доступен позже.'}
        </p>
      </div>
      <div className="card" style={{ padding: 40, textAlign: 'center' }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>🕒</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>
          Позже
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 480, margin: '0 auto' }}>
          Клиентская часть этой функции ещё не реализована. Раздел появится, когда
          функциональность будет готова.
        </div>
      </div>
    </div>
  );
}
