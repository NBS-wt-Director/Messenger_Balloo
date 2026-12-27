// Тик. 1798401127 (вопросы 28–29) — ChatSnapshotDialog:
//   «📸 Снимок чата»: скачивание PNG с сервера (format=png);
//   анонимизация по умолчанию ВКЛЮЧЕНА;
//   отключение — только с предупреждением о юридических рисках (confirm).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChatSnapshotDialog } from '@/components/chat/ChatSnapshotDialog';

const DEANON_WARNING_RE = /Вы отключили анонимизацию/;

describe('ChatSnapshotDialog (тик. 1798401127)', () => {
  const fetchMock = vi.fn();
  // any: конкретные сигнатуры window.confirm / HTMLAnchorElement.click
  // несовместимы с универсальным MockInstance при типизации переменной.
  let confirmSpy: any;
  let clickSpy: any;

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['png-bytes'], { type: 'image/png' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    // jsdom не реализует createObjectURL и навигацию по anchor.
    (URL as any).createObjectURL = vi.fn(() => 'blob:mock');
    (URL as any).revokeObjectURL = vi.fn();
    confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('аноннимизация по умолчанию включена, предупреждения нет', () => {
    render(<ChatSnapshotDialog chatId="chat-1" onClose={vi.fn()} />);

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(screen.queryByTestId('chat-snapshot-warning')).toBeNull();
  });

  it('снятие чекбокса показывает предупреждение о юридических рисках', () => {
    render(<ChatSnapshotDialog chatId="chat-1" onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('checkbox'));

    const warning = screen.getByTestId('chat-snapshot-warning');
    expect(warning.textContent).toMatch(DEANON_WARNING_RE);
  });

  it('скачивание с анонимизацией: fetch с anonymize=true, без confirm', async () => {
    const onClose = vi.fn();
    render(<ChatSnapshotDialog chatId="chat-1" onClose={onClose} />);

    fireEvent.click(screen.getByText('Скачать PNG'));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('format=png');
    expect(url).toContain('anonymize=true');
    expect(confirmSpy).not.toHaveBeenCalled();
    // Клик по anchor и onClose происходят после await blob() — дожидаемся.
    await vi.waitFor(() => {
      expect(clickSpy).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalled();
    });
  });

  it('без анонимизации: confirm с предупреждением; отмена — запрос не уходит', async () => {
    confirmSpy.mockReturnValue(false);
    render(<ChatSnapshotDialog chatId="chat-1" onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Скачать PNG'));

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(String(confirmSpy.mock.calls[0][0])).toMatch(DEANON_WARNING_RE);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('без анонимизации: подтверждение рисков — fetch с anonymize=false', async () => {
    confirmSpy.mockReturnValue(true);
    render(<ChatSnapshotDialog chatId="chat-1" onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByText('Скачать PNG'));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('format=png');
    expect(url).toContain('anonymize=false');
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(String(confirmSpy.mock.calls[0][0])).toMatch(DEANON_WARNING_RE);
  });

  it('ошибка сервера показывается пользователю (alert), диалог не закрывается', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: 'Экспорт доступен только owner, admin или moderator' }),
    });
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const onClose = vi.fn();
    render(<ChatSnapshotDialog chatId="chat-1" onClose={onClose} />);

    fireEvent.click(screen.getByText('Скачать PNG'));

    await vi.waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(String(alertSpy.mock.calls[0][0])).toContain('Экспорт доступен');
    expect(onClose).not.toHaveBeenCalled();
  });
});
