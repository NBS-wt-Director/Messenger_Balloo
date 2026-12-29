// LearningHelp — справка для текущего экрана (i18n, тик. 1798401130 Ф1/7а).

import React, { useEffect } from 'react';
import { useUIStore } from '@/store/uiStore';
import { useI18n } from '@/components/providers/I18nProvider';
import type { LearningGuide } from './learningGuides';
import { markGuideSeen } from './learningGuides';

interface LearningHelpProps {
  guide: LearningGuide;
}

export function LearningHelp({ guide }: LearningHelpProps) {
  const setLearningMode = useUIStore((s) => s.setLearningMode);
  const { t } = useI18n();

  useEffect(() => {
    markGuideSeen(window.localStorage, guide);
  }, [guide]);

  return (
    <div
      className="learning-help"
      role="dialog"
      aria-modal="true"
      aria-label={t('learning.help.title', { title: t(guide.titleKey) })}
      onClick={(e) => {
        if (e.target === e.currentTarget) setLearningMode(false);
      }}
    >
      <div className="learning-help__window">
        <div className="learning-help__header">
          <span className="learning-help__icon" aria-hidden="true">🎓</span>
          <span className="learning-help__title">{t('learning.help.title', { title: t(guide.titleKey) })}</span>
          <button
            type="button"
            className="btn btn--tertiary btn--sm"
            onClick={() => setLearningMode(false)}
            aria-label={t('learning.help.close')}
          >
            ✕
          </button>
        </div>
        <ul className="learning-help__list">
          {guide.hints.map((hint) => (
            <li key={hint.textKey} className="learning-help__item">
              <span className="learning-help__item-icon" aria-hidden="true">{hint.icon}</span>
              <span>{t(hint.textKey)}</span>
            </li>
          ))}
        </ul>
        <div className="learning-help__footer">
          <span className="text-muted" style={{ fontSize: 12 }}>
            {t('learning.help.reopenHint')}
          </span>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setLearningMode(false)}
          >
            {t('learning.help.understood')}
          </button>
        </div>
      </div>
    </div>
  );
}
