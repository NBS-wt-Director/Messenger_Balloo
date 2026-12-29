// MyDevicesScreen — список устройств аккаунта (все платформы)
// Макет: mockups/mobile/my-devices.md (1_08_07)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — статистика, карточки
// с метаданными, переименование, раскрытие деталей, завершение сессии,
// переход «Добавить устройство».
//
// Тикет 1798490803 (вопрос 3а): обход заглушки убран. Экран ходит в те же
// эндпоинты, что и web: GET /api/devices (реальный список — строки devices +
// активные сессии из sessions) и DELETE /api/devices/:id (отзыв сессии: гасит
// access/refresh-токены этой выдачи).
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

interface Device {
  id: string;
  name: string;
  type: string;
  platform: string;
  ipAddress: string;
  lastActive: number;
  createdAt: number;
  isCurrent: boolean;
  isActive: boolean;
}

// DeviceType (Prisma enum): web | desktop | android | ios
const TYPE_ICON: Record<string, string> = {
  web: '🌐',
  desktop: '💻',
  android: '🤖',
  ios: '🍎',
  // Сессия без строки устройства (например, регистрация) — сервер отдаёт её
  // отдельной записью с type = 'session'
  session: '🔑',
};

const TYPE_LABEL: Record<string, string> = {
  web: 'Веб',
  desktop: 'Десктоп',
  android: 'Android',
  ios: 'iOS',
  session: 'Сессия',
};

const fmtDate = (sec: number): string =>
  sec > 0 ? new Date(sec * 1000).toLocaleString('ru-RU') : '—';

const fmtAgo = (sec: number): string => {
  if (!sec) return 'неактивно';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - sec);
  if (diff < 60) return 'только что';
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  return `${Math.floor(diff / 86400)} дн назад`;
};

export default function MyDevicesScreen({ navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getMyDevices();
      const list: Device[] = (res?.devices ?? []).map((d: any) => ({
        id: String(d.id ?? ''),
        name: d.name ?? 'Без названия',
        type: String(d.type ?? ''),
        platform: d.platform ?? '',
        ipAddress: d.ipAddress ?? '',
        lastActive: Number(d.lastActive) || 0,
        createdAt: Number(d.createdAt) || 0,
        isCurrent: !!d.isCurrent,
        isActive: !!d.isActive,
      }));
      setDevices(list);
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить устройства');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRevoke = (device: Device) => {
    Alert.alert('Завершить сессию?', `${device.name} потеряет доступ к аккаунту.`, [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Завершить',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.revokeDeviceSession(device.id);
            setDevices((prev) => prev.filter((d) => d.id !== device.id));
          } catch (e: any) {
            Alert.alert('Ошибка', e?.message || 'Не удалось завершить сессию');
          }
        },
      },
    ]);
  };

  const handleRename = async (device: Device) => {
    const name = renameValue.trim();
    if (!name) {
      setRenamingId(null);
      return;
    }
    try {
      const updated = await api.renameDevice(device.id, name);
      setDevices((prev) =>
        prev.map((d) => (d.id === device.id ? { ...d, name: updated?.name ?? name } : d))
      );
    } catch (e: any) {
      Alert.alert('Ошибка', e?.message || 'Не удалось переименовать устройство');
    } finally {
      setRenamingId(null);
      setRenameValue('');
    }
  };

  const activeCount = devices.filter((d) => d.lastActive > 0).length;
  const platforms = new Set(devices.map((d) => d.type).filter(Boolean));

  const renderCard = ({ item }: { item: Device }) => {
    const expanded = expandedId === item.id;

    return (
      <View style={[s.card, { borderColor: colors.border, backgroundColor: colors.bgCard }]}>
        <View style={s.cardHead}>
          <Text style={s.cardIcon}>{TYPE_ICON[item.type] ?? '📱'}</Text>
          <View style={s.cardInfo}>
            {renamingId === item.id ? (
              <TextInput
                value={renameValue}
                onChangeText={setRenameValue}
                placeholder="Название устройства"
                placeholderTextColor={colors.textSecondary}
                style={[
                  s.input,
                  {
                    color: colors.textPrimary,
                    borderColor: colors.border,
                    backgroundColor: colors.bgSecondary,
                  },
                ]}
                onSubmitEditing={() => handleRename(item)}
                autoFocus
              />
            ) : (
              <Text style={[s.cardName, { color: colors.textPrimary }]} numberOfLines={1}>
                {item.name}
              </Text>
            )}
            <Text style={[s.cardMeta, { color: colors.textSecondary }]} numberOfLines={1}>
              {[TYPE_LABEL[item.type] ?? item.type, item.platform].filter(Boolean).join(' · ')}
              {' · '}
              {item.isCurrent ? 'это устройство · ' : ''}
              {fmtAgo(item.lastActive)}
            </Text>
          </View>
        </View>

        <View style={s.cardActions}>
          {renamingId === item.id ? (
            <>
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: colors.accent }]}
                onPress={() => handleRename(item)}
              >
                <Text style={s.actionBtnText}>Сохранить</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: colors.bgTertiary }]}
                onPress={() => {
                  setRenamingId(null);
                  setRenameValue('');
                }}
              >
                <Text style={[s.actionBtnText, { color: colors.textPrimary }]}>Отмена</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: colors.bgTertiary }]}
                onPress={() => {
                  setRenamingId(item.id);
                  setRenameValue(item.name);
                }}
              >
                <Text style={[s.actionBtnText, { color: colors.textPrimary }]}>✏️ Имя</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: colors.bgTertiary }]}
                onPress={() => setExpandedId(expanded ? null : item.id)}
              >
                <Text style={[s.actionBtnText, { color: colors.textPrimary }]}>
                  {expanded ? '📋 Скрыть' : '📋 Детали'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.actionBtn, { backgroundColor: colors.danger }]}
                onPress={() => handleRevoke(item)}
              >
                <Text style={s.actionBtnText}>⛔ Завершить</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {expanded && (
          <View style={[s.details, { borderTopColor: colors.border }]}>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>ID: {item.id}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>Тип: {item.type || '—'}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>Платформа: {item.platform || '—'}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>IP: {item.ipAddress || '—'}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>Создано: {fmtDate(item.createdAt)}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>Активность: {fmtDate(item.lastActive)}</Text>
            <Text style={[s.detailRow, { color: colors.textSecondary }]}>
              Текущее устройство: {item.isCurrent ? 'да' : 'нет'} · Активная сессия: {item.isActive ? 'да' : 'нет'}
            </Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[s.title, { color: colors.textPrimary }]}>📱 Мои устройства</Text>
          <Text style={[s.subtitle, { color: colors.textSecondary }]}>
            Активные сессии на ваших устройствах
          </Text>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 32 }} />
      ) : error ? (
        <View style={s.centerBlock}>
          <Text style={{ color: colors.danger }}>{error}</Text>
          <TouchableOpacity onPress={load}>
            <Text style={{ color: colors.accent, fontWeight: '600' }}>Повторить</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={devices}
          keyExtractor={(i) => i.id}
          contentContainerStyle={s.list}
          ListHeaderComponent={
            <View style={s.stats}>
              <View style={[s.statCard, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{devices.length}</Text>
                <Text style={[s.statLabel, { color: colors.textSecondary }]}>Всего</Text>
              </View>
              <View style={[s.statCard, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
                <Text style={[s.statValue, { color: colors.accent }]}>{activeCount}</Text>
                <Text style={[s.statLabel, { color: colors.textSecondary }]}>С активностью</Text>
              </View>
              <View style={[s.statCard, { backgroundColor: colors.bgCard, borderColor: colors.border }]}>
                <Text style={[s.statValue, { color: colors.textPrimary }]}>{platforms.size}</Text>
                <Text style={[s.statLabel, { color: colors.textSecondary }]}>Платформ</Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[s.empty, { color: colors.textSecondary }]}>
              Устройств нет. Это устройство появится в списке после следующего входа.
            </Text>
          }
          renderItem={renderCard}
        />
      )}

      <TouchableOpacity
        style={[s.addBtn, { backgroundColor: colors.accent }]}
        onPress={() => navigation?.navigate?.('AddDevice')}
      >
        <Text style={s.addBtnText}>➕ Добавить устройство</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  list: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  statCard: { flex: 1, padding: 10, alignItems: 'center', borderWidth: 1 },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 11, marginTop: 2, textAlign: 'center' },
  card: { padding: 12, borderWidth: 1, gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardIcon: { fontSize: 24 },
  cardInfo: { flex: 1 },
  cardName: { fontSize: 15, fontWeight: '600' },
  cardMeta: { fontSize: 12, marginTop: 2 },
  cardActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  actionBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  details: { borderTopWidth: 1, paddingTop: 8, gap: 2 },
  detailRow: { fontSize: 12 },
  input: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 14, paddingHorizontal: 24 },
  centerBlock: { alignItems: 'center', marginTop: 48, gap: 12 },
  addBtn: { margin: 16, padding: 14, alignItems: 'center' },
  addBtnText: { color: '#fff', fontWeight: '600' },
});
