// ReportMessageScreen — жалоба на сообщение/пользователя/чат
// Макет: mockups/mobile/report-message.md (1_08_09)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — цитата сообщения,
// 7 причин с radio-выбором, комментарий, футер «Отмена»/«Отправить»,
// экран успеха с ID жалобы.
//
// API: POST /api/reports (packages/server/src/routes/reports.ts:12),
// тело { messageId | reportedUserId | chatId, reason, comment }.
// Коды причин совпадают с VALID_REASONS
// (packages/server/src/services/reportService.ts:9) — иначе 400 «Неверная
// причина жалобы».
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

const REASONS: { code: string; icon: string; label: string }[] = [
  { code: 'spam', icon: '📢', label: 'Спам / Реклама' },
  { code: 'harassment', icon: '🤬', label: 'Оскорбления / Травля' },
  { code: 'hate_speech', icon: '🚫', label: 'Речь вражды' },
  { code: 'violence', icon: '⚠️', label: 'Насилие' },
  { code: 'pornography', icon: '🔞', label: 'Неприемлемый контент' },
  { code: 'copyright', icon: '⚖️', label: 'Нарушение авторских прав' },
  { code: 'other', icon: '📋', label: 'Другое' },
];

export default function ReportMessageScreen({ navigation, route }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const messageId: string | undefined = route?.params?.messageId;
  const chatId: string | undefined = route?.params?.chatId;
  const reportedUserId: string | undefined = route?.params?.reportedUserId;
  const quotedText: string | undefined = route?.params?.messageText;
  const quotedAuthor: string | undefined = route?.params?.messageAuthor;

  const [selected, setSelected] = useState('');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ id: string } | null>(null);

  const hasTarget = Boolean(messageId || reportedUserId || chatId);

  // POST /api/reports (packages/server/src/routes/reports.ts)
  const handleSubmit = async () => {
    if (!selected) {
      setError('Выберите причину жалобы');
      return;
    }
    if (!hasTarget) {
      setError('Неизвестно, на что жаловаться: нет идентификатора');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      const res = await api.createReport({
        messageId,
        reportedUserId,
        chatId,
        reason: selected,
        comment: comment.trim() || undefined,
      });
      setResult({ id: String((res as any)?.id ?? '') });
    } catch (e: any) {
      setError(e?.message || 'Не удалось отправить жалобу');
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    return (
      <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
        <View style={s.success}>
          <Text style={{ fontSize: 48, marginBottom: 16 }}>✅</Text>
          <Text style={[s.title, { color: colors.textPrimary }]}>Жалоба отправлена</Text>
          {result.id ? (
            <Text style={[s.meta, { color: colors.textSecondary }]}>ID жалобы: {result.id}</Text>
          ) : null}
          <Text style={[s.meta, { color: colors.textSecondary, textAlign: 'center' }]}>
            Решение модераторов — в течение 24 часов
          </Text>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.accent, marginTop: 24 }]}
            onPress={() => (chatId ? navigation?.navigate?.('ChatView', { chatId }) : navigation?.goBack?.())}
          >
            <Text style={s.btnText}>Вернуться в чат</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.textPrimary, flex: 1 }]}>🚩 Пожаловаться</Text>
      </View>

      <ScrollView contentContainerStyle={s.scroll}>
        {quotedText ? (
          <View style={[s.quote, { borderLeftColor: colors.danger, backgroundColor: colors.bgCard }]}>
            {quotedAuthor ? (
              <Text style={[s.quoteAuthor, { color: colors.textPrimary }]}>{quotedAuthor}</Text>
            ) : null}
            <Text style={[s.quoteText, { color: colors.textSecondary }]} numberOfLines={4}>
              {quotedText}
            </Text>
          </View>
        ) : null}

        <Text style={[s.sectionTitle, { color: colors.textPrimary }]}>Причины жалобы</Text>
        {REASONS.map((r) => {
          const active = selected === r.code;
          return (
            <TouchableOpacity
              key={r.code}
              style={[
                s.reason,
                {
                  borderBottomColor: colors.border,
                  backgroundColor: active ? colors.accentLight : 'transparent',
                },
              ]}
              onPress={() => {
                setSelected(r.code);
                setError(null);
              }}
            >
              <Text style={{ fontSize: 18 }}>{r.icon}</Text>
              <Text style={{ flex: 1, color: active ? colors.accent : colors.textPrimary }}>
                {r.label}
              </Text>
              {active && <Text style={{ color: colors.accent, fontWeight: '700' }}>✓</Text>}
            </TouchableOpacity>
          );
        })}

        <Text style={[s.sectionTitle, { color: colors.textPrimary, marginTop: 16 }]}>
          Комментарий (необязательно)
        </Text>
        <TextInput
          value={comment}
          onChangeText={setComment}
          placeholder="Опишите проблему"
          placeholderTextColor={colors.textSecondary}
          multiline
          style={[
            s.input,
            {
              backgroundColor: colors.bgSecondary,
              color: colors.textPrimary,
              borderColor: colors.border,
              minHeight: 90,
            },
          ]}
        />

        {error && <Text style={{ color: colors.danger, fontSize: 12 }}>{error}</Text>}

        <View style={s.footer}>
          <TouchableOpacity
            style={[s.btnSecondary, { borderColor: colors.border }]}
            onPress={() => navigation?.goBack?.()}
          >
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Отмена</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.btn, { backgroundColor: colors.accent, opacity: selected && !loading ? 1 : 0.5 }]}
            onPress={handleSubmit}
            disabled={loading || !selected}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={s.btnText}>🚩 Отправить жалобу</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 20, fontWeight: '700' },
  scroll: { padding: 16, gap: 8, paddingBottom: 40 },
  quote: { borderLeftWidth: 3, padding: 12, marginBottom: 8, gap: 4 },
  quoteAuthor: { fontSize: 13, fontWeight: '600' },
  quoteText: { fontSize: 13 },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  input: { borderWidth: 1, padding: 12, fontSize: 14, textAlignVertical: 'top' },
  footer: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btn: { flex: 1, padding: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { flex: 1, padding: 14, alignItems: 'center', borderWidth: 1 },
  success: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  meta: { fontSize: 13, marginTop: 8 },
});
