// DonateHint — призыв поддержать разработку донатом со ссылкой на страницу
// донатов главного SPA (тик. 1797273700, решение владельца 14.12.2026:
// «с призывом ускорить разработку донатом и ссылкой на соответствующую
// страницу (в селекторе языков так же)»).
//
// Общий блок для окон селекторов темы и языка: один и тот же текст и цель,
// поэтому вынесен отдельным компонентом. Ссылка — donateUrl (hash-роутер).

import React from 'react';
import { useI18n } from '../providers/I18nProvider';
import { donateUrl } from './ecosystem';

export interface DonateHintProps {
  /** Дополнительный класс на ссылке. */
  className?: string;
  /** Вызывается после перехода (закрыть модалку/подменю). */
  onNavigate?: () => void;
}

export function DonateHint({ className, onNavigate }: DonateHintProps) {
  const { t } = useI18n();
  const href = donateUrl();

  return (
    <a
      className={`donate-hint${className ? ` ${className}` : ''}`}
      href={href}
      data-testid="donate-hint"
      /*
       * Тик. 1797603549 D-6: ссылка в окне темы/языка не срабатывала — окно
       * рендерится порталом, а родительское меню закрывается по внешнему
       * `mousedown`: модалка размонтировалась раньше, чем браузер успевал
       * выполнить переход по `click`. Перехватываем нажатие и переходим сами.
       */
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (href.startsWith('#')) {
          window.location.hash = href;
        } else {
          window.location.assign(href);
        }
        onNavigate?.();
      }}
    >
      <span className="donate-hint__icon" aria-hidden="true">
        ❤️
      </span>
      <span className="donate-hint__text">{t('menu.supportDevelopment')}</span>
    </a>
  );
}