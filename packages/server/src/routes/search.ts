import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authRequired } from '../middleware/auth';

const prisma = new PrismaClient();
const router = Router() as import('express').Router;

// ============================================================
// GET /api/search?q=&limit=&offset= — глобальный поиск
// Обновлён (тик. 1796458062 H2):
//  • чаты → + публичные каналы (группа "channel")
//  • вложения → files/media из моих чатов (группы "file"/"media")
//  • ссылки → content c http из моих чатов (группа "link")
//  • контакты → помечены isContact
// ============================================================

router.get('/', authRequired, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const q = (req.query.q as string || '').trim();
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = parseInt(req.query.offset as string) || 0;

    if (q.length < 2) {
      return res.status(400).json({ error: 'query_too_short', message: 'q must be at least 2 characters' });
    }

    const queryLower = q.toLowerCase();

    // --- 1. Пользователи (все активные) ---
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { username: { contains: q, mode: 'insensitive' } },
          { displayName: { contains: q, mode: 'insensitive' } },
        ],
        status: 'active',
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
      },
      take: limit + offset,
    });

    // Помечаю контакты
    const contactUserIds = new Set(
      (await prisma.contact.findMany({
        where: { userId },
        select: { contactId: true },
      })).map((c) => c.contactId)
    );

    const people = users.map((u) => ({
      type: 'person' as const,
      ...u,
      isContact: contactUserIds.has(u.id),
    }));

    // --- 2. Чаты: мои + публичные каналы ---
    const userChats = await prisma.userChat.findMany({
      where: { userId },
      select: { chatId: true },
    });
    const chatIds = userChats.map((uc) => uc.chatId);

    const myChats = chatIds.length > 0
      ? await prisma.chat.findMany({
          where: {
            id: { in: chatIds },
            name: { contains: q, mode: 'insensitive' },
          },
          select: { id: true, name: true, avatarUrl: true, type: true },
          take: limit + offset,
        })
      : [];

    const publicChannels = await prisma.chat.findMany({
      where: {
        name: { contains: q, mode: 'insensitive' },
        OR: [
          { groupType: 'public' },
          { type: 'channel' },
        ],
      },
      select: { id: true, name: true, avatarUrl: true, type: true },
      take: limit + offset,
    });

    // --- 3. Вложения: файлы/медиа из моих чатов ---
    let files: any[] = [];
    let media: any[] = [];
    if (chatIds.length > 0) {
      const messages = await prisma.message.findMany({
        where: {
          chatId: { in: chatIds },
          deleted: false,
        },
        select: { id: true },
      });
      const messageIds = messages.map((m) => m.id);

      if (messageIds.length > 0) {
        const atts = await prisma.messageAttachment.findMany({
          where: {
            messageId: { in: messageIds },
          },
          select: {
            id: true,
            messageId: true,
            type: true,
            name: true,
            size: true,
            url: true,
            thumbnail: true,
          },
          take: limit + offset,
        });

        for (const a of atts) {
          if (a.type === 'file') {
            files.push({
              type: 'file' as const,
              id: a.id,
              title: a.name || 'Файл',
              subtitle: 'Вложение',
              typeLabel: 'file',
              sourceMessageId: a.messageId,
              url: a.url,
            });
          } else if (['image', 'video', 'voice'].includes(a.type)) {
            media.push({
              type: 'media' as const,
              id: a.id,
              title: a.name || 'Медиа',
              subtitle: 'Вложение',
              typeLabel: a.type,
              sourceMessageId: a.messageId,
              url: a.url,
            });
          }
        }
      }
    }

    // --- 4. Ссылки: content c http из моих чатов ---
    let links: any[] = [];
    if (chatIds.length > 0) {
      const msgs = await prisma.message.findMany({
        where: {
          chatId: { in: chatIds },
          content: { contains: 'http', mode: 'insensitive' },
          deleted: false,
        },
        select: {
          id: true,
          chatId: true,
          content: true,
          createdAt: true,
          sender: { select: { displayName: true } },
        },
        take: limit + offset,
      });

      for (const m of msgs) {
        const text = m.content || '';
        const urlMatch = text.match(/https?:\/\/[^\s]+/);
        if (urlMatch) {
          links.push({
            type: 'link' as const,
            id: `link-${m.id}`,
            title: text.slice(0, 80),
            subtitle: `${m.sender?.displayName || '???'} · ${new Date(Number(m.createdAt) * 1000).toLocaleDateString('ru')}`,
            url: urlMatch[0],
          });
        }
      }
    }

    // --- 5. Сортировка: точное совпадение начала строки выше ---
    const results: any[] = [
      ...people.map((u) => ({
        ...u,
        sortName: (u.username || u.displayName || '').toLowerCase(),
      })),
      ...myChats.map((c) => ({
        ...c,
        type: 'chat' as const,
        sortName: (c.name || '').toLowerCase(),
      })),
      ...publicChannels.map((c) => ({
        ...c,
        type: 'channel' as const,
        sortName: (c.name || '').toLowerCase(),
      })),
      ...files.map((f) => ({ ...f, sortName: (f.title || '').toLowerCase() })),
      ...media.map((m) => ({ ...m, sortName: (m.title || '').toLowerCase() })),
      ...links.map((l) => ({ ...l, sortName: (l.title || '').toLowerCase() })),
    ];

    results.sort((a, b) => {
      const aStarts = a.sortName.startsWith(queryLower) ? 0 : 1;
      const bStarts = b.sortName.startsWith(queryLower) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return a.sortName.localeCompare(b.sortName);
    });

    // --- 6. Единая пагинация ---
    const total = results.length;
    const paginated = results.slice(offset, offset + limit);

    return res.json({ results: paginated, total, limit, offset });
  } catch (err: any) {
    console.error('[search] GET /api/search error:', err);
    return res.status(500).json({ error: 'internal_error' });
  }
});

export { router };
