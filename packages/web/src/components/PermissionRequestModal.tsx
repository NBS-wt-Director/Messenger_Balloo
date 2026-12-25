// PermissionRequestModal — глобальная форма прав, которую вызывает функция,
// которой при запуске не хватает права (тик. 1798208484, требование владельца
// 25.12.2026). Открывается через openPermissionRequest(...) из
// services/permissions.ts; недостающее право выделяется рамкой.
import { useEffect, useState } from 'react';
import {
  checkAllPermissions,
  requestPermission,
  type WebPermission,
} from '@/services/permissions';
import { usePermissionRequestStore } from '@/store/permissionRequestStore';
import { PermissionListModal, type PermissionRow } from './PermissionListModal';

export function PermissionRequestModal() {
  const open = usePermissionRequestStore((s) => s.open);
  const highlight = usePermissionRequestStore((s) => s.highlight);
  const close = usePermissionRequestStore((s) => s.close);
  const [rows, setRows] = useState<PermissionRow[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void checkAllPermissions().then((r) => {
      if (!cancelled) setRows(r);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleAllow = async (permission: WebPermission) => {
    const state = await requestPermission(permission.name);
    setRows((prev) =>
      prev.map((r) => (r.permission.name === permission.name ? { ...r, state } : r))
    );
  };

  if (!open) return null;

  return (
    <PermissionListModal
      rows={rows}
      highlight={highlight}
      onAllow={(permission) => void handleAllow(permission)}
      onClose={close}
    />
  );
}
