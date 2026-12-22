// Admin Store — типы для админ-дашборда.
//
// Тик. 1797932025: мок-данные (12345/1023/45678, фейковые алерты, жалобы и
// фолбэки «если API недоступен») удалены — правило владельца: выдуманные
// данные не показываем. Дашборд админки (packages/web-admin) грузит реальные
// данные из /api/admin/metrics, /api/admin/reports и /api/admin/audit-logs.
// От стора остался только тип ленты активности (использует ActivityFeed).

export interface ActivityItem {
  id: string;
  admin: string;
  action: string;
  target: string;
  timestamp: string;
}