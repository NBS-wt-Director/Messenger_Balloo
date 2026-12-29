// MyDevices Screen — управление устройствами и сессиями
// Макет: mockups/balloo-su/my-devices.html
//
// Тик. 1798490803 (вопрос 3а): экран переведён на реальный список.
// Источник — GET /api/devices (packages/server/src/services/deviceService.ts):
// строки таблицы devices + активные сессии из sessions + признак текущего
// устройства. Кнопка «Выйти» зовёт DELETE /api/devices/:id — сервер гасит
// access/refresh-токены этой сессии (метка по familyId в Redis + revoked у
// refresh-токенов в БД), следующий запрос с ними получает 401 token_revoked.
//
// Захардкоженных данных нет: список приходит с сервера; сессия без строки
// устройства (например, регистрация) отдаётся записью с type = 'session'.

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type DeviceListItem } from '@/services/api';
import { PageChrome } from '@/components/chrome/PageChrome';

const TYPE_LABEL: Record<string, string> = {
  web: 'Веб',
  desktop: 'Десктоп',
  android: 'Android',
  ios: 'iOS',
  session: 'Сессия',
};

export default function MyDevicesScreen() {
  const navigate = useNavigate();
  const [devices, setDevices] = useState<DeviceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchDevices = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.getDevices();
      setDevices(data?.devices ?? []);
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить список устройств');
      setDevices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices]);

  const renameDevice = useCallback(async (deviceId: string) => {
    const newName = prompt('Новое имя устройства:');
    if (!newName) return;
    try {
      await api.renameDevice(deviceId, newName);
      await fetchDevices();
    } catch {
      // ошибка
    }
  }, [fetchDevices]);

  const stopSession = useCallback(async (sessionId: string) => {
    if (!confirm('Завершить эту сессию? Устройство выйдет из аккаунта.')) return;
    setBusyId(sessionId);
    try {
      await api.endSession(sessionId);
      await fetchDevices();
    } catch (e: any) {
      alert(e?.message || 'Не удалось завершить сессию');
    } finally {
      setBusyId(null);
    }
  }, [fetchDevices]);

  const stopAllOthers = useCallback(async () => {
    if (!confirm('Завершить все другие сессии? Вы останетесь только на текущем устройстве.')) return;
    setBusyId('end-all');
    try {
      await api.endAllSessions();
      await fetchDevices();
    } catch (e: any) {
      alert(e?.message || 'Не удалось завершить другие сессии');
    } finally {
      setBusyId(null);
    }
  }, [fetchDevices]);

  const toggleDetails = useCallback((deviceId: string) => {
    setExpandedId((prev) => (prev === deviceId ? null : deviceId));
  }, []);

  const formatDate = (ts: number | undefined) => {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString('ru-RU');
  };

  const formatAgo = (ts: number | undefined) => {
    if (!ts) return 'неактивно';
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diff < 60) return 'только что';
    if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
    return `${Math.floor(diff / 86400)} дн назад`;
  };

  const deviceIcon = (type: string) => {
    switch (type) {
      case 'android': return '🤖';
      case 'ios': return '🍎';
      case 'desktop': return '💻';
      case 'session': return '🔑';
      default: return '🌐';
    }
  };

  const currentDevice = devices.find((d) => d.isCurrent);
  const otherDevices = devices.filter((d) => !d.isCurrent);
  const activeCount = devices.filter((d) => d.isActive).length;
  const revocableCount = otherDevices.reduce((acc, d) => acc + d.sessions.filter((s) => s.isActive).length, 0);

  const renderSessions = (device: DeviceListItem) =>
    expandedId === device.id && device.sessions.length > 0 ? (
      <div className="device-card__details">
        {device.sessions.map((s) => (
          <div key={s.id} className="session-row">
            <code className="session-row__id">{s.ipAddress || s.id}</code>
            <span className="session-row__status">
              {s.isCurrent ? 'текущая' : s.isActive ? 'активна' : 'завершена'}
            </span>
            <span className="session-row__date">до {formatDate(s.expires)}</span>
          </div>
        ))}
      </div>
    ) : null;

  return (
    <PageChrome title="Мои устройства">
    <div className="page-container page-container--narrow">
      <button className="btn btn--tertiary btn--sm" onClick={() => navigate('/profile')}>
        ← Назад в профиль
      </button>

      <h1 className="page-title">📱 Мои устройства</h1>

      {/* Статистика */}
      <div className="device-stats-grid">
        <div className="device-stat-card">
          <span className="device-stat-card__value">{devices.length}</span>
          <span className="device-stat-card__label">Всего устройств</span>
        </div>
        <div className="device-stat-card">
          <span className="device-stat-card__value device-stat-card__value--accent">{activeCount}</span>
          <span className="device-stat-card__label">С активной сессией</span>
        </div>
        <div className="device-stat-card">
          <span className="device-stat-card__value">{revocableCount}</span>
          <span className="device-stat-card__label">Сессий можно завершить</span>
        </div>
      </div>

      {loading ? (
        <p>Загрузка...</p>
      ) : error ? (
        <div>
          <p>{error}</p>
          <button className="btn btn--tertiary btn--sm" onClick={fetchDevices}>
            Повторить
          </button>
        </div>
      ) : devices.length === 0 ? (
        <p>Устройств нет. Это устройство появится в списке после следующего входа.</p>
      ) : (
        <>
          {/* Текущее устройство */}
          {currentDevice && (
            <div className="device-card device-card--current">
              <div className="device-card__header">
                <span className="chip chip--accent">Это устройство</span>
                <span className="chip chip--accent">Сейчас активно</span>
              </div>
              <div className="device-card__title">
                <span className="device-card__icon">{deviceIcon(currentDevice.type)}</span>
                <span>{currentDevice.name}</span>
              </div>
              <p className="device-card__meta">
                {TYPE_LABEL[currentDevice.type] ?? currentDevice.type}
                {currentDevice.platform ? ` · ${currentDevice.platform}` : ''} ·{' '}
                {currentDevice.ipAddress || 'IP неизвестен'} · {formatAgo(currentDevice.lastActive)}
              </p>
              <div className="device-card__actions">
                {currentDevice.type !== 'session' && (
                  <button className="btn btn--tertiary btn--sm" onClick={() => renameDevice(currentDevice.id)}>
                    Переименовать
                  </button>
                )}
                {currentDevice.sessions.length > 0 && (
                  <button className="btn btn--tertiary btn--sm" onClick={() => toggleDetails(currentDevice.id)}>
                    {expandedId === currentDevice.id ? 'Скрыть сессии' : 'Подробнее'}
                  </button>
                )}
              </div>
              {renderSessions(currentDevice)}
            </div>
          )}

          {/* Другие устройства */}
          {otherDevices.map((device) => (
            <div key={device.id} className="device-card">
              <div className="device-card__title">
                <span className="device-card__icon">{deviceIcon(device.type)}</span>
                <span>{device.name}</span>
              </div>
              <p className="device-card__meta">
                {TYPE_LABEL[device.type] ?? device.type}
                {device.platform ? ` · ${device.platform}` : ''} ·{' '}
                {device.ipAddress || 'IP неизвестен'} · {formatAgo(device.lastActive)}
              </p>
              <div className="device-card__actions">
                {device.type !== 'session' && (
                  <button className="btn btn--tertiary btn--sm" onClick={() => renameDevice(device.id)}>
                    Переименовать
                  </button>
                )}
                {device.sessions.length > 0 && (
                  <button className="btn btn--tertiary btn--sm" onClick={() => toggleDetails(device.id)}>
                    {expandedId === device.id ? 'Скрыть сессии' : 'Подробнее'}
                  </button>
                )}
                {/* «Выйти» на этом устройстве: отзыв его живой сессии */}
                {device.sessions
                  .filter((s) => s.isActive)
                  .map((s) => (
                    <button
                      key={s.id}
                      className="btn btn--danger btn--sm"
                      disabled={busyId === s.id}
                      onClick={() => stopSession(s.id)}
                    >
                      {busyId === s.id ? 'Завершаю…' : 'Выйти'}
                    </button>
                  ))}
              </div>
              {renderSessions(device)}
            </div>
          ))}

          {/* Добавить устройство */}
          <button className="btn btn--tertiary btn--block" onClick={() => navigate('/add-device')}>
            ➕ Добавить устройство
          </button>
          {/* Подтвердить вход по QR (тик. 1795101592) — вторая половина pair-flow */}
          <button
            className="btn btn--tertiary btn--block"
            style={{ marginTop: 8 }}
            onClick={() => navigate('/pair-scan')}
          >
            📷 Отсканировать QR для входа
          </button>

          {/* Опасная зона */}
          {revocableCount > 0 && (
            <div className="danger-zone">
              <button
                className="btn btn--danger"
                disabled={busyId === 'end-all'}
                onClick={stopAllOthers}
              >
                {busyId === 'end-all' ? 'Завершаю…' : 'Завершить все другие сессии'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
    </PageChrome>
  );
}
