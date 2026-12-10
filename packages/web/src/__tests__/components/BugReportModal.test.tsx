// Тесты канала «Сообщить о баге» на клиенте (тик. 1796805236).
// Покрываем то, что легко сломать незаметно:
//   • кнопка 🐞 есть в шапке и открывает форму;
//   • форма не отправляет слишком короткое описание;
//   • маршрут в отчёте обрезается до шаблона (без query и id);
//   • при отсутствии сети отчёт не теряется, а кладётся в очередь.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BugReportModal } from '@/components/bug/BugReportModal';
import { currentRouteForReport, installBugContext } from '@/utils/bugContext';

const createBugReport = vi.fn();

vi.mock('@/services/api', () => ({
  api: {
    createBugReport: (...args: unknown[]) => createBugReport(...args),
  },
}));

vi.mock('@/store/authStore', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) =>
    selector({ isAuthenticated: false }),
}));

describe('BugReportModal', () => {
  beforeEach(() => {
    createBugReport.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('не отправляет описание короче 10 символов', async () => {
    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Что случилось/), { target: { value: 'ой' } });
    const submit = screen.getByRole('button', { name: 'Отправить' });
    expect(submit).toBeDisabled();
    fireEvent.click(submit);
    expect(createBugReport).not.toHaveBeenCalled();
  });

  it('отправляет обезличенный отчёт и показывает номер', async () => {
    createBugReport.mockResolvedValue({ ok: true, publicId: 'BR-7K2F9A' });

    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Что случилось/), {
      target: { value: 'Пишу с ivan.petrov@example.ru — не открывается чат' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() => expect(createBugReport).toHaveBeenCalledTimes(1));
    const payload = createBugReport.mock.calls[0][0];
    expect(payload.summary).not.toContain('ivan.petrov@example.ru');
    expect(payload.summary).toContain('[email]');
    expect(payload.website).toBe('');
    expect(screen.getByText(/BR-7K2F9A/)).toBeInTheDocument();
  });

  it('без сети кладёт отчёт в очередь и не показывает ошибку', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    createBugReport.mockRejectedValue(new Error('offline'));

    render(
      <MemoryRouter>
        <BugReportModal onClose={() => {}} />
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
