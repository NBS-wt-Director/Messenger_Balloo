// ChatsScreen — раздел «Чаты и сообщения» в админке (тик. 1797603515).
//
// Ответы владельца (`ОТВЕТЫ_ВЛАДЕЛЬЦА_УТОЧНЕНИЯ.md` §8):
//   17.4 «а» — метрики без текста сообщений: сообщения/сутки, активные чаты,
//              жалобы, реакции (GET /api/admin/chats/stats, право chats.read);
//   17.1 «а» — окно контекста: 15 сообщений до жалобы и 15 после (до 31);
//   17.2 «г» — контекст = переписка вокруг жалобы + профиль заявителя и
//              нарушителя + история жалоб на нарушителя;
//   17.3 «б» — доступ к переписке только при модуле chats.moderate;
//   17.5 «а» — каждый просмотр контекста сервер пишет в audit_logs.
//
// Текст переписки показывается ТОЛЬКО из эндпоинта контекста жалобы: в
// статистике и в списке жалоб текста нет, моков/фейковых пользователей нет.

import { useCallback, useEffect, useState } from 'react';
import {
  adminApi,
  AdminApiError,
  type AdminReportRow,
  type ChatStatsPeriod,
  type ChatStatsResponse,
  type ReportContextMessage,
  type ReportContextResponse,
  type ReportContextUser,
} from '../api';
import { useSessionStore } from '../sessionStore';

/** Периоды до первого ответа сервера (сервер отдаёт свой список в `periods`). */
const DEFAULT_PERIODS: ChatStatsPeriod[] = ['day', 'week', 'month', 'year', 'all'];

const PERIOD_LABELS: Record<ChatStatsPeriod, string> = {
  day: 'День',
  week: 'Неделя',
  month: 'Месяц',
  year: 'Год',
  all: 'Всё время',
};

const STATUS_LABELS: Record<string, string> = {
  open: 'Открыта',
  reviewing: 'На проверке',
  resolved: 'Решена',
  dismissed: 'Отклонена',
};

const STATUS_COLORS: Record<string, string> = {
  open: 'var(--danger)',
  reviewing: 'var(--warning)',
  resolved: 'var(--accent)',
  dismissed: 'var(--text-muted)',
};

const TARGET_TYPE_LABELS: Record<string, string> = {
  message: 'Сообщение',
  chat: 'Чат',
  user: 'Пользователь',
  post: 'Пост',
  story: 'История',
};

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Все статусы' },
  { value: 'open', label: 'Открытые' },
  { value: 'reviewing', label: 'На проверке' },
  { value: 'resolved', label: 'Решённые' },
  { value: 'dismissed', label: 'Отклонённые' },
];

const TARGET_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Все цели' },
  { value: 'message', label: 'Сообщения' },
  { value: 'chat', label: 'Чаты' },
  { value: 'user', label: 'Пользователи' },
];

/** Тип сообщения → подпись, если текста у сообщения нет. */
const MESSAGE_TYPE_LABELS: Record<string, string> = {
  text: 'Текст',
  image: 'Изображение',
  file: 'Файл',
  voice: 'Голосовое сообщение',
  video: 'Видео',
  poll: 'Опрос',
  quiz: 'Викторина',
  system: 'Системное сообщение',
  contact: 'Контакт',
  list_active: 'Список',
  list_passive: 'Список',
  personali: 'Персональное',
};

const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof AdminApiError ? e.message : fallback;

const isForbidden = (e: unknown): boolean => e instanceof AdminApiError && e.status === 403;

/** BigInt в JSON приходит строкой — нормализуем в unix-секунды. */
const toSec = (value: number | string | null | undefined): number | null => {
  if (value === null || value === undefined) return null;
  const sec = Number(value);
  return Number.isFinite(sec) ? sec : null;
};

function formatDate(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts * 1000).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const numberFmt = new Intl.NumberFormat('ru-RU');

interface MetricCardProps {
  value: string | number;
  label: string;
  hint?: string;
  color?: string;
}

function MetricCard({ value, label, hint, color }: MetricCardProps) {
  return (
    <div
      className="card"
      style={{
        padding: 14,
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        minWidth: 150,
        flex: '1 1 150px',
      }}
    >
      <div style={{ fontSize: 22, fontWeight: 700, color: color ?? 'var(--text-primary)' }}>
        {value}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{label}</div>
      {hint && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{hint}</div>}
    </div>
  );
}

/** Разбивка «сообщения/сутки» полосками (только числа, текстов сообщений нет). */
function PerDayStrip({ perDay }: { perDay: { date: string; count: number }[] }) {
  if (perDay.length === 0) return null;
  // Показываем последние 14 суток: раньше — тот же ряд, но уже не читается.
  const days = perDay.slice(-14);
  const max = Math.max(1, ...days.map((d) => d.count));

  return (
    <div
      className="card"
      style={{
        padding: 16,
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        marginBottom: 20,
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)', fontSize: 13 }}>
        Сообщения по суткам — последние {days.length}
      </div>
      <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 60 }}>
        {days.map((day) => (
          <div
            key={day.date}
            title={`${day.date}: ${numberFmt.format(day.count)} сообщений`}
            style={{
              flex: 1,
              minWidth: 6,
              height: `${Math.max(4, Math.round((day.count / max) * 100))}%`,
              background: 'var(--accent)',
              opacity: day.count === 0 ? 0.25 : 0.8,
              borderRadius: 2,
            }}
          />
        ))}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8 }}>
        {days[0].date} — {days[days.length - 1].date}
      </div>
    </div>
  );
}

/** Карточка профиля заявителя/нарушителя в окне контекста. */
function ProfileCard({ title, user }: { title: string; user: ReportContextUser | null }) {
  const name = user?.displayName || user?.username;
  return (
    <div
      style={{
        flex: '1 1 220px',
        padding: 12,
        background: 'var(--bg-tertiary)',
        border: '1px solid var(--border-color)',
        borderRadius: 4,
      }}
    >
      <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
        {title}
      </div>
      {user ? (
        <>
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: 4 }}>
            {name || 'Без имени'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {user.username ? `@${user.username}` : 'ID: ' + user.id}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Статус: {user.status} · с {formatDate(user.createdAt)}
          </div>
        </>
      ) : (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
          Не определён (цель жалобы — не пользователь)
        </div>
      )}
    </div>
  );
}

/** Текст сообщения или подпись типа, если текста нет. */
function messageBody(message: ReportContextMessage): string {
  if (message.deleted) return 'Сообщение удалено';
  if (message.content) return message.content;
  return `[${MESSAGE_TYPE_LABELS[message.type] ?? message.type}]`;
}

interface ReportContextPanelProps {
  reportId: string;
  onClose: () => void;
}

/**
 * Окно контекста жалобы (17.1–17.3). Данные — только из
 * GET /api/admin/chats/reports/:id/context; без chats.moderate сервер отдаёт 403.
 */
function ReportContextPanel({ reportId, onClose }: ReportContextPanelProps) {
  const [context, setContext] = useState<ReportContextResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await adminApi.reportContext(reportId);
        if (!cancelled) setContext(res);
      } catch (e) {
        if (cancelled) return;
        if (isForbidden(e)) setForbidden(true);
        else setError(errorMessage(e, 'Не удалось загрузить контекст жалобы'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
      onClick={onClose}
      data-testid="chat-context-modal"
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 720,
          maxWidth: '95vw',
          maxHeight: '85vh',
          overflowY: 'auto',
          padding: 20,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 16,
          }}
        >
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
            Контекст жалобы
          </span>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            style={{ fontSize: 18, color: 'var(--text-muted)', cursor: 'pointer', background: 'none', border: 'none' }}
          >
            ✕
          </button>
        </div>

        {loading && (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <div className="spinner" />
          </div>
        )}

        {!loading && forbidden && (
          <div style={{ padding: 16, color: 'var(--danger)', fontSize: 14 }}>
            ⚠ Нет права «Модерация чатов» (chats.moderate) — текст переписки недоступен.
          </div>
        )}

        {!loading && error && (
          <div style={{ padding: 16, color: 'var(--danger)', fontSize: 14 }}>⚠ {error}</div>
        )}

        {!loading && context && (
          <>
            {/* Шапка: что за жалоба */}
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
              {TARGET_TYPE_LABELS[context.report.targetType] ?? context.report.targetType} ·{' '}
              {STATUS_LABELS[context.report.status] ?? context.report.status} ·{' '}
              {formatDate(context.report.createdAt)}
              {context.report.action && ` · действие: ${context.report.action}`}
            </div>

            <div
              style={{
                padding: 12,
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                borderRadius: 4,
                marginBottom: 16,
              }}
            >
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Причина жалобы
              </div>
              <div style={{ color: 'var(--text-primary)', marginTop: 4 }}>{context.report.reason}</div>
              {context.report.content && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  Комментарий заявителя: {context.report.content}
                </div>
              )}
            </div>

            {/* Профили заявителя и нарушителя (17.2 «г») */}
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <ProfileCard title="Заявитель" user={context.reporter} />
              <ProfileCard title="Нарушитель" user={context.target} />
            </div>

            {/* Окно переписки ±15 (17.1 «а») */}
            <div style={{ fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)', fontSize: 13 }}>
              Переписка вокруг жалобы
              {context.windowAvailable && (
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                  {' '}— {context.window.before} до, {context.window.after} после (окно ±
                  {context.window.size})
                </span>
              )}
            </div>

            {!context.windowAvailable ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                {context.windowReason ?? 'Контекст переписки недоступен'}
              </div>
            ) : context.messages.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                В окне ±{context.window.size} сообщений вокруг жалобы нет
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {context.messages.map((message) => (
                  <div
                    key={message.id}
                    data-testid="context-message"
                    style={{
                      padding: 8,
                      borderRadius: 4,
                      background: message.isReported ? 'rgba(239, 68, 68, 0.12)' : 'var(--bg-tertiary)',
                      border: `1px solid ${
                        message.isReported ? 'var(--danger)' : 'var(--border-color)'
                      }`,
                    }}
                  >
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {message.senderName || message.senderId} · {formatDate(message.createdAt)}
                      {message.isReported && ' · жалоба на это сообщение'}
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        color: message.deleted ? 'var(--text-muted)' : 'var(--text-primary)',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {messageBody(message)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* История жалоб на нарушителя (17.2 «г») */}
            <div style={{ fontWeight: 700, marginBottom: 8, color: 'var(--text-primary)', fontSize: 13 }}>
              Жалобы на нарушителя — {context.targetReportsTotal}
            </div>
            {context.targetReports.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Жалоб на этого пользователя нет</div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Причина</th>
                    <th>Статус</th>
                    <th>Заявитель</th>
                    <th>Когда</th>
                  </tr>
                </thead>
                <tbody>
                  {context.targetReports.map((report) => (
                    <tr key={report.id}>
                      <td>{report.reason}</td>
                      <td style={{ color: STATUS_COLORS[report.status] ?? 'var(--text-muted)' }}>
                        {STATUS_LABELS[report.status] ?? report.status}
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>{report.reporterName || '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(report.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function ChatsScreen() {
  const isSuperadmin = useSessionStore((s) => s.user?.role) === 'superadmin';

  const [stats, setStats] = useState<ChatStatsResponse | null>(null);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [period, setPeriod] = useState<ChatStatsPeriod>('all');
  const [status, setStatus] = useState('');
  const [targetType, setTargetType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [contextReportId, setContextReportId] = useState<string | null>(null);
  // Право на переписку (chats.moderate): superadmin — всегда, остальным
  // сервер сообщает в GET /api/admin/permissions.myPermissions.
  const [canModerate, setCanModerate] = useState(isSuperadmin);

  useEffect(() => {
    if (isSuperadmin) {
      setCanModerate(true);
      return;
    }
    let cancelled = false;
    adminApi
      .listAdminPermissions()
      .then((res) => {
        if (!cancelled) setCanModerate((res.myPermissions ?? []).includes('chats.moderate'));
      })
      .catch(() => {
        if (!cancelled) setCanModerate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isSuperadmin]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminApi.chatStats(period);
      setStats(res);
      setForbidden(false);
    } catch (e) {
      if (isForbidden(e)) {
        // 403 без chats.read: раздел не открывается, список жалоб тоже не грузим.
        setForbidden(true);
        setStats(null);
        setReports([]);
        setLoading(false);
        return;
      }
      setStats(null);
      setError(errorMessage(e, 'Не удалось загрузить статистику чатов'));
    }

    try {
      const res = await adminApi.listChatReports({
        status: status || undefined,
        targetType: targetType || undefined,
        page,
        limit: 25,
      });
      setReports(res.reports);
      setTotal(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
      setReportsError(null);
    } catch (e) {
      setReports([]);
      setReportsError(errorMessage(e, 'Не удалось загрузить список жалоб'));
    } finally {
      setLoading(false);
    }
  }, [period, status, targetType, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const periods = stats?.periods?.length ? stats.periods : DEFAULT_PERIODS;

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>💬 Чаты и сообщения</h1>
        <button className="btn btn--tertiary btn--sm" onClick={() => void load()} disabled={loading}>
          ↻ Обновить
        </button>
      </div>

      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
        Метрики без чтения переписки: сообщения в сутки, активные чаты, жалобы и реакции. Текст
        сообщений доступен только в контексте конкретной жалобы (окно ±15) и попадает в журнал
        действий.
      </p>

      {forbidden && (
        <div
          className="card"
          style={{
            padding: 16,
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            color: 'var(--danger)',
            fontSize: 14,
          }}
        >
          ⚠ Нет права «Чаты и сообщения (просмотр)» (chats.read). Модуль выдаёт суперадминистратор
          в разделе «Права админов».
        </div>
      )}

      {!forbidden && error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}

      {!forbidden && (
        <>
          {/* Период выборки метрик (список периодов отдаёт сервер) */}
          <div
            className="card"
            style={{
              padding: 16,
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              marginBottom: 20,
            }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="form-input"
                value={period}
                onChange={(e) => resetPage(setPeriod)(e.target.value as ChatStatsPeriod)}
              >
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {PERIOD_LABELS[p] ?? p}
                  </option>
                ))}
              </select>
              {stats && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Выборка: {stats.range.from ? formatDate(stats.range.from) : 'всё время'} —{' '}
                  {formatDate(stats.range.to)}
                </span>
              )}
            </div>
          </div>

          {/* Метрики (17.4 «а»): без текста сообщений */}
          {stats && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
              <MetricCard
                value={numberFmt.format(stats.messages.total)}
                label="Сообщений"
                hint={`в сутки: ${stats.messages.perDayAvg}`}
              />
              <MetricCard
                value={numberFmt.format(stats.chats.active)}
                label="Активных чатов"
                hint={`всего чатов: ${numberFmt.format(stats.chats.total)}`}
              />
              <MetricCard
                value={numberFmt.format(stats.reports.total)}
                label="Жалоб"
                hint={`открытых ${stats.reports.open} · на проверке ${stats.reports.reviewing} · решено ${stats.reports.resolved} · отклонено ${stats.reports.dismissed}`}
                color={stats.reports.open > 0 ? 'var(--warning)' : undefined}
              />
              <MetricCard
                value={numberFmt.format(stats.reactions.total)}
                label="Реакций"
                hint={
                  stats.reactions.top.length > 0
                    ? stats.reactions.top.map((t) => `${t.emoji} ${t.count}`).join(' · ')
                    : undefined
                }
              />
            </div>
          )}

          {stats && <PerDayStrip perDay={stats.messages.perDay} />}

          {/* Жалобы: список + кнопка «Контекст» (только при chats.moderate) */}
          <div
            className="card"
            style={{
              padding: 16,
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                marginBottom: 12,
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                Жалобы {total > 0 && <span style={{ color: 'var(--text-muted)' }}>— {total}</span>}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="form-input"
                  value={status}
                  onChange={(e) => resetPage(setStatus)(e.target.value)}
                >
                  {STATUS_FILTERS.map((s) => (
                    <option key={s.value || 'all'} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  className="form-input"
                  value={targetType}
                  onChange={(e) => resetPage(setTargetType)(e.target.value)}
                >
                  {TARGET_FILTERS.map((t) => (
                    <option key={t.value || 'all'} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {reportsError && (
              <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>
                ⚠ {reportsError}
              </div>
            )}

            {loading ? (
              <div style={{ padding: 24, textAlign: 'center' }}>
                <div className="spinner" />
              </div>
            ) : reports.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
                Жалоб по выбранным фильтрам нет
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Причина</th>
                    <th>Цель</th>
                    <th>Статус</th>
                    <th>Заявитель</th>
                    <th>Когда</th>
                    <th>Контекст</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((report) => (
                    <tr key={report.id}>
                      <td>{report.reason}</td>
                      <td style={{ color: 'var(--text-muted)' }}>
                        {TARGET_TYPE_LABELS[report.targetType] ?? report.targetType}
                      </td>
                      <td style={{ color: STATUS_COLORS[report.status] ?? 'var(--text-muted)' }}>
                        {STATUS_LABELS[report.status] ?? report.status}
                      </td>
                      <td style={{ color: 'var(--text-muted)' }}>
                        {report.reporter?.username
                          ? `@${report.reporter.username}`
                          : report.reporter?.id ?? '—'}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDate(toSec(report.createdAt))}</td>
                      <td>
                        {canModerate ? (
                          <button
                            className="btn btn--secondary btn--sm"
                            data-testid={`context-button-${report.id}`}
                            onClick={() => setContextReportId(report.id)}
                          >
                            Контекст
                          </button>
                        ) : (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            нет права
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {totalPages > 1 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  marginTop: 16,
                }}
              >
                <button
                  className="btn btn--secondary btn--sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  ← Назад
                </button>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Страница {page} из {totalPages}
                </span>
                <button
                  className="btn btn--secondary btn--sm"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Вперёд →
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {contextReportId && (
        <ReportContextPanel reportId={contextReportId} onClose={() => setContextReportId(null)} />
      )}
    </div>
  );
}