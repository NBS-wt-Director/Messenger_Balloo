// A3 (тик. 1796458062): аватар провайдера подтягивается при каждом OAuth-входе,
// но НЕ перетирает аватар, загруженный пользователем.
// Признак «загружен пользователем» — URL на нашем CDN (CDN_BASE_URL).
import { syncOAuthAvatar } from '../services/authService';
import { registerTestUser } from './helpers';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const cdnBase = process.env.CDN_BASE_URL || 'http://localhost:9000/balloo-media';
const providerAvatar = 'https://avatars.yandex.net/get-yapic/abc/islands-200';
const manualAvatar = `${cdnBase}/avatars/user123/avatar.jpg`;

describe('A3: syncOAuthAvatar — аватар при каждом OAuth-входе', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('user без аватара → провайдерский аватар подтягивается в User и PublicProfile', async () => {
    const user = await registerTestUser();
    await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: null } });
    await prisma.publicProfile.update({ where: { userId: user.id }, data: { avatarUrl: null } });

    await syncOAuthAvatar(user.id, providerAvatar);

    const u = await prisma.user.findUnique({ where: { id: user.id } });
    expect(u!.avatarUrl).toBe(providerAvatar);
    const pp = await prisma.publicProfile.findUnique({ where: { userId: user.id } });
    expect(pp!.avatarUrl).toBe(providerAvatar);
  });

  it('user с CDN-аватаром (загружен вручную) → провайдерский НЕ перетирает', async () => {
    const user = await registerTestUser();
    await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: manualAvatar } });
    await prisma.publicProfile.update({ where: { userId: user.id }, data: { avatarUrl: manualAvatar } });

    await syncOAuthAvatar(user.id, providerAvatar);

    const u = await prisma.user.findUnique({ where: { id: user.id } });
    expect(u!.avatarUrl).toBe(manualAvatar);
    const pp = await prisma.publicProfile.findUnique({ where: { userId: user.id } });
    expect(pp!.avatarUrl).toBe(manualAvatar);
  });

  it('user с провайдерским аватаром → новый провайдерский обновляет', async () => {
    const user = await registerTestUser();
    await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: providerAvatar } });
    await prisma.publicProfile.update({ where: { userId: user.id }, data: { avatarUrl: providerAvatar } });

    const newProviderAvatar = 'https://avatars.yandex.net/get-yapic/new/islands-200';
    await syncOAuthAvatar(user.id, newProviderAvatar);

    const u = await prisma.user.findUnique({ where: { id: user.id } });
    expect(u!.avatarUrl).toBe(newProviderAvatar);
  });

  it('пустой avatarUrl от провайдера → ничего не меняется', async () => {
    const user = await registerTestUser();
    const original = await prisma.user.findUnique({ where: { id: user.id }, select: { avatarUrl: true } });

    await syncOAuthAvatar(user.id, undefined);

    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { avatarUrl: true } });
    expect(u!.avatarUrl).toBe(original!.avatarUrl);
  });

  it('нет публичного профиля → не падает (upsert в register, но на всякий случай)', async () => {
    const user = await registerTestUser();
    // Убираем публичный профиль — syncOAuthAvatar должен быть resilient
    await prisma.publicProfile.delete({ where: { userId: user.id } });

    await syncOAuthAvatar(user.id, providerAvatar);

    // Пользователь обновлён, публичный профиль не создан (ожидаемо — нет where)
    const u = await prisma.user.findUnique({ where: { id: user.id } });
    expect(u!.avatarUrl).toBe(providerAvatar);
  });
});
