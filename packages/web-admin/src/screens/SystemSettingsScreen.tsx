// SystemSettingsScreen — общие настройки системы
// Тик. 1797932025: реальная информация о системе (GET /api/admin/system);
// мок-ENV, локальный «режим обслуживания» и «сброс настроек» удалены —
// серверных эндпоинтов для них нет (заглушка «Позже»).

import { useEffect, useState } from 'react';
import { adminApi, type SystemInfo } from '../api';

export function SystemSettingsScreen() {
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setInfoError(null);
    adminApi
      .getSystemInfo()
      .then((info) => {
        if (!cancelled) setSystemInfo(info);
      })
      .catch(() => {
        if (!cancelled) setInfoError('Не удалось загрузить данные о системе.');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const formatUptime = (sec: number) => {
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return d > 0 ? `${d} д ${h} ч` : h > 0 ? `${h} ч ${m} мин` : `${m} мин`;
  };

  const version = systemInfo?.appVersion ?? (infoError ? '—' : '…');
  const node = systemInfo?.nodeEnv ?? (infoError ? '—' : '…');
  const uptime = systemInfo ? formatUptime(systemInfo.uptimeSec) : infoError ? '—' : '…';
  const db = systemInfo ? systemInfo.database : infoError ? '—' : '…';
  const prisma = systemInfo ? `Prisma ${systemInfo.prismaVersion}` : infoError ? '—' : '…';

  return (
    <div className="admin-page">
      <div className="admin-page__header">
        <h1 className="admin-page__title">⚙️ Настройки системы</h1>
        <p className="admin-page__subtitle">Глобальные настройки Balloo Messenger</p>
      </div>

      <div className="admin-section">
        <h2 className="admin-section__title">📊 Информация о системе</h2>
        {infoError && (
          <div style={{ marginBottom: 12, color: 'var(--danger)', fontSize: 13 }}>
            {infoError}{' '}
            <button
              type="button"
              className="btn btn--tertiary"
              data-testid="sys-retry"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Повторить
            </button>
          </div>
        )}
        <div className="system-info-grid">
          <div className="info-card">
            <div className="info-card__label">Версия</div>
            <div className="info-card__value" data-testid="sys-version">{version}</div>
          </div>
          <div className="info-card">
            <div className="info-card__label">Окружение</div>
            <div className="info-card__value" data-testid="sys-env">{node}</div>
          </div>
          <div className="info-card">
            <div className="info-card__label">Аптайм</div>
            <div className="info-card__value" data-testid="sys-uptime">{uptime}</div>
          </div>
          <div className="info-card">
            <div className="info-card__label">База данных</div>
            <div className="info-card__value" data-testid="sys-db">{db}</div>
          </div>
          <div className="info-card">
            <div className="info-card__label">Prisma</div>
            <div className="info-card__value" data-testid="sys-prisma">{prisma}</div>
          </div>
        </div>
      </div>

      <div className="admin-section">
        <h2 className="admin-section__title">🛠 Изменение настроек</h2>
        <div className="admin-card" style={{ padding: 32, textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🕒</div>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
            Позже
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Управление режимом обслуживания и настройками — после появления серверного API.
          </div>
        </div>
      </div>
    </div>
  );
}
