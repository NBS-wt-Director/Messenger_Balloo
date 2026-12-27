// ReactionPicker — сетка 4×4 (вопрос 22, тик. 1798401126): ровно 16 ячеек,
// набор больше 16 эмодзи листается страницами ←/→ внутри пикера.
// Тик. 1797324754: набор берётся из API чата, при ошибке API — прежний
// захардкоженный набор (fallback).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const mocks = vi.hoisted(() => ({
  getChatReactions: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: { getChatReactions: mocks.getChatReactions },
}));

import { ReactionPicker } from '@/components/chat/ReactionPicker';

const anchor = document.createElement('button');
document.body.appendChild(anchor);

const makePicker = (props: Partial<React.ComponentProps<typeof ReactionPicker>> = {}) => (
  <ReactionPicker
    messageId="m1"
    onSelect={vi.fn()}
    anchorElement={anchor}
    onClose={vi.fn()}
    chatId="c1"
    {...props}
  />
);

describe('ReactionPicker — сетка 4×4 (вопрос 22)', () => {
  beforeEach(() => {
    mocks.getChatReactions.mockReset();
  });

  it('ровно 16 ячеек 4×4 при любом наборе; позиции заданы явно', async () => {
    mocks.getChatReactions.mockRejectedValue(new Error('network'));
    const { container } = render(makePicker());

    await waitFor(() => expect(mocks.getChatReactions).toHaveBeenCalled());
    expect(screen.getByTestId('reaction-grid').className).toContain('grid4');

    // Fallback-набор из 20 эмодзи: первая страница — ровно 16 ячеек.
    const cells = container.querySelectorAll('[data-testid^="reaction-cell-"]');
    expect(cells.length).toBe(16);

    // Ячейка 1 — строка 1, колонка 1; ячейка 16 — строка 4, колонка 4.
    const cell1 = screen.getByTestId('reaction-cell-1') as HTMLElement;
    const cell16 = screen.getByTestId('reaction-cell-16') as HTMLElement;
    expect(cell1.style.gridColumn).toBe('1');
    expect(cell1.style.gridRow).toBe('1');
    expect(cell16.style.gridColumn).toBe('4');
    expect(cell16.style.gridRow).toBe('4');
  });

  it('набор больше 16 эмодзи — листание страниц ←/→', async () => {
    mocks.getChatReactions.mockRejectedValue(new Error('network'));
    render(makePicker());

    await waitFor(() => expect(mocks.getChatReactions).toHaveBeenCalled());
    // Fallback: 20 эмодзи → 2 страницы; на первой — быстрые 10 + первые 6 «ещё».
    expect(screen.getByTestId('reaction-page-indicator').textContent).toBe('1 / 2');
    expect(screen.getByTestId('reaction-cell-1').textContent).toBe('👍');
    expect(screen.getByTestId('reaction-cell-16').textContent).toBe('💪');
    expect(screen.queryByText('🚀')).toBeNull();
    // На первой странице «назад» неактивна.
    expect((screen.getByTestId('reaction-page-prev') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('reaction-page-next'));
    expect(screen.getByTestId('reaction-page-indicator').textContent).toBe('2 / 2');
    expect(screen.getByText('🚀')).toBeTruthy();
    expect(screen.getByText('❌')).toBeTruthy();
    // На последней странице «вперёд» неактивна, «назад» — активна.
    expect((screen.getByTestId('reaction-page-next') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('reaction-page-prev') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTestId('reaction-page-prev'));
    expect(screen.getByTestId('reaction-page-indicator').textContent).toBe('1 / 2');
    expect(screen.queryByText('🚀')).toBeNull();
  });

  it('набор из API; меньше 16 эмодзи — пустые ячейки, сетка остаётся 4×4', async () => {
    const emojis = ['🅰', '🅱', '🆎', '🆑', '🅾', '🆘', '🆔', '🅿', '🆚', '🈁', '🈂', '🈷'];
    mocks.getChatReactions.mockResolvedValue({
      source: 'chat',
      emojis: emojis.map((emoji, i) => ({ id: `r${i}`, emoji, position: i, usageCount: 0 })),
      canManage: false,
      myPermissions: [],
      myRole: 'member',
    });

    const { container } = render(makePicker());

    await waitFor(() => expect(container.textContent).toContain('🅰'));
    expect(mocks.getChatReactions).toHaveBeenCalledWith('c1');
    // 12 эмодзи + 4 пустые ячейки = ровно 16; листания нет.
    expect(container.querySelectorAll('[data-testid^="reaction-cell-"]').length).toBe(16);
    expect(screen.getByTestId('reaction-cell-1').textContent).toBe('🅰');
    expect((screen.getByTestId('reaction-cell-13') as HTMLElement).textContent).toBe('');
    expect((screen.getByTestId('reaction-cell-13') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId('reaction-page-indicator')).toBeNull();
  });

  it('выбор эмодзи уходит в onSelect с messageId и закрывает пикер', async () => {
    mocks.getChatReactions.mockResolvedValue({
      source: 'chat',
      emojis: [{ id: 'r1', emoji: '🆕', position: 0, usageCount: 0 }],
      canManage: false,
      myPermissions: [],
      myRole: 'member',
    });
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(makePicker({ onSelect, onClose }));

    await waitFor(() => expect(screen.getByTestId('reaction-cell-1').textContent).toBe('🆕'));

    fireEvent.click(screen.getByTestId('reaction-cell-1'));
    expect(onSelect).toHaveBeenCalledWith('m1', '🆕');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ошибка API — fallback на прежний захардкоженный набор', async () => {
    mocks.getChatReactions.mockRejectedValue(new Error('network'));
    render(makePicker());

    await waitFor(() => expect(mocks.getChatReactions).toHaveBeenCalled());
    expect(screen.getByTestId('reaction-cell-1').textContent).toBe('👍');
    expect(screen.getByTestId('reaction-cell-2').textContent).toBe('❤');
  });
});
