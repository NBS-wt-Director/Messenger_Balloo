// LearningHelp — русская справка для текущего экрана.

import React, { useEffect } from 'react';
import { useUIStore } from '@/store/uiStore';
import type { LearningGuide } from './learningGuides';
import { markGuideSeen } from './learningGuides';

interface LearningHelpProps {
  guide: LearningGuide;
}

export function LearningHelp({ guide }: LearningHelpProps) {
  const setLearningMode = useUIStore((s) => s.setLearningMode);

  useEffect(() => {
    markGuideSeen(window.localStorage, guide);
  }, [guide]);

  return (
    <div
      className="learning-help"
      role="dialog"
      aria-modal="true"
      aria-label={`Обучение: ${guide.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) setLearningMode(false);
      }}
    >
      <div className="learning-help__window">
        <div className="learning-help__header">
          <span className="learning-help__icon" aria-hidden="true">🎓</span>
          <span className="learning-help__title">Обучение: {guide.title}</span>
          <button
            type="button"
            className="btn btn--tertiary btn--sm"
            onClick={() => setLearningMode(false)}
            aria-label="Закрыть обучение"
          >
            ✕
          </button>
        </div>
        <ul className="learning-help__list">
          {guide.hints.map((hint) => (
            <li key={hint.text} className="learning-help__item">
              <span className="learning-help__item-icon" aria-hidden="true">{hint.icon}</span>
              <span>{hint.text}</span>
            </li>
          ))}
        </ul>
        <div className="learning-help__footer">
          <span className="text-muted" style={{ fontSize: 12 }}>
            Это обучение можно открыть снова в любой момент — нажмите на заголовок экрана.
          </span>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setLearningMode(false)}
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
}
