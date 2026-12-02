import { app } from './app';
import { startCron, startScheduledWorker } from './services/cron';
import { setupWebSocket } from './ws';
import { registerProcessErrorHandlers } from './process-handlers';
import http from 'http';

const PORT = Number(process.env.SERVER_PORT) || 3000;
const HOST = process.env.SERVER_HOST || '0.0.0.0';

// P9: подписываемся раньше всего остального, чтобы любое падение
// на любом этапе старта давало лог причины и честный exit(1).
registerProcessErrorHandlers();

// Запуск cron job для очистки истекших историй и опросов
startCron();

// Тик. 1796027870 C7: воркер отложенных сообщений. Стартует сразу —
// очередь переживает перезапуск процесса (pending выбираются из БД).
startScheduledWorker();

// Создаём HTTP сервер из Express app
const httpServer = http.createServer(app);

// Инициализируем WebSocket сервер
setupWebSocket(httpServer);

// Запускаем HTTP + WebSocket сервер
httpServer.listen(PORT, HOST, () => {
  console.log(`Server running on http://${HOST}:${PORT}`);
  console.log(`Health check: http://${HOST}:${PORT}/health`);
  console.log(`WebSocket: ws://${HOST}:${PORT}/ws/`);
});

export default app;

