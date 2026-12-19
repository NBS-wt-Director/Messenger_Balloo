// AdminPermissionsScreen — module permissions for the "Admin" node
// (ticket 1797324754, owner decision 1: table of module codes).
//
// superadmin sees all admins and grants modules (PUT /api/admin/permissions/:userId);
// a regular admin only sees the codes granted to him and a stub explaining that
// permissions are issued by superadmin only.
//
// Ticket 1797603512: 7 new modules (chats.read, chats.moderate, stories.moderate,
// calls.read, payments.read, invites.read, devices.read) — the checkbox grid and
// the "вам доступен" list render whatever GET /api/admin/permissions returns in
// `modules`, so the new codes appear automatically (labels: ADMIN_MODULE_LABELS).

import { useCallback, useEffect, useState } from 'react';
import { ADMIN_MODULES, ADMIN_MODULE_LABELS } from '@balloo/shared';
import { adminApi, AdminApiError, type AdminPermissionsRow } from '../api';
import { useSessionStore } from '../sessionStore';

const moduleLabel = (code: string): string =>
  (ADMIN_MODULE_LABELS as Record<string, string>)[code] ?? code;

const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof AdminApiError ? e.message : fallback;

export function AdminPermissionsScreen() {
  const isSuperadmin = useSessionStore((s) => s.user?.role) === 'superadmin';
  const [admins, setAdmins] = useState<AdminPermissionsRow[]>([]);
  const [modules, setModules] = useState<string[]>([...ADMIN_MODULES]);
  const [myPermissions, setMyPermissions] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listAdminPermissions();
      setAdmins(res.admins);
      setModules(res.modules?.length ? res.modules : [...ADMIN_MODULES]);
      setMyPermissions(res.myPermissions ?? []);
      setDrafts(Object.fromEntries(res.admins.map((a) => [a.userId, [...a.permissions]])));
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить права администраторов'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (userId: string, code: string, checked: boolean) => {
    setDrafts((prev) => {
      const current = prev[userId] ?? [];
      const next = checked
        ? [...current, code]
        : current.filter((c) => c !== code);
      return { ...prev, [userId]: next };
    });
  };

  const save = async (admin: AdminPermissionsRow) => {
    if (savingId) return;
    try {
      setSavingId(admin.userId);
      setError(null);
      const res = await adminApi.setAdminPermissions(admin.userId, drafts[admin.userId] ?? []);
      setAdmins((prev) =>
        prev.map((a) => (a.userId === admin.userId ? { ...a, permissions: res.permissions } : a))
      );
      setDrafts((prev) => ({ ...prev, [admin.userId]: res.permissions }));
      setNotice(`Права обновлены: ${admin.displayName || admin.username || admin.userId}`);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось сохранить права'));
    } finally {
      setSavingId(null);
    }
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
        <h1 style={{ fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>
          🔑 Права администраторов
        </h1>
        {isSuperadmin && (
          <button className="btn btn--tertiary btn--sm" onClick={load} disabled={loading}>
            ↻ Обновить
          </button>
        )}
      </div>

      {error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}
      {notice && (
        <div style={{ color: 'var(--accent)', marginBottom: 12, fontSize: 14 }}>{notice}</div>
      )}

      {loading ? (
        <div style={{ padding: 32, textAlign: 'center' }}>
          <div className="spinner" />
        </div>
      ) : isSuperadmin ? (
        <div
          className="card"
          style={{
            padding: 16,
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
            Модули узла «Админ»
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
            Право = код модуля в списке. Суперадминистратор всегда имеет все права.
          </div>

          <table className="table">
            <thead>
              <tr>
                <th>Администратор</th>
                <th>Роль</th>
                <th>Модули</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((admin) => {
                const permissions = drafts[admin.userId] ?? admin.permissions;
                const isSuper = admin.role === 'superadmin';
                const changed =
                  [...permissions].sort().join(',') !== [...admin.permissions].sort().join(',');
                return (
                  <tr key={admin.userId}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                        {admin.displayName || admin.username || 'Без имени'}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        id Balloo: {admin.username || admin.userId}
                      </div>
                    </td>
                    <td>
                      <span className={`chip ${isSuper ? 'chip--warning' : 'chip--accent'}`}>
                        {isSuper ? '👑 Суперадмин' : '🛡️ Админ'}
                      </span>
                    </td>
                    <td>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                          gap: 6,
                        }}
                      >
                        {modules.map((code) => (
                          <label
                            key={code}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 13,
                              color: 'var(--text-secondary)',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isSuper || permissions.includes(code)}
                              disabled={isSuper || savingId === admin.userId}
                              onChange={(e) => toggle(admin.userId, code, e.target.checked)}
                            />
                            {moduleLabel(code)}
                          </label>
                        ))}
                      </div>
                      {isSuper && (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                          Все права по роли — выдавать не нужно
                        </div>
                      )}
                    </td>
                    <td>
                      {isSuper ? (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                      ) : (
                        <button
                          className="btn btn--primary btn--sm"
                          onClick={() => save(admin)}
                          disabled={savingId === admin.userId || !changed}
                        >
                          {savingId === admin.userId ? 'Сохранение…' : '💾 Сохранить'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div
            className="card"
            style={{
              padding: 16,
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              marginBottom: 20,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
              Вам доступен
            </div>
            {myPermissions.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Ни один модуль вам пока не выдан
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {myPermissions.map((code) => (
                  <div key={code} style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    ✅ {moduleLabel(code)}
                    <span style={{ color: 'var(--text-muted)', marginLeft: 6 }}>({code})</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div
            className="card"
            style={{
              padding: 16,
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderColor: 'var(--warning)',
            }}
          >
            <div style={{ color: 'var(--warning)', fontWeight: 600, marginBottom: 4 }}>
              ⚠ Выдача прав — только суперадминистратору
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Модули узла «Админ» выдаёт суперадминистратор. Если прав не хватает — напишите в
              поддержку.
            </div>
          </div>
        </>
      )}
    </div>
  );
}