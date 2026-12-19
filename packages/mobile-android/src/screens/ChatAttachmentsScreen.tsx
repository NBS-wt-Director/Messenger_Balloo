// ChatAttachmentsScreen — вложения чата (медиа/аудио/файлы/ссылки/опросы)
// Макет: mockups/mobile/chat-attachments.md (1_08_08)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — заголовок с именем
// чата, поиск, вкладки со счётчиками, сетка медиа 3 колонки, списки для
// аудио/файлов/ссылок/опросов, переход в полноэкранный просмотрщик.
//
// Данные: GET /api/chats/:id/attachments?type=all
// (packages/server/src/services/messageService.ts:1285) — один запрос на все
// вложения, группировка по вкладкам и счётчики делаются на клиенте.
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Image,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

interface Att {
  id: string;
  type: string;
  url: string;
  thumbnail: string | null;
  name: string;
  size: number;
  duration: number | null;
  data: Record<string, unknown> | null;
  senderName: string;
  createdAt: number;
}

type Tab = 'media' | 'audio' | 'files' | 'links' | 'polls';

const TABS: { key: Tab; icon: string; label: string; types: string[] }[] = [
  { key: 'media', icon: '📷', label: 'Медиа', types: ['image', 'video'] },
  { key: 'audio', icon: '🎵', label: 'Аудио', types: ['voice', 'audio'] },
  { key: 'files', icon: '📄', label: 'Файлы', types: ['file', 'text'] },
  { key: 'links', icon: '🔗', label: 'Ссылки', types: ['link'] },
  {
    key: 'polls',
    icon: '📊',
    label: 'Опросы',
    types: ['poll', 'quiz', 'list_active', 'list_passive', 'personali'],
  },
];

// Размер в байтах → читаемый вид (сервер отдаёт Number(size))
const fmtSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
};

const fmtDuration = (sec: number | null): string => {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const fmtDate = (sec: number): string =>
  sec > 0 ? new Date(sec * 1000).toLocaleDateString('ru-RU') : '';

// Заголовок не-файлового вложения: имени у него нет, берём из payload
const attachmentTitle = (a: Att): string => {
  if (a.name) return a.name;
  const d = a.data as { question?: string; title?: string } | null;
  return d?.question || d?.title || 'Без названия';
};

export default function ChatAttachmentsScreen({ navigation, route }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const chatId: string | undefined = route?.params?.chatId ?? route?.params?.id;
  const chatName: string | undefined = route?.params?.chatName;
  const [tab, setTab] = useState<Tab>('media');
  const [items, setItems] = useState<Att[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!chatId) {
      setItems([]);
      setError('Чат не выбран');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await api.getChatAttachments(chatId, 'all');
      setItems(Array.isArray(res) ? (res as Att[]) : []);
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить вложения');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    load();
  }, [load]);

  const activeTab = TABS.find((t) => t.key === tab)!;

  const tabItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .filter((a) => activeTab.types.includes(a.type))
      .filter((a) => (q ? attachmentTitle(a).toLowerCase().includes(q) : true));
  }, [items, activeTab, query]);

  const countFor = (t: (typeof TABS)[number]): number =>
    items.filter((a) => t.types.includes(a.type)).length;

  const mediaItems = tabItems.filter((a) => a.type === 'image' || a.type === 'video');
  const listItems = tabItems.filter((a) => a.type !== 'image' && a.type !== 'video');

  const openMedia = (item: Att) => {
    navigation?.navigate?.('MediaViewer', {
      chatId,
      index: mediaItems.findIndex((m) => m.id === item.id),
      items: mediaItems.map((m) => ({
        id: m.id,
        url: m.url,
        type: m.type === 'video' ? 'video' : 'image',
        caption: attachmentTitle(m),
      })),
    });
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]} numberOfLines={1}>
            📎 Вложения{chatName ? ` — ${chatName}` : ''}
          </Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            {items.length} вложений в чате
          </Text>
        </View>
      </View>

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Поиск во вложениях"
        placeholderTextColor={colors.textSecondary}
        style={[
          s.search,
          {
            backgroundColor: colors.bgSecondary,
            color: colors.textPrimary,
            borderColor: colors.border,
          },
        ]}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[s.tabs, { borderBottomColor: colors.border }]}
      >
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[s.tab, { borderBottomColor: tab === t.key ? colors.accent : 'transparent' }]}
            onPress={() => setTab(t.key)}
          >
            <Text style={{ fontSize: 13, color: tab === t.key ? colors.accent : colors.textSecondary }}>
              {t.icon} {t.label} ({countFor(t)})
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : error ? (
        <View style={s.centerBlock}>
          <Text style={{ color: colors.danger }}>{error}</Text>
          <TouchableOpacity onPress={load}>
            <Text style={{ color: colors.accent, fontWeight: '600' }}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : tabItems.length === 0 ? (
        <Text style={[s.empty, { color: colors.textSecondary }]}>
          {query ? 'Ничего не найдено' : 'Нет вложений'}
        </Text>
      ) : (
        <ScrollView contentContainerStyle={s.content}>
          {mediaItems.length > 0 && (
            <View style={s.grid}>
              {mediaItems.map((a) => (
                <TouchableOpacity key={a.id} style={s.gridCell} onPress={() => openMedia(a)}>
                  {a.thumbnail || a.url ? (
                    <Image source={{ uri: a.thumbnail || a.url }} style={s.gridImage} />
                  ) : (
                    <View style={[s.gridPlaceholder, { backgroundColor: colors.bgTertiary }]}>
                      <Text style={{ fontSize: 28 }}>{a.type === 'video' ? '🎥' : '🖼'}</Text>
                    </View>
                  )}
                  {a.type === 'video' && a.duration ? (
                    <View style={s.videoBadge}>
                      <Text style={s.videoBadgeText}>{fmtDuration(a.duration)}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {listItems.map((a) => (
            <TouchableOpacity
              key={a.id}
              style={[s.row, { borderColor: colors.border, backgroundColor: colors.bgCard }]}
              onPress={() => {
                if (a.type === 'link' && a.url) {
                  void Linking.openURL(a.url).catch(() => undefined);
                  return;
                }
                if (a.url) openMedia(a);
              }}
            >
              <Text style={{ fontSize: 22 }}>
                {a.type === 'link'
                  ? '🔗'
                  : a.type === 'poll' || a.type === 'quiz'
                    ? '📊'
                    : a.type === 'list_active' || a.type === 'list_passive' || a.type === 'personali'
                      ? '📋'
                      : '📄'}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={[s.rowName, { color: colors.textPrimary }]} numberOfLines={1}>
                  {attachmentTitle(a)}
                </Text>
                <Text style={[s.rowMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {[fmtSize(a.size), a.senderName, fmtDate(a.createdAt)].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {a.url ? <Text style={{ color: colors.accent }}>⬇</Text> : null}
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 18, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  search: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  tabs: { borderBottomWidth: 1, marginBottom: 8 },
  tab: { paddingVertical: 12, paddingHorizontal: 14, borderBottomWidth: 2 },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  gridCell: { width: '32%', aspectRatio: 1, overflow: 'hidden' },
  gridImage: { width: '100%', height: '100%' },
  gridPlaceholder: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  videoBadge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  videoBadgeText: { color: '#fff', fontSize: 10, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', padding: 12, borderWidth: 1, gap: 10 },
  rowName: { fontSize: 14, fontWeight: '500' },
  rowMeta: { fontSize: 11, marginTop: 2 },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 14 },
  centerBlock: { alignItems: 'center', marginTop: 48, gap: 12 },
});
