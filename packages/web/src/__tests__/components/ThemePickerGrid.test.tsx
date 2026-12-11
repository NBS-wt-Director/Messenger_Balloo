/**
 * Сетка тем 3×3 (тик. 1796969460, решение владельца 11.12.2026).
 *
 * Контракт, который проверяем:
 *   • раскладка 3 колонки и 9 позиций (4 темы + неактивная ячейка 3 +
 *     одна кнопка «Больше тем» на ячейках 5/6/8/9);
 *   • ячейка 3 disabled (тема не создана, mvp2);
 *   • большая кнопка занимает 2×2 (colSpan/rowSpan в CSS-терминах grid);
 *   • клик по ячейке зовёт ПРЕЖНИЙ API переключения (setTheme из @balloo/ui);
 *   • «Больше тем» до mvp2 открывает заглушку «Скоро» (портал в body).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { I18nProvider, ThemePickerGrid, useUIStore } from '@balloo/ui';

function renderGrid(props = {}) {
  return render(
    <I18nProvider>
      <ThemePickerGrid {...props} />
    </I18nProvider>
  );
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

describe('ThemePickerGrid — раскладка 3×3', () => {
  it('сетка из 3 колонок и 9 позиций: 4 темы + ячейка 3 + «Больше тем»', () => {
    const { container } = renderGrid();
    const grid = container.querySelector('[data-testid="theme-picker-grid"]') as HTMLElement;

    // jsdom не применяет CSS-файлы, поэтому 3-колоночный контракт проверяем
    // по исходнику chrome.css (там же живёт вся раскладка сетки).
    const css = readFileSync(
      resolve(process.cwd(), '../ui/src/styles/chrome.css'),
      'utf8'
    );
    expect(css).toContain('.theme-picker {');
    expect(css).toContain('grid-template-columns: repeat(3, minmax(0, 1fr));');
    expect(grid.className).toContain('theme-picker');

    // Все 9 позиций: 4 темы (1/2/4/7), неактивная 3, большая кнопка на 5/6/8/9.
    for (const cell of [1, 2, 3, 4, 7]) {
      expect(container.querySelector(`[data-testid="theme-cell-${cell}"]`)).not.toBeNull();
    }
    expect(container.querySelector('[data-testid="theme-more-btn"]')).not.toBeNull();

    // Позиции заданы явно — раскладка не зависит от порядка DOM.
    const cell1 = container.querySelector('[data-testid="theme-cell-1"]') as HTMLElement;
    const cell2 = container.querySelector('[data-testid="theme-cell-2"]') as HTMLElement;
    const cell3 = container.querySelector('[data-testid="theme-cell-3"]') as HTMLElement;
    const cell4 = container.querySelector('[data-testid="theme-cell-4"]') as HTMLElement;
    const cell7 = container.querySelector('[data-testid="theme-cell-7"]') as HTMLElement;

    expect(cell1.style.gridColumn).toBe('1');
    expect(cell1.style.gridRow).toBe('1');
    expect(cell2.style.gridColumn).toBe('2');
    expect(cell2.style.gridRow).toBe('1');
    expect(cell3.style.gridColumn).toBe('3');
    expect(cell3.style.gridRow).toBe('1');
    expect(cell4.style.gridColumn).toBe('1');
    expect(cell4.style.gridRow).toBe('2');
    expect(cell7.style.gridColumn).toBe('1');
    expect(cell7.style.gridRow).toBe('3');
  });

  it('подписи ячеек — из словаря, а не сырые ключи', () => {
    const { container } = renderGrid();
    const text = container.textContent ?? '';
    for (const label of ['Светлая', 'Тёмная', 'Наша', 'Уральская', 'Больше тем']) {
      expect(text).toContain(label);
    }
    for (const raw of ['menu.themeDark', 'menu.themeLight', 'menu.themeRussian', 'menu.themeUral']) {
      expect(text).not.toContain(raw);
    }
  });

  it('ячейка 3 неактивна и подписана заглушкой', () => {
    const { container } = renderGrid();
    const cell3 = container.querySelector('[data-testid="theme-cell-3"]') as HTMLButtonElement;

    expect(cell3.disabled).toBe(true);
    expect(cell3.getAttribute('aria-disabled')).toBe('true');
    expect(cell3.textContent).toContain('Скоро');
  });

  it('большая кнопка «Больше тем» занимает 2×2 (ячейки 5/6/8/9)', () => {
    const { container } = renderGrid();
    const more = container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement;

    expect(more.style.gridColumn).toBe('2 / span 2');
    expect(more.style.gridRow).toBe('2 / span 2');
    expect(more.textContent).toContain('Больше тем');
  });

  it('активная тема помечена aria-checked (radiogroup)', () => {
    const { container } = renderGrid();
    const cell4 = container.querySelector('[data-testid="theme-cell-4"]') as HTMLElement;

    expect(cell4.getAttribute('aria-checked')).toBe('true');
    expect(cell4.className).toContain('theme-picker__cell--active');
  });
});

describe('ThemePickerGrid — переключение через прежнее API', () => {
  it('клик по ячейке меняет тему в общем сторе @balloo/ui', () => {
    const { container } = renderGrid();
    fireEvent.click(container.querySelector('[data-testid="theme-cell-1"]') as HTMLElement);
    expect(useUIStore.getState().theme).toBe('light');

    fireEvent.click(container.querySelector('[data-testid="theme-cell-2"]') as HTMLElement);
    expect(useUIStore.getState().theme).toBe('dark');

    fireEvent.click(container.querySelector('[data-testid="theme-cell-7"]') as HTMLElement);
    expect(useUIStore.getState().theme).toBe('ural');
  });

  it('после выбора зовётся onSelect (подменю/модалка закрываются)', () => {
    const picked: string[] = [];
    const { container } = renderGrid({ onSelect: (t: string) => picked.push(t) });

    fireEvent.click(container.querySelector('[data-testid="theme-cell-4"]') as HTMLElement);
    expect(picked).toEqual(['russian']);
  });
});

describe('ThemePickerGrid — заглушка «Больше тем» (mvp2)', () => {
  it('открывает модалку «Скоро» и закрывается кнопкой', () => {
    const { container } = renderGrid();
    expect(screen.queryByTestId('theme-picker-modal')).toBeNull();

    fireEvent.click(container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement);

    const modal = screen.getByTestId('theme-picker-modal');
    expect(modal.textContent).toContain('Скоро');
    expect(modal.textContent).toContain('следующем обновлении');

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(screen.queryByTestId('theme-picker-modal')).toBeNull();
  });

  it('модалка рендерится порталом в document.body (не внутри шапки)', () => {
    const { container } = renderGrid();
    fireEvent.click(container.querySelector('[data-testid="theme-more-btn"]') as HTMLElement);

    const modal = screen.getByTestId('theme-picker-modal');
    expect(container.contains(modal)).toBe(false);
    expect(document.body.contains(modal)).toBe(true);
  });
});
