import { expireOldStories } from './storyService';
import { expireOldPolls } from './pollService';
import { sendPendingScheduledMessages } from './scheduledMessageService';
import { expireOldVoiceVideo } from './voiceVideoRetention';

let cronInterval: NodeJS.Timeout | null = null;
let scheduledInterval: NodeJS.Timeout | null = null;

// Тик отложенных сообщений (тик. 1796027870 C7): каждые 15 секунд.
// Отдельно от 15-минутного story/poll cron — пользователю важно, чтобы
// сообщение ушло в выбранную минуту, а не «когда-нибудь в пределах часа».
// Запуск сразу при старте обрабатывает очередь, накопленную до рестарта.
export const startScheduledWorker = (intervalMs = 15 * 1000) => {
  if (scheduledInterval) return;
  const tick = async () => {
    try {
      const sent = await sendPendingScheduledMessages();
      if (sent > 0) {
        console.log(`[Cron] Sent ${sent} scheduled message(s)`);
      }
    } catch (error) {
      console.error('[Cron] Scheduled message worker error:', error);
    }
  };
  tick();
  scheduledInterval = setInterval(tick, intervalMs);
  console.log(`[Cron] Scheduled message worker started (every ${intervalMs / 1000}s)`);
};

export const stopScheduledWorker = () => {
  if (scheduledInterval) {
    clearInterval(scheduledInterval);
    scheduledInterval = null;
    console.log('[Cron] Scheduled message worker stopped');
  }
};

// Запуск cron job — очистка истекших историй и опросов
export const startCron = () => {
  const runCron = async () => {
    try {
      const now = new Date();

      // Удаляем истекшие истории
      const storyResult = await expireOldStories();
      if (storyResult.deletedCount > 0) {
        console.log(`[Cron ${now.toISOString()}] Deleted ${storyResult.deletedCount} expired stories`);
      }

      // Помечаем истекшие опросы
      const pollResult = await expireOldPolls();
      if (pollResult.expiredCount > 0) {
        console.log(`[Cron ${now.toISOString()}] Expired ${pollResult.expiredCount} polls`);
      }

      // Стиаем просроченные голосовые/видео-сообщения (тик. 1797059089):
      // срок жизни 30 дней, файлы — из MinIO, строки — из БД.
      const vvResult = await expireOldVoiceVideo();
      if (vvResult.deletedMessages > 0 || vvResult.deletedFiles > 0) {
        console.log(
          `[Cron ${now.toISOString()}] Voice/video retention: ` +
            `messages=${vvResult.deletedMessages} attachments=${vvResult.deletedAttachments} ` +
            `files=${vvResult.deletedFiles} failed=${vvResult.failedFiles}`
        );
      }
    } catch (error) {
      console.error('[Cron] Error during cleanup:', error);
    }
  };

  // Запускаем сразу при старте
  runCron();

  // Затем каждые 15 минут
  cronInterval = setInterval(runCron, 15 * 60 * 1000);

  console.log('[Cron] Story/Poll cleanup scheduler started (every 15 min)');
};

// Остановка cron job (для тестов)
export const stopCron = () => {
  if (cronInterval) {
    clearInterval(cronInterval);
    cronInterval = null;
    console.log('[Cron] Scheduler stopped');
  }
};
