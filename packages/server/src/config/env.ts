import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

// Схема экспортирована отдельно: тесты проверяют отклонение значений (пустой/`*`
// CORS_ORIGIN) без падения модуля при импорте.
export const envSchema = z.object({
  // Server
  SERVER_PORT: z.string().regex(/^\d+$/).default('3000'),
  SERVER_HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),

  // Database
  DATABASE_URL: z.string().url(),

  // JWT
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRES_IN: z.string().regex(/^\d+$/).default('900'), // 15 минут в секундах
  JWT_REFRESH_EXPIRES_IN: z.string().regex(/^\d+$/).default('2592000'), // 30 дней в секундах

  // Redis (для rate limiting и сессий)
  REDIS_URL: z.string().url().optional().default('redis://localhost:6379'),

  // CORS — РАЗРЕШИТЕЛЬНЫЙ СПИСОК origin'ов через запятую (Вариант C: каждый
  // поддомен = отдельный origin). Только для middleware/cors.ts и CSP connectSrc.
  // НЕ использовать как «адрес приложения» — для этого есть APP_URL.
  //
  // Переменная обязательна (решение владельца 09.10.2026, тикет 1791489922):
  // раньше был default '*', и middleware/cors.ts при '*' ставил `origin: true`
  // вместе с `credentials: true` — сервер отвечал ACAO любому origin, а браузер
  // пропускал запрос с cookie. Отсутствие переменной теперь роняет старт вместо
  // тихого открытия CORS на весь мир.
  CORS_ORIGIN: z
    .string({ required_error: 'CORS_ORIGIN не задан: укажите список origin\'ов через запятую' })
    .min(1, 'CORS_ORIGIN пустой: укажите список origin\'ов через запятую')
    .refine(
      (value) => value !== '*',
      'CORS_ORIGIN="*" запрещён: вместе с credentials это отдаёт токены любому сайту. ' +
        'Перечислите origin\'ы явно, например https://balloo.su,https://admin.balloo.su',
    ),

  // APP_URL — публичный origin ФРОНТЕНДА (куда возвращаем пользователя после
  // OAuth, откуда ссылки писем и возврат платежей). Один URL, не список.
  // Отделён от CORS_ORIGIN (2026-09-20, тикет №0 мультитикета поддоменов):
  // CORS_ORIGIN стал списком из 8 поддоменов, и использовать его как «адрес
  // приложения» больше нельзя — редирект/письма склеили бы весь список.
  APP_URL: z.string().default('https://balloo.su'),

  // MinIO (CDN/хранилище)
  MINIO_ENDPOINT: z.string().default('localhost'),
  MINIO_PORT: z.string().regex(/^\d+$/).default('9000'),
  MINIO_USE_SSL: z.string().default('false'),
  MINIO_ACCESS_KEY: z.string().default('minioadmin'),
  MINIO_SECRET_KEY: z.string().default('minioadmin'),
  MINIO_BUCKET: z.string().default('balloo-media'),

  // Email (SMTP) — self-hosted Postfix по умолчанию
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.string().regex(/^\d+$/).default('25'),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().default('noreply@balloo.su'),
  SMTP_TLS: z.string().default('false'),

  // Yandex OAuth
  YANDEX_CLIENT_ID: z.string().optional(),
  YANDEX_CLIENT_SECRET: z.string().optional(),
  YANDEX_REDIRECT_URI: z.string().optional(),

  // VK OAuth
  VK_CLIENT_ID: z.string().optional(),
  VK_CLIENT_SECRET: z.string().optional(),
  VK_REDIRECT_URI: z.string().optional(),

  // Mail.ru OAuth
  MAILRU_CLIENT_ID: z.string().optional(),
  MAILRU_CLIENT_SECRET: z.string().optional(),
  MAILRU_REDIRECT_URI: z.string().optional(),

  // VAPID (Web Push)
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:admin@balloo.su'),

  // ЮKassa (платежи — заглушка, СБП по умолчанию)
  YOOKASSA_SHOP_ID: z.string().optional(),
  YOOKASSA_API_KEY: z.string().optional(),
  YOOKASSA_WEBHOOK_URL: z.string().optional(),

  // Service API (внутренние эмуляционные эндпоинты /api/service/*).
  // Длинный секрет (>=32 символов). Пусто/короче — эндпоинты выключены (404),
  // чтобы случайный деплой без ключа не открыл управление данными.
  // Значение живёт только в локальном .env и в незагружаемом в git документе
  // docs/local/service-api.md.
  SERVICE_API_KEY: z.string().optional().default(''),

  // Agent context page (тик. 1796999561): GET /agent-context отдаёт
  // docs/agent-context.md по длинному секрету в заголовке
  // `Authorization: Bearer <ключ>`. Пусто/короче 32 символов — маршрут
  // выключен (404), чтобы деплой без ключа не открыл страницу.
  // Значение живёт только в .env.production на сервере (в git не попадает).
  AGENT_CONTEXT_TOKEN: z.string().optional().default(''),

  // Setup password (для первоначальной настройки)
  SETUP_PASSWORD: z.string().default(''),

  // Admin install password
  ADMIN_INSTALL_PASSWORD: z.string().default(''),

  // File upload
  MAX_FILE_SIZE: z.string().default('52428800'),

  // Раздача сборок (тикеты 1791927977, APK self-update):
  // DOWNLOADS_DIR — каталог артефактов, раздаётся статикой на /downloads
  // (nginx проксирует download.balloo.su/downloads/ сюда).
  // Пусто = <projectRoot>/downloads (см. config/paths.ts).
  // В контейнере: /app/downloads (том docker-compose).
  DOWNLOADS_DIR: z.string().default(''),
  // Публичный base URL артефактов — канонический URL в DownloadFile.url
  DOWNLOAD_BASE_URL: z.string().default('https://download.balloo.su'),

  // Cookie domain для шаринга на поддомены (решение владельца 09.10.2026).
  // Для боевого домена: .balloo.su. Для localhost: не задавать (cookie привязан к origin).
  COOKIE_DOMAIN: z.string().optional(),

  // Новостной канал (авто-вступление новых пользователей при регистрации/OAuth).
  // Пусто или не задан — авто-вступление отключено.
  NEWS_CHAT_ID: z.string().optional(),

  // --- Групповые звонки: медиастек mediasoup (тик. 1798282000) ---
  // SFU-роутер живёт в процессе сервера; coturn (1797603502) ретранслирует
  // медиа за NAT. Пустой/недоступный медиастек не ломает сигнализацию:
  // медиа-эндпоинты отвечают 503 MEDIASOUP_UNAVAILABLE.
  MEDIASOUP_ENABLED: z.string().default('1'),
  // IP, который mediasoup анонсирует клиентам в ICE-кандидатах. На проде —
  // публичный адрес сервера (188.73.176.34); в контейнере слушает 0.0.0.0.
  MEDIASOUP_ANNOUNCED_IP: z.string().default('127.0.0.1'),
  // Адрес, на котором слушает WebRTC-транспорт внутри контейнера.
  MEDIASOUP_LISTEN_IP: z.string().default('0.0.0.0'),
  // Диапазон портов RTC (UDP+TCP). Должен совпадать с публикацией портов
  // в docker-compose и с открытием на файрволе хоста.
  MEDIASOUP_MIN_PORT: z.string().regex(/^\d+$/).default('40000'),
  MEDIASOUP_MAX_PORT: z.string().regex(/^\d+$/).default('40099'),
  // Количество воркеров (по умолчанию — по числу CPU, максимум 4).
  MEDIASOUP_NUM_WORKERS: z.string().regex(/^\d+$/).optional(),

  // --- Канал «Сообщить о баге» (тик. 1796805236) ---
  // Адреса получателей отчётов (через запятую). Пусто — почтовый канал выключен.
  BUG_REPORT_EMAILS: z.string().default('o8eryuhtin@yandex.ru,balloo.Messenger@yandex.ru'),
  // Username пользователя-бота, которому уходит копия отчёта. Пусто — пропуск.
  BUG_REPORT_BOT_USERNAME: z.string().default('bugbot'),
  // Внешний webhook (n8n/свой сервис) на случай, если бота в БД нет.
  BUG_REPORT_WEBHOOK_URL: z.string().optional().default(''),
  // Соль для fingerprint/ipHash. Не задана — берётся JWT_ACCESS_SECRET.
  BUG_REPORT_SALT: z.string().optional().default(''),
});

export const env = envSchema.parse(process.env);

// Типизированный экспорт
export type Env = z.infer<typeof envSchema>;
