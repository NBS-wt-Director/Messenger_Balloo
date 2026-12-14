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
}

export function DonateHint({ className }: DonateHintProps) {
  const { t } = useI18n();

  return (
    <a
      className={`donate-hint${className ? ` ${className}` : ''}`}
      href={donateUrl()}
      data-testid="donate-hint"
    >
      <span className="donate-hint__icon" aria-hidden="true">
        ❤️
      </span>
      <span className="donate-hint__text">{t('menu.supportDevelopment')}</span>
    </a>
  );
}