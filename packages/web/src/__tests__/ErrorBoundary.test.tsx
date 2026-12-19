import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorBoundary } from '../components/providers/ErrorBoundary';

// Spy on console.error — React logs uncaught render errors via console.error.
// It pollutes output and is not what we assert on here.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

// Component that throws during render when `boom` is true.
function Exploder({ boom }: { boom: boolean }) {
  if (boom) throw new Error('render exploded');
  return <div>ok</div>;
}

describe('ErrorBoundary', () => {
  it('renders children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <Exploder boom={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('ok')).toBeInTheDocument();
  });

  it('catches a render error and redirects to /500 instead of children', () => {
    // Тик. 1797603571 (ответ 72 «а»): вместо своей заглушки — экран /500.
    window.location.hash = '';
    render(
      <ErrorBoundary>
        <Exploder boom={true} />
      </ErrorBoundary>,
    );
    expect(screen.queryByText('ok')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#/500');
    expect(screen.queryByText('Что-то пошло не так')).not.toBeInTheDocument();
  });

  it('uses the custom fallback when provided', () => {
    render(
      <ErrorBoundary fallback={<div>КАСТОМНЫЙ ФОЛБЭК</div>}>
        <Exploder boom={true} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('КАСТОМНЫЙ ФОЛБЭК')).toBeInTheDocument();
    expect(screen.queryByText('Что-то пошло не так')).not.toBeInTheDocument();
  });

  it('reports the error via the onError callback', () => {
    const onError = vi.fn();
    render(
      <ErrorBoundary onError={onError}>
        <Exploder boom={true} />
      </ErrorBoundary>,
    );
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(onError.mock.calls[0][0].message).toBe('render exploded');
  });

  it('recovers: children render after error is gone (fresh mount)', () => {
    window.location.hash = '';
    const { unmount } = render(
      <ErrorBoundary>
        <Exploder boom={true} />
      </ErrorBoundary>,
    );
    expect(window.location.hash).toBe('#/500');

    // После исчезновения источника ошибки новая страница (fresh mount)
    // рендерит детей.
    unmount();
    render(
      <ErrorBoundary>
        <Exploder boom={false} />
      </ErrorBoundary>,
    );
    expect(screen.getByText('ok')).toBeInTheDocument();
  });
});
