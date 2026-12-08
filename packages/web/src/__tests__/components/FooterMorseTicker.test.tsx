// Морзе-тикер подвала: store-приоритеты и рендер (тикет 1795677854).

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, act, fireEvent } from '@testing-library/react';
import {
  I18nProvider,
  Footer,
  FooterMorseTicker,
  FooterMorseSequence,
  morseRunDuration,
  useFooterTickerStore,
  NOTIFICATION_TTL_MS,
  useUIStore,
} from '@balloo/ui';

beforeEach(() => {
  useFooterTickerStore.getState().clear();
  useUIStore.getState().setLanguage('ru');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useFooterTickerStore — приоритеты', () => {
  it('по умолчанию idle', () => {
    const s = useFooterTickerStore.getState();
    expect(s.mode).toBe('idle');
    expect(s.left).toBe('');
    expect(s.right).toBe('');
  });

  it('уведомление ставит режим notification с источником и телом', () => {
    useFooterTickerStore.getState().setNotification({ source: 'Чат', body: 'Привет' });
    const s = useFooterTickerStore.getState();
    expect(s.mode).toBe('notification');
    expect(s.left).toBe('Чат');
    expect(s.right).toBe('Привет');
  });

  it('update перебивает notification, notification не перебивает update', () => {
    const store = useFooterTickerStore.getState();
    store.setUpdate({ right: 'Обновление в 12:00' });
    expect(useFooterTickerStore.getState().mode).toBe('update');

    store.setNotification({ source: 'Чат', body: 'Привет' });
    expect(useFooterTickerStore.getState().mode).toBe('update');
    expect(useFooterTickerStore.getState().right).toBe('Обновление в 12:00');
  });

  it('emergency перебивает update, обратное понижение невозможно', () => {
    const store = useFooterTickerStore.getState();
    store.setEmergency({ left: 'ЧС', right: 'Пожар' });
    expect(useFooterTickerStore.getState().mode).toBe('emergency');

    store.setUpdate({ right: 'Обновление' });
    expect(useFooterTickerStore.getState().mode).toBe('emergency');

    store.setNotification({ source: 'Чат', body: 'Привет' });
    expect(useFooterTickerStore.getState().mode).toBe('emergency');
  });

  it('автосброс в idle по TTL', () => {
    vi.useFakeTimers();
    useFooterTickerStore.getState().setNotification({ source: 'Чат', body: 'Привет', ttlMs: 1000 });
    expect(useFooterTickerStore.getState().mode).toBe('notification');

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(useFooterTickerStore.getState().mode).toBe('idle');
  });

  it('clear сбрасывает в idle', () => {
    useFooterTickerStore.getState().setNotification({ source: 'Чат', body: 'Привет' });
    useFooterTickerStore.getState().clear();
    expect(useFooterTickerStore.getState().mode).toBe('idle');
  });
});

describe('FooterMorseTicker — рендер', () => {
  it('рисует точки и тире, а не текст буквами', () => {
    const { container } = render(<FooterMorseTicker text="SOS" direction="ltr" />);

    const cells = container.querySelectorAll('.balloo-footer__morse');
    expect(cells.length).toBeGreaterThan(0);

    // Внутри самого тикера нет читаемых букв исходного текста
    expect(container.querySelector('.balloo-footer__ticker')?.textContent).not.toContain('SOS');

    // Точки и тире присутствуют
    expect(container.querySelectorAll('.balloo-footer__morse--dot').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.balloo-footer__morse--dash').length).toBeGreaterThan(0);
  });

  it('показывает расшифровку в подсказке при наведении (тик. 1795721513)', () => {
    const { container } = render(<FooterMorseTicker text="SOS" direction="ltr" />);

    const tip = container.querySelector('[role="tooltip"]');
    expect(tip).not.toBeNull();
    expect(tip?.textContent).toBe('SOS');

    // Нативный fallback-тултип на самом тикере
    expect(container.querySelector('.balloo-footer__ticker')?.getAttribute('title')).toBe('SOS');
  });

  it('направление задаёт класс ltr/rtl', () => {
    const ltr = render(<FooterMorseTicker text="SOS" direction="ltr" />);
    expect(ltr.container.querySelector('.balloo-footer__ticker--ltr')).not.toBeNull();
    ltr.unmount();

    const rtl = render(<FooterMorseTicker text="SOS" direction="rtl" />);
    expect(rtl.container.querySelector('.balloo-footer__ticker--rtl')).not.toBeNull();
  });

  it('emergency — красный вариант', () => {
    const { container } = render(<FooterMorseTicker text="ЧС" direction="ltr" variant="emergency" />);
    expect(container.querySelector('.balloo-footer__ticker--emergency')).not.toBeNull();
  });

  it('пустой текст — ничего не рендерит', () => {
    const { container } = render(<FooterMorseTicker text="" direction="ltr" />);
    expect(container.querySelector('.balloo-footer__ticker')).toBeNull();
  });
});

describe('Footer — подключение тикера', () => {
  it('в idle два тикера: слоган слева и часовой пояс/город справа', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    const tickers = container.querySelectorAll('.balloo-footer__ticker');
    expect(tickers.length).toBe(2);
    expect(tickers[0].className).toContain('balloo-footer__ticker--ltr');
    expect(tickers[1].className).toContain('balloo-footer__ticker--rtl');

    // Старые декоративные точки убраны
    expect(container.querySelector('.balloo-footer__dots')).toBeNull();
  });

  it('активное уведомление заменяет слоган/город на источник/тело', () => {
    act(() => {
      useFooterTickerStore.getState().setNotification({ source: 'Чат', body: 'Привет' });
    });

    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    // Оба тикера на месте, режим — уведомление
    expect(container.querySelectorAll('.balloo-footer__ticker').length).toBe(2);
    expect(useFooterTickerStore.getState().mode).toBe('notification');
  });
});

// Тик. 1796029272 A4: структура мобильного подвала — две строки.
// Позиции (копирайт справа, тикеры слева) задаёт CSS chrome.css —
// они проверены скриптом scripts/footer-mobile-code-check.cjs
// (puppeteer, 360/600/1280, скриншоты в tickets/active/artifacts/1796029272/).
// Здесь — DOM-структура, от которой зависит CSS.
//
// 03.12.2026 (тик. 1796322339): мобильные «две строки» исправлены по
// требованию владельца («мобильный подвал понят неверно и скомкан»): теперь
// мобильный подвал — ОДНА строка [один чередующийся тикер][копирайт с меню],
// все ссылки уехали в меню. Десктоп остался прежним — проверки ниже на
// десктопной ширине (jsdom innerWidth=1024).
describe('Footer — две строки (тик. 1796029272 A)', () => {
  it('верхняя строка: Поддержка + правовые ссылки', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    const top = container.querySelector('.balloo-footer__row--top');
    expect(top).not.toBeNull();
    expect(top!.querySelector('a[href="/support"]')).not.toBeNull();
    // Правовые ссылки — внутри верхней строки
    const legal = top!.querySelector('.balloo-footer__links');
    expect(legal).not.toBeNull();
    expect(legal!.querySelectorAll('.balloo-footer__link').length).toBeGreaterThan(0);
  });

  it('нижняя строка: оба тикера + кнопка копирайта', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    const bottom = container.querySelector('.balloo-footer__row--bottom');
    expect(bottom).not.toBeNull();
    expect(bottom!.querySelectorAll('.balloo-footer__ticker-wrap').length).toBe(2);
    expect(bottom!.querySelector('.balloo-footer__copyright')).not.toBeNull();
    // Копирайт — ПОСЛЕ тикеров в DOM (на мобиле прижат вправо через margin-left:auto)
    const children = [...bottom!.children];
    expect(children[children.length - 1].className).toContain('balloo-footer__left');
  });

  it('клик по копирайту открывает меню (на обеих раскладках)', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    const copy = container.querySelector<HTMLButtonElement>('.balloo-footer__copyright');
    expect(copy).not.toBeNull();
    expect(container.querySelector('.balloo-footer__menu')).toBeNull();

    fireEvent.click(copy!);

    const menu = container.querySelector('.balloo-footer__menu');
    expect(menu).not.toBeNull();
    expect(menu!.querySelectorAll('.balloo-footer__menu-item').length).toBe(5);
  });

  it('на десктопе строки не вносят порядок в DOM-выход: правовые ссылки и тикеры на месте', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );
    // Порядок на десктопе восстанавливает CSS order (display:contents на строках),
    // DOM один и тот же для обеих раскладок — проверяем только наличие элементов.
    expect(container.querySelectorAll('.balloo-footer__row').length).toBe(2);
    expect(container.querySelectorAll('.balloo-footer__link').length).toBeGreaterThanOrEqual(4);
  });
});

// ─── Тик. 1796322339 — мобильный подвал: ОДНА строка ────────────────────────
// Требование владельца 03.12.2026: «мобильный подвал состоит из двух
// сегментов: морзе тикер (один для двух) и копирайт с меню. в одну строку»,
// «все ссылки из подвала — в меню копирайта».
/** Временная установка ширины вьюпорта (хук подвала читает innerWidth). */
function withWidth(px: number, fn: () => void) {
  const original = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: px,
  });
  try {
    fn();
  } finally {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: original,
    });
  }
}

describe('Footer — мобильный подвал в одну строку (тик. 1796322339)', () => {
  it('мобиль (360px): одной строкой — без верхней строки ссылок, один тикер + копирайт', () => {
    withWidth(360, () => {
      const { container } = render(
        <I18nProvider>
          <Footer />
        </I18nProvider>
      );

      // Верхней строки со ссылками больше нет
      expect(container.querySelector('.balloo-footer__row--top')).toBeNull();
      expect(container.querySelector('.balloo-footer--mobile')).not.toBeNull();

      // Ровно ОДИН тикер
      expect(container.querySelectorAll('.balloo-footer__ticker')).toHaveLength(1);

      // Строка = два сегмента: тикер и копирайт
      const bottom = container.querySelector('.balloo-footer__row--bottom');
      expect(bottom).not.toBeNull();
      expect(bottom!.querySelectorAll('.balloo-footer__ticker-wrap')).toHaveLength(1);
      expect(bottom!.querySelector('.balloo-footer__copyright')).not.toBeNull();
      const children = [...bottom!.children];
      expect(children[children.length - 1].className).toContain('balloo-footer__left');
    });
  });

  it('мобиль: все ссылки подвала уезжают в меню копирайта', () => {
    withWidth(360, () => {
      const { container } = render(
        <I18nProvider>
          <Footer />
        </I18nProvider>
      );

      // В строке подвала ссылок нет
      expect(container.querySelectorAll('.balloo-footer__link')).toHaveLength(0);

      const copy = container.querySelector<HTMLButtonElement>('.balloo-footer__copyright')!;
      fireEvent.click(copy);

      const items = [...container.querySelectorAll('.balloo-footer__menu-item')];
      const labels = items.map((i) => i.textContent || '');

      // Прежние 5 пунктов меню
      expect(labels).toEqual(
        expect.arrayContaining(['О компании', 'Контакты', 'О Balloo', 'Другие проекты компании', 'Поддержать нас'])
      );
      // Плюс «Поддержка» и правовые ссылки (Правила/Конфиденциальность/Cookies)
      expect(labels.some((l) => /поддержк/i.test(l))).toBe(true);
      expect(labels.some((l) => /правил/i.test(l))).toBe(true);
      expect(labels.some((l) => /конфиденц/i.test(l))).toBe(true);
      expect(labels.some((l) => /cookie/i.test(l))).toBe(true);
      expect(items.length).toBe(9);
    });
  });

  it('десктоп (1024px) не затронут: два тикера и строка ссылок на месте', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );
    expect(container.querySelector('.balloo-footer--mobile')).toBeNull();
    expect(container.querySelector('.balloo-footer__row--top')).not.toBeNull();
    expect(container.querySelectorAll('.balloo-footer__ticker')).toHaveLength(2);
  });
});

describe('FooterMorseSequence — один тикер, тексты по очереди (тик. 1796322339)', () => {
  it('стартует с ltr-текста и переключается на rtl ровно после одного прогона', () => {
    vi.useFakeTimers();
    withWidth(360, () => {
      const { container } = render(
        <FooterMorseSequence leftText="SOS" rightText="HELP" />
      );

      expect(container.querySelector('.balloo-footer__ticker--ltr')).not.toBeNull();
      expect(container.querySelector('.balloo-footer__morse-tip')?.textContent).toBe('SOS');

      // Длительность = ровно один прогон текущего паттерна
      const ms = morseRunDuration('SOS') * 1000;
      expect(ms).toBeGreaterThan(0);

      act(() => {
        vi.advanceTimersByTime(ms + 10);
      });

      // Тот же единственный тикер, но уже rtl и со вторым текстом
      expect(container.querySelectorAll('.balloo-footer__ticker')).toHaveLength(1);
      expect(container.querySelector('.balloo-footer__ticker--rtl')).not.toBeNull();
      expect(container.querySelector('.balloo-footer__morse-tip')?.textContent).toBe('HELP');
    });
  });

  it('пустой правый текст не зависает: цикл возвращается на ltr', () => {
    vi.useFakeTimers();
    const { container } = render(<FooterMorseSequence leftText="SOS" rightText="" />);

    expect(container.querySelector('.balloo-footer__ticker--ltr')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(morseRunDuration('SOS') * 1000 + 10);
    });

    // rtl показывать нечего → сразу обратно к ltr
    expect(container.querySelector('.balloo-footer__ticker--ltr')).not.toBeNull();
    expect(container.querySelector('.balloo-footer__morse-tip')?.textContent).toBe('SOS');
  });
});

// ============================================================
// Тик. 1796646000 S15: приходящее уведомление показывается БУКВАМИ
// 15 секунд, затем тикер возвращается к обычному (морзе) состоянию.
// Требование владельца (донор 1796583994 S15): морзе-узор нельзя прочесть
// с ходу, поэтому именно уведомление — читаемым текстом.
// ============================================================

describe('Уведомление буквами 15 с, затем возврат к морзе (тик. 1796646000 S15)', () => {
  it('NOTIFICATION_TTL_MS = 15000 и уведомление гаснет ровно по нему', () => {
    vi.useFakeTimers();
    expect(NOTIFICATION_TTL_MS).toBe(15_000);

    act(() => {
      useFooterTickerStore.getState().setNotification({ source: 'Чат', body: 'Привет' });
    });

    act(() => {
      vi.advanceTimersByTime(NOTIFICATION_TTL_MS - 1);
    });
    expect(useFooterTickerStore.getState().mode).toBe('notification');

    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(useFooterTickerStore.getState().mode).toBe('idle');
    expect(useFooterTickerStore.getState().left).toBe('');
  });

  it('режим letters рисует читаемые буквы и НЕ рисует морзе-ячейки', () => {
    const { container } = render(
      <FooterMorseTicker text="Привет" direction="ltr" mode="letters" />
    );

    expect(container.querySelector('.balloo-footer__ticker--letters')).not.toBeNull();
    const letters = container.querySelectorAll('.balloo-footer__letter');
    expect(letters.length).toBeGreaterThan(0);
    // Текст читается прямо в треке (первый прогон из двух одинаковых)
    expect(container.querySelector('.balloo-footer__ticker-run')?.textContent).toBe('Привет');
    // Морзе-ячеек в буквенном режиме нет
    expect(container.querySelectorAll('.balloo-footer__morse').length).toBe(0);
  });

  it('Footer: уведомление → буквы, через 15 с → снова морзе со слоганом', () => {
    vi.useFakeTimers();
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    // idle — морзе, букв нет
    expect(container.querySelectorAll('.balloo-footer__morse').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.balloo-footer__letter').length).toBe(0);

    act(() => {
      useFooterTickerStore.getState().setNotification({ source: 'Анна', body: 'Привет!' });
    });

    // Уведомление читается буквами (источник + тело), морзе-ячеек не осталось
    expect(container.querySelector('.balloo-footer__ticker--letters')).not.toBeNull();
    const runs = Array.from(container.querySelectorAll('.balloo-footer__ticker-run')).map(
      (n) => n.textContent
    );
    expect(runs).toContain('Привет!');
    expect(container.querySelectorAll('.balloo-footer__morse').length).toBe(0);

    // 15 с прошли — возврат к обычному состоянию (морзе + idle-тексты)
    act(() => {
      vi.advanceTimersByTime(NOTIFICATION_TTL_MS + 50);
    });
    expect(useFooterTickerStore.getState().mode).toBe('idle');
    expect(container.querySelectorAll('.balloo-footer__letter').length).toBe(0);
    expect(container.querySelectorAll('.balloo-footer__morse').length).toBeGreaterThan(0);
  });

  it('«Обновление» и ЧС остаются морзе (буквы — только уведомление)', () => {
    const { container } = render(
      <I18nProvider>
        <Footer />
      </I18nProvider>
    );

    act(() => {
      useFooterTickerStore.getState().setUpdate({ right: 'Релиз 0.5' });
    });
    expect(container.querySelector('.balloo-footer__ticker--letters')).toBeNull();
    expect(container.querySelectorAll('.balloo-footer__morse').length).toBeGreaterThan(0);

    act(() => {
      useFooterTickerStore.getState().setEmergency({ left: 'ЧС', right: 'Пожар' });
    });
    expect(container.querySelector('.balloo-footer__ticker--letters')).toBeNull();
    expect(container.querySelector('.balloo-footer__ticker--emergency')).not.toBeNull();
  });
});
