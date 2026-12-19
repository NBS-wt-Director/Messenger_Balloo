// NotFoundScreen — тест отправки события на /api/client-errors (тик. 1791975722, В-1)
// Проверяем: при монтировании экрана вызывается fetch('/api/client-errors', { method: 'POST' }).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// Моким fetch для проверки вызова
const mockFetch = vi.fn().mockResolvedValue({ ok: true });

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', mockFetch);
});

describe('NotFoundScreen — отправка client-error', () => {
  it('при монтировании вызывает POST /api/client-errors', async () => {
    // Динамический импорт после моков
    const { default: NotFoundScreen } = await import('../../screens/shared/NotFoundScreen');

    render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>
    );

    await waitFor(() => {
      // Каркас (PageChrome → Sidebar/Topbar) делает и свои запросы, поэтому
      // проверяем не «ровно один fetch», а наличие нужного вызова.
      expect(mockFetch.mock.calls.some(([url]) => url === '/api/client-errors')).toBe(true);
    });

    const call = mockFetch.mock.calls.find(([u]) => u === '/api/client-errors');
    expect(call).toBeDefined();
    const [url, opts] = call!;
    expect(url).toBe('/api/client-errors');
    expect(opts.method).toBe('POST');

    const body = JSON.parse(opts.body);
    expect(body.code).toBe('not_found');
    expect(body).toHaveProperty('url');
    expect(body).toHaveProperty('userAgent');
  });

  it('рендерит код 404 и текст', async () => {
    const { default: NotFoundScreen } = await import('../../screens/shared/NotFoundScreen');

    render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>
    );

    expect(screen.getByText('404')).toBeDefined();
    expect(screen.getByText('Страница не найдена')).toBeDefined();
  });

  // Тик. 1797603571 (ответ 73 «а», находка C-2): на 404 есть кнопка «← Назад».
  it('кнопка «← Назад» вызывает history.back', async () => {
    const back = vi.fn();
    const original = window.history.back;
    window.history.back = back;

    const { default: NotFoundScreen } = await import('../../screens/shared/NotFoundScreen');
    render(
      <MemoryRouter>
        <NotFoundScreen />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByTestId('notfound-back'));
    expect(back).toHaveBeenCalledTimes(1);

    window.history.back = original;
  });
});
