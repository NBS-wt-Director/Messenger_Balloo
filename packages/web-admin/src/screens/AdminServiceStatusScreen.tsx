// AdminServiceStatusScreen — статус сервиса (тик. 1797932025).
// Серверного API статуса узлов/инцидентов нет — заглушка «Позже» вместо моков.

import { ComingSoon } from '../components/ComingSoon';

export function AdminServiceStatusScreen() {
  return (
    <ComingSoon
      title="🚦 Статус сервиса"
      description="Мониторинг узлов и инцидентов — после появления серверного API."
    />
  );
}
