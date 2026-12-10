// bugContext.ts — ре-экспорт сборщика техснимка «Сообщить о баге».
//
// Тик. 1796900310: сам сборщик переехал в @balloo/ui (канал работает во всех
// узлах, а не только в web). Файл оставлен, чтобы не менять импорты в web
// (`main.tsx` включает перехваты до монтирования, тесты проверяют маршрут).

export {
  installBugContext,
  collectClientMeta,
  collectTechInfo,
  currentRouteForReport,
} from '@balloo/ui';
export type { CapturedError, CapturedRequest, BugClientMeta } from '@balloo/ui';
