// MessageInput — панель ввода (тик. 1795094089, 1795677071, 1796027870 C)
//
// Локаль фиксируется на 'ru', потому что подписи кнопок и placeholder идут
// через t() — иначе тесты зависят от языка по умолчанию.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
// Тик. 1797314243 (баг 4): «вверху кнопки, внизу поле ввода»
// ============================================================
describe('MessageInput — раскладка «кнопки сверху, поле снизу» (тик. 1797314243)', () => {
  it('12 ячеек действий + квадратная кнопка отправки в правой колонке', () => {
    const { container } = renderInput();

    expect(screen.getByTestId('input-pad')).toBeInTheDocument();
    for (const id of ['attach-btn', 'emoji-btn', 'scheduled-btn', 'voice-btn', 'video-btn', 'more-btn']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    // 6 «скоро»-заглушек (ячейки 5/6/9/10/13/14) — 12 ячеек вместе с активными.
    for (const cell of [5, 6, 9, 10, 13, 14]) {
      expect(screen.getByTestId(`soon-btn-${cell}`)).toBeInTheDocument();
    }
    expect(container.querySelectorAll('.input-area__pad > [data-cell]').length).toBe(12);

    // Отправка — в правой колонке (.input-area__side), а не в полосе кнопок.
    const send = screen.getByTestId('send-btn');
    expect(send.parentElement?.className).toContain('input-area__side');
  });

  it('полоса кнопок идёт раньше поля ввода в DOM и в grid-областях', () => {
    const { container } = renderInput();
    const grid = container.querySelector('.input-area__grid')!;
    const children = [...grid.children];

    const pad = screen.getByTestId('input-pad');
    const fieldCol = container.querySelector('.input-area__field-col')!;
    expect(children.indexOf(pad)).toBeLessThan(children.indexOf(fieldCol));

    // CSS-области: «pad pad» сверху, «field side» снизу.
    expect(pad.parentElement).toBe(grid);
    expect(fieldCol.parentElement).toBe(grid);
    expect(screen.getByTestId('send-btn').closest('.input-area__side')?.parentElement).toBe(grid);
  });

  it('правая колонка: полукнопка ℹ → отправка → полукнопка канала (disabled)', () => {
    renderInput();
    const side = screen.getByTestId('send-btn').parentElement!;
    const order = [...side.children].map((el) => el.getAttribute('data-testid'));
    expect(order).toEqual(['chat-info-btn', 'send-btn', 'channel-btn']);

    const channel = screen.getByTestId('channel-btn');
    expect(channel).toBeDisabled();
    expect(channel).toHaveAttribute('title', 'Выбор канала отправки (скоро)');
  });

  it('верхняя полукнопка зовёт onChatInfoClick (описание чата / профиль)', () => {
    const onChatInfoClick = vi.fn();
    renderInput({ onChatInfoClick, chatType: 'group' });

    fireEvent.click(screen.getByTestId('chat-info-btn'));
    expect(onChatInfoClick).toHaveBeenCalledTimes(1);
  });

  it('подпись верхней полукнопки зависит от типа чата: группа → описание, п2п → профиль', () => {
    const { unmount } = renderInput({ chatType: 'group' });
    expect(screen.getByTestId('chat-info-btn')).toHaveAttribute('title', 'Описание чата');
    unmount();

    renderInput({ chatType: 'direct' });
    expect(screen.getByTestId('chat-info-btn')).toHaveAttribute('title', 'Профиль собеседника');
  });

  it('отправка работает кликом по кнопке ➤', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: 'Кликом' } });
    fireEvent.click(screen.getByTestId('send-btn'));

    expect(onSend).toHaveBeenCalledWith('Кликом', 'text');
  });

  it('аудио и видео — РАЗДЕЛЬНЫЕ кнопки (двойной клик больше не переключает)', () => {
    const onVoiceClick = vi.fn();
    const onVideoClick = vi.fn();
    renderInput({ onVoiceClick, onVideoClick });

    fireEvent.click(screen.getByTestId('voice-btn'));
    expect(onVoiceClick).toHaveBeenCalledTimes(1);
    expect(onVideoClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('video-btn'));
    expect(onVideoClick).toHaveBeenCalledTimes(1);
    expect(onVoiceClick).toHaveBeenCalledTimes(1);
  });

  it('подписи аудио/видео берутся из словаря', () => {
    renderInput();
    expect(screen.getByTestId('voice-btn')).toHaveAttribute('title', 'Аудиосообщение');
    expect(screen.getByTestId('video-btn')).toHaveAttribute('title', 'Видеосообщение');
  });

  it('ячейка 1 ⏱ вызывает onScheduleClick (C7 UI)', () => {
    const onScheduleClick = vi.fn();
    renderInput({ onScheduleClick });

    fireEvent.click(screen.getByTestId('scheduled-btn'));
    expect(onScheduleClick).toHaveBeenCalledTimes(1);
  });

  it('ячейка 1 показывает бейдж с числом отложенных (C7 UI)', () => {
    renderInput({ scheduledCount: 3 });
    expect(screen.getByTestId('scheduled-badge')).toHaveTextContent('3');
  });

  it('без отложенных бейджа нет (C7 UI)', () => {
    renderInput({ scheduledCount: 0 });
    expect(screen.queryByTestId('scheduled-badge')).toBeNull();
  });

  it('«ещё» и «скоро»-ячейки неактивны (задел на будущие возможности)', () => {
    renderInput();
    const more = screen.getByTestId('more-btn');
    expect(more).toBeDisabled();
    expect(more).toHaveAttribute('title', expect.stringContaining('в разработке'));

    const soon = screen.getByTestId('soon-btn-5');
    expect(soon).toBeDisabled();
    expect(soon).toHaveAttribute('title', 'Скоро');
  });

  it('мёртвой кнопки «Интерактив» больше нет, типы вложений — не кнопки (C8)', () => {
    const { container } = renderInput();

    expect(container.querySelector('.input-area--grid')).not.toBeNull();
    expect(container.querySelector('.input-area__pad')).not.toBeNull();
    // 📊 «Интерактив» удалена по решению владельца — ячейки в сетке нет
    expect(screen.queryByTitle('Интерактив')).toBeNull();
    // 🖼 «Фото/видео» убрана: дублировала 📎
    expect(screen.queryByTitle(/Фото\/видео/)).toBeNull();
    // Типы вложений отдельных кнопок НЕ получают (тик. 1797273800)
    expect(screen.queryByTitle('Опрос')).toBeNull();
    expect(screen.queryByTitle('Квиз')).toBeNull();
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

// Тик. 1797273800 + 1797314243 (баг 5): полоса кнопок — «что уже есть -
// к правому краю, по умолчанию открыт правый край». Порядок DOM = порядок
// в полосе/слайдере.
describe('Порядок кнопок панели ввода — слайдер (тик. 1797273800, 1797314243)', () => {
  it('активные кнопки — в конце DOM (правый край слайдера), «скоро» — в начале', () => {
    renderInput();
    const pad = screen.getByTestId('input-pad');
    const cells = [...pad.querySelectorAll('[data-cell]')];

    expect(cells.length).toBe(12);
    // Первые шесть — «скоро»-заглушки (уезжают влево).
    for (const el of cells.slice(0, 6)) {
      expect(el.className).toContain('input-area__btn--soon');
    }
    // Последняя — вложения: самая нужная кнопка видна сразу.
    expect(cells[cells.length - 1].getAttribute('data-testid')).toBe('attach-btn');
    // Отправка — вне слайдера (в правой колонке).
    expect(pad.contains(screen.getByTestId('send-btn'))).toBe(false);
  });

  it('полоса кнопок и поле — прямые дети grid-обёртки; отправка — в правой колонке', () => {
    const { container } = renderInput();
    const pad = screen.getByTestId('input-pad');
    const fieldCol = container.querySelector('.input-area__field-col');
    const grid = container.querySelector('.input-area__grid');
    const side = container.querySelector('.input-area__side');
    const send = screen.getByTestId('send-btn');

    expect(grid).not.toBeNull();
    expect(fieldCol).not.toBeNull();
    expect(side).not.toBeNull();
    // Раскладку задают grid-template-areas в chat.css: pad сверху, поле снизу
    // слева, правая колонка (ℹ/➤/⇄) — справа от поля.
    expect(pad.parentElement).toBe(grid);
    expect(fieldCol!.parentElement).toBe(grid);
    expect(side!.parentElement).toBe(grid);
    expect(side!.contains(send)).toBe(true);
  });

  // Баг 5: слайдер открывается на правом краю (📎 справа) при монтировании.
  it('слайдер по умолчанию прокручен вправо (scrollLeft = scrollWidth)', () => {
    const sw = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(900);
    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
    try {
      renderInput();
      const pad = screen.getByTestId('input-pad');
      expect(pad.scrollLeft).toBe(900);
    } finally {
      sw.mockRestore();
      cw.mockRestore();
    }
  });

  it('CSS мобильной (базовой) раскладки: кнопки сверху, поле снизу, side', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');

    expect(css).toContain('grid-template-columns: 1fr 40px;');
    expect(css).toContain('grid-template-rows: 40px auto;');
    expect(css).toContain('"pad   pad"');
    expect(css).toContain('"field side"');
    expect(css).toContain('overflow-x: auto;');
    // Слайдер без кнопок переключения: только прокрутка.
    expect(css).not.toContain('scroll-btn');
  });
});

// Тик. 1797603550 (D-7, повторный открытие 20.12.2026): на десктопе (>600px)
// панель ввода — сетка 4×4 (решение владельца 14.12.2026, тик. 1797273800).
// Мобильная раскладка (≤600px) — прежняя «кнопки сверху» (тесты выше).
describe('MessageInput — десктопная сетка 4×4 (тик. 1797603550 D-7)', () => {
  it('CSS >600px: сетка 1fr repeat(4, 40px) × repeat(4, 40px), отправка 2×2 справа снизу', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');
    // Ищем именно блок медиазапроса с открывающей скобкой: без неё indexOf
    // попадает в комментарий-пояснение выше и срез захватывает базовые правила.
    const desk = css.slice(css.indexOf('@media (min-width: 601px) {'));

    expect(desk).toContain('grid-template-columns: 1fr repeat(4, 40px);');
    expect(desk).toContain('grid-template-rows: repeat(4, 40px);');
    // Отправка — одна кнопка 2×2 (ячейки 11/12/15/16: колонки 4–5, строки 3–4).
    expect(desk).toContain('grid-column: 4 / 6;');
    expect(desk).toContain('grid-row: 3 / 5;');
    // pad/side — display:contents, чтобы их дети стали прямыми grid-элементами.
    expect(desk).toContain('display: contents;');
    // ℹ/⇄ скрыты на десктопе: свободных ячеек в сетке 4×4 нет (12 действий + отправка 2×2).
    expect(desk).toContain('display: none;');
  });

  it('ячейки панели получают инлайн-позиции grid-column/grid-row по cellPosition', () => {
    const { container } = renderInput();
    const pad = screen.getByTestId('input-pad');
    const cells = [...pad.querySelectorAll('[data-cell]')] as HTMLElement[];

    expect(cells.length).toBe(12);
    for (const el of cells) {
      const cell = Number(el.getAttribute('data-cell'));
      // Колонки сдвинуты на +1: колонка 1 — поле ввода, сетка кнопок в 2…5.
      const expectCol = ((cell - 1) % 4) + 2;
      const expectRow = Math.ceil(cell / 4);
      expect(el.style.gridColumn).toBe(String(expectCol));
      expect(el.style.gridRow).toBe(String(expectRow));
    }
  });

  it('поле на десктопе растянуто на всю высоту сетки (height: 100% в >600px)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');
    const desk = css.slice(css.indexOf('@media (min-width: 601px) {'));
    const start = desk.indexOf('.input-area__field {');
    const fieldRules = desk.slice(start, desk.indexOf('}', start));

    expect(fieldRules).toContain('height: 100%;');
    expect(fieldRules).toContain('max-height: none;');
  });
});

// Тик. 1797314243 (баг 6, решение владельца 15.12.2026): «3 строки поле
// ввода. не больше и не меньше» — высота фиксирована, авто-ресайза нет.
describe('MessageInput — высота поля ровно 3 строки (тик. 1797314243 баг 6)', () => {
  it('CSS: высота поля фиксирована — 85px = 3×21 + padding 20 + рамка 2', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');
    const start = css.indexOf('.input-area__field {');
    const rules = css.slice(start, css.indexOf('}', start));

    expect(rules).toContain('line-height: 21px;');
    expect(rules).toContain('height: 85px;');
    expect(rules).toContain('min-height: 85px;');
    expect(rules).toContain('max-height: 85px;');
    // Растягивание по сетке (прежнее поведение) убрано.
    expect(rules).not.toContain('height: 100%');
    expect(rules).not.toContain('max-height: none');
    expect(rules).not.toContain('resize: vertical');
  });

  it('CSS ≤360px: те же 3 строки (72px = 3×18 + padding 16 + рамка 2)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/chat.css'), 'utf8');
    const mobile = css.slice(css.indexOf('@media (max-width: 360px)'));
    const start = mobile.indexOf('.input-area__field-col .input-area__field {');
    const rules = mobile.slice(start, mobile.indexOf('}', start));

    expect(rules).toContain('line-height: 18px;');
    expect(rules).toContain('height: 72px;');
    expect(rules).toContain('max-height: 72px;');
  });

  it('textarea: rows=3 и инлайн-высота не ставится (авто-ресайза больше нет)', async () => {
    const { FIELD_LINES } = await import('../../components/chat/MessageInput');
    expect(FIELD_LINES).toBe(3);

    renderInput();
    expect(field().rows).toBe(3);
    expect(field().style.height).toBe('');
    expect(field().style.minHeight).toBe('');
  });

  it('длинный текст не меняет высоту поля (scrollHeight игнорируется)', () => {
    renderInput();
    fireEvent.change(field(), { target: { value: 'a\n'.repeat(20) } });
    expect(field().style.height).toBe('');
    expect(field().style.minHeight).toBe('');
    expect(field().value.split('\n').length).toBe(21);
  });
});
