// Тик. 1798055600, п.5 — кнопка «Шаблоны» в панели ввода.
// Решение владельца 24.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §34.1/§34.2):
//   свободную ячейку панели ввода занимаем без вопросов, с конца очереди
//   (кнопка встала в ячейку 14);
//   одинарный клик — всплывающее окно со списком шаблонов;
//   двойной клик — быстрый выпадающий список;
//   выбор шаблона подставляет текст в поле и увеличивает usageCount.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { I18nProvider, useUIStore } from '@balloo/ui';
import { MessageInput, type MessageTemplate } from '../../components/chat/MessageInput';

const onSend = vi.fn();
const onTemplateUse = vi.fn();

const TEMPLATES: MessageTemplate[] = [
  { id: 'tpl1', title: 'Приветствие', category: 'greeting', content: 'Добро пожаловать!', usageCount: 3 },
  { id: 'tpl2', title: 'Правила', category: 'rules', content: '1. Уважайте участников', usageCount: 15 },
];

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
  vi.useFakeTimers();
  useUIStore.getState().setLanguage('ru');
  onSend.mockClear();
  onTemplateUse.mockClear();
});

describe('Кнопка «Шаблоны» в панели ввода (тик. 1798055600 п.5, §34.2)', () => {
  it('кнопка занимает ячейку 14 и активна только в группе', () => {
    const { unmount } = renderInput({ chatType: 'group' });
    const btn = screen.getByTestId('templates-btn');
    expect(btn.getAttribute('data-cell')).toBe('14');
    expect(btn).not.toBeDisabled();
    unmount();

    // Не группа — ячейка остаётся «скоро»-заглушкой.
    renderInput({ chatType: 'direct' });
    expect(screen.queryByTestId('templates-btn')).toBeNull();
    expect(screen.getByTestId('soon-btn-14')).toBeDisabled();
  });

  it('одинарный клик открывает всплывающее окно со списком шаблонов', () => {
    renderInput({ chatType: 'group', templates: TEMPLATES });
    const btn = screen.getByTestId('templates-btn');

    fireEvent.click(btn);
    // Одинарный клик откладывается (250 мс), чтобы двойной не открывал окно.
    expect(screen.queryByTestId('templates-panel')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('templates-panel').className).toContain('template-panel--window');
    expect(screen.getByTestId('template-option-tpl1')).toBeInTheDocument();
    expect(screen.getByTestId('template-option-tpl2')).toBeInTheDocument();
  });

  it('двойной клик открывает быстрый выпадающий список', () => {
    renderInput({ chatType: 'group', templates: TEMPLATES });
    const btn = screen.getByTestId('templates-btn');

    fireEvent.click(btn);
    fireEvent.doubleClick(btn);

    const panel = screen.getByTestId('templates-panel');
    expect(panel.className).toContain('template-panel--quick');
    expect(screen.getByTestId('template-option-tpl1')).toBeInTheDocument();
  });

  it('повторный одинарный клик закрывает окно', () => {
    renderInput({ chatType: 'group', templates: TEMPLATES });
    const btn = screen.getByTestId('templates-btn');

    fireEvent.click(btn);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('templates-panel')).toBeInTheDocument();

    fireEvent.click(btn);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.queryByTestId('templates-panel')).toBeNull();
  });

  it('выбор шаблона подставляет текст в поле и сообщает родителю (usageCount)', () => {
    renderInput({ chatType: 'group', templates: TEMPLATES, onTemplateUse });

    fireEvent.doubleClick(screen.getByTestId('templates-btn'));
    fireEvent.click(screen.getByTestId('template-option-tpl2'));

    expect(field().value).toBe('1. Уважайте участников');
    expect(onTemplateUse).toHaveBeenCalledTimes(1);
    expect(onTemplateUse.mock.calls[0][0].id).toBe('tpl2');
    expect(screen.queryByTestId('templates-panel')).toBeNull();
  });

  it('без шаблонов панель показывает пустое состояние', () => {
    renderInput({ chatType: 'group', templates: [] });
    fireEvent.doubleClick(screen.getByTestId('templates-btn'));
    expect(screen.getByTestId('templates-panel')).toHaveTextContent(/шаблонов пока нет/i);
  });

  it('порядок ячеек панели ввода: templates — последняя из свободных (14)', async () => {
    const { INPUT_PAD_CELLS } = await import('../../components/chat/MessageInput');
    const soon = INPUT_PAD_CELLS.filter((c) => c.action === 'soon').map((c) => c.cell);
    const templates = INPUT_PAD_CELLS.find((c) => c.action === 'templates');
    expect(templates?.cell).toBe(14);
    // Ячейка 14 — конец очереди свободных (14 → 13 → 10 → 9 → 6 → 5).
    expect(soon).toEqual([5, 6, 9, 10, 13]);
  });
});