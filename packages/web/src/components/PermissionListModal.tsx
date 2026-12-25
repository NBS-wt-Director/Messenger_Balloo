// PermissionListModal — презентационная форма прав браузера (тик. 1798208484).
// Показывает список прав с состоянием и кнопками «Разрешить»/«Повторить».
// Недостающие права (highlight) выделяются рамкой. Используется:
//   • PwaStartupGate — окно при запуске (только нерешённые права);
//   • PermissionRequestModal — вызов из функции, которой не хватает права.
import type { PermissionState, WebPermission } from '@/services/permissions';
import { permissionFailureMessage } from '@/services/permissions';

export interface PermissionRow {
  permission: WebPermission;
  state: PermissionState;
}

const PERMISSION_STATE_LABELS: Record<PermissionState, string> = {
  granted: 'Разрешено',
  denied: 'Запрещено в браузере',
  prompt: 'Не выдано',
  busy: 'Занято другим устройством',
  unsupported: 'Не поддерживается',
};

const OVERLAY_STYLE: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(0,0,0,0.6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1100,
  padding: 16,
};

interface PermissionListModalProps {
  rows: PermissionRow[];
  /** Права, которых не хватает — выделяются рамкой. */
  highlight?: string[];
  onAllow: (permission: WebPermission) => void;
  onClose: () => void;
}

export function PermissionListModal({
  rows,
  highlight = [],
  onAllow,
  onClose,
}: PermissionListModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Права приложения"
      style={OVERLAY_STYLE}
    >
      <div
        className="card"
        style={{ width: 480, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
      >
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>🔐 Права приложения</h3>
        <p className="text-sm text-muted" style={{ marginBottom: 16 }}>
          Для работы Balloo не хватает некоторых разрешений браузера.
        </p>
        {rows.map(({ permission, state }) => {
          const missing = highlight.includes(permission.name);
          return (
            <div
              key={permission.name}
              data-missing={missing ? 'true' : undefined}
              className="flex items-center justify-between"
              style={{
                marginBottom: 10,
                gap: 12,
                padding: 8,
                border: missing ? '2px solid var(--accent)' : '1px solid transparent',
                borderRadius: 4,
              }}
            >
              <div>
                <strong>{permission.label}</strong>
                <div className="text-xs text-muted">{permission.purpose}</div>
                {state === 'denied' && (
                  <div className="text-xs text-muted">
                    Запрещено — разрешите в настройках сайта (значок слева от адреса).
                  </div>
                )}
                {state === 'busy' && (
                  <div className="text-xs text-muted">
                    {permissionFailureMessage(permission.name, state)}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="chip chip--outline">{PERMISSION_STATE_LABELS[state]}</span>
                {(state === 'prompt' || state === 'busy') && (
                  <button
                    className="btn btn--primary btn--sm"
                    onClick={() => onAllow(permission)}
                  >
                    {state === 'busy' ? 'Повторить' : 'Разрешить'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <div className="flex gap-2" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button className="btn btn--tertiary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
