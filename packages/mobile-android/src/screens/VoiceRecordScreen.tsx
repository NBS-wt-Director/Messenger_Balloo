// VoiceRecordScreen — запись/отправка голосового сообщения
// Макет: mockups/mobile/voice-record.md (1_08_23)
//
// Тикет 1797663659 (G-7): экран приведён к макету (таймер, визуализация волны,
// управление) и очищен от недостоверного поведения: раньше состояние
// «recording» запускало таймер, но звук не записывалось — это выглядело как
// работающая запись. Теперь запись без подключённого модуля звука помечена
// честно, а отправка работает с реально переданным файлом.
//
// ЧЕСТНОЕ ОГРАНИЧЕНИЕ (MVP1): в зависимостях пакета нет expo-av / expo-audio /
// expo-av-audio-recording, поэтому захват микрофона невозможен. Отправка
// готового файла (params.recording) — реальная: POST /api/upload/file +
// POST /api/chats/:id/messages (type=voice).
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

type VState = 'idle' | 'preview' | 'sending';

// Визуализация волны: фиксированный набор полос (макет — 40 баров).
// Реальной амплитудой они не управляют: микрофон в сборке не подключён.
const WAVE_BARS = 40;

export default function VoiceRecordScreen({ route, navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const chatId: string | undefined = route?.params?.chatId;
  // Файл записывает экран-источник: expo-av в зависимости пакета не заявлен,
  // поэтому здесь только загрузка и отправка готового файла (тикет 1792311346).
  const recording: { uri?: string; duration?: number; mimeType?: string } | undefined =
    route?.params?.recording;
  const [state, setState] = useState<VState>(recording?.uri ? 'preview' : 'idle');
  const [elapsed, setElapsed] = useState<number>(Number(route?.params?.recording?.duration) || 0);
  const [error, setError] = useState<string | null>(null);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (state !== 'sending') return;
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.1, duration: 600, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [state, pulse]);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;

  // Загрузка файла (POST /api/upload/file) и отправка голосового сообщения
  // (POST /api/chats/:id/messages, type=voice) — как в web VoiceMessageModal.
  const handleSend = async () => {
    if (!chatId) {
      setError('Чат не выбран');
      return;
    }
    if (!recording?.uri) {
      setError('Нет записанного файла');
      return;
    }
    try {
      setState('sending');
      setError(null);
      const uploaded = await api.uploadFile({
        uri: recording.uri,
        name: 'voice.m4a',
        type: recording.mimeType || 'audio/m4a',
      });
      const d = uploaded?.data ?? uploaded;
      await api.sendMessage(chatId, {
        type: 'voice',
        content: '',
        attachments: [
          {
            type: 'audio',
            url: d.url,
            size: Number(d.size) || 0,
            duration: elapsed,
            name: 'voice.m4a',
          },
        ],
      });
      navigation?.goBack?.();
    } catch (e: any) {
      setError(e?.message || 'Не удалось отправить голосовое');
      setState('preview');
    }
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: colors.bgPrimary }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={s.backBtn}>
          <Text style={{ color: colors.textPrimary, fontSize: 20 }}>←</Text>
        </TouchableOpacity>
        <Text style={[s.title, { color: colors.textPrimary, flex: 1 }]}>🎤 Запись голосового</Text>
      </View>

      <View style={s.body}>
        <Text style={[s.timer, { color: recording?.uri ? colors.textPrimary : colors.textSecondary }]}>
          {fmt(elapsed)}
        </Text>

        {/* Визуализация волны (макет: 40 баров). Без микрофона амплитуда
            статична — это оформление, а не индикатор реального звука. */}
        <View style={s.wave}>
          {Array.from({ length: WAVE_BARS }).map((_, i) => (
            <View
              key={i}
              style={[
                s.waveBar,
                {
                  backgroundColor: recording?.uri ? colors.accent : colors.bgTertiary,
                  height: 8 + ((i * 7) % 40),
                },
              ]}
            />
          ))}
        </View>

        {state === 'idle' && (
          <View style={s.block}>
            <Text style={{ fontSize: 56, marginBottom: 12 }}>🎙</Text>
            <Text style={[s.blockTitle, { color: colors.textPrimary }]}>Запись недоступна</Text>
            <Text style={[s.blockText, { color: colors.textSecondary }]}>
              Модуль записи звука (expo-av / expo-audio) не подключён в этой сборке —
              Android-клиент не может захватить микрофон. Отправьте голосовое файлом:
              📎 в чате → «Файл» → audio.
            </Text>
            <TouchableOpacity
              style={[s.btnSecondary, { borderColor: colors.border, marginTop: 20 }]}
              onPress={() => navigation?.goBack?.()}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>Вернуться в чат</Text>
            </TouchableOpacity>
          </View>
        )}

        {state === 'preview' && (
          <View style={s.block}>
            <Text style={[s.blockTitle, { color: colors.textPrimary }]}>🎧 Готово к отправке</Text>
            <Text style={[s.blockText, { color: colors.textSecondary }]}>
              Длительность: {fmt(elapsed)}
            </Text>
            <View style={s.actions}>
              <TouchableOpacity
                style={[s.btnSecondary, { borderColor: colors.border }]}
                onPress={() => navigation?.goBack?.()}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>🗑 Отмена</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: colors.accent }]}
                onPress={handleSend}
              >
                <Text style={s.btnText}>➤ Отправить</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {state === 'sending' && (
          <View style={s.block}>
            <Animated.View
              style={[s.recDot, { backgroundColor: colors.accent, transform: [{ scale: pulse }] }]}
            />
            <Text style={[s.blockTitle, { color: colors.textPrimary, marginTop: 16 }]}>
              📤 Отправка...
            </Text>
          </View>
        )}

        {error && <Text style={[s.error, { color: colors.danger }]}>{error}</Text>}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  backBtn: { padding: 4 },
  title: { fontSize: 18, fontWeight: '700' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  timer: { fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 64 },
  waveBar: { width: 3 },
  block: { alignItems: 'center', marginTop: 8 },
  blockTitle: { fontSize: 18, fontWeight: '700' },
  blockText: { fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 20 },
  btn: { paddingVertical: 12, paddingHorizontal: 20 },
  btnText: { color: '#fff', fontWeight: '600' },
  btnSecondary: { paddingVertical: 12, paddingHorizontal: 20, borderWidth: 1 },
  recDot: { width: 16, height: 16 },
  error: { fontSize: 12, textAlign: 'center' },
});
