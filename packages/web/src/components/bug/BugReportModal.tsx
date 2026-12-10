// BugReportModal — форма «Сообщить о баге» (тик. 1796805236).
//
// Продумано так, чтобы отчёт стоил пользователю минимум усилий, но давал нам
// максимум полезного:
//   • одно обязательное поле — «что случилось»;
//   • техснимок собирается автоматически и показан раскрываемым блоком —
//     пользователь видит ТОЧНЫЙ состав и может снять галочку;
//   • всё, что уходит, уже обезличено (sanitizeText/sanitizeUrl на клиенте и
//     повторно на сервере);
//   • нет сети — отчёт кладётся в очередь localStorage и уходит при онлайне.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeText, sanitizeRouteFragment } from '@balloo/shared';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { collectClientMeta, collectTechInfo, currentRouteForReport } from '@/utils/bugContext';
import './BugReport.css';

interface BugReportModalProps {
  onClose: () => void;
  onSent?: (publicId: string) => void;
}

type Kind = 'bug' | 'ux' | 'idea';
type Severity = 'blocker' | 'major' | 'minor';

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: 'bug', label: 'Что-то не работает' },
  { value: 'ux', label: 'Неудобно пользоваться' },
  { value: 'idea', label: 'Идея' },
];

const SEVERITY_OPTIONS: { value: Severity; label: string }[] = [
  { value: 'blocker', label: 'Не могу пользоваться' },
  { value: 'major', label: 'Мешает' },
  { value: 'minor', label: 'Мелочь' },
];

const PENDING_KEY = 'balloo.bugReports.pending';
const SUMMARY_MIN = 10;
const SUMMARY_MAX = 4000;

interface PendingReport {
  payload: Record<string, unknown>;
  createdAt: number;
}

function readPending(): PendingReport[] {
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    return raw ? (JSON.parse(raw) as PendingReport[]) : [];
  } catch {
    return [];
  }
}

function writePending(items: PendingReport[]): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(items.slice(-10)));
  } catch {
    /* нет места — не критично, отчёт уже не сохранить */
  }
}

/** Отправить накопленную очередь (вызывается при отправке и при онлайне). */
export async function flushPendingBugReports(): Promise<void> {
  const items = readPending();
  if (items.length === 0) return;
  const rest: PendingReport[] = [];
  for (const item of items) {
    try {
      await api.createBugReport(item.payload as Parameters<typeof api.createBugReport>[0]);
    } catch {
      rest.push(item);
    }
  }
  writePending(rest);
}

export const BugReportModal: React.FC<BugReportModalProps> = ({ onClose, onSent }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [kind, setKind] = useState<Kind>('bug');
  const [severity, setSeverity] = useState<Severity>('major');
  const [summary, setSummary] = useState('');
  const [expected, setExpected] = useState('');
  const [steps, setSteps] = useState('');
  const [includeTech, setIncludeTech] = useState(true);
  const [showTech, setShowTech] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);

  // Предпросмотр техснимка: считается один раз при открытии — то, что реально
  // уйдёт. Пересчёт на каждый ввод текста не нужен и стоит дорого.
  const techPreview = useMemo(
    () => JSON.stringify({ clientMeta: collectClientMeta(isAuthenticated), techInfo: collectTechInfo() }, null, 2),
    [isAuthenticated]
  );

  // Досылаем очередь, как только появилась сеть.
  useEffect(() => {
    const onOnline = () => void flushPendingBugReports();
    window.addEventListener('online', onOnline);
    void flushPendingBugReports();
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Esc закрывает модалку (как в остальных формах проекта).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const summaryClean = sanitizeText(summary);
  const tooShort = summaryClean.trim().length < SUMMARY_MIN;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || tooShort) return;
    setSending(true);
    setError(null);

    const payload: Parameters<typeof api.createBugReport>[0] = {
      kind,
      severity,
      summary: summaryClean.trim(),
      expected: expected.trim() ? sanitizeText(expected).trim() : undefined,
      steps: steps.trim() ? sanitizeText(steps).trim() : undefined,
      route: sanitizeRouteFragment(currentRouteForReport()),
      appVersion: collectClientMeta(isAuthenticated).appVersion as string | null,
      includeTech,
      clientMeta: includeTech ? collectClientMeta(isAuthenticated) : null,
      techInfo: includeTech ? collectTechInfo() : null,
      website: honeypotRef.current?.value ?? '',
    };

    try {
      const result = await api.createBugReport(payload);
      setSentId(result.publicId);
      onSent?.(result.publicId);
    } catch (err: any) {
      // Нет сети/сервер недоступен — не теряем отчёт: очередь досылает позже.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline) {
        writePending([...readPending(), { payload, createdAt: Date.now() }]);
        setSentId('queued');
      } else {
        setError(err?.message || 'Не удалось отправить отчёт');
      }
    } finally {
      setSending(false);
    }
  };

  if (sentId) {
    const queued = sentId === 'queued';
    return (
      <div className="bug-modal__backdrop" role="dialog" aria-modal="true">
        <div className="bug-modal bug-modal--done">
          <div className="bug-modal__done-icon">✅</div>
          <h2 className="bug-modal__title">{queued ? 'Отправим позже' : 'Спасибо!'}</h2>
          <p className="bug-modal__text">
            {queued
              ? 'Нет сети — отчёт сохранён и уйдёт автоматически, когда связь появится.'
              : `Отчёт ${sentId} отправлен. Личные данные не передавались — только технические.`}
          </p>
          {!queued && (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => navigator.clipboard?.writeText(sentId)}
            >
              Скопировать номер
            </button>
          )}
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bug-modal__backdrop" role="dialog" aria-modal="true" aria-label="Сообщить о баге">
      <form className="bug-modal" onSubmit={submit}>
        <div className="bug-modal__head">
          <h2 className="bug-modal__title">🐞 Сообщить о баге</h2>
          <button type="button" className="bug-modal__close" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <label className="bug-modal__label" htmlFor="bug-summary">
          Что случилось <span className="bug-modal__req">*</span>
        </label>
        <textarea
          id="bug-summary"
          className="bug-modal__textarea"
          rows={4}
          maxLength={SUMMARY_MAX}
          placeholder="Опишите своими словами: что вы делали и что пошло не так"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          autoFocus
        />
        <div className="bug-modal__hint">
          {summaryClean.trim().length < SUMMARY_MIN
            ? `Минимум ${SUMMARY_MIN} символа`
            : `${summaryClean.length} / ${SUMMARY_MAX}`}
        </div>

        <div className="bug-modal__row">
          <div>
            <span className="bug-modal__label">Тип</span>
            <div className="bug-modal__chips">
              {KIND_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`bug-chip${kind === o.value ? ' bug-chip--active' : ''}`}
                  onClick={() => setKind(o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="bug-modal__label">Насколько мешает</span>
            <div className="bug-modal__chips">
              {SEVERITY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className={`bug-chip${severity === o.value ? ' bug-chip--active' : ''}`}
                  onClick={() => setSeverity(o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="bug-modal__label" htmlFor="bug-expected">
          Что ожидали
        </label>
        <input
          id="bug-expected"
          className="bug-modal__input"
          value={expected}
          maxLength={2000}
          placeholder="Необязательно"
          onChange={(e) => setExpected(e.target.value)}
        />

        <label className="bug-modal__label" htmlFor="bug-steps">
          Шаги
        </label>
        <textarea
          id="bug-steps"
          className="bug-modal__textarea"
          rows={2}
          maxLength={2000}
          placeholder="Необязательно: 1) … 2) … 3) …"
          value={steps}
          onChange={(e) => setSteps(e.target.value)}
        />

        {/* Honeypot: скрыто от человека, заполняется только автоматикой. */}
        <input
          ref={honeypotRef}
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="bug-modal__honeypot"
        />

        <div className="bug-modal__tech">
          <label className="bug-modal__tech-toggle">
            <input
              type="checkbox"
              checked={includeTech}
              onChange={(e) => setIncludeTech(e.target.checked)}
            />
            Приложить технические данные
          </label>
          <button
            type="button"
            className="bug-modal__tech-link"
            onClick={() => setShowTech((v) => !v)}
          >
            {showTech ? 'Скрыть' : 'Что уйдёт'}
          </button>
          {showTech && <pre className="bug-modal__pre">{techPreview}</pre>}
        </div>

        {isAuthenticated ? (
          <p className="bug-modal__hint">
            Ответ придёт в чат поддержки — назовите номер отчёта.
          </p>
        ) : (
          <p className="bug-modal__hint">
            Вы не вошли — обратную связь по отчёту не обещаем.
          </p>
        )}

        {error && (
          <div className="bug-modal__error" role="alert">
            {error}
          </div>
        )}

        <div className="bug-modal__actions">
          <button type="button" className="btn btn--secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn btn--primary" disabled={sending || tooShort}>
            {sending ? 'Отправляем…' : 'Отправить'}
          </button>
        </div>
      </form>
    </div>
  );
};