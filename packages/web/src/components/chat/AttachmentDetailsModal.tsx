// AttachmentDetailsModal — подробности интерактивного вложения (тик. 1796027870 A)
//
// Модалка по принятому макету mockups/balloo-su/attachment-details.html:
//   • сводка 2×2 — проголосовало / просмотрели (N из M) / использовали / пунктов
//   • таблица участников — кто и за что (квиз: ✅ правильный, ❌ неверный)
//   • разбивка по пунктам с именами в tooltip
//   • пустое состояние
//   • футер «Обновить» / «Закрыть»
//
// Живое обновление (шаг A5): родитель меняет refreshSignal при WS
// attachment.responded — модалка перезапрашивает детали, не закрываясь.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/services/api';
import { useI18n } from '@/components/providers/I18nProvider';
import { Avatar } from '@/components/shared/Avatar';
import { attachmentTypeIcon } from './attachmentTypes';
import type { AttachmentDetailsResponse } from '@balloo/shared';

interface AttachmentDetailsModalProps {
  attachmentId: string;
  onClose: () => void;
  /** Счётчик WS-событий attachment.responded — новое значение = рефетч. */
  refreshSignal?: number;
}

const ROW_GRID = '24px minmax(84px, 1fr) minmax(0, 1.6fr) 48px';

/** «Просмотрели N из M»: число и знаменатель раздельно — интерполяции в t() нет. */
const SummaryGrid: React.FC<{
  stats: AttachmentDetailsResponse['stats'];
  optionsCount: number;
}> = ({ stats, optionsCount }) => {
  const { t } = useI18n();
  const cells = [
    { key: 'responded', label: t('attachment.details.responded'), main: String(stats.responded), sub: '' },
    { key: 'viewed', label: t('attachment.details.viewed'), main: String(stats.viewed), sub: `/ ${stats.totalMembers}` },
    { key: 'used', label: t('attachment.details.used'), main: String(stats.used), sub: '' },
    { key: 'items', label: t('attachment.details.itemsTotal'), main: String(optionsCount), sub: '' },
  ];
  return (
    <div
      className="attachment-details__summary"
      data-testid="details-summary"
      style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}
    >
      {cells.map((cell) => (
        <div
          key={cell.key}
          style={{
            border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)',
            borderRadius: 8,
            padding: '10px 12px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)' }}>
            {cell.main}
            {cell.sub && (
              <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-muted)' }}> {cell.sub}</span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{cell.label}</div>
        </div>
      ))}
    </div>
  );
};

const ParticipantRow: React.FC<{
  participant: AttachmentDetailsResponse['participants'][number];
  details: AttachmentDetailsResponse;
}> = ({ participant, details }) => {
  const { t } = useI18n();
  const name = participant.displayName || participant.username || participant.userId;
  const time = participant.respondedAt
    ? new Date(participant.respondedAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : t('attachment.details.none');

  const isQuiz = details.type === 'quiz' && details.correctIndex !== null;

  return (
    <div
      className="attachment-details__row"
      data-testid="details-participant"
      style={{
        display: 'grid',
        gridTemplateColumns: ROW_GRID,
        gap: 8,
        alignItems: 'center',
        padding: '8px 12px',
        borderBottom: '1px solid var(--border-color)',
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      <Avatar src={participant.avatarUrl ?? undefined} username={participant.username ?? undefined} size={24} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {name}
        </div>
        {participant.username && (
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>@{participant.username}</div>
        )}
      </div>
      <div style={{ minWidth: 0 }}>
        {participant.selected.length > 0 ? (
          participant.selected.map((idx) => (
            <span
              key={idx}
              style={{
                marginRight: 6,
                color: isQuiz && idx !== details.correctIndex ? 'var(--danger)' : 'var(--accent)',
              }}
            >
              {isQuiz && idx !== details.correctIndex ? '❌' : '✅'}{' '}
              {details.options[idx] ?? `#${idx + 1}`}
            </span>
          ))
        ) : (
          // Пустой ответ показываем явно (⬜), а не скрываем строку — макет.
          <span style={{ color: 'var(--text-muted)' }}>⬜ {t('attachment.details.none')}</span>
        )}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {time}
      </div>
    </div>
  );
};

const OptionsBreakdown: React.FC<{ details: AttachmentDetailsResponse }> = ({ details }) => {
  const { t } = useI18n();
  if (details.type !== 'poll' && details.type !== 'quiz') return null;
  if (details.breakdown.length === 0) return null;

  return (
    <div style={{ marginTop: 16 }} data-testid="details-breakdown">
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>{t('attachment.details.byItem')}</div>
      {details.breakdown.map((item) => {
        return (
          <div
            key={item.index}
            style={{ display: 'flex', gap: 8, fontSize: 13, marginBottom: 6 }}
            title={item.names.length ? item.names.join(', ') + (item.extra > 0 ? ` +${item.extra}` : '') : undefined}
          >
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {details.options[item.index] ?? `#${item.index + 1}`}
            </span>
            <span style={{ color: 'var(--text-muted)', minWidth: 56, textAlign: 'right' }}>
              {item.count} · {item.percent}%
            </span>
          </div>
        );
      })}
    </div>
  );
};

const EmptyState: React.FC = () => {
  const { t } = useI18n();
  return (
    <div style={{ textAlign: 'center', padding: '28px 12px' }} data-testid="details-empty">
      <div style={{ fontSize: 36, marginBottom: 8 }}>👥</div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{t('attachment.details.empty')}</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
        {t('attachment.details.emptyFirst')}
      </div>
    </div>
  );
};

export const AttachmentDetailsModal: React.FC<AttachmentDetailsModalProps> = ({
  attachmentId,
  onClose,
  refreshSignal = 0,
}) => {
  const { t } = useI18n();
  const [details, setDetails] = useState<AttachmentDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSignal = useRef(refreshSignal);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return api
      .getAttachmentDetails(attachmentId)
      .then(setDetails)
      .catch((err: any) => setError(err?.message || t('common.error')))
      .finally(() => setLoading(false));
  }, [attachmentId, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Шаг A5: WS attachment.responded → рефетч без закрытия модалки
  useEffect(() => {
    if (lastSignal.current !== refreshSignal) {
      lastSignal.current = refreshSignal;
      load();
    }
  }, [refreshSignal, load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <div className="modal-overlay" onClick={onClose} />
      <div
        className="modal attachment-details"
        data-testid="attachment-details-modal"
        role="dialog"
        aria-label={t('attachment.details')}
        style={{
          width: '600px',
          maxWidth: '90vw',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="modal__header">
          <span className="modal__title">
            {attachmentTypeIcon(details?.type ?? '')} {t('attachment.details')}
          </span>
          <div className="modal__close" onClick={onClose}>✕</div>
        </div>

        <div className="modal__body" style={{ overflowY: 'auto', flex: 1 }}>
          {loading && !details && <div style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</div>}
          {error && <div style={{ color: 'var(--danger)', marginBottom: 12 }}>⚠ {error}</div>}

          {details && (
            <>
              {details.title && (
                <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>{details.title}</div>
              )}
              <SummaryGrid stats={details.stats} optionsCount={details.options.length} />

              {details.participants.length === 0 ? (
                <EmptyState />
              ) : (
                <div data-testid="details-participants">
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: ROW_GRID,
                      gap: 8,
                      padding: '6px 12px',
                      fontSize: 11,
                      color: 'var(--text-muted)',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    <span />
                    <span>{t('attachment.details.colParticipant')}</span>
                    <span>{t('attachment.details.colItems')}</span>
                    <span style={{ textAlign: 'right' }}>{t('attachment.details.colTime')}</span>
                  </div>
                  {details.participants.map((p) => (
                    <ParticipantRow key={p.userId} participant={p} details={details} />
                  ))}
                </div>
              )}

              <OptionsBreakdown details={details} />
            </>
          )}
        </div>

        <div className="modal__footer">
          <button className="btn btn--tertiary" onClick={load} disabled={loading} data-testid="details-refresh">
            {t('attachment.details.refresh')}
          </button>
          <button className="btn btn--primary" onClick={onClose} data-testid="details-close">
            {t('attachment.details.close')}
          </button>
        </div>
      </div>
    </>
  );
};

export default AttachmentDetailsModal;
