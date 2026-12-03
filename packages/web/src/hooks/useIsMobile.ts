// useIsMobile — мобильный брейкпоинт (тик. 1796029272 B).
//
// Мобильное поведение нужно не только MainLayout (какие колонки показывать),
// но и самому Sidebar (клик по иконке раскрывает панель, ширина рейла 48px).
// Раньше «мобильность» жила внутри MainLayout локальным состоянием, и Sidebar
// о ней не знал.
//
// Реализация — слушатель resize, а не matchMedia: в тестовой среде (jsdom)
// matchMedia замокана на matches:false (packages/web/src/__tests__/setup.ts),
// поэтому на ней мобильное поведение не проверялось бы вовсе.

import { useEffect, useState } from 'react';

/** Единая граница мобильного брейкпоинта (совпадает с @media в styles/chat.css). */
export const MOBILE_BREAKPOINT = 768;

export function useIsMobile(): boolean {
  const read = () =>
    typeof window !== 'undefined' && window.innerWidth <= MOBILE_BREAKPOINT;

  const [isMobile, setIsMobile] = useState(read);

  useEffect(() => {
    const onResize = () => setIsMobile(read());
    // Перечитать: innerWidth мог измениться между рендером и подпиской.
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isMobile;
}
