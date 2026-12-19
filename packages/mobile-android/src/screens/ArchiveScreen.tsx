// ArchiveScreen — архив чатов
// Макет: mockups/mobile/archive.md (1_08_06)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — заголовок с числом
// архивированных чатов, поиск по названию, карточки с действиями
// «Открыть» / «Восстановить» / «Удалить», пустое состояние.
//
// API (packages/server/src/routes/archive.ts):
//   GET    /api/archive            → { chats: [...] }
//   POST   /api/archive/:id/restore
//   DELETE /api/archive/:id
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

interface ArchChat {
  id: string;
  name: string;
  lastMsg: string;
  time: number;
  unread: number;
}

const fmtDate = (sec: number): string =>
  sec > 0 ? new Date(sec * 1000).toLocaleDateString('ru-RU') : '—';

export default function ArchiveScreen({ navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const [chats, setChats] = useState<ArchChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // GET /api/archive — сервер отвечает { chats: [...] }
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getArchived();
      const list: ArchChat[] = (res?.chats ?? []).map((c: any) => ({
        id: String(c.id ?? ''),
        name: c.name ?? 'Без названия',
        lastMsg: c.lastMessage ?? '',
        time: Number(c.lastMessageTime) || 0,
        unread: Number(c.unreadCount) || 0,
      }));
      setChats(list);
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить архив');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return chats;
    return chats.filter((c) => c.name.toLowerCase().includes(q));
  }, [chats, query]);

  const handleRestore = async (chat: ArchChat) => {
    try {
      await api.restoreArchivedChat(chat.id);
      setChats((prev) => prev.filter((c) => c.id !== chat.id));
    } catch (e: any) {
      Alert.alert('Ошибка', e?.message || 'Не удалось восстановить чат');
    }
  };

  const handleDelete = (chat: ArchChat) => {
    Alert.alert('Удалить чат?', `«${chat.name}» будет удалён безвозвратно.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.deleteArchivedChat(chat.id);
            setChats((prev) => prev.filter((c) => c.id !== chat.id));
          } catch (e: any) {
            Alert.alert('Ошибка', e?.message || 'Не удалось удалить чат');
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]}>📁 Архив чатов</Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            {chats.length} архивированных чатов
          </Text>
        </View>
      </View>

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Поиск по архиву"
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

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 48 }} />
      ) : error ? (
        <View style={s.centerBlock}>
          <Text style={{ color: colors.danger }}>{error}</Text>
          <TouchableOpacity onPress={load}>
            <Text style={{ color: colors.accent, fontWeight: '600' }}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(i) => i.id}
          contentContainerStyle={s.list}
          ListEmptyComponent={
            <Text style={[s.empty, { color: colors.textSecondary }]}>
              {query ? 'Ничего не найдено' : 'Нет архивированных чатов'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={[s.card, { borderColor: colors.border, backgroundColor: colors.bgCard }]}>
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() =>
                  navigation?.navigate?.('ChatView', { chatId: item.id, chatName: item.name })
                }
              >
                <Text style={[s.name, { color: colors.textPrimary }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[s.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {[item.lastMsg, fmtDate(item.time)].filter(Boolean).join(' · ')}
                </Text>
              </TouchableOpacity>
              <View style={s.actions}>
                <TouchableOpacity
                  style={[s.actionBtn, { backgroundColor: colors.bgTertiary }]}
                  onPress={() => handleRestore(item)}
                >
                  <Text style={[s.actionText, { color: colors.textPrimary }]}>↩ Восстановить</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.actionBtn, { backgroundColor: colors.danger }]}
                  onPress={() => handleDelete(item)}
                >
                  <Text style={s.actionText}>🗑</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  search: {
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: { padding: 12, borderWidth: 1, gap: 10 },
  name: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  actionText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 14 },
  centerBlock: { alignItems: 'center', marginTop: 48, gap: 12 },
});
