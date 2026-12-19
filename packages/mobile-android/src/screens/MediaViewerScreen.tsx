// MediaViewerScreen — полноэкранный просмотрщик медиа
// Макет: mockups/mobile/media-viewer.md (1_08_22)
//
// Тикет 1797663659 (G-7): экран восстановлен по макету — счётчик, лента
// миниатюр, свайп-навигация, подпись и мета, кнопка «Открыть файл».
// Картинки рендерятся настоящим <Image> по url из вложения (раньше вместо
// картинки был эмодзи-плейсхолдер — то есть данных не использовалось).
//
// Данные: params.items (массив, приходит из экрана вложений) либо подгрузка
// галереи чата GET /api/chats/:id/attachments?type=media.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  ScrollView,
  Dimensions,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { api } from '../services/api';

interface MediaItem {
  id: string;
  url: string;
  type: 'image' | 'video';
  caption?: string;
  size?: number;
  thumbnail?: string;
}

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

export default function MediaViewerScreen({ route, navigation }: any) {
  const colors = getThemeColors(useUIStore((s) => s.theme));
  const [index, setIndex] = useState<number>(Number(route?.params?.index) || 0);
  const [items, setItems] = useState<MediaItem[]>(route?.params?.items ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chatId: string | undefined = route?.params?.chatId;
  const trackRef = useRef<ScrollView>(null);

  // Данные приходят через params; если открыли по chatId — подгружаем
  // галерею чата: GET /api/chats/:id/attachments?type=media
  const load = useCallback(async () => {
    if (items.length > 0 || !chatId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await api.getChatAttachments(chatId, 'media');
      setItems(
        (Array.isArray(res) ? res : []).map((a: any) => ({
          id: String(a.id),
          url: a.url,
          type: a.type === 'video' ? 'video' : 'image',
          caption: a.name ?? undefined,
          size: Number(a.size) || 0,
          thumbnail: a.thumbnail ?? undefined,
        }))
      );
    } catch (e: any) {
      setError(e?.message || 'Не удалось загрузить медиа');
    } finally {
      setLoading(false);
    }
  }, [chatId, items.length]);

  useEffect(() => {
    load();
  }, [load]);

  const goTo = (next: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    setIndex(clamped);
    trackRef.current?.scrollTo({ x: clamped * SCREEN_W, animated: true });
  };

  const current = items[index];

  const fmtSize = (bytes?: number): string => {
    if (!bytes || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
    return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
  };

  return (
    <SafeAreaView style={[s.container, { backgroundColor: '#000' }]}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()}>
          <Text style={{ color: '#fff', fontSize: 20 }}>✕</Text>
        </TouchableOpacity>
        <Text style={{ color: '#fff', fontSize: 14 }}>
          {items.length > 0 ? `${index + 1} / ${items.length}` : '—'}
        </Text>
        {current?.url ? (
          <TouchableOpacity onPress={() => void Linking.openURL(current.url).catch(() => undefined)}>
            <Text style={{ color: '#fff', fontSize: 16 }}>⬇</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 20 }} />
        )}
      </View>

      <View style={s.stage}>
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : items.length === 0 ? (
          <Text style={{ color: '#888' }}>{error ?? 'Нет медиа'}</Text>
        ) : (
          <ScrollView
            ref={trackRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => {
              const next = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
              if (next !== index) setIndex(next);
            }}
          >
            {items.map((item) => (
              <View key={item.id} style={s.slide}>
                {item.type === 'video' ? (
                  // Видеоплеера в сборке нет (expo-av/expo-video не подключены):
                  // честно показываем тип и даём открыть файл внешним приложением.
                  <View style={s.videoPlaceholder}>
                    <Text style={{ fontSize: 56 }}>🎥</Text>
                    <Text style={{ color: '#fff', marginTop: 12, fontSize: 14 }}>
                      Видео — воспроизведение во встроенном плеере не подключено
                    </Text>
                    {item.url ? (
                      <TouchableOpacity
                        style={s.videoBtn}
                        onPress={() => void Linking.openURL(item.url).catch(() => undefined)}
                      >
                        <Text style={{ color: '#fff', fontWeight: '600' }}>Открыть файл</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : item.url ? (
                  <Image
                    source={{ uri: item.url }}
                    style={s.image}
                    resizeMode="contain"
                    defaultSource={undefined}
                  />
                ) : (
                  <Text style={{ color: '#888' }}>Ссылка на файл отсутствует</Text>
                )}
              </View>
            ))}
          </ScrollView>
        )}
      </View>

      {items.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.thumbs}
          contentContainerStyle={s.thumbsContent}
        >
          {items.map((item, i) => (
            <TouchableOpacity key={item.id} onPress={() => goTo(i)}>
              <View
                style={[
                  s.thumb,
                  { borderColor: i === index ? colors.accent : 'transparent' },
                ]}
              >
                {item.type === 'image' && item.url ? (
                  <Image source={{ uri: item.thumbnail ?? item.url }} style={s.thumbImage} />
                ) : (
                  <View style={s.thumbPlaceholder}>
                    <Text style={{ fontSize: 16 }}>{item.type === 'video' ? '🎥' : '🖼'}</Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {current?.caption ? (
        <Text style={{ color: '#fff', padding: 16, textAlign: 'center' }}>{current.caption}</Text>
      ) : null}

      <View style={s.nav}>
        {index > 0 && (
          <TouchableOpacity onPress={() => goTo(index - 1)}>
            <Text style={{ color: '#fff', fontSize: 24 }}>◀</Text>
          </TouchableOpacity>
        )}
        {current && fmtSize(current.size) ? (
          <Text style={{ color: '#888', fontSize: 12 }}>{fmtSize(current.size)}</Text>
        ) : null}
        {index < items.length - 1 && (
          <TouchableOpacity onPress={() => goTo(index + 1)}>
            <Text style={{ color: '#fff', fontSize: 24 }}>▶</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  stage: { flex: 1 },
  slide: { width: SCREEN_W, height: SCREEN_H * 0.6, alignItems: 'center', justifyContent: 'center' },
  image: { width: SCREEN_W, height: '100%' },
  videoPlaceholder: { alignItems: 'center', justifyContent: 'center', padding: 24 },
  videoBtn: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#222' },
  thumbs: { maxHeight: 64 },
  thumbsContent: { paddingHorizontal: 12, gap: 8, paddingVertical: 8 },
  thumb: { width: 48, height: 48, borderWidth: 2, overflow: 'hidden' },
  thumbImage: { width: '100%', height: '100%' },
  thumbPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1c2128',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nav: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 32,
    padding: 16,
  },
});
