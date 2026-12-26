#!/usr/bin/env node
// assign-group-owners.cjs — назначение владельца (owner) всем существующим группам
// (тикет 1798197418).
//
// Что делает:
//   1) Находит пользователя по username (по умолчанию o8eryuhtin).
//   2) Для каждой группы (type='group') делает его участником с ролью 'owner';
//      если он уже участник — меняет роль на 'owner'.
//   3) Прежних owner'ов группы НЕ трогает (создатель остаётся owner до тех пор,
//      пока сам не передаст владение). С флагом --demote-others — понижает
//      прежних owner'ов до 'admin' (owner в группе один).
//   4) Печатает отчёт: группа, было → стало. Ничего не меняет при --dry-run.
//
// Безопасность: идемпотентен (повторный запуск не меняет ничего).
// Запуск на сервере (из /data/balloo/repo):
//   node scripts/assign-group-owners.cjs --dry-run   # посмотреть, что изменится
//   node scripts/assign-group-owners.cjs             # применить
// Параметры:
//   --user=<username>   владелец (по умолчанию o8eryuhtin / env GROUP_OWNER_USERNAME)
//   --channels          также обработать каналы (type='channel')
//   --demote-others     понижать прежних owner'ов до admin (по умолчанию нет)
//   --dry-run           только показать, без записи в БД
// Требуется DATABASE_URL в env (как у prisma).

const path = require('path');
// Корень репозитория: ищем вверх от __dirname (локальный запуск из scripts/),
// а если не нашли (файл примонтирован в /app внутри docker-контейнера) —
// используем process.cwd() (он равен /app в контейнере).
function findRepoRoot() {
  let dir = __dirname;
  for (let i = 0; i < 6; i += 1) {
    if (require('fs').existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}
const repoRoot = findRepoRoot();
process.chdir(repoRoot);

// Подтягиваем env из docker/prod/.env.production если есть (для локального запуска).
try {
  const dotenv = require('dotenv');
  const prodEnv = path.join(repoRoot, 'docker', 'prod', '.env.production');
  const devEnv = path.join(repoRoot, '.env');
  for (const f of [prodEnv, devEnv]) {
    try { dotenv.config({ path: f }); } catch {}
  }
} catch {}

// pnpm workspace: @prisma/client лежит в node_modules пакета-потребителя,
// а не в корне. Ищем по известным местам. База поиска — process.cwd() (а не
// __dirname): скрипт может лежать вне репозитория (docker cp / примонтирован
// в /app внутри контейнера), а работать должен от корня проекта.
function loadPrismaClient() {
  const bases = [process.cwd(), repoRoot];
  const candidates = [];
  for (const base of bases) {
    candidates.push(
      path.join(base, 'node_modules', '@prisma', 'client'),
      path.join(base, 'packages', 'shared', 'node_modules', '@prisma', 'client'),
      path.join(base, 'packages', 'server', 'node_modules', '@prisma', 'client'),
    );
  }
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      // пробуем следующий путь
    }
  }
  return require('@prisma/client');
}

const { PrismaClient } = loadPrismaClient();
const prisma = new PrismaClient();

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const withChannels = args.includes('--channels');
const demoteOthers = args.includes('--demote-others');
const userArg = args.find((a) => a.startsWith('--user='));
const username = (userArg ? userArg.slice('--user='.length) : process.env.GROUP_OWNER_USERNAME) || 'o8eryuhtin';

async function main() {
  const user = await prisma.user.findFirst({
    where: { username },
    select: { id: true, username: true, displayName: true, role: true },
  });
  if (!user) {
    console.error(`❌ Пользователь с username="${username}" не найден.`);
    process.exit(1);
  }
  console.log(`👤 Владелец групп: ${user.username} (${user.id}), роль в системе: ${user.role}`);

  const types = withChannels ? ['group', 'channel'] : ['group'];
  const chats = await prisma.chat.findMany({
    where: { type: { in: types } },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      name: true,
      type: true,
      members: { select: { userId: true, role: true, user: { select: { username: true } } } },
    },
  });

  if (chats.length === 0) {
    console.log('⚠️ Групп не найдено.');
    return;
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  let changed = 0;
  let unchanged = 0;

  for (const chat of chats) {
    const target = chat.members.find((m) => m.userId === user.id);
    const otherOwners = chat.members.filter(
      (m) => m.userId !== user.id && m.role === 'owner'
    );
    const needTargetOwner = !target || target.role !== 'owner';
    const needDemote = demoteOthers && otherOwners.length > 0;

    if (!needTargetOwner && !needDemote) {
      unchanged += 1;
      continue;
    }
    changed += 1;

    const before = [
      target ? `${user.username} (${target.role})` : `${user.username} (не участник)`,
      ...otherOwners.map((m) => `owner: ${m.user?.username ?? m.userId}`),
    ].join(', ');
    const after = [
      `owner: ${user.username}`,
      ...(demoteOthers && otherOwners.length
        ? otherOwners.map((m) => `admin: ${m.user?.username ?? m.userId}`)
        : otherOwners.map((m) => `owner: ${m.user?.username ?? m.userId} (сохранён)`)),
    ].join(', ');
    console.log(
      `${dryRun ? '• [dry-run]' : '•'} ${chat.type} "${chat.name || chat.id}" (${chat.id}): ${before} → ${after}`
    );

    if (dryRun) continue;

    if (target) {
      if (target.role !== 'owner') {
        await prisma.userChat.update({
          where: { userId_chatId: { userId: user.id, chatId: chat.id } },
          data: { role: 'owner' },
        });
      }
    } else {
      await prisma.userChat.create({
        data: {
          userId: user.id,
          chatId: chat.id,
          role: 'owner',
          joinedAt: now,
          lastRead: now,
          unread: 0,
          pinned: false,
          muted: false,
        },
      });
    }

    if (demoteOthers) {
      for (const o of otherOwners) {
        await prisma.userChat.update({
          where: { userId_chatId: { userId: o.userId, chatId: chat.id } },
          data: { role: 'admin' },
        });
      }
    }
  }

  console.log(
    `\n${dryRun ? '🧪 Dry-run' : '✅ Готово'}: групп ${chats.length}, ` +
      `изменено ${changed}, без изменений ${unchanged}.`
  );
  if (dryRun && changed > 0) {
    console.log('Повторите запуск без --dry-run, чтобы применить.');
  }
}

main()
  .catch((e) => {
    console.error('❌ Ошибка:', e?.message || e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
