import React, { useEffect, useState } from 'react';
import { useI18n } from '@/components/providers/I18nProvider';
import type { LearningGuide } from './learningGuides';
import { markGuideSeen, shouldPromptForGuide } from './learningGuides';

interface LearningPromptProps {
  guide: LearningGuide;
  onStart: () => void;
}

export function LearningPrompt({ guide, onStart }: LearningPromptProps) {
  const [visible, setVisible] = useState(false);
  const { t } = useI18n();

  useEffect(() => {
    const dismissedKey = `balloo.learning-prompt.${guide.id}.${guide.version}`;
    let dismissed = false;
    try {
      dismissed = window.sessionStorage.getItem(dismissedKey) === 'true';
    } catch {
      // Storage restrictions should not prevent the user from seeing help.
    }
    setVisible(shouldPromptForGuide(window.localStorage, guide) && !dismissed);
  }, [guide.id, guide.version]);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem(`balloo.learning-prompt.${guide.id}.${guide.version}`, 'true');
    } catch {
      // The current view still dismisses even when session storage is disabled.
    }
    setVisible(false);
  };

  return (
    <aside className="learning-prompt" aria-label={t('learning.prompt.aria')}>
      <div>
        <strong>{t('learning.prompt.title')}</strong>
        <p>{t('learning.prompt.body')}</p>
      </div>
      <div className="learning-prompt__actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={onStart}>
          {t('learning.prompt.start')}
        </button>
        <button type="button" className="btn btn--tertiary btn--sm" onClick={dismiss}>
          {t('learning.prompt.later')}
        </button>
      </div>
    </aside>
  );
}
