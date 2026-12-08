// Регресс-тест прокрутки экрана историй (тикет 1795859968).
//
// Причина появления: на `#/stories` прокрутка отсутствовала полностью.
// Корень экрана — `<div className="stories-screen">`, но ни одного правила для
// этого класса в CSS не было. Все предки в MainLayout стоят с
// `overflow: hidden`, поэтому прокрутку обязан давать сам контейнер экрана
// (тот же паттерн, что и `.page-container`). jsdom не считает layout,
// поэтому проверяем сам CSS-контракт правила и его подключение к экрану.

import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import StoriesScreen from '../../screens/stories/StoriesScreen';

vi.mock('@/services/api', () => ({
  api: {
    get: vi.fn(() => Promise.resolve({ stories: [], nextCursor: null })),
    post: vi.fn(() => Promise.resolve({})),
  },
}));

const cssPath = path.resolve(__dirname, '../../screens/stories/stories.css');
const css = readFileSync(cssPath, 'utf8');

/** Текст одного правила `.stories-screen { ... }` (первое вхождение). */
function ruleBody(selector: string): string {
  const at = css.indexOf(`${selector} {`);
  expect(at, `в stories.css нет правила «${selector}»`).toBeGreaterThan(-1);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}

describe('stories.css — прокрутка экрана историй (тик. 1795859968)', () => {
  it('import подключён в обоих экранах историй', () => {
    for (const screen of ['StoriesScreen.tsx', 'StoryCreateScreen.tsx']) {
      const src = readFileSync(
        path.resolve(__dirname, `../../screens/stories/${screen}`),
        'utf8'
      );
      expect(src, `${screen}: нет import './stories.css'`).toContain(
        "import './stories.css'"
      );
    }
  });

  it('.stories-screen — скролл-контейнер (flex + min-height:0 + overflow-y:auto)', () => {
    const body = ruleBody('.stories-screen');
    // Без flex:1 контейнер не займёт высоту MainLayout и нечего прокручивать.
    expect(body).toMatch(/flex:\s*1\b/);
    // Без min-height:0 flex-элемент не сжимается ниже содержимого.
    expect(body).toMatch(/min-height:\s*0/);
    // Без overflow-y:auto содержимое режется родительским overflow:hidden.
    expect(body).toMatch(/overflow-y:\s*auto/);
  });

  it('.story-create-screen — тот же скролл-паттерн для формы создания', () => {
    const body = ruleBody('.story-create-screen');
    expect(body).toMatch(/flex:\s*1\b/);
    expect(body).toMatch(/min-height:\s*0/);
    expect(body).toMatch(/overflow-y:\s*auto/);
  });

  it('глобально полоса скрыта, но прокрутка остаётся (требование U2)', () => {
    const globalCss = readFileSync(
      path.resolve(__dirname, '../../styles/global.css'),
      'utf8'
    );
    // display:none на псевдоэлементе отключает прокрутку в части Chromium —
    // маскировать полосу разрешено только нулевым размером.
    expect(globalCss).not.toMatch(/::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
    expect(globalCss).toMatch(/::-webkit-scrollbar\s*\{[^}]*width:\s*0/);
  });
});

describe('StoriesScreen — корень экрана использует класс со скроллом', () => {
  it('рендерит корень с классом .stories-screen', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/stories']}>
        <StoriesScreen />
      </MemoryRouter>
    );
    expect(container.querySelector('.stories-screen')).not.toBeNull();
  });
});
