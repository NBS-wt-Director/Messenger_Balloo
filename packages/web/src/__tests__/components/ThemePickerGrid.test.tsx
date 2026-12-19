/**
 * Сетка тем 4×4 (тик. 1797273700, решение владельца 14.12.2026).
 *
 * Контракт, который проверяем:
 *   • раскладка 4 колонки и 16 позиций: активные темы 1/2/5/6
 *     (Наша/Тёмная/Светлая/Урал), серые «⋯ Скоро» 3/4/7/8/9/а/г/д,
 *     кнопка «Больше тем» 2×2 на б/в/е/ё;
 *   • клик по активной ячейке зовёт ПРЕЖНИЙ API (setTheme из @balloo/ui);
 *   • «Больше тем» открывает окно тем: описание + призыв поддержать
 *     донатом (портал в body).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { I18nProvider, ThemePickerGrid, THEME_SOON_CELLS, useUIStore } from '@balloo/ui';

function renderGrid(props = {}) {
  return render(
    <I18nProvider>
      <ThemePickerGrid {...props} />
    </I18nProvider>
  );
}

function cell(container: HTMLElement, n: number): HTMLElement {
  return container.querySelector(`[data-testid="theme-cell-${n}"]`) as HTMLElement;
}

beforeEach(() => {
  cleanup();
  // jsdom отдаёт en-US — русские подписи задаём явно.
  useUIStore.getState().setLanguage('ru');
  useUIStore.getState().setTheme('russian');
});

afterEach(() => {
  cleanup();
});

describe('ThemePickerGrid — раскладка 4×4', () => {
  it('сетка из 4 колонок: 4 активные темы + 8 «Скоро» + кнопка 2×2', () => {
    const { container } = renderGrid();
    const grid = container.querySelector('[data-testid="theme-picker-grid"]') as HTMLElement;

    // jsdom не применяет CSS-файлы, поэтому 4-колоночный контракт проверяем
    // по исходнику chrome.css (там же живёт вся раскладка сетки).
    const css = readFileSync(resolve(process.cwd(), '../ui/src/styles/chrome.css'), 'utf8');
    expect(css).toContain('.theme-picker {');
    expect(css).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
    expect(grid.className).toContain('theme-picker');

    // Активные темы: 1/2/5/6.
    for (const n of [1, 2, 5, 6]) {
      expect(cell(container, n).className).not.toContain('theme-picker__cell--soon');
    }
    // Неактивные «Скоро»: 3/4/7/8/9/г(13)/д(14). Ячейка 10 (б) занята кнопкой
    // «Больше тем» (тик. 1797314243: раньше она лежала под кнопкой).
    expect(THEME_SOON_CELLS).toEqual([3, 4, 7, 8, 9, 13, 14]);
    for (const n of THEME_SOON_CELLS) {
      expect(cell(container, n).className).toContain('theme-picker__cell--soon');
    }
    // Все 16 позиций заняты: 11 ячеек + одна кнопка 2×2 (4 позиции).
    expect(container.querySelectorAll('[data-testid^="theme-cell-"]').length).toBe(11);
    expect(container.querySelector('[data-testid="theme-more-btn"]')).not.toBeNull();
  });

  it('позиции заданы явно — раскладка не зависит от порядка DOM', () => {
    const { container } = renderGrid();

    const cell1 = cell(container, 1);
    const cell2 = cell(container, 2);
    const cell4 = cell(container, 4);
    const cell5 = cell(container, 5);
    const cell6 = cell(container, 6);
    const cell14 = cell(container, 14);

    expect(cell1.style.gridColumn).toBe('1');
    expect(cell1.style.gridRow).toBe('1');
    expect(cell2.style.gridColumn).toBe('2');
    expect(cell2.style.gridRow).toBe('1');
    // 4 — правая верхняя («повременная»).
    expect(cell4.style.gridColumn).toBe('4');
    expect(cell4.style.gridRow).toBe('1');
    expect(cell5.style.gridColumn).toBe('1');
    expect(cell5.style.gridRow).toBe('2');
    expect(cell6.style.gridColumn).toBe('2');
    expect(cell6.style.gridRow).toBe('2');
    // д = 14 — строка 4, колонка 2.
    expect(cell14.style.gridColumn).toBe('2');
    expect(cell14.style.gridRow).toBe('4');
  });

  it('подписи активных ячеек — из словаря, а не сырые ключи', () => {
    const { container } = renderGrid();
    const text = container.textContent ?? '';
    for (const label of ['Наша', 'Тёмная', 'Светлая', 'Уральская', 'Больше тем']) {
      expect(text).toContain(label);
    }
    for (const raw of ['menu.themeDark', 'menu.themeLight', 'menu.themeRussian', 'menu.themeUral']) {
      expect(text).not.toContain(raw);
    }
  });

  it('неактивные ячейки «Скоро»: disabled, серый класс, три точки в разметке', () => {
    const { container } = renderGrid();
    const soon = cell(container, 3) as HTMLButtonElement;

    expect(soon.disabled).toBe(true);
    expect(soon.getAttribute('aria-disabled')).toBe('true');
    expect(soon.className).toContain('theme-picker__cell--soon');
    expect(soon.querySelector('.theme-picker__soon-dots')?.textContent).toBe('⋯');
    expect(soon.querySelector('.theme-picker__soon-label')?.textContent).toBe('Скоро');
  });

  it('кнопка «Больше тем» занимает 2×2 (ячейки б/в/е/ё)', () => {
    const { container } = renderGrid();
    const more = container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement;

    // Ячейки б/в/е/ё = 11/12/15/16 → колонки 3–4 (тик. 1797314243: было
    // «2 / span 2» — кнопка накрывала «скоро»-ячейку 10).
    expect(more.style.gridColumn).toBe('3 / span 2');
    expect(more.style.gridRow).toBe('3 / span 2');
    expect(more.textContent).toContain('Больше тем');
  });

  it('активная тема помечена aria-checked (radiogroup)', () => {
    const { container } = renderGrid();
    const cell1 = cell(container, 1);

    expect(cell1.getAttribute('aria-checked')).toBe('true');
    expect(cell1.className).toContain('theme-picker__cell--active');
  });
});

describe('ThemePickerGrid — переключение через прежнее API', () => {
  it('клик по активной ячейке меняет тему в общем сторе @balloo/ui', () => {
    const { container } = renderGrid();
    fireEvent.click(cell(container, 5)); // Светлая
    expect(useUIStore.getState().theme).toBe('light');

    fireEvent.click(cell(container, 2)); // Тёмная
    expect(useUIStore.getState().theme).toBe('dark');

    fireEvent.click(cell(container, 6)); // Урал
    expect(useUIStore.getState().theme).toBe('ural');
  });

  it('после выбора зовётся onSelect (подменю/модалка закрываются)', () => {
    const picked: string[] = [];
    const { container } = renderGrid({ onSelect: (t: string) => picked.push(t) });

    fireEvent.click(cell(container, 1)); // Наша
    expect(picked).toEqual(['russian']);
  });
});

describe('ThemePickerGrid — окно «Больше тем»', () => {
  it('открывает окно тем с описанием и призывом поддержать донатом', () => {
    const { container } = renderGrid();
    expect(screen.queryByTestId('theme-picker-modal')).toBeNull();

    fireEvent.click(container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement);

    const modal = screen.getByTestId('theme-picker-modal');
    expect(modal.textContent).toContain('Скоро');
    expect(modal.textContent).toContain('популярные динамические темы');

    // DonateHint: ссылка на страницу донатов главного SPA (hash-роутер).
    const donate = screen.getByTestId('donate-hint') as HTMLAnchorElement;
    expect(donate.getAttribute('href')).toBe('#/donat');
    expect(donate.textContent).toContain('Поддержите разработку');

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(screen.queryByTestId('theme-picker-modal')).toBeNull();
  });

  // Тик. 1797603549 D-6: клик по «Поддержите разработку» закрывает окно и
  // переводит на #/donat (раньше переход терялся — окно размонтировалось по
  // внешнему mousedown раньше click).
  it('клик по кнопке доната закрывает окно и меняет hash на #/donat', () => {
    window.location.hash = '';
    const { container } = renderGrid();
    fireEvent.click(container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement);

    fireEvent.click(screen.getByTestId('donate-hint'));

    expect(window.location.hash).toBe('#/donat');
    expect(screen.queryByTestId('theme-picker-modal')).toBeNull();
  });

  it('окно рендерится порталом в document.body (не внутри шапки)', () => {
    const { container } = renderGrid();
    fireEvent.click(container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement);

    const modal = screen.getByTestId('theme-picker-modal');
    expect(container.contains(modal)).toBe(false);
    expect(document.body.contains(modal)).toBe(true);
  });
});
