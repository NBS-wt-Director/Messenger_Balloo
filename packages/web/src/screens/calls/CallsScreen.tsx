// Calls Screen — история звонков с цветопиктограммами статуса
// Макет: mockups/balloo-su/calls.html (desktop/mobile — mockups/desktop/calls-history.html,
// mockups/mobile/calls-history.html)
// Функция: 0_01_08 — Звонки
// Тикеты: 1792137287, 1795683301 (U5), 1797841140 (соответствие дизайн-концепции:
// классы .page-title/.page-subtitle/.list__item*/.chip--pictogram/.empty-state*
// вместо инлайн-стилей, длительность H:MM:SS и «Вчера»/«15.07» в подзаголовке)

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { CallsInfoModal } from './CallsInfoModal';
import { DeviceCheckModal } from './DeviceCheckModal';
import { CallStartModal } from './CallStartModal';
import { GroupCallStartModal } from './GroupCallStartModal';

// --- Types ---

interface CallItem {
  id: string;
  chatId: string;
  chatName: string;
  chatAvatar: string | null;
  chatInitials: string;
  type: 'audio' | 'video';
  direction: 'incoming' | 'outgoing' | 'missed';
  status: 'accepted' | 'missed';
  duration: string;
  startTime: string;
  date: string;
}

// --- Helpers ---

/** Длительность в формате макета H:MM:SS (calls.html: «0:45:23», «0:00:30»). */
function formatDuration(durationSec: number): string {
  const h = Math.floor(durationSec / 3600);
  const m = Math.floor((durationSec % 3600) / 60);
  const s = durationSec % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Время/дата в подзаголовке: сегодня — «12:30», вчера — «Вчера», иначе «15.07». */
function formatWhen(startDate: Date | null): string {
  if (!startDate) return '--:--';
  const now = new Date();
  if (isSameDay(startDate, now)) {
    return startDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(startDate, yesterday)) return 'Вчера';
  return startDate.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

// --- StatusPictogram ---

/**
 * Цветопиктограмма статуса звонка (макет calls.html):
 * - внешний .chip .chip--accent/--danger .chip--pictogram;
 * - внутри круг 20×20 с ✓ (принятый/исходящий) или ✕ (пропущенный).
 * Текстовых чипов нет — только пиктограмма; цвета — из CSS-переменных темы.
 */
function StatusPictogram({ call }: { call: CallItem }) {
  const isAccepted = call.status === 'accepted';
  const title =
    call.direction === 'missed'
      ? 'Пропущенный'
      : call.direction === 'incoming'
        ? 'Принятый'
        : 'Исходящий';
  return (
    <span
      className={`chip ${isAccepted ? 'chip--accent' : 'chip--danger'} chip--pictogram`}
      title={title}
    >
      <span className="chip__pictogram" aria-hidden="true">
        {isAccepted ? '✓' : '✕'}
      </span>
    </span>
  );
}

// --- CallRow ---

function CallRow({ call }: { call: CallItem }) {
  const isVideo = call.type === 'video';
  const isGroup = call.chatName.startsWith('Команда') || call.chatName.startsWith('Технологии');

  const typeLabel = isVideo ? '📹 Видео' : '📞 Аудио';
  const groupLabel = isGroup ? ' группа' : '';
  const directionLabel =
    call.direction === 'missed' ? 'Пропущенный' : call.direction === 'incoming' ? 'Принятый' : 'Исходящий';

  return (
    <div className="list__item">
      {/* Аватар-октагон (sm, двойная рамка) — как в макете */}
      <div className="avatar avatar--sm avatar--bordered avatar--ctx-contact">
        <div className="avatar__inner">
          {call.chatAvatar ? (
            <img src={call.chatAvatar} alt={call.chatName} />
          ) : (
            <span>{call.chatInitials}</span>
          )}
        </div>
      </div>

      {/* Имя + подзаголовок: тип • направление • время/дата • длительность */}
      <div className="list__item-body">
        <div className="list__item-title">{call.chatName}</div>
        <div className="list__item-subtitle">
          {typeLabel}
          {groupLabel} • {directionLabel} • {call.startTime} • {call.duration}
        </div>
      </div>

      {/* Цветопиктограмма статуса */}
      <StatusPictogram call={call} />
    </div>
  );
}

// --- FilterButtons ---

function FilterButtons({
  filter,
  onFilterChange,
}: {
  filter: string;
  onFilterChange: (f: string) => void;
}) {
  return (
    <div className="calls-filters">
      <button
        type="button"
        className={`btn btn--icon ${filter === 'audio' ? 'btn--primary' : 'btn--secondary'}`}
        onClick={() => onFilterChange(filter === 'audio' ? '' : 'audio')}
        title="Только аудио"
        aria-pressed={filter === 'audio'}
      >
        📞
      </button>
      <button
        type="button"
        className={`btn btn--icon ${filter === 'video' ? 'btn--primary' : 'btn--secondary'}`}
        onClick={() => onFilterChange(filter === 'video' ? '' : 'video')}
        title="Только видео"
        aria-pressed={filter === 'video'}
      >
        📹
      </button>
    </div>
  );
}

// --- Main Screen ---

function CallsScreen() {
  const navigate = useNavigate();
  const [calls, setCalls] = useState<CallItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  // «Что это?» и «Проверить оборудование» (тик. 1795683301, C2/C3)
  const [infoOpen, setInfoOpen] = useState(false);
  const [checkOpen, setCheckOpen] = useState(false);
  // C4: кнопка звонка — форма выбора контакта и типа
  const [startOpen, setStartOpen] = useState(false);
  // Тик. 1797603508 (37.1): групповой звонок из /calls — выбор группы
  const [groupStartOpen, setGroupStartOpen] = useState(false);
  const limit = 50;

  const loadCalls = async (pageNum: number, callFilter: string) => {
    setLoading(true);
    setError(false);
    try {
      // Тик. 1797603507: сервер отдаёт { calls, pagination }; формат записи —
      // { id, contactName, contactAvatar, type(incoming|outgoing|missed),
      //   callType(audio|video), status, timestamp, duration(сек) }.
      const data = await api.getCalls(callFilter || 'all', pageNum, limit);
      const list: any[] = Array.isArray(data?.calls) ? data.calls : [];
      const transformed: CallItem[] = list.map((item: any) => {
        const direction: CallItem['direction'] =
          item.type === 'missed' ? 'missed' : item.type === 'incoming' ? 'incoming' : 'outgoing';
        const durationSec = Number(item.duration) || 0;
        const startDate = item.timestamp ? new Date(Number(item.timestamp) * 1000) : null;
        return {
          id: String(item.id),
          chatId: '',
          chatName: item.contactName || 'Без имени',
          chatAvatar: item.contactAvatar || null,
          chatInitials: String(item.contactName || '??')
            .split(' ')
            .map((n: string) => n[0])
            .join('')
            .toUpperCase()
            .slice(0, 2),
          type: item.callType === 'video' ? 'video' : 'audio',
          direction,
          status: item.status === 'missed' ? 'missed' : 'accepted',
          duration: formatDuration(durationSec),
          startTime: formatWhen(startDate),
          date: startDate ? startDate.toLocaleDateString('ru-RU') : '',
        };
      });
      setCalls(transformed);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCalls(page, filter);
  }, [page, filter]);

  return (
    <div className="page-container">
      {/* Заголовок и подзаголовок — как в макете calls.html */}
      <h1 className="page-title">Звонки</h1>
      <p className="page-subtitle">История всех звонков</p>

      {/* Действия экрана: звонок, «Что это?», проверка оборудования (тик. 1795683301) */}
      <div className="calls-actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={() => setStartOpen(true)}>
          📞 Позвонить
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setGroupStartOpen(true)}
        >
          👥 Групповой звонок
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setInfoOpen(true)}>
          ❓ Что это?
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCheckOpen(true)}>
          🎛 Проверить оборудование
        </button>
      </div>

      {/* Фильтр истории: 📞 аудио / 📹 видео (иконки-кнопки макета) */}
      <FilterButtons filter={filter} onFilterChange={(f) => { setFilter(f); setPage(1); }} />

      {/* Список звонков */}
      {loading ? (
        <div className="empty-state empty-state--centered">
          <p className="text-muted">Загрузка звонков...</p>
        </div>
      ) : error ? (
        <div className="empty-state empty-state--centered empty-state--error" role="alert">
          <div className="empty-state__animation" aria-hidden="true">⚠️</div>
          <h2 className="empty-state__title">Не удалось загрузить звонки</h2>
          <p className="empty-state__subtitle">
            Проверьте соединение и попробуйте ещё раз.
          </p>
          <div className="empty-state__actions">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => loadCalls(page, filter)}
            >
              Повторить
            </button>
          </div>
        </div>
      ) : calls.length === 0 ? (
        // Пустое состояние (U5, тик. 1795683301): объяснение + призыв к действию,
        // а не сухая строка «нет данных». Оформлено классами .empty-state*.
        <div className="empty-state empty-state--centered">
          <div className="empty-state__animation" aria-hidden="true">📞</div>
          <h2 className="empty-state__title">Здесь пока пусто — ни одного звонка</h2>
          <p className="empty-state__subtitle">
            Как только вы позвоните или вам позвонят, разговор появится в этом списке —
            с длительностью, датой и статусом. Ничего не потеряется.
          </p>
          <div className="empty-state__actions">
            <button type="button" className="btn btn--primary" onClick={() => setStartOpen(true)}>
              📞 Позвонить
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setGroupStartOpen(true)}
            >
              👥 Групповой звонок
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setInfoOpen(true)}>
              ❓ Что это?
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setCheckOpen(true)}>
              🎛 Проверить оборудование
            </button>
          </div>
        </div>
      ) : (
        <div className="list">
          {calls.map((call) => (
            <CallRow key={call.id} call={call} />
          ))}
        </div>
      )}

      <CallsInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
      <DeviceCheckModal open={checkOpen} onClose={() => setCheckOpen(false)} />
      <CallStartModal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        onStarted={(call) => {
          // Тик. 1797603501: звонок создан на сервере (POST /api/calls,
          // статус ringing) — открываем экран активного звонка и передаём
          // данные для старта WebRTC.
          navigate('/active-call', {
            state: {
              callId: call.id,
              peerId: call.peerId,
              peerName: call.peerName,
              callType: call.callType,
            },
          });
        }}
      />
      <GroupCallStartModal
        open={groupStartOpen}
        onClose={() => setGroupStartOpen(false)}
        onStarted={(callId) => {
          // Тик. 1797603508: групповой звонок создан — экран сигнализации.
          navigate('/group-call', { state: { callId } });
        }}
      />
    </div>
  );
}
export default CallsScreen;
