// Footer — ЕДИНЫЙ подвал всех сайтов balloo.su (тик. №1, P35; переработка
// 24.11.2026, тик. 1795507295 — структура по требованию владельца).
//
// Десктоп (>600px) — одна строка (порядок через CSS order, display: contents):
//   [© copy → меню] ···точки··· [Поддержка] ···точки··· [Правила|Конфиденциальность|Cookies]
//
// Мобильный (≤600px, тик. 1796322339 — переделка раскладки 1796029272 A по
// требованию владельца) — ОДНА строка из двух сегментов:
//   [морзе-тикер: один, по очереди ltr-текст затем rtl-текст на том же месте]
//   [© Balloo → меню]
// Все ссылки подвала («Поддержка» + правовые) на мобиле уезжают в меню
// копирайта — отдельной строки ссылок больше нет.
//
// Меню (клик по copyright): «О компании» и «Поддержать нас» — рабочие экраны;
// «Контакты» и «Другие проекты компании» — заглушка «Экран в разработке»
// (требование владельца 24.11.2026: пункты активны, а не «(Позже)»).
// Пустые зоны заполнены декоративными «бегущими» точками (.balloo-footer__dots).
// Стили — @balloo/ui/styles/chrome.css.
// Хост-осознанные ссылки (тик. 1794575221): на чужих поддоменах balloo.su
// маршруты правового блока — абсолютные hash-URL (строит ecosystem.ts).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../providers/I18nProvider';
import type { TranslationKey } from '@balloo/shared';
import { footerLinksForHost, mainSiteUrl } from './ecosystem';
import { FooterMorseTicker, FooterMorseSequence } from './FooterMorseTicker';
import { useFooterTickerStore } from '../store/footerTickerStore';
import { formatTimeZoneCity } from '../lib/locale';

/**
 * Мобильный брейкпоинт подвала — синхронизирован с `@media (max-width: 600px)`
 * в chrome.css. Read по innerWidth + resize, а не matchMedia: в jsdom
 * matchMedia не отдаёт мобильное состояние, и раскладка не проверялась бы
 * тестами (тот же приём, что в web/src/hooks/useIsMobile.ts).
 */
export const FOOTER_MOBILE_BREAKPOINT = 600;

function useFooterMobile(): boolean {
  const read = () =>
    typeof window !== 'undefined' && window.innerWidth <= FOOTER_MOBILE_BREAKPOINT;

  const [isMobile, setIsMobile] = useState(read);

  useEffect(() => {
    const onResize = () => setIsMobile(read());
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isMobile;
}


export interface FooterLink {
  key: TranslationKey | string;
  href: string;
}

// Правовые ссылки по умолчанию (тик. 1795507295): только три пункта —
// «Поддержка» вынесена отдельной ссылкой, «О компании»/«Поддержать нас» — в меню.
export const DEFAULT_FOOTER_LINKS: FooterLink[] = footerLinksForHost();

/** Пункты меню подвала (тик. 1795507295). Готовые — свой маршрут, неготовые — заглушка. */
const comingSoon = (name: string) => `/coming-soon?name=${encodeURIComponent(name)}`;

export const FOOTER_MENU_ITEMS: { key: string; label: string; href: string }[] = [
  { key: 'about-company', label: 'О компании', href: '/about-company' },
  { key: 'contacts', label: 'Контакты', href: comingSoon('Контакты') },
  { key: 'about-balloo', label: 'О Balloo', href: '/about-balloo' },
  { key: 'other-projects', label: 'Другие проекты компании', href: comingSoon('Другие проекты компании') },
  { key: 'donate', label: 'Поддержать нас', href: '/donat' },
];

interface FooterProps {
  /** Ссылки правового блока (default: Правила/Конфиденциальность/Cookies) */
  links?: FooterLink[];
  /** Клик по copyright (если задан — меню не открывается) */
  onCopyrightClick?: () => void;
}

export function Footer({ links = DEFAULT_FOOTER_LINKS, onCopyrightClick }: FooterProps) {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const leftRef = useRef<HTMLDivElement>(null);

  // Морзе-тикер (тик. 1795677854): idle → слоган + часовой пояс/город,
  // активное уведомление → источник/тело (store с приоритетами).
  const tickerMode = useFooterTickerStore((s) => s.mode);
  const tickerLeft = useFooterTickerStore((s) => s.left);
  const tickerRight = useFooterTickerStore((s) => s.right);
  const tzCity = useMemo(() => formatTimeZoneCity(), []);
  const isIdle = tickerMode === 'idle';
  const leftText = isIdle ? t('footer.slogan' as TranslationKey) : tickerLeft;
  const rightText = isIdle ? tzCity : tickerRight;
  const tickerVariant = tickerMode === 'emergency' ? 'emergency' : 'default';
  /**
   * Тик. 1796646000 S15: приходящее уведомление читается буквами (15 с —
   * NOTIFICATION_TTL_MS в store), а не азбукой Морзе: узор морзе нельзя
   * прочесть с ходу, а сообщение должно быть понятно сразу. Остальные
   * режимы (idle-слоган, «Обновление», ЧС) остаются морзе.
   */
  const tickerRenderMode: 'morse' | 'letters' =
    tickerMode === 'notification' ? 'letters' : 'morse';

  const isMobile = useFooterMobile();

  // Пункты меню копирайта. На десктопе — прежние пять (ссылки правового блока
  // живут в строке). На мобиле строки ссылок нет, поэтому в меню попадают и
  // «Поддержка», и правовые ссылки (тик. 1796322339).
  const menuItems = useMemo(() => {
    const base = FOOTER_MENU_ITEMS.map((item) => ({
      key: item.key,
      label: item.label,
      href: mainSiteUrl(item.href),
    }));
    if (!isMobile) return base;
    return [
      ...base,
      { key: 'support', label: t('footer.support' as TranslationKey), href: mainSiteUrl('/support') },
      // links уже host-aware (footerLinksForHost применил mainSiteUrl) — повторно
      // оборачивать нельзя, иначе получим balloo.su/#/https://…
      ...links.map((link) => ({
        key: String(link.key),
        label: t(link.key as TranslationKey),
        href: link.href,
      })),
    ];
  }, [isMobile, links, t]);

  // Закрытие меню по клику вне и по Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (leftRef.current && !leftRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleCopyClick = () => {
    if (onCopyrightClick) {
      onCopyrightClick();
      return;
    }
    setMenuOpen((v) => !v);
  };

  return (
    <footer className={`balloo-footer${isMobile ? ' balloo-footer--mobile' : ''}`}>
      {/* Строка 1 (верхняя, светлее): Поддержка + правовые ссылки.
          Только десктоп. На мобиле эти ссылки переезжают в меню копирайта
          (тик. 1796322339), отдельной строки нет.
          На десктопе display:contents на .balloo-footer__row — дети
          становятся прямыми flex-детьми .balloo-footer; CSS order
          (chrome.css) восстанавливает прежний однострочный порядок. */}
      {!isMobile && (
        <div className="balloo-footer__row balloo-footer__row--top">
          <a className="balloo-footer__link" href={mainSiteUrl('/support')}>
            {t('footer.support' as TranslationKey)}
          </a>
          <div className="balloo-footer__links">
            {links.map((link) => (
              <a key={String(link.key)} className="balloo-footer__link" href={link.href}>
                {t(link.key as TranslationKey)}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Строка 2 (нижняя, темнее): морзе + кнопка «копирайт».
          Десктоп: два тикера (ltr и rtl) бегут от краёв к центру.
          Мобиль: ОДИН тикер, прогоняющий тексты по очереди (тик. 1796322339).
          Копирайт прижат к правому краю (margin-left: auto в chrome.css). */}
      <div className="balloo-footer__row balloo-footer__row--bottom">
        {isMobile ? (
          <FooterMorseSequence
            leftText={leftText}
            rightText={rightText}
            variant={tickerVariant}
            mode={tickerRenderMode}
          />
        ) : (
          <>
            <FooterMorseTicker text={leftText} direction="ltr" variant={tickerVariant} mode={tickerRenderMode} />
            <FooterMorseTicker text={rightText} direction="rtl" variant={tickerVariant} mode={tickerRenderMode} />
          </>
        )}
        <div className="balloo-footer__left" ref={leftRef}>
          <button
            type="button"
            className="balloo-footer__copyright"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={handleCopyClick}
          >
            © Balloo Messenger 2026
          </button>
          {menuOpen && (
            <div className="balloo-footer__menu" role="menu">
              {menuItems.map((item) => (
                <a key={item.key} className="balloo-footer__menu-item" role="menuitem" href={item.href}>
                  {item.label}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
