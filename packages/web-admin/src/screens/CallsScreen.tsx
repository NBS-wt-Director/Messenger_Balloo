// CallsScreen — раздел «Звонки» в админке (тик. 1797603516).
//
// Факты: кто звонил, когда, длительность, пропущен ли. Метрики: успех/неудача
// и средняя длительность по выбранной выборке. Записи звонков нет (MVP2,
// ответ 40) — только состояния звонка из таблицы calls.
//
// Право: модуль calls.read (тик. 1797603512). Сервер отвечает 403
// permission_required — экран показывает сообщение вместо таблицы.

import { useCallback, useEffect, useState } from 'react';
import {
  adminApi,
  type AdminCall,
  type CallPeriod,
  type CallStats,
  type CallStatus,
} from '../api';
import {
  errorMessage,
  formatDate,
  ErrorBanner,
  FilterBar,
  MetricCard,
  MetricsGrid,
  Pagination,
  SectionHeader,
  StatusChip,
  TableBlock,
  TableTitle,
  type ChipTone,
} from './adminSectionsShared';

const PERIODS: { value: CallPeriod; label: string }[] = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё время' },
];

const STATUS_LABELS: Record<CallStatus, string> = {
  ringing: 'Набор номера',
  ongoing: 'В разговоре',
  ended: 'Завершён',
  missed: 'Пропущен',
  declined: 'Отклонён',
  cancelled: 'Отменён',
  failed: 'Сбой',
};

/** Порядок статусов в фильтре: сначала завершённые исходы. */
const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Все статусы' },
  { value: 'ended', label: 'Завершённые' },
  { value: 'missed', label: 'Пропущенные' },
  { value: 'declined', label: 'Отклонённые' },
  { value: 'cancelled', label: 'Отменённые' },
  { value: 'failed', label: 'Со сбоем' },
  { value: 'ongoing', label: 'В разговоре' },
  { value: 'ringing', label: 'Набор номера' },
];

/** Тон чипа статуса звонка — палитра тем (`.chip--*`). */
const STATUS_TONES: Record<CallStatus, ChipTone> = {
  ringing: 'muted',
  ongoing: 'info',
  ended: 'accent',
  missed: 'warning',
  declined: 'warning',
  cancelled: 'muted',
  failed: 'danger',
};

const TYPES: { value: string; label: string }[] = [
  { value: '', label: 'Аудио и видео' },
  { value: 'audio', label: 'Аудио' },
  { value: 'video', label: 'Видео' },
];

/** Секунды → «1 мин 30 с» / «45 с». */
function formatDuration(sec: number): string {
  if (!sec || sec < 0) return '—';
  if (sec < 60) return `${sec} с`;
  const minutes = Math.floor(sec / 60);
  const rest = sec % 60;
  return rest ? `${minutes} мин ${rest} с` : `${minutes} мин`;
}

/** Участники звонка одной строкой: «Иван, Пётр». */
function participantsLabel(call: AdminCall): string {
  const names = call.participants.map((p) => p.displayName || p.username).filter(Boolean);
  return names.length > 0 ? names.join(', ') : '—';
}

export function CallsScreen() {
  const [calls, setCalls] = useState<AdminCall[]>([]);
  const [stats, setStats] = useState<CallStats | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [period, setPeriod] = useState<CallPeriod>('all');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [participantId, setParticipantId] = useState('');
  const [appliedParticipant, setAppliedParticipant] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listCalls({
        period,
        status: status || undefined,
        type: type || undefined,
        participantId: appliedParticipant || undefined,
        page,
        limit: 25,
      });
      setCalls(res.calls);
      setStats(res.stats);
      setTotal(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить звонки'));
      setCalls([]);
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, [period, status, type, appliedParticipant, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetPage = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  const applyParticipant = () => {
    setAppliedParticipant(participantId.trim());
    setPage(1);
  };

  return (
    <div>
      <SectionHeader
        title="📞 Звонки"
        loading={loading}
        onRefresh={() => void load()}
        description="Факты по звонкам Balloo: кто, когда, длительность и пропущенные. Записи звонков не хранятся — только состояния соединения."
      />

      <ErrorBanner message={error} />

      {/* Фильтры: период, статус, тип, участник */}
      <FilterBar>
        <select
          className="form-input"
          value={period}
          onChange={(e) => resetPage(setPeriod)(e.target.value as CallPeriod)}
        >
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>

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

        <select className="form-input" value={type} onChange={(e) => resetPage(setType)(e.target.value)}>
          {TYPES.map((t) => (
            <option key={t.value || 'all'} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <input
          className="form-input"
          value={participantId}
          placeholder="ID участника"
          onChange={(e) => setParticipantId(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') applyParticipant();
          }}
          style={{ minWidth: 200 }}
        />
        <button className="btn btn--secondary btn--sm" onClick={applyParticipant}>
          Показать участника
        </button>
        {appliedParticipant && (
          <button
            className="btn btn--tertiary btn--sm"
            onClick={() => {
              setParticipantId('');
              setAppliedParticipant('');
              setPage(1);
            }}
          >
            Сбросить
          </button>
        )}
      </FilterBar>

      {/* Сводка метрик: успех/неудача и длительность */}
      {stats && (
        <MetricsGrid>
          <MetricCard value={stats.total} label="Всего звонков" />
          <MetricCard
            value={stats.successRate}
            label={`Успешных, % (${stats.answered} отвечено)`}
            color={stats.successRate >= 70 ? 'var(--accent)' : 'var(--warning)'}
          />
          <MetricCard value={stats.missed} label="Пропущено" color="var(--warning)" />
          <MetricCard
            value={stats.declined + stats.cancelled + stats.failed}
            label={`Отклонено ${stats.declined} · отменено ${stats.cancelled} · сбой ${stats.failed}`}
            color={stats.failed > 0 ? 'var(--danger)' : undefined}
          />
          <MetricCard value={formatDuration(stats.avgDurationSec)} label="Средняя длительность" />
        </MetricsGrid>
      )}

      {/* Таблица звонков */}
      <TableBlock
        loading={loading}
        empty={calls.length === 0}
        emptyText="Звонков за выбранный период нет"
      >
        <TableTitle label="Звонки" total={total} />

        <table className="table">
          <thead>
            <tr>
              <th>Участники</th>
              <th>Чат</th>
              <th>Тип</th>
              <th>Статус</th>
              <th>Когда</th>
              <th>Длительность</th>
            </tr>
          </thead>
          <tbody>
            {calls.map((call) => (
              <tr key={call.id}>
                <td>{participantsLabel(call)}</td>
                <td style={{ color: 'var(--text-muted)' }}>{call.chatName || 'Личный чат'}</td>
                <td>{call.type === 'video' ? '🎥 Видео' : '🎧 Аудио'}</td>
                <td>
                  <StatusChip tone={STATUS_TONES[call.status] ?? 'muted'}>
                    {STATUS_LABELS[call.status] ?? call.status}
                  </StatusChip>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(call.startedAt)}</td>
                <td>
                  {call.status === 'missed' ? '—' : formatDuration(call.durationSec)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <Pagination page={page} totalPages={totalPages} loading={loading} onChange={setPage} />
      </TableBlock>
    </div>
  );
}