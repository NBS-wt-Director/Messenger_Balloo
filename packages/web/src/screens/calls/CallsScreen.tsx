// Calls Screen — история звонков с цветопиктограммами статуса
// Макет: mockups/balloo-su/calls.html
// Функция: 0_01_08 — Звонки
// Тикет: 1792137287

import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { CallsInfoModal } from './CallsInfoModal';
import { DeviceCheckModal } from './DeviceCheckModal';
import { CallStartModal } from './CallStartModal';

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

// --- StatusPictogram ---

/**
 * Цветопиктограмма статуса звонка:
 * - зелёный круг ✓ — принятый / исходящий
 * - красный круг ✕ — пропущенный
 * Текстовых чипов нет — только пиктограмма.
 */
function StatusPictogram({ status }: { status: 'accepted' | 'missed' }) {
  const isAccepted = status === 'accepted';
  return (
    <span
      className="chip chip--pictogram"
      title={isAccepted ? 'Принятый' : 'Пропущенный'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 20,
        height: 20,
        backgroundColor: isAccepted ? 'var(--accent, #2db84d)' : '#e74c3c',
        borderRadius: '50%',
        color: '#fff',
        fontSize: 12,
        fontWeight: 900,
        flexShrink: 0,
      }}
    >
      {isAccepted ? '✓' : '✕'}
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
    <div className="list__item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      {/* Avatar */}
      <div
        className="avatar avatar--sm avatar--bordered"
        style={{
          clipPath: 'var(--octagon-clip)',
          flexShrink: 0,
        }}
      >
        {call.chatAvatar ? (
          <img
            src={call.chatAvatar}
            alt={call.chatName}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div className="avatar__inner">
            <span>{call.chatInitials}</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="list__item-title" style={{ fontSize: 14, marginBottom: 2 }}>
          {call.chatName}
        </div>
        <div className="list__item-subtitle" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          {typeLabel}{groupLabel} • {directionLabel} • {call.startTime} • {call.duration}
        </div>
      </div>

      {/* Status pictogram */}
      <StatusPictogram status={call.status} />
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
    <div className="flex gap-2 mb-4" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
      <button
        className={`btn ${filter === 'audio' ? 'btn--primary' : 'btn--secondary'}`}
        onClick={() => onFilterChange(filter === 'audio' ? '' : 'audio')}
        style={{ padding: '8px 16px', fontSize: 18 }}
        title="Только аудио"
      >
        📞
      </button>
      <button
        className={`btn ${filter === 'video' ? 'btn--primary' : 'btn--secondary'}`}
        onClick={() => onFilterChange(filter === 'video' ? '' : 'video')}
        style={{ padding: '8px 16px', fontSize: 18 }}
        title="Только видео"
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
          duration: `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}`,
          startTime: startDate
            ? startDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
            : '--:--',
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
      {/* Page header */}
      <h1 className="page-title" style={{ margin: 0, marginBottom: 4 }}>
        Звонки
      </h1>
      <p className="page-subtitle" style={{ margin: 0, marginBottom: 16, color: 'var(--text-secondary)' }}>
        История всех звонков
      </p>

      {/* Действия экрана: звонок, «Что это?», проверка оборудования (тик. 1795683301) */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button type="button" className="btn btn--primary btn--sm" onClick={() => setStartOpen(true)}>
          📞 Позвонить
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setInfoOpen(true)}>
          ❓ Что это?
        </button>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => setCheckOpen(true)}>
          🎛 Проверить оборудование
        </button>
      </div>

      {/* Filter buttons */}
      <FilterButtons filter={filter} onFilterChange={(f) => { setFilter(f); setPage(1); }} />

      {/* Call list */}
      {loading ? (
        <div className="text-muted" style={{ padding: 24, textAlign: 'center' }}>
          Загрузка звонков...
        </div>
      ) : error ? (
        <div className="text-muted" style={{ padding: 24, textAlign: 'center' }}>
          Не удалось загрузить звонки
        </div>
      ) : calls.length === 0 ? (
        // Пустое состояние (U5, тик. 1795683301): объяснение + призыв к действию,
        // а не сухая строка «нет данных».
        <div
          style={{
            padding: '32px 24px',
            textAlign: 'center',
            border: '1px dashed var(--border-color)',
          }}
        >
          <div style={{ fontSize: 44, lineHeight: 1, marginBottom: 12 }} aria-hidden="true">📞</div>
          <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, marginBottom: 8 }}>
            Здесь пока пусто — ни одного звонка
          </h2>
          <p
            style={{
              margin: 0,
              marginBottom: 16,
              color: 'var(--text-secondary)',
              fontSize: 14,
              lineHeight: 1.6,
              maxWidth: 520,
              marginInline: 'auto',
            }}
          >
            Как только вы позвоните или вам позвонят, разговор появится в этом списке —
            с длительностью, датой и статусом. Ничего не потеряется.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary" onClick={() => setStartOpen(true)}>
              📞 Позвонить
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
        <div className="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
    </div>
  );
}
export default CallsScreen;
