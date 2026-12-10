// BugReportModal — форма «Сообщить о баге» (тик. 1796805236).
//
// С тик. 1796900310 живёт в @balloo/ui и не знает о конкретном узле:
//   • данные для отправки передаёт `submit` (web — свой api-клиент, остальные —
//     дефолтный fetch на VITE_API_URL);
//   • авторизация — проп `isAuthenticated` (null — «неизвестно», гостевая форма);
//   • `node` попадает в техснимок, чтобы по отчёту было видно, какой узел шалит.
//
// Продумано так, чтобы отчёт стоил пользователю минимум усилий, но давал нам
// максимум полезного:
//   • одно обязательное поле — «что случилось»;
//   • техснимок собирается автоматически и показан раскрываемым блоком —
//     пользователь видит ТОЧНЫЙ состав и может снять галочку;
//   • всё, что уходит, уже обезличено (sanitizeText/sanitizeUrl на клиенте и
//     повторно на сервере);
//   • нет сети — отчёт кладётся в очередь localStorage и уходит при онлайне.
//
// Окно рендерится ПОРТАЛОМ в document.body: у `.topbar` стоит backdrop-filter,
// который делает шапку containing block для `position: fixed` — внутри неё
// оверлей привязывался к полоске 56px и окно уезжало из центра.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { sanitizeText, sanitizeRouteFragment } from '@balloo/shared';
import { collectClientMeta, collectTechInfo, currentRouteForReport } from './bugContext';
import '../../styles/bugReport.css';

export type BugKind = 'bug' | 'ux' | 'idea';
export type BugSeverity = 'blocker' | 'major' | 'minor';

/** Тело отчёта — уже обезличенное. Совпадает с POST /api/bug-reports. */
export interface BugReportPayload {
  kind: BugKind;
  severity: BugSeverity;
  summary: string;
  expected?: string;
  steps?: string;
  route?: string;
  appVersion?: string | null;
  includeTech?: boolean;
  clientMeta?: Record<string, unknown> | null;
  techInfo?: Record<string, unknown> | null;
  /** Honeypot: человек сюда не пишет — поле скрыто в форме. */
  website?: string;
}

export type BugReportSubmit = (payload: BugReportPayload) => Promise<{ publicId: string }>;

export interface BugReportModalProps {
  onClose: () => void;
  onSent?: (publicId: string) => void;
  /** true — авторизован, false — гость, null/undefined — узел не знает. */
  isAuthenticated?: boolean | null;
  /** Отправка отчёта. Нет — дефолтный fetch на VITE_API_URL. */
  submit?: BugReportSubmit;
  /** Узел экосистемы для техснимка: web, admin, features, history, download… */
  node?: string;
  /** Ключ очереди офлайн-отчётов (у узлов общий, чтобы не плодить хранилища). */
  pendingKey?: string;
}

const DEFAULT_PENDING_KEY = 'balloo.bugReports.pending';
const SUMMARY_MIN = 10;
const SUMMARY_MAX = 4000;

const KIND_OPTIONS: { value: BugKind; label: string }[] = [
  { value: 'bug', label: 'Что-то не работает' },
  { value: 'ux', label: 'Неудобно пользоваться' },
  { value: 'idea', label: 'Идея' },
];

const SEVERITY_OPTIONS: { value: BugSeverity; label: string }[] = [
  { value: 'blocker', label: 'Не могу пользоваться' },
  { value: 'major', label: 'Мешает' },
  { value: 'minor', label: 'Мелочь' },
];

interface PendingReport {
  payload: BugReportPayload;
  createdAt: number;
}

/** База API узла: запекается в бандль на сборке (как во всех клиентах). */
function apiBase(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string> }).env;
    return env?.VITE_API_URL || 'http://localhost:3100';
  } catch {
    return 'http://localhost:3100';
  }
}

/**
 * Отправка по умолчанию: публичный POST /api/bug-reports.
 * Подходит любому узлу — сервер принимает отчёт и от гостя.
 */
export const defaultBugReportSubmit: BugReportSubmit = async (payload) => {
  const response = await fetch(`${apiBase()}/api/bug-reports`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || `Не удалось отправить отчёт (${response.status})`);
  }
  return (await response.json()) as { publicId: string };
};

function readPending(key: string): PendingReport[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as PendingReport[]) : [];
  } catch {
    return [];
  }
}

function writePending(key: string, items: PendingReport[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(-10)));
  } catch {
    /* нет места — не критично, отчёт уже не сохранить */
  }
}

/** Отправить накопленную очередь (вызывается при отправке и при онлайне). */
export async function flushPendingBugReports(
  submit: BugReportSubmit = defaultBugReportSubmit,
  pendingKey: string = DEFAULT_PENDING_KEY
): Promise<void> {
  const items = readPending(pendingKey);
  if (items.length === 0) return;
  const rest: PendingReport[] = [];
  for (const item of items) {
    try {
      await submit(item.payload);
    } catch {
      rest.push(item);
    }
  }
  writePending(pendingKey, rest);
}

const BugReportModalContent: React.FC<BugReportModalProps> = ({
  onClose,
  onSent,
  isAuthenticated,
  submit,
  node,
  pendingKey = DEFAULT_PENDING_KEY,
}) => {
  const send = submit ?? defaultBugReportSubmit;
  const authed = isAuthenticated === true;
  const [kind, setKind] = useState<BugKind>('bug');
  const [severity, setSeverity] = useState<BugSeverity>('major');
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
    () =>
      JSON.stringify(
        { clientMeta: collectClientMeta(authed, node), techInfo: collectTechInfo() },
        null,
        2
      ),
    [authed, node]
  );

  // Досылаем очередь, как только появилась сеть.
  useEffect(() => {
    const onOnline = () => void flushPendingBugReports(send, pendingKey);
    window.addEventListener('online', onOnline);
    void flushPendingBugReports(send, pendingKey);
    return () => window.removeEventListener('online', onOnline);
  }, [send, pendingKey]);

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

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending || tooShort) return;
    setSending(true);
    setError(null);

    const payload: BugReportPayload = {
      kind,
      severity,
      summary: summaryClean.trim(),
      expected: expected.trim() ? sanitizeText(expected).trim() : undefined,
      steps: steps.trim() ? sanitizeText(steps).trim() : undefined,
      route: sanitizeRouteFragment(currentRouteForReport()),
      appVersion: collectClientMeta(authed, node).appVersion as string | null,
      includeTech,
      clientMeta: includeTech ? collectClientMeta(authed, node) : null,
      techInfo: includeTech ? collectTechInfo() : null,
      website: honeypotRef.current?.value ?? '',
    };

    try {
      const result = await send(payload);
      setSentId(result.publicId);
      onSent?.(result.publicId);
    } catch (err: any) {
      // Нет сети/сервер недоступен — не теряем отчёт: очередь досылает позже.
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (offline) {
        writePending(pendingKey, [...readPending(pendingKey), { payload, createdAt: Date.now() }]);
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
      <form className="bug-modal" onSubmit={handleSubmit}>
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

        {authed ? (
          <p className="bug-modal__hint">
            Ответ придёт в чат поддержки — назовите номер отчёта.
          </p>
        ) : isAuthenticated === false ? (
          <p className="bug-modal__hint">
            Вы не вошли — обратную связь по отчёту не обещаем.
          </p>
        ) : (
          <p className="bug-modal__hint">
            Ответ придёт в чат поддержки — назовите номер отчёта.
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

/**
 * Портал в body: у `.topbar` стоит backdrop-filter, из-за которого
 * `position: fixed` внутри шапки считается от неё, а не от вьюпорта.
 */
export const BugReportModal: React.FC<BugReportModalProps> = (props) => {
  if (typeof document === 'undefined') return null;
  return createPortal(<BugReportModalContent {...props} />, document.body);
};
