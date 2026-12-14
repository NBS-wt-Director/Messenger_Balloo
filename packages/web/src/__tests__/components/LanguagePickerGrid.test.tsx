/**
 * Сетка языка 4×4 (тик. 1797273600, решение владельца 14.12.2026).
 *
 * Контракт, который проверяем:
 *   • раскладка 4 колонки и 16 позиций: 12 языковых ячеек (строки 1–3:
 *     1…8, 9, а, б, в) + строка 4 (г — назад, д+е — одна сплошная кнопка
 *     «Что это?», ё — вперёд);
 *   • окно из 12 ячеек по 20 контрактным языкам, прокрутка кольцевая
 *     (г/ё, шаг — один язык);
 *   • клик по ячейке зовёт ПРЕЖНИЙ API переключения (setLanguage из
 *     @balloo/ui);
 *   • «Что это?» открывает окно описания с предупреждением, что переводы
 *     пока не полные (портал в body).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { I18nProvider, LanguagePickerGrid, LanguageSwitcher, useUIStore, SUPPORTED_LANGUAGES } from '@balloo/ui';

function renderGrid(props = {}) {
  return render(
    <I18nProvider>
      <LanguagePickerGrid {...props} />
    </I18nProvider>
  );
}

function cellAt(container: HTMLElement, n: number): HTMLElement {
  return container.querySelector(`[data-testid="lang-cell-${n}"]`) as HTMLElement;
}

beforeEach(() => {
  cleanup();
  // jsdom отдаёт en-US — русские подписи задаём явно.
  useUIStore.getState().setLanguage('ru');
});

afterEach(() => {
  cleanup();
});

describe('LanguagePickerGrid — раскладка 4×4', () => {
  it('сетка из 4 колонок: 12 языковых ячеек + г + «Что это?» + ё', () => {
    const { container } = renderGrid();
    const grid = container.querySelector('[data-testid="lang-picker-grid"]') as HTMLElement;

    // jsdom не применяет CSS-файлы, поэтому 4-колоночный контракт проверяем
    // по исходнику chrome.css (там же живёт вся раскладка сетки).
    const css = readFileSync(resolve(process.cwd(), '../ui/src/styles/chrome.css'), 'utf8');
    expect(css).toContain('.lang-picker {');
    expect(css).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
    expect(grid.className).toContain('lang-picker');

    // Все 12 языковых позиций: 1…8, 9, а(10), б(11), в(12).
    for (const cell of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      expect(cellAt(container, cell)).not.toBeNull();
    }
    // Строка 4: г, д+е (одна сплошная кнопка), ё.
    expect(container.querySelector('[data-testid="lang-back-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="lang-what-is-btn"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="lang-forward-btn"]')).not.toBeNull();
  });

  it('позиции ячеек заданы явно — раскладка не зависит от порядка DOM', () => {
    const { container } = renderGrid();

    // Ячейка 1 — строка 1, колонка 1; ячейка 9 — строка 3, колонка 1;
    // ячейка 12 (в) — строка 3, колонка 4.
    expect(cellAt(container, 1).style.gridColumn).toBe('1');
    expect(cellAt(container, 1).style.gridRow).toBe('1');
    expect(cellAt(container, 9).style.gridColumn).toBe('1');
    expect(cellAt(container, 9).style.gridRow).toBe('3');
    expect(cellAt(container, 12).style.gridColumn).toBe('4');
    expect(cellAt(container, 12).style.gridRow).toBe('3');

    // г — колонка 1 строки 4; ё — колонка 4 строки 4;
    // д+е — ОДНА кнопка на колонках 2–3 строки 4.
    const back = container.querySelector('[data-testid="lang-back-btn"]') as HTMLElement;
    const info = container.querySelector('[data-testid="lang-what-is-btn"]') as HTMLElement;
    const forward = container.querySelector('[data-testid="lang-forward-btn"]') as HTMLElement;
    expect(back.style.gridColumn).toBe('1');
    expect(back.style.gridRow).toBe('4');
    expect(info.style.gridColumn).toBe('2 / span 2');
    expect(info.style.gridRow).toBe('4');
    expect(forward.style.gridColumn).toBe('4');
    expect(forward.style.gridRow).toBe('4');
  });

  it('подписи ячеек — названия языков, а не сырые ключи', () => {
    const { container } = renderGrid();
    const text = container.textContent ?? '';
    // Окно при языке ru начинается с него самого: первые языки контракта.
    expect(text).toContain('Русский');
    expect(text).toContain('English');
    expect(text).toContain('中文');
    for (const raw of ['menu.langWhatIsText', 'settings.language']) {
      expect(text).not.toContain(raw);
    }
    expect(text).toContain('Что это?');
  });

  it('текущий язык помечен aria-checked (radiogroup) и стоит в ячейке 1', () => {
    const { container } = renderGrid();
    const cell1 = cellAt(container, 1);

    expect(cell1.getAttribute('data-lang')).toBe('ru');
    expect(cell1.getAttribute('aria-checked')).toBe('true');
    expect(cell1.className).toContain('lang-picker__cell--active');
  });
});

describe('LanguagePickerGrid — кольцевая прокрутка (г/ё)', () => {
  it('ё сдвигает окно на один язык вперёд, г — назад', () => {
    const { container } = renderGrid();

    // Старт: ru (индекс 0) → ячейка 1.
    expect(cellAt(container, 1).getAttribute('data-lang')).toBe('ru');

    // ё: окно сдвинулось на 1 → ячейка 1 = en.
    fireEvent.click(container.querySelector('[data-testid="lang-forward-btn"]') as HTMLElement);
    expect(cellAt(container, 1).getAttribute('data-lang')).toBe('en');

    // г: вернулось на 1 → ячейка 1 = ru.
    fireEvent.click(container.querySelector('[data-testid="lang-back-btn"]') as HTMLElement);
    expect(cellAt(container, 1).getAttribute('data-lang')).toBe('ru');
  });

  it('прокрутка закольцована: за первым языком — последний, за последним — первый', () => {
    const { container } = renderGrid();
    const last = SUPPORTED_LANGUAGES[SUPPORTED_LANGUAGES.length - 1].code;

    // г от старта (индекс 0) → окно с индекса TOTAL-1: ячейка 1 = последний язык.
    fireEvent.click(container.querySelector('[data-testid="lang-back-btn"]') as HTMLElement);
    expect(cellAt(container, 1).getAttribute('data-lang')).toBe(last);

    // ё → вернулось к первому (ru).
    fireEvent.click(container.querySelector('[data-testid="lang-forward-btn"]') as HTMLElement);
    expect(cellAt(container, 1).getAttribute('data-lang')).toBe('ru');
  });

  it('окно показывает 12 из 20 языков контракта', () => {
    const { container } = renderGrid();
    const langs = Array.from(container.querySelectorAll('[data-testid^="lang-cell-"]')).map(
      (el) => el.getAttribute('data-lang')
    );
    expect(langs.length).toBe(12);
    expect(new Set(langs).size).toBe(12);
    // Все 20 языков контракта достижимы прокруткой (окно скользит по кольцу).
    expect(SUPPORTED_LANGUAGES.length).toBe(20);
  });
});

describe('LanguagePickerGrid — переключение через прежнее API', () => {
  it('клик по ячейке меняет язык в общем сторе @balloo/ui', () => {
    const { container } = renderGrid();

    fireEvent.click(cellAt(container, 2)); // English
    expect(useUIStore.getState().language).toBe('en');

    fireEvent.click(cellAt(container, 3)); // 中文
    expect(useUIStore.getState().language).toBe('zh');
  });

  it('после выбора зовётся onSelect (подменю/модалка закрываются)', () => {
    const picked: string[] = [];
    const { container } = renderGrid({ onSelect: (l: string) => picked.push(l) });

    fireEvent.click(cellAt(container, 1)); // текущий ru
    expect(picked).toEqual(['ru']);
  });
});

describe('LanguagePickerGrid — окно «Что это?» (ячейки д/е)', () => {  it('открывает модалку с предупреждением о неполных переводах', () => {
    const { container } = renderGrid();
    expect(screen.queryByTestId('lang-what-is-modal')).toBeNull();

    fireEvent.click(container.querySelector('[data-testid="lang-what-is-btn"]') as HTMLElement);

    const modal = screen.getByTestId('lang-what-is-modal');
    expect(modal.textContent).toContain('Что это?');
    expect(modal.textContent).toContain('Переводы пока не полные');

    // Призыв поддержать разработку донатом (тик. 1797273700): тот же
    // DonateHint, что в окне тем, со ссылкой на страницу донатов.
    const donate = screen.getByTestId('donate-hint') as HTMLAnchorElement;
    expect(donate.getAttribute('href')).toBe('#/donat');
    expect(donate.textContent).toContain('Поддержите разработку');

    fireEvent.click(screen.getByRole('button', { name: 'Готово' }));
    expect(screen.queryByTestId('lang-what-is-modal')).toBeNull();
  });

  it('модалка рендерится порталом в document.body (не внутри шапки)', () => {
    const { container } = renderGrid();
    fireEvent.click(container.querySelector('[data-testid="lang-what-is-btn"]') as HTMLElement);

    const modal = screen.getByTestId('lang-what-is-modal');
    expect(container.contains(modal)).toBe(false);
    expect(document.body.contains(modal)).toBe(true);
  });
});

describe('LanguageSwitcher — выпадашка на узких экранах (тик. 1797273700)', () => {
  it('дропдаун — отдельный класс, а не инлайн-стили (иначе media-query не перебьёт)', () => {
    const { container } = render(
      <I18nProvider>
        <LanguageSwitcher />
      </I18nProvider>
    );

    fireEvent.click(container.querySelector('.lang-switcher button') as HTMLElement);

    const dropdown = container.querySelector('.lang-switcher__dropdown') as HTMLElement;
    expect(dropdown).not.toBeNull();
    // Позиционирование живёт в CSS: инлайн-стилей на корне дропдауна нет.
    expect(dropdown.getAttribute('style')).toBeNull();
    // Внутри — та же сетка 4×4.
    expect(dropdown.querySelector('[data-testid="lang-picker-grid"]')).not.toBeNull();
  });

  it('на ≤600px выпадашка растягивается от края до края (CSS)', () => {
    const css = readFileSync(resolve(process.cwd(), '../ui/src/styles/chrome.css'), 'utf8');

    // Базовое правило: привязка к триггеру справа, min-width 280px.
    expect(css).toContain('.lang-switcher__dropdown {');
    expect(css).toContain('min-width: 280px;');

    // Мобильное правило внутри @media (max-width: 600px): fixed под шапкой
    // с отступами 8px по краям — левый край не вылезает за вьюпорт.
    const mobile = css.slice(css.indexOf('@media (max-width: 600px)'));
    expect(mobile).toContain('.lang-switcher__dropdown {');
    expect(mobile).toContain('position: fixed;');
    expect(mobile).toContain('left: 8px;');
    expect(mobile).toContain('right: 8px;');
    expect(mobile).toContain('min-width: 0;');
  });
});