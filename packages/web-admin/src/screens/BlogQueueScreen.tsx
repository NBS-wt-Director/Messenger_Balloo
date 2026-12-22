// BlogQueueScreen — очередь модерации блога (тик. 1797932025).
// Прежний экран был полностью на мок-данных; клиентская часть не реализована.
// По правилу владельца — заглушка «Позже» вместо выдуманных данных.

import { ComingSoon } from '../components/ComingSoon';

export function BlogQueueScreen() {
  return (
    <ComingSoon
      title="Блог: Очередь"
      description="Модерация постов блога — раздел запланирован."
    />
  );
}
