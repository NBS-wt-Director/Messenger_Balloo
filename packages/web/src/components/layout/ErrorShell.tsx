// Общая оболочка страниц ошибок: единый каркас (шапка + левая панель + подвал).
// Правка владельца к В-1..В-8: «на каждой странице — общий подвал».
// Макеты: mockups/shared/error-*.html
// Тик. DBG___-web-chrome-scroll-regress: .app-shell/.app-shell__body/.error-page
// не описаны ни в одном CSS — каркас (flex-колонка 100vh, прокрутка контента,
// левая панель) даёт общий PageChrome.

import type { ReactNode } from 'react';
import { PageChrome } from '../chrome/PageChrome';

interface Props {
  children: ReactNode;
  /** Текст в topbar__title (например «Ошибка 403») */
  title: string;
}

export function ErrorShell({ children, title }: Props) {
  return (
    <PageChrome title={title}>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
        <div className="error-page">{children}</div>
      </div>
    </PageChrome>
  );
}
