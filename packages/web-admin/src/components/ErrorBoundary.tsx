// ErrorBoundary — свой для админки (тик. 1797932025).
//
// Раньше админка использовала ErrorBoundary из packages/web: тот при ошибке
// рендера ставит window.location.hash = '#/500' и возвращает null — в
// BrowserRouter админки маршрута /500 нет, поэтому любой сбой рендера давал
// пустой (белый) экран без сообщения. Здесь показываем понятную ошибку и
// кнопку «Повторить» (перемонтировать раздел).

import { Component, ErrorInfo, Fragment, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  /** Меняется при «Повторить» — перемонтирует детей без перезагрузки. */
  retryKey: number;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    retryKey: 0,
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[admin] ErrorBoundary caught:', error);
    console.error('[admin] Component stack:', errorInfo.componentStack);
  }

  private handleRetry = () => {
    this.setState((s) => ({ hasError: false, error: null, retryKey: s.retryKey + 1 }));
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid="admin-error-boundary"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '60vh',
            padding: '2rem',
            textAlign: 'center',
            gap: 12,
          }}
        >
          <div style={{ fontSize: '3rem' }}>⚠️</div>
          <h1 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
            Ошибка в разделе админки
          </h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0, maxWidth: 520 }}>
            {this.state.error?.message || 'Не удалось отобразить раздел.'}
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={this.handleRetry}
            >
              Повторить
            </button>
            <button
              type="button"
              className="btn btn--tertiary btn--sm"
              onClick={() => {
                window.location.href = '/';
              }}
            >
              На дашборд
            </button>
          </div>
        </div>
      );
    }

    return <Fragment key={this.state.retryKey}>{this.props.children}</Fragment>;
  }
}
