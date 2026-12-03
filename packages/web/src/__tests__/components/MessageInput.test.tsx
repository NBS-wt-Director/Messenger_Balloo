// MessageInput — панель ввода (тик. 1795094089, 1795677071, 1796027870 C)
//
// Локаль фиксируется на 'ru', потому что подписи кнопок и placeholder идут
// через t() — иначе тесты зависят от языка по умолчанию.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { I18nProvider, useUIStore } from '@balloo/ui';
import { MessageInput } from '../../components/chat/MessageInput';
import { ReplyPreview } from '../../components/chat/ReplyPreview';

const onSend = vi.fn();

function renderInput(props: Partial<React.ComponentProps<typeof MessageInput>> = {}) {
  return render(
    <I18nProvider>
      <MessageInput onSend={onSend} {...props} />
    </I18nProvider>
  );
}

function field(): HTMLTextAreaElement {
  return screen.getByPlaceholderText(/напишите сообщение/i) as HTMLTextAreaElement;
}

beforeEach(() => {
  useUIStore.getState().setLanguage('ru');
  onSend.mockClear();
});

describe('MessageInput (сценарий чата)', () => {
  it('renders textarea with placeholder', () => {
    renderInput();
    expect(field()).toBeInTheDocument();
  });

  // Тик. 1796027870 C2: поле — три строки
  it('поле ввода рендерится в 3 строки', () => {
    renderInput();
    expect(field().rows).toBe(3);
  });

  it('sends text message on Enter', () => {
    renderInput();
    const textarea = field();

    fireEvent.change(textarea, { target: { value: 'Привет, мир!' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith('Привет, мир!', 'text');
    expect(textarea.value).toBe('');
  });

  it('does not send empty message', () => {
    renderInput();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not send whitespace-only message', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: '   ' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('does not send on Shift+Enter (newline)', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: 'line1' } });
    fireEvent.keyDown(field(), { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('trims whitespace before sending', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: '  hello  ' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('hello', 'text');
  });

  it('sends slash command with type=slash (без onSlashCommand — совместимость)', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: '/poll_Вопрос;Да;Нет' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('/poll_Вопрос;Да;Нет', 'slash');
  });

  // Тикет 1795677071: с onSlashCommand команда открывает форму вложения,
  // а не отправляет текст в чат.
  it('slash command opens the attachment form via onSlashCommand', () => {
    const onSlashCommand = vi.fn();
    renderInput({ onSlashCommand });

    fireEvent.change(field(), { target: { value: '/list_active_Пункт 1;Пункт 2' } });
    fireEvent.keyDown(field(), { key: 'Enter' });

    expect(onSlashCommand).toHaveBeenCalledWith('list_active');
    expect(onSend).not.toHaveBeenCalled();
    expect(field().value).toBe('');
  });

  it('unknown slash command sent as plain text', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: '/unknown_cmd' } });
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('/unknown_cmd', 'text');
  });

  it('emoji picker opens and inserts emoji', () => {
    renderInput();
    fireEvent.click(screen.getByTitle('Смайлики'));
    fireEvent.click(screen.getByText('👍'));
    expect(field().value).toBe('👍');
  });

  it('renders mockup slash-hint items (input-hint)', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: '/' } });

    expect(screen.getByText('/poll_')).toBeInTheDocument();
    expect(screen.getByText('/quiz_')).toBeInTheDocument();
    expect(screen.getByText('/list_active_')).toBeInTheDocument();
    expect(screen.getByText('/list_passive_')).toBeInTheDocument();
    expect(screen.getByText('/personali_')).toBeInTheDocument();
  });

  // Тик. 1795094089 (A1): кнопка «Вложения» открывает панель вложений
  it('attach button opens the attachment panel via onAttachClick', () => {
    const onAttachClick = vi.fn();
    renderInput({ onAttachClick });

    fireEvent.click(screen.getByTestId('attach-btn'));

    expect(onAttachClick).toHaveBeenCalledTimes(1);
  });

  it('attach button without handler does not throw', () => {
    renderInput();
    expect(() => fireEvent.click(screen.getByTestId('attach-btn'))).not.toThrow();
  });
});

// ============================================================
// Тик. 1796027870 C: сетка кнопок 3×3 (C3/C4/C6/C7/C8/C10)
// ============================================================
describe('MessageInput — сетка 3×3 (тик. 1796027870 C)', () => {
  it('все 6 ячеек на месте: вложения, смайлики, отложенные, запись, «ещё», отправка', () => {
    renderInput();

    expect(screen.getByTestId('input-pad')).toBeInTheDocument();
    for (const id of ['attach-btn', 'emoji-btn', 'scheduled-btn', 'record-btn', 'more-btn', 'send-btn']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('кнопки в grid-контейнере, мёртвой кнопки «Интерактив» больше нет (C8)', () => {
    const { container } = renderInput();

    expect(container.querySelector('.input-area--grid')).not.toBeNull();
    expect(container.querySelector('.input-area__pad')).not.toBeNull();
    // 📊 «Интерактив» удалена по решению владельца — ячейки в сетке нет
    expect(screen.queryByTitle('Интерактив')).toBeNull();
    // 🖼 «Фото/видео» убрана: дублировала 📎
    expect(screen.queryByTitle(/Фото\/видео/)).toBeNull();
  });

  it('отправка работает кликом по кнопке ➤', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: 'Кликом' } });
    fireEvent.click(screen.getByTestId('send-btn'));

    expect(onSend).toHaveBeenCalledWith('Кликом', 'text');
  });

  it('ячейка 4 — аудио по умолчанию, двойной клик переключает на видео (C6)', () => {
    const onVoiceClick = vi.fn();
    const onVideoClick = vi.fn();
    renderInput({ onVoiceClick, onVideoClick });

    const record = screen.getByTestId('record-btn');
    expect(record).toHaveAttribute('data-mode', 'audio');
    expect(record).toHaveAttribute('title', expect.stringContaining('Аудиосообщение'));

    fireEvent.doubleClick(record);
    expect(record).toHaveAttribute('data-mode', 'video');
    expect(record).toHaveAttribute('title', expect.stringContaining('Видеосообщение'));
  });

  it('ячейка 4 в режиме видео запускает onVideoClick, в аудио — onVoiceClick (C6)', async () => {
    vi.useFakeTimers();
    const onVoiceClick = vi.fn();
    const onVideoClick = vi.fn();
    renderInput({ onVoiceClick, onVideoClick });

    const record = screen.getByTestId('record-btn');
    fireEvent.click(record);
    vi.advanceTimersByTime(300);
    expect(onVoiceClick).toHaveBeenCalledTimes(1);
    expect(onVideoClick).not.toHaveBeenCalled();

    fireEvent.doubleClick(record);
    fireEvent.click(record);
    vi.advanceTimersByTime(300);
    expect(onVideoClick).toHaveBeenCalledTimes(1);
    expect(onVoiceClick).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it('ячейка 3 ⏱ вызывает onScheduleClick (C7 UI)', () => {
    const onScheduleClick = vi.fn();
    renderInput({ onScheduleClick });

    fireEvent.click(screen.getByTestId('scheduled-btn'));
    expect(onScheduleClick).toHaveBeenCalledTimes(1);
  });

  it('ячейка 3 показывает бейдж с числом отложенных (C7 UI)', () => {
    renderInput({ scheduledCount: 3 });
    expect(screen.getByTestId('scheduled-badge')).toHaveTextContent('3');
  });

  it('без отложенных бейджа нет (C7 UI)', () => {
    renderInput({ scheduledCount: 0 });
    expect(screen.queryByTestId('scheduled-badge')).toBeNull();
  });

  it('ячейка 7 «ещё» неактивна — задел на будущие возможности (C7 UI)', () => {
    renderInput();
    const more = screen.getByTestId('more-btn');
    expect(more).toBeDisabled();
    expect(more).toHaveAttribute('title', expect.stringContaining('в разработке'));
  });
});

// P34: reply-панель вынесена в ReplyPreview (по макету — A1.2 над полем ввода)
describe('ReplyPreview (панель ответа)', () => {
  it('renders author and content preview', () => {
    render(
      <ReplyPreview message={{ id: 'm1', author: 'Alice', content: 'Сообщение Alice' }} onCancel={() => {}} />
    );

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('Сообщение Alice')).toBeInTheDocument();
  });

  it('cancel button calls onCancel', () => {
    const onCancel = vi.fn();
    render(<ReplyPreview message={{ id: 'm1', author: 'Alice', content: 'msg' }} onCancel={onCancel} />);

    fireEvent.click(screen.getByText('✕'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

// Тик. 1796322339: на мобили (≤600px) кнопки ставятся ОДНОЙ СТРОКОЙ НАД полем
// ввода, порядок = DOM-порядок панели (CSS не переопределяет его). Поэтому
// вложение обязано быть первым, отправка — последней: иначе на мобиле они
// встанут не на свои места.
describe('Порядок кнопок панели ввода (тик. 1796322339)', () => {
  it('вложение — первая кнопка, отправка — последняя', () => {
    renderInput();
    const pad = screen.getByTestId('input-pad');
    const btns = [...pad.querySelectorAll('[data-testid]')];

    expect(btns[0].getAttribute('data-testid')).toBe('attach-btn');
    expect(btns[btns.length - 1].getAttribute('data-testid')).toBe('send-btn');
  });

  it('панель и поле — прямые дети одной grid-обёртки (её CSS ставит панель над полем)', () => {
    const { container } = renderInput();
    const pad = screen.getByTestId('input-pad');
    const fieldCol = container.querySelector('.input-area__field-col');
    const grid = container.querySelector('.input-area__grid');

    expect(grid).not.toBeNull();
    expect(fieldCol).not.toBeNull();
    // Визуальный порядок (панель НАД поля при ≤600px) задаёт
    // grid-template-areas в chat.css — DOM-порядок для этого не меняется,
    // иначе поплыла бы десктопная сетка 3×3. Проверка порядка в браузере —
    // scripts/input-grid-code-check.cjs.
    expect(pad.parentElement).toBe(grid);
    expect(fieldCol!.parentElement).toBe(grid);
  });
});
