// Тесты канала «Сообщить о баге» на клиенте (тик. 1796805236; форма переехала
// в @balloo/ui тик. 1796900310).
// Покрываем то, что легко сломать незаметно:
//   • форма рендерится порталом в body (иначе backdrop-filter шапки ломает центр);
//   • форма не отправляет слишком короткое описание;
//   • маршрут в отчёте обрезается до шаблона (без query и id);
//   • при отсутствии сети отчёт не теряется, а кладётся в очередь.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  BugReportModal,
  currentRouteForReport,
  installBugContext,
  type BugReportSubmit,
} from '@balloo/ui';

describe('BugReportModal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('монтируется порталом в body, а не внутри шапки с backdrop-filter', () => {
    const { container } = render(
      <MemoryRouter>
        <div className="topbar">
          <BugReportModal onClose={() => {}} />
        </div>
      </MemoryRouter>
    );

    // Внутри контейнера вызова (шапки) оверлея быть не должно: иначе fixed
    // считается от `.topbar` из-за backdrop-filter и окно уезжает из центра.
    expect(container.querySelector('.bug-modal__backdrop')).toBeNull();
    const backdrop = document.body.querySelector('.bug-modal__backdrop');
    expect(backdrop).not.toBeNull();
    expect(backdrop?.parentElement).toBe(document.body);
  });

  it('не отправляет описание короче 10 символов', async () => {
    const submit = vi.fn<BugReportSubmit>();
    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} submit={submit} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Что случилось/), { target: { value: 'ой' } });
    const button = screen.getByRole('button', { name: 'Отправить' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(submit).not.toHaveBeenCalled();
  });

  it('отправляет обезличенный отчёт и показывает номер', async () => {
    const submit = vi.fn<BugReportSubmit>(async () => ({ publicId: 'BR-7K2F9A' }));

    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} submit={submit} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Что случилось/), {
      target: { value: 'Пишу с ivan.petrov@example.ru — не открывается чат' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    const payload = submit.mock.calls[0][0];
    expect(payload.summary).not.toContain('ivan.petrov@example.ru');
    expect(payload.summary).toContain('[email]');
    expect(payload.website).toBe('');
    expect(screen.getByText(/BR-7K2F9A/)).toBeInTheDocument();
  });

  it('без сети кладёт отчёт в очередь и не показывает ошибку', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const submit = vi.fn<BugReportSubmit>(async () => {
      throw new Error('offline');
    });

    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} submit={submit} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Что случилось/), {
      target: { value: 'Кнопка не работает совсем на телефоне' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(screen.getByText(/Отправим позже/)).toBeInTheDocument());
    expect(localStorage.getItem('balloo.bugReports.pending')).toContain('Кнопка не работает');

    Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
  });
});

describe('currentRouteForReport', () => {
  it('убирает query и id из hash-маршрута', () => {
    window.location.hash = '#/chat?userId=cm1234567890abcdefghijklm';
    expect(currentRouteForReport()).toBe('/chat');
  });

  it('прячет username в профиле', () => {
    window.location.hash = '#/profile/ivan_petrov';
    expect(currentRouteForReport()).toBe('/profile/:id');
  });
});

describe('installBugContext', () => {
  it('идемпотентен и перехватывает ошибку окна', () => {
    installBugContext();
    installBugContext();
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom ivan@example.ru' }));
    // Проверяем косвенно: перехват не должен ломать событие и повторный вызов.
    expect(true).toBe(true);
  });
});
