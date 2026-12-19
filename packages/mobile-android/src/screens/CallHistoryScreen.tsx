// CallHistoryScreen — история звонков
// Макет: mockups/mobile/calls-history.md (1_08_05)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — заголовок с
// подзаголовком, фильтр (Все/Входящие/Исходящие/Пропущенные), карточки с
// аватаром, направлением, медиа-типом, длительностью и чипом статуса.
//
// API: GET /api/calls?filter=&page=&limit=
// (packages/server/src/services/callService.ts:121 → { calls, pagination }).
// Кнопки «📞/📹» помечены как «позже»: медиа-стек звонков (WebRTC) в Android-
// сборке MVP1 не подключён, инициация звонка осталась бы без обработки.
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Image,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

interface Call {
  id: string;
  type: 'incoming' | 'outgoing' | 'missed';
  callType: 'audio' | 'video';
  status: string;
  peerName: string;
  peerAvatar: string | null;
  timestamp: number;
  duration: number;
}

const FILTERS: { key: string; label: string }[] = [
  { key: 'all', label: 'Все' },
  { key: 'incoming', label: 'Входящие' },
  { key: 'outgoing', label: 'Исходящие' },
  { key: 'missed', label: 'Пропущенные' },
];

const fmtTime = (ts: number): string => {
  if (!ts) return '—';
  const d = new Date(ts * 1000);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('ru-RU');
};

const fmtDuration = (sec: number): string => {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export default function CallHistoryScreen({ navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const [calls, setCalls] = useState<Call[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');

  // GET /api/calls — сервер отвечает { calls: [...], pagination }
  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getCallHistory(filter);
      const list: Call[] = (res?.calls ?? []).map((c: any) => ({
        id: String(c.id),
        type: c.type === 'incoming' || c.type === 'missed' ? c.type : 'outgoing',
        callType: c.callType === 'video' ? 'video' : 'audio',
        status: String(c.status ?? ''),
        peerName: c.contactName ?? 'Неизвестный',
        peerAvatar: c.contactAvatar ?? null,
        timestamp: Number(c.timestamp) || 0,
        duration: Number(c.duration) || 0,
      }));
      setCalls(list);
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить историю звонков');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  const missed = (call: Call) => call.type === 'missed' || call.status === 'missed';

  const handleCall = () => {
    Alert.alert(
      'Звонки',
      'Медиа-стек звонков (WebRTC) в Android-сборке MVP1 не подключён. ' +
        'История звонков доступна, initiation — на веб-клиенте.'
    );
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]}>📞 Звонки</Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>История всех звонков</Text>
        </View>
        <TouchableOpacity onPress={handleCall} style={s.callBtn}>
          <Text style={{ fontSize: 18 }}>📞</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleCall} style={s.callBtn}>
          <Text style={{ fontSize: 18 }}>📹</Text>
        </TouchableOpacity>
      </View>

      <View style={s.filters}>
        {FILTERS.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[
              s.filterBtn,
              {
                backgroundColor: filter === f.key ? colors.accentLight : colors.bgTertiary,
                borderColor: filter === f.key ? colors.accent : colors.border,
              },
            ]}
            onPress={() => setFilter(f.key)}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '600',
                color: filter === f.key ? colors.accent : colors.textSecondary,
              }}
            >
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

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
          data={calls}
          keyExtractor={(i) => i.id}
          contentContainerStyle={s.list}
          ListEmptyComponent={
            <Text style={[s.empty, { color: colors.textSecondary }]}>Нет звонков</Text>
          }
          renderItem={({ item }) => {
            const isMissed = missed(item);
            return (
              <View style={[s.row, { borderBottomColor: colors.border }]}>
                {item.peerAvatar ? (
                  <Image source={{ uri: item.peerAvatar }} style={s.avatar} />
                ) : (
                  <View style={[s.avatar, s.avatarFallback, { backgroundColor: colors.bgTertiary }]}>
                    <Text style={{ color: colors.textSecondary, fontSize: 16 }}>
                      {item.peerName.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={[s.name, { color: colors.textPrimary }]} numberOfLines={1}>
                    {item.peerName}
                  </Text>
                  <Text style={[s.meta, { color: colors.textSecondary }]} numberOfLines={1}>
                    {[
                      item.callType === 'video' ? '📹 Видео' : '📞 Аудио',
                      item.type === 'incoming'
                        ? 'Принятый'
                        : item.type === 'outgoing'
                          ? 'Исходящий'
                          : 'Пропущенный',
                      fmtDuration(item.duration),
                      fmtTime(item.timestamp),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <View style={[s.chip, { backgroundColor: isMissed ? colors.danger : colors.accent }]}>
                  <Text style={s.chipText}>{isMissed ? '✕' : '✓'}</Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  backBtn: { padding: 4 },
  callBtn: { padding: 8, backgroundColor: 'transparent' },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  filters: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12, borderBottomWidth: 1 },
  avatar: { width: 40, height: 40 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 2 },
  chip: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  chipText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  empty: { textAlign: 'center', marginTop: 48 },
  centerBlock: { alignItems: 'center', marginTop: 48, gap: 12 },
});
