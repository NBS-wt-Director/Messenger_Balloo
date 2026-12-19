"use strict";
/**
 * Balloo Messenger — Prisma Seed Script
 *
 * Предзаполнение таблиц с fill_type=seed.
 * Все переводы на 6 базовых языков: ru, en, zh, fr, be, hi.
 *
 * Запуск:
 *   cd packages/shared && npx prisma db seed
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const prisma = new client_1.PrismaClient();
// ============================================
// 1. DonationTier — уровни поддержки
// ============================================
async function seedDonateTiers() {
    const tiers = [
        {
            name: 'Кофе разработчику',
            amount: 100,
            features: JSON.stringify([
                'Спасибо в личном кабинете',
                'Бейдж «Спонсор»'
            ])
        },
        {
            name: 'Спонсор',
            amount: 500,
            features: JSON.stringify([
                'Бейдж «Спонсор»',
                'Приоритет в фич-реквестах',
                'Доступ к beta-каналу'
            ])
        },
        {
            name: 'VIP',
            amount: 2500,
            features: JSON.stringify([
                'Бейдж «VIP»',
                'Расширенные лимиты вложений',
                'Ранний доступ к функциям',
                'Прямой канал с командой'
            ])
        }
    ];
    for (const tier of tiers) {
        // Идемпотентный seed: ищем по уникальному имени, создаём по slug-подобному
        // детерминированному id (Date.now() создавал новый id при каждом прогоне,
        // из-за чего таблица дублировалась, а upsert с where id:'' падал с P2002).
        const existing = await prisma.donationTier.findFirst({ where: { name: tier.name } });
        if (existing) {
            await prisma.donationTier.update({ where: { id: existing.id }, data: tier });
        }
        else {
            await prisma.donationTier.create({
                data: {
                    ...tier,
                    id: `tier-${tier.name.toLowerCase().replace(/\s+/g, '-')}`.slice(0, 25)
                }
            });
        }
    }
    console.log('✅ DonationTier: 3 уровня созданы');
}
// ============================================
// 2. BlogCategory — категории блога
// ============================================
async function seedBlogCategories() {
    const categories = [
        { slug: 'news', name: 'Новости' },
        { slug: 'tech', name: 'Технологии' },
        { slug: 'team', name: 'Команда' },
        { slug: 'metrics', name: 'Метрики' }
    ];
    for (const cat of categories) {
        await prisma.blogCategory.upsert({
            where: { slug: cat.slug },
            update: { name: cat.name },
            create: {
                slug: cat.slug,
                name: cat.name
            }
        });
    }
    console.log('✅ BlogCategory: 4 категории созданы');
}
// ============================================
// 3. KnowledgePage — стартовые страницы базы знаний
// ============================================
async function seedKnowledgePages() {
    // Сначала создаём категорию "Начало работы"
    let category = await prisma.blogCategory.findUnique({
        where: { slug: 'getting-started' }
    });
    if (!category) {
        category = await prisma.blogCategory.create({
            data: {
                slug: 'getting-started',
                name: 'Начало работы'
            }
        });
    }
    const pages = [
        {
            categoryId: category.id,
            title: 'Добро пожаловать в Balloo',
            content: `# Добро пожаловать в Balloo!\n\nBalloo — это российский мессенджер с фокусом на приватность и безопасность.\n\n## Возможности\n\n- **Личные сообщения** — общение один на один\n- **Группы** — до 30 участников\n- **Каналы** — широковещательные сообщения\n- **Истории** — исчезающие медиа\n- **Опросы** — голосование в реальном времени\n- **Блог** — корпоративные каналы и посты\n\n## Быстрый старт\n\n1. Заполните профиль\n2. Найдите друзей по username\n3. Создайте или вступите в группу\n4. Настройте уведомления`
        },
        {
            categoryId: category.id,
            title: 'Как создать группу',
            content: `# Как создать группу\n\n1. Откройте главный экран чатов\n2. Нажмите кнопку «Создать группу»\n3. Введите название группы\n4. Выберите участников (до 30 человек)\n5. Нажмите «Создать»\n\nПосле создания вы сможете:\n- Назначить администраторов\n- Создать invite-ссылку\n- Настроить права доступа\n- Закрепить важные сообщения`
        },
        {
            categoryId: category.id,
            title: 'Настройки приватности',
            content: `# Настройки приватности\n\nBalloo уважает вашу приватность. Вы можете настроить:\n\n## Видимость профиля\n\n- **Публичный** — ваш профиль виден всем\n- **Только друзья** — только пользователи, которых вы добавили\n- **Скрытый** — никто не видит ваш профиль\n\n## Кто может писать мне\n\n- Все\n- Только друзья\n- Никто (только группы)\n\n## История просмотров\n\n- Включить показ просмотров историй\n- Скрыть свои просмотры\n\n## Онлайн-статус\n\n- Показывать мой онлайн\n- Показывать время последнего посещения`
        }
    ];
    for (const page of pages) {
        await prisma.knowledgePage.upsert({
            where: {
                id: `kp-${page.title.toLowerCase().replace(/\s+/g, '-')}-${category.id}`.slice(0, 25)
            },
            update: {
                title: page.title,
                content: page.content
            },
            create: {
                id: `kp-${page.title.toLowerCase().replace(/\s+/g, '-')}-${category.id}`.slice(0, 25),
                categoryId: page.categoryId,
                title: page.title,
                content: page.content
            }
        });
    }
    console.log('✅ KnowledgePage: 3 стартовые страницы созданы');
}
// ============================================
// 5. ServiceVersion — история версий (узел 📜History)
//
// Даты и хэши — реальные, из git log, CHANGELOG.md и деплой-тикетов
// (тикет 1791912132-3, дополнено тикетом 1796688000).
// Дата = полночь UTC указанного дня; publishedAt=0 — планируемые версии.
//
// Нумерация (правило U6, AGENTS.md): версии владельца — `MVP0` (первый деплой
// на сервер), `MVP0.5` (текущая) и `MVP1` (запланирована: официальная дата
// старта — 12.12.2026, решение владельца 11.12.2026, §26 п.1). Полугодовые
// semver-вехи (v0.1.0…v2.0.0) остались как фактические вехи репозитория: у них
// есть коммит и дата.
// Новая ОПУБЛИКОВАННАЯ версия добавляется ТОЛЬКО по фразе владельца
// «MVP1 — закончен»; запись MVP1 ниже — planned (publishedAt=0), не релиз.
// ============================================
async function seedServiceVersions() {
    const versions = [
        {
            version: 'v0.1.0',
            date: '2026-08-14',
            isLatest: false,
            commits: ['ccb6f1e', '35eb799', '084d3bf'],
            changelog: JSON.stringify({
                title: 'Начало проекта',
                icon: '🌱',
                type: 'patch',
                status: 'released',
                summary: 'Монорепо · git + CI/CD · ТЗ · Стек выбран',
                sections: {
                    new: [
                        'Монорепо Balloo Messenger создан (14.08.2026, ccb6f1e)',
                        'ticket #1: git init, .gitignore, шаблон API-ключей',
                        'CI/CD готов (084d3bf, 15.08.2026)',
                    ],
                },
            }),
        },
        {
            version: 'v0.5.0',
            date: '2026-09-06',
            isLatest: false,
            commits: ['2544936'],
            changelog: JSON.stringify({
                title: 'Backend-контур и инфраструктура',
                icon: '🏗️',
                type: 'minor',
                status: 'released',
                summary: 'Auth (httpOnly+bcrypt) · Email · Docker-инфраструктура · API для desktop/Android',
                sections: {
                    new: [
                        'CI/CD, httpOnly cookies, bcrypt, email (2544936)',
                        'Docker-инфраструктура: web, server, postgres, redis',
                        'API для desktop и Android',
                    ],
                },
            }),
        },
        {
            // MVP0 — версия по классификации владельца (правило U6): «первый деплой на
            // сервер». Точной записи «первый деплой = <коммит>» в репозитории нет;
            // даты взяты по фактам: коммит инфраструктура прод-деплоя `0342381`
            // (10.09.2026), прод-стек 5/5 Up — tickets/archive/Мультитикет_поддомены_C.md
            // (12.09.2026), первый батч с выводом сервера — 14.09.2026
            // (tickets/archive/prod-deploy-handoff-20260912.md).
            version: 'MVP0',
            date: '2026-09-10',
            isLatest: false,
            commits: ['0342381', '356df36'],
            changelog: JSON.stringify({
                title: 'MVP0 — первый деплой на сервер',
                icon: '🟢',
                type: 'minor',
                status: 'released',
                summary: 'Первый прод-контур: balloo.su + api.balloo.su · docker-compose на сервере · хостовый nginx + SSL · переписка доступна людям',
                sections: {
                    new: [
                        'Инфраструктура прод-деплоя: локальная сборка образов, compose, хостовый nginx с SSL (0342381, 10.09)',
                        'Прод-стек поднят: server/web/postgres/redis/minio — 5/5 Up (12.09)',
                        'Первый батч проверки с выводом сервера и фикс WebSocket (14.09)',
                    ],
                },
            }),
        },
        {
            version: 'v0.9.0',
            date: '2026-09-19',
            isLatest: false,
            commits: ['b04f9bc', '2bd2f63', '14243f6', '7c1439e', '57abfd4'],
            changelog: JSON.stringify({
                title: 'Прод-запуск: SMTP, OAuth, первые приёмки',
                icon: '🚀',
                type: 'minor',
                status: 'released',
                summary: 'SMTP через postfix (16.09) · OAuth 2×2 Яндекс/VK/Mail.ru (P20–P26) · P27–P31 на проде (19.09) · smoke PASS=8 (20.09)',
                sections: {
                    new: [
                        'SMTP-релей postfix, письма проходят проверку (16.09)',
                        'OAuth: Яндекс/VK/Mail.ru, сетка 2×2, i18n экранов входа (P20–P26)',
                        'Деплой P27–P31: тема russian, QR-привязка устройства, Rambler 429 фикс',
                        'Приёмка на проде: smoke PASS=8 FAIL=0 (20.09)',
                    ],
                },
            }),
        },
        {
            version: 'v1.0.0',
            date: '2026-09-30',
            isLatest: false,
            commits: ['41f3e96', 'a79aacc', '6977776', 'b42ed06'],
            changelog: JSON.stringify({
                title: 'Первый релиз Balloo Messenger',
                icon: '🎉',
                type: 'major',
                status: 'released',
                summary: 'P37 (единый подвал, 6+5 экранов) · P38 (правое меню, 3 темы) · экран /support + админ-раздел · release engineering (CHANGELOG, docs/10–13)',
                sections: {
                    new: [
                        'Единый подвал на blog-экранах и публичных страницах (P37-1…5)',
                        'Правое меню шапки: аккаунт, темы, уведомления (P38)',
                        'Экран /support + раздел обращений в админке (6977776)',
                        'Release engineering: CHANGELOG, docs/11-release-process, README (b42ed06)',
                    ],
                },
                stats: { screens: 174, nodes: 12, platforms: 5, languages: 20 },
            }),
        },
        {
            version: 'v1.1.0',
            date: '2026-10-08',
            isLatest: false,
            commits: ['ecda0a2', '9d59bdf'],
            changelog: JSON.stringify({
                title: 'REST API v1, безопасность, features-SPA',
                icon: '🛡️',
                type: 'minor',
                status: 'released',
                summary: 'REST /api/v1/* (support, notifications, polls, search, monitoring) · helmet/CSRF/rate-limit · features.balloo.su отдельным пакетом · 918 тестов · WebSocket events',
                sections: {
                    new: [
                        'REST API /api/v1/*: support, notifications, polls, search, admin monitoring, uploads',
                        'Security middleware: helmet, CSRF, sanitize, 4 rate-лимтера',
                        'features.balloo.su — отдельный SPA-пакет web-features (ecda0a2, 04.10)',
                        'WebSocket: poll_vote, pinned, online/offline, call:*, typing',
                        '918 unit-тестов, критический контур auth/payments покрыт',
                    ],
                    improved: [
                        'GitHub Actions: lint + test + build',
                        'Docker-образы: web, server, postgres, redis',
                    ],
                },
            }),
        },
        {
            // MVP0.5 — ТЕКУЩАЯ версия по классификации владельца (правило U6).
            // Формулировка зафиксирована владельцем (решение Q20, тикет 1796458062)
            // и продублирована в docs/05-frontend-spec.md и docs/15-domains.md.
            // Дата = дата фиксации версии в репозитории (коммит 7925993, 08.12.2026).
            version: 'MVP0.5',
            date: '2026-12-08',
            isLatest: true,
            commits: ['7925993', 'bc76079', '13b521d'],
            changelog: JSON.stringify({
                title: 'MVP0.5 — переписка, вложения, поиск и аккаунт',
                icon: '⭐',
                type: 'minor',
                status: 'released',
                summary: 'Переписка realtime · вложения (файлы/фото/голос/видео, опросы, квизы, списки, персонали, карточка контакта) · пересылка · группы и каналы со ссылками-приглашениями и настройками · аккаунт (вход, 2FA, устройства, сессии, OAuth Яндекс/Mail.ru) · уведомления и mute · профиль с никнеймом · контакты и группы контактов · глобальный поиск · админ-панель · legal-страницы · установка как PWA',
                sections: {
                    new: [
                        'Многотипные вложения в одном сообщении: файлы, фото, голос, видео, опросы, квизы, списки, персонали, карточка контакта (13b521d)',
                        'Пересылка 1..N сообщений в 1..N чатов с меткой «Переслано от …»',
                        'Группы и каналы: настройки, право писать/пересылать, ссылки-приглашения /join/:code',
                        'Уведомления: browser push (в т.ч. в фоне), экран настроек, mute-список чатов',
                        'Профиль: @username, статус, дата рождения, настоящая дата регистрации',
                        'Контакты: группы контактов, карточка контакта как вложение',
                        'Глобальный поиск: чаты, люди по @нику, публичные каналы, файлы, медиа, ссылки',
                        'Единые шапка/подвал и прокрутка на всех узлах, экраны /support, /join/:code',
                        'Установка как PWA: кнопка «Установить приложение», инструкция «На экран Домой» для iOS',
                    ],
                    improved: [
                        'Правая панель чата: участники, вложения, табы «Ссылки»/«Опросы» (bc76079)',
                        'Мобильный подвал в одну строку, панель ввода строкой, видимый рейл-меню 48px',
                        'VK отключена в сетке OAuth-входа как неактивная (9454504)',
                    ],
                    known_issues: [
                        'Установка нативных сборок (Windows/Linux/macOS/Android/iOS) пока недоступна — приложение устанавливается как PWA',
                        'Браузерная приёмка OAuth Mail.ru и чатов P0 на проде не пройдена (тик. 1796646000 A7/S13)',
                    ],
                },
            }),
        },
        {
            // MVP1 — ЗАПЛАНИРОВАННАЯ версия (publishedAt=0, не релиз). Официальная
            // дата старта — 12.12.2026, решение владельца 11.12.2026 (§26 п.1).
            // Состав — решения §26 п.2–3 (звонки, расширенные настройки групп) +
            // раздел D корневого `владельцу.md` (публикация Android APK и desktop
            // deb/AppImage) + триггер deferred/1795679146 (i18n — начало MVP1).
            // `expectedAt` — единственное поле даты у planned-версии, его понимают
            // historyService.ts и экраны history (в БД publishedAt=0).
            version: 'MVP1',
            date: null,
            isLatest: false,
            commits: [],
            changelog: JSON.stringify({
                title: 'MVP1 — звонки, расширенные настройки групп, публикация клиентов',
                icon: '🧭',
                type: 'minor',
                status: 'planned',
                expectedAt: '12.12.2026',
                summary: 'Старт 12.12.2026 · звонки (WebRTC) · расширенные настройки групп (админы, роли-матрица, документы СМИ) · публикация сборок (Android APK, desktop deb/AppImage) · i18n без русского хардкода',
                sections: {
                    new: [
                        'Звонки: медиаслой WebRTC, входящие/исходящие, история (решение владельца 11.12.2026, §26 п.2)',
                        'Настройки групп до максимально записанного объёма: 👑 добавить админа, роли-матрица, документы СМИ (решение §26 п.3, макет balloo-su/group-settings)',
                        'Публикация Android APK и desktop deb/AppImage, тег v0.9.9 (владельцу.md, раздел D)',
                        'i18n: убрать захардкоженный русский, 20 языков (tickets/deferred/1795679146, триггер — начало MVP1)',
                    ],
                },
                stats: { nodes: 12, platforms: 5, languages: 20 },
            }),
        },
        {
            version: 'v2.0.0',
            date: null, // planned
            isLatest: false,
            commits: [],
            changelog: JSON.stringify({
                title: 'Balloo v2 — масштабное обновление',
                icon: '🔮',
                type: 'major',
                status: 'planned',
                summary: 'P2G threading · Бот-маркетплейс · Групповые звонки 12+ · Языки народов РФ (18) · вынос admin/command/info-поддоменов в отдельные пакеты',
                sections: {
                    new: [
                        'P2G threading',
                        'Бот-маркетплейс',
                        'Групповые видеозвонки 12+',
                        'Переводы на 18 языков народов РФ (отложено, триггер — носители)',
                        'Отдельные пакеты admin/command + info-поддомены (отложено, решение владельца)',
                    ],
                },
            }),
        },
    ];
    for (const v of versions) {
        // Реальная дата вехи (полночь UTC) либо 0 для планируемых версий.
        const ts = v.date ? Math.floor(new Date(`${v.date}T00:00:00Z`).getTime() / 1000) : 0;
        const changelog = JSON.stringify({ ...JSON.parse(v.changelog), commits: v.commits });
        await prisma.serviceVersion.upsert({
            where: { version: v.version },
            update: {
                changelog,
                publishedAt: ts,
                isLatest: v.isLatest,
            },
            create: {
                id: `sv-${v.version.replace(/[^a-zA-Z0-9]/g, '')}`.slice(0, 25),
                version: v.version,
                changelog,
                publishedAt: ts,
                isLatest: v.isLatest,
                createdAt: ts,
            },
        });
    }
    // Устаревшие записи прежнего seed. Seed удаляет ТОЛЬКО свои id (`sv-`):
    // версии, созданные админом через POST /api/admin/versions, имеют cuid-id и
    // не попадают под условие (принцип замещения, тикет 1796688000 §0.5).
    const seededVersions = versions.map((v) => v.version);
    const removed = await prisma.serviceVersion.deleteMany({
        where: {
            id: { startsWith: 'sv-' },
            version: { notIn: seededVersions },
        },
    });
    if (removed.count > 0) {
        console.log(`🧹 ServiceVersion: удалено устаревших seed-записей: ${removed.count}`);
    }
    const released = versions.filter((v) => v.date).length;
    console.log(`✅ ServiceVersion: ${versions.length} версий (${released} релиза с реальными датами из git log, ${versions.length - released} планируемая)`);
}
// ============================================
// 5. OnboardingStep + translations
// Источник: mockups/pre_filled_data.json → onboarding_steps
// ============================================
async function seedOnboardingSteps() {
    const steps = [
        {
            id: 'ob-step-1',
            order: 1,
            illustrationUrl: '/img/onboarding/welcome.svg',
            translations: [
                { language: 'ru', title: 'Добро пожаловать в Balloo', description: 'Российский мессенджер с фокусом на приватность и безопасность.' },
                { language: 'en', title: 'Welcome to Balloo', description: 'A Russian messenger focused on privacy and security.' },
                { language: 'zh', title: '欢迎来到 Balloo', description: '一款注重隐私和安全的俄罗斯即时通讯应用。' },
                { language: 'fr', title: 'Bienvenue sur Balloo', description: 'Une messagerie russe axée sur la confidentialité et la sécurité.' },
                { language: 'be', title: 'Сардэчна запрашаем у Balloo', description: 'Расійскі месенджар з акцэнтам на прыватнасць і бяспеку.' },
                { language: 'hi', title: 'Balloo में आपका स्वागत है', description: 'गोपनीयता और सुरक्षा पर केंद्रित एक रूसी मैसेंजर।' },
            ],
        },
        {
            id: 'ob-step-2',
            order: 2,
            illustrationUrl: '/img/onboarding/chats.svg',
            translations: [
                { language: 'ru', title: 'Чаты и группы', description: 'Общайтесь один на один или создавайте группы до 30 участников.' },
                { language: 'en', title: 'Chats and Groups', description: 'Chat one-on-one or create groups of up to 30 participants.' },
                { language: 'zh', title: '聊天和群组', description: '一对一聊天或创建最多30人的群组。' },
                { language: 'fr', title: 'Discussions et groupes', description: 'Discutez en privé ou créez des groupes jusqu\'à 30 participants.' },
                { language: 'be', title: 'Чаты і групы', description: 'Гутарце адзін на адзін або стварайце групы да 30 удзельнікаў.' },
                { language: 'hi', title: 'चैट और समूह', description: 'एक-से-एक चैट करें या 30 सदस्यों तक के समूह बनाएँ।' },
            ],
        },
        {
            id: 'ob-step-3',
            order: 3,
            illustrationUrl: '/img/onboarding/security.svg',
            translations: [
                { language: 'ru', title: 'Безопасность', description: 'Сквозное шифрование, 2FA и контроль устройств.' },
                { language: 'en', title: 'Security', description: 'End-to-end encryption, 2FA and device control.' },
                { language: 'zh', title: '安全', description: '端到端加密、双因素认证和设备控制。' },
                { language: 'fr', title: 'Sécurité', description: 'Chiffrement de bout en bout, 2FA et contrôle des appareils.' },
                { language: 'be', title: 'Бяспека', description: 'Скразное шыфраванне, 2FA і кантроль прылад.' },
                { language: 'hi', title: 'सुरक्षा', description: 'एंड-टू-एंड एन्क्रिप्शन, 2FA और डिवाइस नियंत्रण।' },
            ],
        },
        {
            id: 'ob-step-4',
            order: 4,
            illustrationUrl: '/img/onboarding/devices.svg',
            translations: [
                { language: 'ru', title: 'Мультиаккаунт и устройства', description: 'Привязывайте любое число устройств и переключайтесь между аккаунтами.' },
                { language: 'en', title: 'Multi-account and Devices', description: 'Link any number of devices and switch between accounts.' },
                { language: 'zh', title: '多账户和设备', description: '绑定任意数量的设备并在账户之间切换。' },
                { language: 'fr', title: 'Multi-comptes et appareils', description: 'Liez autant d\'appareils que souhaité et basculez entre les comptes.' },
                { language: 'be', title: 'Мультыаккаунт і прылады', description: 'Прывязвайце любую колькасць прылад і пераключайцеся паміж акаўтамі.' },
                { language: 'hi', title: 'बहु-खाता और डिवाइस', description: 'कितने भी डिवाइस जोड़ें और खातों के बीच स्विच करें।' },
            ],
        },
    ];
    const now = Math.floor(Date.now() / 1000);
    let translationsCount = 0;
    for (const step of steps) {
        const { translations, ...data } = step;
        await prisma.onboardingStep.upsert({
            where: { id: step.id },
            update: { order: data.order, illustrationUrl: data.illustrationUrl, isActive: true, updatedAt: now },
            create: { ...data, isActive: true, createdAt: now, updatedAt: now },
        });
        for (const tr of translations) {
            await prisma.onboardingStepTranslation.upsert({
                where: {
                    onboardingStepId_language: { onboardingStepId: step.id, language: tr.language },
                },
                update: { title: tr.title, description: tr.description },
                create: {
                    id: `obt-${step.id.slice(-1)}-${tr.language}`.slice(0, 25),
                    onboardingStepId: step.id,
                    language: tr.language,
                    title: tr.title,
                    description: tr.description,
                },
            });
            translationsCount++;
        }
    }
    console.log(`✅ OnboardingStep: ${steps.length} шага + ${translationsCount} переводов`);
}
// ============================================
// 6. TextPage + translations
// Источник: mockups/pre_filled_data.json → text_pages
// ============================================
async function seedTextPages() {
    const pages = [
        {
            slug: 'rules',
            translations: [
                { language: 'ru', title: 'Правила Balloo', content: '# Правила Balloo\n\n1. Уважайте других пользователей.\n2. Запрещён спам и массовые рассылки.\n3. Запрещён контент, нарушающий законодательство РФ.\n4. Не используйте боты для накруток.\n5. Соблюдайте приватность третьих лиц.' },
                { language: 'en', title: 'Balloo Rules', content: '# Balloo Rules\n\n1. Respect other users.\n2. Spam and mass mailings are prohibited.\n3. Content violating Russian law is prohibited.\n4. Do not use bots for fraud.\n5. Respect the privacy of third parties.' },
                { language: 'zh', title: 'Balloo 规则', content: '# Balloo 规则\n\n1. 尊重其他用户。\n2. 禁止垃圾信息和群发。\n3. 禁止违反俄罗斯法律的内容。\n4. 不得使用机器人作弊。\n5. 尊重第三方隐私。' },
                { language: 'fr', title: 'Règles de Balloo', content: '# Règles de Balloo\n\n1. Respectez les autres utilisateurs.\n2. Le spam et les envois massifs sont interdits.\n3. Le contenu contraire à la loi russe est interdit.\n4. N\'utilisez pas de bots pour fraude.\n5. Respectez la vie privée des tiers.' },
                { language: 'be', title: 'Правілы Balloo', content: '# Правілы Balloo\n\n1. Паважайце іншых карыстальнікаў.\n2. Забаронены спам і масавыя рассылкі.\n3. Забаронены кантэнт, што парушае заканадаўства РФ.\n4. Не выкарыстоўвайце боты для накрутак.\n5. Захоўвайце прыватнасць трэціх асоб.' },
                { language: 'hi', title: 'Balloo नियम', content: '# Balloo नियम\n\n1. अन्य उपयोगकर्ताओं का सम्मान करें।\n2. स्पैम और बल्क मेलिंग प्रतिबंधित है।\n3. रूसी कानून का उल्लंघन करने वाली सामग्री प्रतिबंधित है।\n4. धोखाधड़ी के लिए बॉट का उपयोग न करें।\n5. तीसरे पक्ष की गोपनीयता का सम्मान करें।' },
            ],
        },
        {
            slug: 'about-company',
            translations: [
                { language: 'ru', title: 'О компании', content: '# О компании\n\nРазработчик мессенджера Balloo. Российская технологическая команда.' },
                { language: 'en', title: 'About the Company', content: '# About the Company\n\nDeveloper of the Balloo messenger. A Russian tech team.' },
                { language: 'zh', title: '关于公司', content: '# 关于公司\n\nBalloo 即时通讯的开发者。一支俄罗斯技术团队。' },
                { language: 'fr', title: "À propos de l'entreprise", content: "# À propos de l'entreprise\n\nDéveloppeur de la messagerie Balloo. Une équipe technologique russe." },
                { language: 'be', title: 'Аб кампаніі', content: '# Аб кампаніі\n\nРаспрацоўшчык месенджара Balloo. Расійская тэхналагічная каманда.' },
                { language: 'hi', title: 'कंपनी के बारे में', content: '# कंपनी के बारे में\n\nBalloo मैसेंजर का डेवलपर। एक रूसी तकनीकी टीम।' },
            ],
        },
        {
            slug: 'about-balloo',
            translations: [
                { language: 'ru', title: 'О Balloo', content: '# О Balloo\n\nВерсия приложения, лицензии сторонних компонентов, ссылки и история изменений.' },
                { language: 'en', title: 'About Balloo', content: '# About Balloo\n\nApplication version, third-party licenses, links and changelog.' },
                { language: 'zh', title: '关于 Balloo', content: '# 关于 Balloo\n\n应用版本、第三方许可证、链接和更新日志。' },
                { language: 'fr', title: 'À propos de Balloo', content: "# À propos de Balloo\n\nVersion de l'application, licences tierces, liens et journal des modifications." },
                { language: 'be', title: 'Аб Balloo', content: '# Аб Balloo\n\nВерсія прыкладання, ліцэнзіі старонніх кампанентаў, спасылкі і гісторыя змен.' },
                { language: 'hi', title: 'Balloo के बारे में', content: '# Balloo के बारे में\n\nऐप संस्करण, तीसरे पक्ष के लाइसेंस, लिंक और बदलाव का लॉग।' },
            ],
        },
    ];
    const now = Math.floor(Date.now() / 1000);
    let translationsCount = 0;
    for (const page of pages) {
        const tp = await prisma.textPage.upsert({
            where: { slug: page.slug },
            update: { isPublished: true, updatedAt: now },
            create: {
                id: `tp-${page.slug}`.slice(0, 25),
                slug: page.slug,
                isPublished: true,
                createdAt: now,
                updatedAt: now,
            },
        });
        for (const tr of page.translations) {
            await prisma.textPageTranslation.upsert({
                where: {
                    textPageId_language: { textPageId: tp.id, language: tr.language },
                },
                update: { title: tr.title, content: tr.content },
                create: {
                    id: `tpt-${page.slug}-${tr.language}`.slice(0, 25),
                    textPageId: tp.id,
                    language: tr.language,
                    title: tr.title,
                    content: tr.content,
                },
            });
            translationsCount++;
        }
    }
    console.log(`✅ TextPage: ${pages.length} страницы + ${translationsCount} переводов`);
}
// ============================================
// 7. KnowledgeCategory
// Источник: mockups/pre_filled_data.json → knowledge_categories
// ============================================
async function seedKnowledgeCategories() {
    const categories = [
        { slug: 'getting-started', name: 'Начало работы', order: 1 },
        { slug: 'messaging', name: 'Сообщения', order: 2 },
        { slug: 'groups', name: 'Группы', order: 3 },
        { slug: 'security', name: 'Безопасность', order: 4 },
        { slug: 'bots-api', name: 'Боты и API', order: 5 },
        { slug: 'admin', name: 'Администрирование', order: 6 },
    ];
    for (const cat of categories) {
        await prisma.knowledgeCategory.upsert({
            where: { slug: cat.slug },
            update: { name: cat.name, order: cat.order },
            create: {
                id: `kc-${cat.slug}`.slice(0, 25),
                slug: cat.slug,
                name: cat.name,
                order: cat.order,
            },
        });
    }
    console.log(`✅ KnowledgeCategory: ${categories.length} категорий`);
}
// ============================================
// 8. ApplicationStage
// Источник: mockups/pre_filled_data.json → application_stages
// ============================================
async function seedApplicationStages() {
    const stages = [
        { slug: 'screening', name: 'Скрининг', order: 1, isTerminal: false },
        { slug: 'interview', name: 'Интервью', order: 2, isTerminal: false },
        { slug: 'offer', name: 'Оффер', order: 3, isTerminal: false },
        { slug: 'hired', name: 'Нанят', order: 4, isTerminal: true },
        { slug: 'rejected', name: 'Отклонён', order: 5, isTerminal: true },
    ];
    for (const stage of stages) {
        await prisma.applicationStage.upsert({
            where: { slug: stage.slug },
            update: { name: stage.name, order: stage.order, isTerminal: stage.isTerminal },
            create: {
                id: `as-${stage.slug}`.slice(0, 25),
                slug: stage.slug,
                name: stage.name,
                order: stage.order,
                isTerminal: stage.isTerminal,
            },
        });
    }
    console.log(`✅ ApplicationStage: ${stages.length} этапов`);
}
// ============================================
// 9. InterviewCriterion
// Источник: mockups/pre_filled_data.json → interview_criteria
// Идемпотентность по name (у модели нет уникального slug)
// ============================================
async function seedInterviewCriteria() {
    const criteria = [
        { name: 'Технические навыки', description: 'Оценка профессиональных навыков: знание языков программирования, фреймворков, архитектурных паттернов', order: 1 },
        { name: 'Коммуникация', description: 'Способность ясно излагать мысли, слушать, задавать вопросы, работать в команде', order: 2 },
        { name: 'Решение задач', description: 'Анализ проблемы, генерация гипотез, структурированный подход к решению', order: 3 },
        { name: 'Командный дух', description: 'Готовность помогать коллегам, обмен знаниями, конструктивная обратная связь', order: 4 },
        { name: 'Опыт', description: 'Релевантный опыт работы, соответствие требованиям вакансии', order: 5 },
        { name: 'Качество кода', description: 'Читаемость, тестируемость, масштабируемость, соблюдение стандартов', order: 6 },
    ];
    for (const c of criteria) {
        const existing = await prisma.interviewCriterion.findFirst({ where: { name: c.name } });
        if (existing) {
            await prisma.interviewCriterion.update({
                where: { id: existing.id },
                data: { description: c.description, order: c.order, isActive: true },
            });
        }
        else {
            await prisma.interviewCriterion.create({
                data: {
                    id: `ic-${c.order}`.slice(0, 25),
                    name: c.name,
                    description: c.description,
                    order: c.order,
                    isActive: true,
                },
            });
        }
    }
    console.log(`✅ InterviewCriterion: ${criteria.length} критериев`);
}
// ============================================
// 10. FeatureCategory
// Источник: mockups/pre_filled_data.json → feature_categories
// ============================================
async function seedFeatureCategories() {
    // Словарь = API-справочник getCategories() (featureService.ts:289) и табы
    // features.balloo.su (FeaturesListScreen.tsx CATEGORY_TABS). Прежний набор
    // (messaging/ui) с ними не совпадал, поэтому фильтр по категории на узле
    // не находил ни одной фичи (тикет 1796688000).
    const categories = [
        { slug: 'messenger', name: 'Мессенджер', icon: 'chat', order: 1 },
        { slug: 'calls', name: 'Звонки', icon: 'phone', order: 2 },
        { slug: 'groups', name: 'Группы', icon: 'users', order: 3 },
        { slug: 'uiux', name: 'UI/UX', icon: 'layout', order: 4 },
        { slug: 'bots', name: 'Боты и API', icon: 'bot', order: 5 },
        { slug: 'files', name: 'Файлы и медиа', icon: 'paperclip', order: 6 },
        { slug: 'privacy', name: 'Приватность и безопасность', icon: 'shield', order: 7 },
        { slug: 'integrations', name: 'Интеграции', icon: 'plug', order: 8 },
        { slug: 'other', name: 'Другое', icon: 'more', order: 9 },
    ];
    for (const cat of categories) {
        await prisma.featureCategory.upsert({
            where: { slug: cat.slug },
            update: { name: cat.name, icon: cat.icon, order: cat.order },
            create: {
                id: `fc-${cat.slug}`.slice(0, 25),
                slug: cat.slug,
                name: cat.name,
                icon: cat.icon,
                order: cat.order,
            },
        });
    }
    // Замещение (тикет 1796688000 §0.5): удаляем устаревшие слагамы прежнего
    // словаря (fc-messaging, fc-ui). Трогаем только seed-owned id (`fc-`):
    // словарь создаётся этим seed, но условие — страховка на случай, если
    // категории начнёт создавать админка.
    const existingSlugs = categories.map((c) => c.slug);
    const legacy = await prisma.featureCategory.deleteMany({
        where: { id: { startsWith: 'fc-' }, slug: { notIn: existingSlugs } },
    });
    if (legacy.count > 0) {
        console.log(`🧹 FeatureCategory: удалено устаревших категорий: ${legacy.count}`);
    }
    console.log(`✅ FeatureCategory: ${categories.length} категорий`);
}
// ============================================
// 11. FeatureRequests — данные узла 💡Features (features.balloo.su)
//
// Правило U4 (AGENTS.md «Единые требования ко всем узлам»):
//   done        — реализовано И принято на проде (есть браузерная приёмка);
//   in_progress — реализовано, но приёмки на проде нет (деплой MVP0.5 отложен
//                 решением владельца, тик. 1796646000 §0 п.5);
//   planned     — запланировано, обязателен `wave`.
//
// `wave` = номер MVP из тикетов-решений владельца (1 → MVP1, 3 → MVP3, 4 → MVP4).
// Источник статусов: tickets/Done/2026-12-07/1796458062-mvp0.5-closeout.md,
// tickets/active/1796646000-mvp0.5-closeout-merged.md, tickets/deferred/.
//
// Пересборка 11.12.2026 (тик. 1796970515): узлы Features/History обнулены и
// заполнены строго по документации. Что исправлено относительно прошлого seed:
//   • «Тема „Русская"» → «Тема „Наша"» (в UI тема называется «Наша»), добавлена
//     четвёртая тема «Уральская» (тик. 1796742000);
//   • звонки (fr-sd-calls) — в составе MVP1 (решение §26 п.2);
//   • настройки групп расширены до максимально записанного объёма (решение §26 п.3);
//   • i18n переведён из in_progress в planned волны 1 — работа не начиналась
//     (deferred/1795679146, триггер «начало работы над MVP1»);
//   • desktop и mobile — волна 1: их сборки публикуются в MVP1
//     (владельцу.md раздел D, deferred/README.md у_08).
// ============================================
async function seedFeatureRequests() {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const features = [
        // --- done (реализовано и принято на проде) ---
        {
            id: 'fr-sd-online',
            title: 'Показывать онлайн-статус участников',
            description: 'Зелёная точка рядом с именем пользователя, когда он активен.',
            category: 'uiux',
            priority: 'high',
            motivation: 'Понимать, с кем можно поговорить сейчас.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-calls',
            title: 'Входящие вызовы и история звонков',
            description: 'История всех звонков с длительностью, датой и статусом (принят/отклонён/пропущен). ' +
                'Кнопка «Позвонить», экран «Проверить оборудование» и выбор чата уже есть. ' +
                'Включено в MVP1 решением владельца 11.12.2026 (§26 п.2): медиаслой WebRTC — в рамках MVP1 (старт 12.12.2026).',
            category: 'calls',
            priority: 'high',
            motivation: 'Важно отслеживать звонки — кто, когда и сколько.',
            // Звонки в составе MVP1 (решение §26 п.2), реализация — волна 1.
            status: 'planned',
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-unread',
            title: 'Счётчики непрочитанных сообщений',
            description: 'Красный бейдж с числом непрочитанных в списке чатов и каналов.',
            category: 'messenger',
            priority: 'high',
            motivation: 'Не пропустить важные сообщения.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-attach',
            title: 'Множественные вложения в сообщении',
            description: 'Возможность прикрепить сразу несколько фото, видео, документов в одном сообщении.',
            category: 'files',
            priority: 'medium',
            motivation: 'Часто нужно отправить несколько фото за раз.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-polls',
            title: 'Опросы и квизы',
            description: 'Создание опросов с одним или несколькими вариантами ответа, квизов с правильным ответом.',
            category: 'messenger',
            priority: 'medium',
            motivation: 'Удобнее опросов — через отдельную команду или форму.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-voice',
            title: 'Голосовые сообщения',
            description: 'Запись и отправка голосовых сообщений прямо в чате.',
            category: 'messenger',
            priority: 'medium',
            motivation: 'Иногда удобнее продиктовать, чем печатать.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-theme',
            title: 'Тема «Наша»',
            description: 'Фирменная тема Balloo: флаг РФ + драгметаллы. Название темы в интерфейсе — «Наша» (ключ menu.themeRussian), всего тем четыре: Светлая, Тёмная, Наша, Уральская.',
            category: 'uiux',
            priority: 'low',
            motivation: 'Хочется уникального, не как у других.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            // 4-я бесплатная тема (тик. 1796742000), принята в батче 405fc3e.
            id: 'fr-sd-ural',
            title: 'Тема «Уральская»',
            description: 'Четвёртая бесплатная тема: малахит, медь и белый мрамор. Доступна в сетке выбора темы рядом со «Светлой», «Тёмной» и «Нашей».',
            category: 'uiux',
            priority: 'low',
            motivation: 'Хочется темы про родной край, а не только общие.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-chrome',
            title: 'Единые шапка и подвал на всех узлах',
            description: 'Меню, подвал, морзе-тикер — из @balloo/ui, не рисовать отдельно на каждом сайте.',
            category: 'uiux',
            priority: 'medium',
            motivation: 'Чтобы не искать меню на каждом сайте по-разному.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-balance',
            title: 'Баллы и баланс пользователя',
            description: 'Система баллов, начисление 555 при регистрации, экран баланса, пункт в меню.',
            category: 'uiux',
            priority: 'low',
            motivation: 'Поддержать проект баллами — интересно.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-settings',
            title: 'Настройки без дублирования навигации',
            description: 'Убрать верхнюю панель вкладок настроек, оставить боковое меню, на мобильном — <select>.',
            category: 'uiux',
            priority: 'medium',
            motivation: 'Две одинаковые навигации — это путает.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-qr',
            title: 'QR-код для загрузки приложения',
            description: 'Настоящий QR-код на странице загрузок, а не декоративный.',
            category: 'uiux',
            priority: 'low',
            motivation: 'Быстро делиться ссылкой с телефона.',
            status: 'done',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        // --- in_progress (реализовано, браузерной приёмки на проде нет) ---
        // Деплой MVP0.5 отложен решением владельца (тикет 1796646000 §0 п.5),
        // поэтому весь блок MVP0.5 по правилу U4 = «в процессе», хотя код в HEAD.
        {
            id: 'fr-sd-notify',
            title: 'Система уведомлений',
            description: 'Колокольчик, WS-события, бейджи, browser push (в т.ч. в фоне), экран настроек: звук, вибрация, превью, mute-список чатов. Настройки сохраняются в NotificationPrefs.',
            category: 'uiux',
            priority: 'high',
            motivation: 'Важно знать о новых сообщениях и событиях.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-stories',
            title: 'Истории с предзаписанными демо-видео',
            description: 'Пустое состояние с объяснением + 3 демо-видео (природа России, Урал, города) + кнопка «Что это?» + бейдж новых историй.',
            category: 'messenger',
            priority: 'medium',
            motivation: 'Хотелось бы истории как в других мессенджерах.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-multiattach',
            title: 'Многотипные вложения в одном сообщении',
            description: 'Один массив вложений: фото, видео, файлы, голосовые, опросы, квизы, списки, персонали, карточка контакта. Slash-команды /poll_ /quiz_ открывают форму, не отправляют текст. Геолокация — «скоро».',
            category: 'messenger',
            priority: 'high',
            motivation: 'Хочу отправить фото + опрос в одном сообщении.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-i18n',
            title: 'Полный перевод на 20 языков',
            description: 'Убрать весь русский хардкод из UI, перевести все ключи на 20 языков, добавить защиту от регресса (тикет 1795679146). ' +
                'Работа не начата: задача ждёт триггера «начало работы над MVP1» (tickets/deferred/README.md).',
            category: 'uiux',
            priority: 'high',
            motivation: 'Приложение должно быть на всех языках, которые заявлены.',
            // Статус исправлен 11.12.2026: работа не начиналась (deferred-триггер),
            // поэтому planned волны 1, а не in_progress.
            status: 'planned',
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-forward',
            title: 'Пересылка сообщений',
            description: 'Пересылка 1..N сообщений в 1..N чатов, метка «Переслано от …» с подробностями, запрет пересылки в каналах с allowForward=false.',
            category: 'messenger',
            priority: 'high',
            motivation: 'Переслать новость или скриншот коллегам, не перепечатывая.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-search',
            title: 'Глобальный поиск',
            description: 'Один поиск по чатам, людям (в т.ч. по @нику), публичным каналам, файлам, медиа и ссылкам; переход по результату, «Открыть профиль» для человека.',
            category: 'messenger',
            priority: 'high',
            motivation: 'Находить нужное в одном месте, а не в пяти разных полях.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-contact-card',
            title: 'Карточка контакта во вложении',
            description: 'Отправить контакт в чат одним сообщением: имя, @username, аватар и кнопка «Написать». Открытие профиля из сообщения.',
            category: 'messenger',
            priority: 'medium',
            motivation: 'Познакомить двух людей в чате без копирования никнеймов.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-contact-groups',
            title: 'Группы контактов',
            description: 'Вкладка «Группы» в контактах: свои списки людей, быстрый выбор при создании чата.',
            category: 'groups',
            priority: 'medium',
            motivation: 'Отдельные списки для работы, семьи и проектов.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-group-settings',
            title: 'Настройки группы и канала',
            description: 'Название, описание, аватар, тип, право писать и пересылать, лимит участников, ссылка-приглашение; подроль «писатель». ' +
                'Расширяется до максимально записанного объёма (решение владельца 11.12.2026, §26 п.3): 👑 добавить админа, ' +
                'роли-матрица по колонкам, документы СМИ (ст. 9 Закона РФ «О СМИ»). Сохраняются на сервере.',
            category: 'groups',
            priority: 'high',
            motivation: 'Управлять группой без администратора в чате.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-invites',
            title: 'Ссылки-приглашения и экран /join',
            description: 'Ссылка вида /join/:code с лимитом и сроком, экран входа в чат/группу по ссылке, приёмка приглашений, уведомление владельца группы.',
            category: 'groups',
            priority: 'high',
            motivation: 'Пригласить человека одной ссылкой.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-oauth',
            title: 'Вход через Яндекс, VK и Mail.ru',
            description: 'OAuth 2.0: Яндекс работает, Mail.ru — код готов, приёмка на проде не пройдена (тикет 1796646000 A7), VK отключена в сетке входа (тикет 1796286638).',
            category: 'integrations',
            priority: 'high',
            motivation: 'Входить по уже существующему российскому аккаунту.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-profile-fields',
            title: 'Ник, статус и дата рождения в профиле',
            description: 'Редактируемый @username, текст статуса (70 символов), дата рождения, настоящая дата регистрации в профиле.',
            category: 'uiux',
            priority: 'medium',
            motivation: 'Показать себя, а не пустой аккаунт.',
            status: 'in_progress',
            wave: null,
            createdAt: now,
            updatedAt: now,
        },
        // --- planned (в плане) ---
        {
            id: 'fr-sd-payment',
            title: 'Платные сообщения',
            description: 'Сообщение с 16+ вложений стоит n+5 баллов. Предупреждение перед отправкой.',
            category: 'messenger',
            priority: 'low',
            motivation: 'Защита от спама и монетизация.',
            status: 'planned',
            wave: 2,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-csalerts',
            title: 'Экстренные оповещения о ЧС',
            description: 'Красный морзе-тикер при ЧС в районе. Вычисление реального местоположения — волна 4 (MVP4).',
            category: 'uiux',
            priority: 'high',
            motivation: 'Безопасность — приоритет.',
            status: 'planned',
            wave: 2,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-dnd',
            title: 'Тихие часы и настройки звонков в уведомлениях',
            description: 'DND/quiet-режим, рабочие часы, вкладки «Звонки» и «Отложенные» в экране уведомлений. Скрыты в интерфейсе до MVP1 (решение Q7, тикет 1796458062).',
            category: 'uiux',
            priority: 'medium',
            motivation: 'Не получать уведомления ночью и настраивать звонки.',
            status: 'planned',
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-geolocation',
            title: 'Геолокация в сообщении',
            description: 'Отправить точку на карте в чат. Сейчас в меню вложений показывается как «скоро» (решение Q11, тикет 1796458062).',
            category: 'messenger',
            priority: 'medium',
            motivation: 'Показать место встречи вместо адреса текстом.',
            status: 'planned',
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-bots',
            title: 'Боты в чате',
            description: 'Добавление ботов в чат, команды бота, маркетплейс ботов. Сущности бота в чате пока нет (тикет 1796458062 §5) → MVP3.',
            category: 'bots',
            priority: 'medium',
            motivation: 'Автоматизировать рутину прямо в переписке.',
            status: 'planned',
            wave: 3,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-search-privacy',
            title: 'Флаг «не показывать меня в поиске»',
            description: 'Платная настройка приватности: скрыть аккаунт из глобального поиска. Отложено в MVP3 (tickets/deferred/1796458062-search-privacy-flag-paid.md).',
            category: 'privacy',
            priority: 'medium',
            motivation: 'Не хотеть, чтобы меня находили незнакомые люди.',
            status: 'planned',
            wave: 3,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-desktop',
            title: 'Нативный десктоп',
            description: 'Electron-приложение с frameless окном, tray, deep links, компактный режим. ' +
                'Публикация сборок (deb/AppImage) входит в MVP1 (корневой владельцу.md, раздел D); сейчас установка доступна как PWA.',
            category: 'uiux',
            priority: 'medium',
            motivation: 'Хочу работать с Balloo на компьютере как с нативным приложением.',
            status: 'planned',
            // Волна 1: публикация desktop-сборок — раздел D «Публикация MVP1».
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-mobile',
            title: 'Полный мобильный клиент',
            description: 'Все 5 вкладок (Чаты/Контакты/Сторис/Звонки/Настройки), все экраны по макетам. ' +
                'Android — в составе MVP1 (решение владельца 22.11.2026 п.12: android → MVP1), публикация APK — раздел D владельцу.md.',
            category: 'messenger',
            priority: 'high',
            motivation: 'Хочу полный мессенджер на телефоне, а не заглушки.',
            status: 'planned',
            // Волна 1: у_08 (mobile) в составе MVP1 (tickets/deferred/README.md).
            wave: 1,
            createdAt: now,
            updatedAt: now,
        },
        {
            id: 'fr-sd-photoalbum',
            title: 'Фотоальбом чата',
            description: 'Общая галерея фотографий чата/канала. Отложено в MVP4 (тикет 1796458062 §13).',
            category: 'files',
            priority: 'medium',
            motivation: 'Смотреть все фото переписки, а не листать сообщения.',
            status: 'planned',
            wave: 4,
            createdAt: now,
            updatedAt: now,
        },
    ];
    // CategoryId — ссылка на словарь FeatureCategory (seed выше). Строка `category`
    // остаётся как есть: по ней фильтруют табы узла и API getCategories().
    const categories = await prisma.featureCategory.findMany({
        select: { id: true, slug: true },
    });
    const categoryIdBySlug = new Map(categories.map((c) => [c.slug, c.id]));
    // id всех записей в новом списке — для удаления устаревших (замещение, а не
    // накопление, тикет 1796688000 §0.5). Удаляем ТОЛЬКО seed-owned `fr-sd-*`,
    // cuid-записи пользователей остаются.
    const keepIds = features.map((f) => f.id);
    let linked = 0;
    for (const f of features) {
        const categoryId = categoryIdBySlug.get(f.category) ?? null;
        if (categoryId)
            linked++;
        await prisma.featureRequest.upsert({
            where: { id: f.id },
            update: {
                title: f.title,
                description: f.description,
                category: f.category,
                categoryId,
                priority: f.priority,
                motivation: f.motivation,
                status: f.status,
                wave: f.wave,
            },
            create: { ...f, categoryId },
        });
    }
    // Удаляем seed-записи, которых больше нет в актуальном списке.
    // cascade удалит связанные votes/comments (осознанно: голоса за несуществующую
    // фичу на витрине быть не должно).
    let removed = 0;
    if (keepIds.length > 0) {
        const stale = await prisma.featureRequest.deleteMany({
            where: { id: { startsWith: 'fr-sd-' }, NOT: { id: { in: keepIds } } },
        });
        removed = stale.count;
    }
    if (removed > 0) {
        console.log(`🧹 FeatureRequest: снято устаревших seed-записей: ${removed}`);
    }
    const byStatus = features.reduce((acc, f) => {
        acc[f.status] = (acc[f.status] || 0) + 1;
        return acc;
    }, {});
    console.log(`✅ FeatureRequest: ${features.length} фич ` +
        `(done=${byStatus.done || 0}, in_progress=${byStatus.in_progress || 0}, planned=${byStatus.planned || 0}), ` +
        `categoryId проставлен у ${linked}`);
}
// ============================================
// 12. DownloadFile — данные узла ⬇️Download (download.balloo.su)
//
// Никаких вымышленных ссылок: записи создаются ТОЛЬКО по реально существующим
// артефактам в каталоге раздач (DOWNLOADS_DIR, локально — packages/downloads).
// Пока артефактов нет, таблица остаётся пустой, а узел по правилу U7 показывает
// «приложение для этой платформы пока не собрано» вместо битой ссылки
// (web/src/screens/download/DownloadScreen.tsx, web-download/DownloadPage.tsx).
//
// Формат имени — канонический, как пишет POST /api/downloads/upload-mobile-file:
//   android/balloo-v<version>-<arch>.<apk|aab>
// SHA-256 и размер считаются по фактическому файлу.
// ============================================
// Каталог раздач: тот же дефолт, что у сервера (packages/server/src/config/paths.ts),
// либо DOWNLOADS_DIR из окружения (в контейнере — /app/downloads).
function downloadsRoot() {
    if (process.env.DOWNLOADS_DIR)
        return path_1.default.resolve(process.env.DOWNLOADS_DIR);
    // packages/shared/prisma -> packages/downloads
    return path_1.default.resolve(__dirname, '../../downloads');
}
// Каталог платформы → как назвать запись DownloadFile.platform.
// Совпадает с тем, что читает downloadController: `android-apk-<arch>`,
// `win-exe`, `linux-appimage`, `mac-dmg` (GET /api/downloads группирует по
// первому сегменту до дефиса).
const DOWNLOAD_PLATFORMS = [
    { dir: 'android', formats: ['apk', 'aab'] },
    { dir: 'win', formats: ['exe', 'msi', 'zip'] },
    { dir: 'linux', formats: ['appimage', 'deb', 'rpm', 'tar.gz'] },
    { dir: 'mac', formats: ['dmg', 'zip'] },
];
const ANDROID_ARCH_RE = /(universal|arm64-v8a|armeabi-v7a|x86_64)$/;
async function seedDownloadFiles() {
    const root = downloadsRoot();
    const baseUrl = (process.env.DOWNLOAD_BASE_URL || 'https://download.balloo.su').replace(/\/+$/, '');
    // Детерминированный id: df- + sha1(platform|version|file) — идемпотентный
    // upsert без зависимости от Date.now() (как в seedDonateTiers).
    const fileId = (platform, version, fileName) => `df-${crypto_1.default.createHash('sha1').update(`${platform}|${version}|${fileName}`).digest('hex').slice(0, 20)}`;
    const sha256 = (file) => new Promise((resolve, reject) => {
        const hash = crypto_1.default.createHash('sha256');
        fs_1.default.createReadStream(file)
            .on('error', reject)
            .on('data', (chunk) => hash.update(chunk))
            .on('end', () => resolve(hash.digest('hex')));
    });
    const keepIds = [];
    let published = 0;
    for (const { dir, formats } of DOWNLOAD_PLATFORMS) {
        const platformDir = path_1.default.join(root, dir);
        if (!fs_1.default.existsSync(platformDir))
            continue;
        for (const entry of fs_1.default.readdirSync(platformDir)) {
            const format = formats.find((f) => entry.toLowerCase().endsWith(`.${f}`));
            if (!format)
                continue;
            const filePath = path_1.default.join(platformDir, entry);
            const stat = fs_1.default.statSync(filePath);
            if (!stat.isFile())
                continue;
            // Каноническое имя: android/balloo-v1.2.3-arm64-v8a.apk
            // strip extension, strip arch suffix, extract semver.
            const base = entry.slice(0, -(format.length + 1)); // "balloo-v1.2.3-arm64-v8a"
            let arch = null;
            let rest = base;
            if (dir === 'android') {
                const am = base.match(ANDROID_ARCH_RE);
                if (am) {
                    arch = am[1];
                    rest = base.slice(0, base.length - am[1].length - 1);
                }
            }
            // "balloo-v1.2.3" → 1.2.3  или fallback: первое semver в строке
            const vm = rest.match(/v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)/);
            const version = vm ? vm[1] : '0.0.0';
            const platform = arch ? `${dir}-${format}-${arch}` : `${dir}-${format}`;
            const id = fileId(platform, version, entry);
            keepIds.push(id);
            published++;
            await prisma.downloadFile.upsert({
                where: { id },
                update: {
                    platform,
                    version,
                    url: `${baseUrl}/downloads/${dir}/${encodeURIComponent(entry)}`,
                    size: BigInt(stat.size),
                    checksum: await sha256(filePath),
                    createdAt: BigInt(Math.floor(stat.mtimeMs / 1000)),
                },
                create: {
                    id,
                    platform,
                    version,
                    url: `${baseUrl}/downloads/${dir}/${encodeURIComponent(entry)}`,
                    size: BigInt(stat.size),
                    checksum: await sha256(filePath),
                    createdAt: BigInt(Math.floor(stat.mtimeMs / 1000)),
                },
            });
        }
    }
    // Записи, которые публикация больше не находит (файл удалён из каталога) —
    // снимаются, чтобы узел не отдавал битую ссылку. Удаляются только seed-записи
    // (`df-`): загруженные админом через /api/downloads/upload-* не трогаются.
    let removed = 0;
    if (keepIds.length > 0) {
        const stale = await prisma.downloadFile.deleteMany({
            where: { id: { startsWith: 'df-' }, NOT: { id: { in: keepIds } } },
        });
        removed = stale.count;
    }
    else if (fs_1.default.existsSync(root)) {
        const stale = await prisma.downloadFile.deleteMany({ where: { id: { startsWith: 'df-' } } });
        removed = stale.count;
    }
    if (removed > 0) {
        console.log(`🧹 DownloadFile: снято опубликованных записей без файла: ${removed}`);
    }
    if (published === 0) {
        console.log(`✅ DownloadFile: артефактов в ${root} нет — узел ⬇️Download показывает ` +
            `состояние «пока не собрано» (PWA-установка доступна)`);
    }
    else {
        console.log(`✅ DownloadFile: опубликовано сборок: ${published} (каталог ${root})`);
    }
}
// ============================================
// N. AdminPermissionModule — каталог модулей прав узла «Админ»
// Тик. 1797603512 (решение владельца 16.12.2026, ответ 22 «а»): 7 новых
// модулей разделов админки. Подписи совпадают с ADMIN_MODULE_LABELS
// (packages/shared/src/constants/permissions.ts). Идемпотентно по code.
// ============================================
async function seedAdminPermissionModules() {
    const modules = [
        { code: 'reactions.manage', label: 'Реакции (набор и статистика)' },
        { code: 'users.manage', label: 'Пользователи' },
        { code: 'chats.manage', label: 'Чаты' },
        { code: 'content.manage', label: 'Контент (блог, фичи, объявления)' },
        { code: 'support.manage', label: 'Поддержка' },
        { code: 'reports.manage', label: 'Жалобы' },
        { code: 'audit.view', label: 'Просмотр журнала действий' },
        { code: 'settings.manage', label: 'Настройки системы' },
        // Новые модули (тик. 1797603512):
        { code: 'chats.read', label: 'Чаты и сообщения (просмотр)' },
        { code: 'chats.moderate', label: 'Модерация чатов' },
        { code: 'stories.moderate', label: 'Модерация историй' },
        { code: 'calls.read', label: 'Звонки (просмотр)' },
        { code: 'payments.read', label: 'Платежи и баллы (просмотр)' },
        { code: 'invites.read', label: 'Приглашения (просмотр)' },
        { code: 'devices.read', label: 'Устройства (просмотр)' },
    ];
    const now = Math.floor(Date.now() / 1000);
    for (let i = 0; i < modules.length; i++) {
        const m = modules[i];
        await prisma.adminPermissionModule.upsert({
            where: { code: m.code },
            update: { label: m.label, position: i },
            create: { code: m.code, label: m.label, position: i, createdAt: now },
        });
    }
    console.log(`✅ AdminPermissionModule: ${modules.length} модулей (8 прежних + 7 новых, тик. 1797603512)`);
}
// ============================================
// Main seed function
// ============================================
async function main() {
    console.log('🌱 Balloo Messenger — Starting seed...');
    console.log('   Базовые языки: ru, en, zh, fr, be, hi');
    console.log();
    await seedDonateTiers();
    await seedBlogCategories();
    await seedKnowledgePages();
    await seedServiceVersions();
    await seedOnboardingSteps();
    await seedTextPages();
    await seedKnowledgeCategories();
    await seedApplicationStages();
    await seedInterviewCriteria();
    await seedFeatureCategories();
    await seedFeatureRequests();
    await seedDownloadFiles();
    await seedAdminPermissionModules();
    console.log();
    console.log('🎉 Seed completed successfully!');
}
main()
    .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
