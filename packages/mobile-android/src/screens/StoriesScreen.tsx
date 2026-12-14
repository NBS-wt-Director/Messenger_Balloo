// Balloo Messenger — Mobile Stories Screen (Expo)
//
// Тик. 1797139687 (хвост web-части `DBG___-stories-koncepciya-kadry`):
// концепция историй владельца 13.12.2026 (`with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §29):
// история = 1–5 КАДРОВ; кадр = квадратная основа (фото/видео) + вложения
// (музыка кадра, текст контрастной парой ПОД кадром, контакт, ссылка — MVP2,
// групповой чат). Реакции и комментарии — MVP2, в UI не выводятся.
//
// Что было до этого тикета и что исправлено:
//   • экран читал `api.getStoriesFeed()` как МАССИВ, хотя сервер отдаёт
//     `{ stories, nextCursor }` → лента всегда была пустой;
//   • кольца считали непросмотренность по полю `viewed`, которого сервер не
//     отдаёт (он отдаёт `hasViewed`);
//   • контент просмотрщика был заглушкой «🖼 Изображение», `frames[]` не
//     читались, счётчика и листания кадров не было;
//   • список историй лежал в `View` без прокрутки → длинная лента не
//     прокручивалась (теперь — `ScrollView`);
//   • реакции в просмотрщике убраны до MVP2;
//   • кнопка «+ Создать» в mobile ведёт в web: экрана создания в Expo нет
//     (явная пометка, подзадача 3 тикета).
//
// Гостевой доступ (подзадача 5): экран зарегистрирован и в `AuthNavigator`
// (`router/index.tsx`), поэтому просмотр историй доступен без входа —
// серверные `GET /api/stories*` идут с `optionalAuth`.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Image,
  ScrollView,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  Dimensions,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getThemeColors } from '../styles/theme';
import { useUIStore } from '../store/uiStore';
import { useAuthStore } from '../store/authStore';
import { api } from '../services/api';
import Avatar from '../components/Avatar';

interface StoriesScreenProps {
  navigation: any;
}

/** Кадр истории — форма ответа `formatFrame()` (`packages/server/src/services/storyService.ts`). */
interface StoryFrame {
  id: string;
  order: number;
  type: 'image' | 'video';
  mediaUrl: string;
  thumbnail?: string | null;
  musicUrl?: string | null;
  text?: string | null;
  textColor?: string | null;
  bgColor?: string | null;
  contactUserId?: string | null;
  linkUrl?: string | null;
  groupChatId?: string | null;
}

interface ApiStory {
  id: string;
  userId: string;
  type: 'image' | 'video';
  mediaUrl: string;
  thumbnail?: string | null;
  createdAt: number;
  viewCount?: number;
  hasViewed?: boolean;
  frames?: StoryFrame[];
  user?: { id: string; username: string; displayName?: string; avatarUrl?: string };
}

interface StoryUser {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  stories: ApiStory[];
  hasUnviewed: boolean;
}

/**
 * Кадр для рендера: если сервер не отдал `frames` (старая история), legacy
 * `type`+`mediaUrl` оборачиваются в один кадр — паритет с web
 * (`StoriesScreen.tsx`, `toFrameViews`).
 */
function toFrames(story: ApiStory): StoryFrame[] {
  if (story.frames && story.frames.length > 0) return story.frames;
  return [
    {
      id: `${story.id}-legacy`,
      order: 0,
      type: story.type === 'video' ? 'video' : 'image',
      mediaUrl: story.mediaUrl,
      text: null,
    },
  ];
}

/** Плоский ответ API → группы по автору. */
function groupStories(list: ApiStory[]): StoryUser[] {
  const byUser = new Map<string, StoryUser>();
  for (const story of list) {
    const key = story.userId;
    const existing = byUser.get(key);
    if (existing) {
      existing.stories.push(story);
      if (!story.hasViewed) existing.hasUnviewed = true;
      continue;
    }
    byUser.set(key, {
      id: key,
      displayName: story.user?.displayName || story.user?.username || 'Пользователь',
      username: story.user?.username || '',
      avatarUrl: story.user?.avatarUrl,
      stories: [story],
      hasUnviewed: !story.hasViewed,
    });
  }
  return [...byUser.values()];
}

/** Счётчик кадров в списке: «🖼 Фото · 1 кадр» / «🎞 3 кадра». */
function framesLabel(story: ApiStory): string {
  const n = story.frames?.length ?? 1;
  const kind = story.type === 'video' ? '🎥 Видео' : '🖼️ Фото';
  if (n === 1) return `${kind} · 1 кадр`;
  const mod10 = n % 10;
  const mod100 = n % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? 'кадр'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
      ? 'кадра'
      : 'кадров';
  return `${kind} · ${n} ${word}`;
}

const IMAGE_DURATION = 5000;
const TICK = 50;

export default function StoriesScreen({ navigation }: StoriesScreenProps) {
  const theme = useUIStore((s) => s.theme);
  const colors = getThemeColors(theme);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [users, setUsers] = useState<StoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<{ userId: string; storyIndex: number; frameIndex: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStories = useCallback(async () => {
    try {
      setLoading(true);
      const res: any = await api.getStoriesFeed();
      // Сервер отдаёт объект `{ stories, nextCursor }`; массив тоже принимаем.
      const list: ApiStory[] = Array.isArray(res) ? res : Array.isArray(res?.stories) ? res.stories : [];
      setUsers(groupStories(list));
    } catch {
      // Сервер недоступен — лента остаётся пустой, экран не падает
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStories();
  }, [loadStories]);

  const viewingUser = viewing ? users.find((u) => u.id === viewing.userId) : undefined;
  const currentStory = viewingUser?.stories[viewing?.storyIndex ?? 0];
  const frames = currentStory ? toFrames(currentStory) : [];
  const currentFrame = frames[viewing?.frameIndex ?? 0];

  const markViewed = useCallback((storyId: string) => {
    // Гость и офлайн: ошибка молча игнорируется (паритет с web).
    api.markStoryViewed(storyId).catch(() => {});
  }, []);

  const openStory = useCallback(
    (user: StoryUser, storyIndex: number) => {
      setViewing({ userId: user.id, storyIndex, frameIndex: 0 });
      setProgress(0);
      markViewed(user.stories[storyIndex].id);
    },
    [markViewed]
  );

  const closeViewer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    setViewing(null);
    setProgress(0);
    loadStories();
  }, [loadStories]);

  const advanceStory = useCallback(
    (delta: number) => {
      if (!viewing || !viewingUser) return;
      const nextStoryIndex = viewing.storyIndex + delta;
      if (nextStoryIndex >= 0 && nextStoryIndex < viewingUser.stories.length) {
        openStory(viewingUser, nextStoryIndex);
        return;
      }
      // Следующий/предыдущий автор
      const userIdx = users.findIndex((u) => u.id === viewing.userId);
      const nextUser = users[userIdx + delta];
      if (nextUser && nextUser.stories.length > 0) {
        openStory(nextUser, delta > 0 ? 0 : nextUser.stories.length - 1);
        return;
      }
      closeViewer();
    },
    [viewing, viewingUser, users, openStory, closeViewer]
  );

  const advanceFrame = useCallback(() => {
    if (!viewing) return;
    if (viewing.frameIndex + 1 < frames.length) {
      setViewing({ ...viewing, frameIndex: viewing.frameIndex + 1 });
      setProgress(0);
    } else {
      advanceStory(1);
    }
  }, [viewing, frames.length, advanceStory]);

  const backFrame = useCallback(() => {
    if (!viewing) return;
    if (viewing.frameIndex > 0) {
      setViewing({ ...viewing, frameIndex: viewing.frameIndex - 1 });
      setProgress(0);
    } else {
      advanceStory(-1);
    }
  }, [viewing, advanceStory]);

  // Таймер кадра: видео не тикает (длительность неизвестна), фото — IMAGE_DURATION.
  useEffect(() => {
    if (!viewing || !currentFrame) return;
    if (currentFrame.type === 'video') return;
    const steps = IMAGE_DURATION / TICK;
    let step = 0;
    timerRef.current = setInterval(() => {
      step += 1;
      setProgress((step / steps) * 100);
      if (step >= steps) advanceFrame();
    }, TICK);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [viewing, currentFrame, advanceFrame]);

  const renderStoryUser = ({ item: user }: { item: StoryUser }) => (
    <TouchableOpacity style={styles.storyUserContainer} onPress={() => openStory(user, 0)}>
      <View style={[styles.avatarWrapper, user.hasUnviewed && styles.unviewedRing]}>
        <Avatar name={user.displayName} size="lg" bordered />
        {user.id === currentUserId && (
          <View style={[styles.createBadge, { backgroundColor: colors.accent }]}>
            <Text style={styles.createBadgeText}>+</Text>
          </View>
        )}
      </View>
      <Text style={[styles.storyUserName, { color: colors.textPrimary }]} numberOfLines={1}>
        {user.id === currentUserId ? 'Ваша история' : user.displayName.split(' ')[0]}
      </Text>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const squareSize = Math.min(Dimensions.get('window').width, Dimensions.get('window').height) - 48;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bgPrimary }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.bgSecondary, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation?.goBack?.()} style={styles.headerBack}>
          <Text style={[styles.headerBackText, { color: colors.textSecondary }]}>✕</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Истории</Text>
        {isAuthenticated ? (
          <TouchableOpacity
            onPress={() =>
              // Экрана создания истории в Expo нет: явная пометка (подзадача 3
              // тикета 1797139687), создание остаётся в web (`/#/stories/create`).
              Alert.alert('Создание истории', 'Создание истории доступно в веб-версии Balloo: balloo.su/#/stories/create')
            }
          >
            <Text style={[styles.createBtn, { color: colors.accent }]}>+ Создать</Text>
          </TouchableOpacity>
        ) : (
          <Text style={[styles.guestHint, { color: colors.textTertiary }]}>без входа</Text>
        )}
      </View>

      {/* Кольца авторов — горизонтально; лента ниже прокручивается целиком */}
      <ScrollView
        style={styles.feed}
        contentContainerStyle={styles.feedContent}
        showsVerticalScrollIndicator={false}
      >
        <FlatList
          horizontal
          data={users}
          keyExtractor={(item) => item.id}
          renderItem={renderStoryUser}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.storiesList}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>📸</Text>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>Нет историй</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Истории ваших контактов появятся здесь
              </Text>
            </View>
          }
        />

        {users.map((user) => (
          <View key={user.id} style={styles.userStoriesSection}>
            <View style={styles.userStoriesHeader}>
              <Avatar name={user.displayName} size="sm" bordered />
              <Text style={[styles.userStoriesName, { color: colors.textPrimary }]}>{user.displayName}</Text>
            </View>
            <View style={styles.storiesRow}>
              {user.stories.map((story, storyIdx) => {
                const count = story.frames?.length ?? 1;
                return (
                  <TouchableOpacity
                    key={story.id}
                    style={[styles.storyItem, { backgroundColor: colors.bgTertiary }]}
                    onPress={() => openStory(user, storyIdx)}
                  >
                    <Text style={styles.storyIconText}>{story.type === 'video' ? '🎥' : '🖼️'}</Text>
                    <Text style={[styles.storyItemLabel, { color: colors.textSecondary }]} numberOfLines={2}>
                      {framesLabel(story)}
                    </Text>
                    <Text style={[styles.storyItemViews, { color: colors.textTertiary }]}>
                      👁 {story.viewCount ?? 0}
                    </Text>
                    {story.hasViewed ? (
                      <View style={[styles.viewedBadge, { backgroundColor: colors.textTertiary }]}>
                        <Text style={styles.viewedBadgeText}>✓</Text>
                      </View>
                    ) : null}
                    {count > 1 ? (
                      <View style={[styles.framesBadge, { backgroundColor: colors.accent }]}>
                        <Text style={styles.framesBadgeText}>{count}</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Просмотрщик кадров */}
      {viewing && viewingUser && currentStory && currentFrame && (
        <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={closeViewer}>
          <View style={styles.viewer}>
            {/* Прогресс-бары ПО КАДРАМ текущей истории */}
            <View style={styles.progressBarContainer}>
              {frames.map((frame, idx) => (
                <View key={frame.id} style={styles.progressBarBg}>
                  <View
                    style={[
                      styles.progressBarFill,
                      {
                        width: idx < viewing.frameIndex ? '100%' : idx === viewing.frameIndex ? `${progress}%` : '0%',
                        backgroundColor: colors.accent,
                      },
                    ]}
                  />
                </View>
              ))}
            </View>

            {/* Шапка: автор, время, счётчик кадров */}
            <View style={styles.viewerHeader}>
              <Avatar name={viewingUser.displayName} size="xs" bordered />
              <View style={styles.viewerUserInfo}>
                <Text style={[styles.viewerUserName, { color: '#fff' }]} numberOfLines={1}>
                  {viewingUser.displayName}
                </Text>
                <Text style={[styles.viewerTime, { color: 'rgba(255,255,255,0.7)' }]}>
                  {new Date(currentStory.createdAt * 1000).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </Text>
              </View>
              <Text style={styles.viewerCounter} testID="story-frame-counter">
                кадр {viewing.frameIndex + 1} из {frames.length}
              </Text>
              <TouchableOpacity onPress={closeViewer} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Кадр: квадратная основа + вложения; тап слева — назад, справа — вперёд */}
            <View style={styles.viewerBody}>
              <TouchableOpacity style={[styles.tapZone, styles.tapZoneLeft]} activeOpacity={1} onPress={backFrame} />
              <View style={[styles.frame, { width: squareSize, height: squareSize }]}>
                {currentFrame.type === 'video' ? (
                  <View style={styles.videoPlaceholder}>
                    <Text style={styles.videoPlaceholderIcon}>🎥</Text>
                    <Text style={styles.videoPlaceholderText}>Видео кадра</Text>
                  </View>
                ) : (
                  <Image source={{ uri: currentFrame.mediaUrl }} style={styles.frameImage} resizeMode="cover" />
                )}
                {currentFrame.musicUrl ? (
                  <View style={styles.musicBadge}>
                    <Text style={styles.musicBadgeText}>🎵 музыка кадра</Text>
                  </View>
                ) : null}
              </View>

              {/* Текст кадра — контрастной парой под кадром */}
              {currentFrame.text ? (
                <View style={[styles.frameText, { backgroundColor: currentFrame.bgColor || 'transparent' }]}>
                  <Text style={[styles.frameTextContent, { color: currentFrame.textColor || '#fff' }]}>
                    {currentFrame.text}
                  </Text>
                </View>
              ) : null}

              {/* Вложения: ссылка / групповой чат (контакт — MVP2) */}
              {currentFrame.linkUrl ? (
                <View style={styles.frameAttachment}>
                  <Text style={styles.frameAttachmentText}>🔗 {currentFrame.linkUrl}</Text>
                </View>
              ) : null}
              {currentFrame.groupChatId ? (
                <View style={styles.frameAttachment}>
                  <Text style={styles.frameAttachmentText}>💬 Групповой чат</Text>
                </View>
              ) : null}

              <TouchableOpacity style={[styles.tapZone, styles.tapZoneRight]} activeOpacity={1} onPress={advanceFrame} />
            </View>

            {/* Футер: просмотры и позиция кадра */}
            <View style={styles.viewerFooter}>
              <Text style={styles.viewerFooterText}>
                👁 {currentStory.viewCount ?? 0} · кадр {viewing.frameIndex + 1} из {frames.length}
              </Text>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerBack: { width: 64 },
  headerBackText: { fontSize: 18 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  createBtn: { fontSize: 14, fontWeight: '600', width: 64, textAlign: 'right' },
  guestHint: { fontSize: 12, width: 64, textAlign: 'right' },
  // Прокрутка ленты (исправлено в тик. 1797139687): контент в ScrollView.
  feed: { flex: 1 },
  feedContent: { paddingBottom: 24 },
  storiesList: { paddingHorizontal: 12, paddingVertical: 12 },
  storyUserContainer: { alignItems: 'center', marginRight: 16 },
  avatarWrapper: { position: 'relative' },
  unviewedRing: {
    borderRadius: 36,
    borderWidth: 3,
    borderColor: '#2db84d',
    padding: 2,
  },
  createBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createBadgeText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  storyUserName: { fontSize: 11, marginTop: 4, maxWidth: 64, textAlign: 'center' },
  userStoriesSection: { paddingHorizontal: 12, marginBottom: 16 },
  userStoriesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  userStoriesName: { fontSize: 14, fontWeight: '600' },
  storiesRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  storyItem: {
    width: 96,
    height: 96,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  storyIconText: { fontSize: 24 },
  storyItemLabel: { fontSize: 10, marginTop: 4, textAlign: 'center', paddingHorizontal: 4 },
  storyItemViews: { fontSize: 10, marginTop: 2 },
  viewedBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewedBadgeText: { fontSize: 8, color: '#fff' },
  framesBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  framesBadgeText: { fontSize: 9, fontWeight: '700', color: '#fff' },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon: { fontSize: 64, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  emptySubtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 260 },

  // Просмотрщик кадров
  viewer: { flex: 1, backgroundColor: '#000' },
  progressBarContainer: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingTop: 8,
    gap: 3,
  },
  progressBarBg: {
    flex: 1,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressBarFill: { height: '100%', borderRadius: 1 },
  viewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  viewerUserInfo: { flex: 1 },
  viewerUserName: { fontSize: 14, fontWeight: '600' },
  viewerTime: { fontSize: 11 },
  viewerCounter: { fontSize: 11, color: 'rgba(255,255,255,0.8)' },
  closeBtn: { padding: 4 },
  closeBtnText: { fontSize: 20, fontWeight: '700', color: '#fff' },
  viewerBody: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tapZone: { position: 'absolute', top: 0, bottom: 0, width: '30%' },
  tapZoneLeft: { left: 0 },
  tapZoneRight: { right: 0 },
  frame: { justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  frameImage: { width: '100%', height: '100%' },
  videoPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  videoPlaceholderIcon: { fontSize: 56 },
  videoPlaceholderText: { color: '#fff', fontSize: 13, marginTop: 8 },
  musicBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  musicBadgeText: { color: '#fff', fontSize: 11 },
  frameText: { marginTop: 12, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  frameTextContent: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  frameAttachment: { marginTop: 8, paddingHorizontal: 12 },
  frameAttachmentText: { color: 'rgba(255,255,255,0.85)', fontSize: 12 },
  viewerFooter: { padding: 12, alignItems: 'center' },
  viewerFooterText: { color: 'rgba(255,255,255,0.8)', fontSize: 12 },
});