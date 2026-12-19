// ApiErrorState — единый вид ошибки API в экранах админки
// (тик. 1797603511, ответ 21 «а»: при ошибке API НЕ показываем выдуманных
// пользователей — только сообщение и кнопку «Повторить»).

import React from 'react';

export interface ApiErrorStateProps {
  message: string;
  onRetry: () => void;
}

export function ApiErrorState({ message, onRetry }: ApiErrorStateProps) {
  return (
    <div
      data-testid="api-error"
      style={{ padding: 40, textAlign: 'center', color: 'var(--danger)' }}
    >
      <div style={{ marginBottom: 16 }}>{message}</div>
      <button
        type="button"
        className="btn btn--tertiary"
        data-testid="api-error-retry"
        onClick={onRetry}
      >
        Повторить
      </button>
    </div>
  );
}