// Тик. 1797841140 — экран активного звонка: вёрстка по макету
// mockups/balloo-su/active-call.html (.call-overlay__header,
// .call-participant__video[--speaking], .call-overlay__controls,
// .call-control--hangup). Логика WebRTC не проверяется (callEngine мок).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const hangupCall = vi.fn();
const startOutgoingCall = vi.fn();

vi.mock('@/services/callEngine', () => ({
  startOutgoingCall: (...args: unknown[]) => startOutgoingCall(...args),
  hangupCall: (...args: unknown[]) => hangupCall(...args),
  resetEngine: vi.fn(),
  toggleScreenShare: vi.fn(),
  setHold: vi.fn(),
  startSpeakingDetection: vi.fn(),
  stopSpeakingDetection: vi.fn(),
  startQualityMonitor: vi.fn(),
  stopQualityMonitor: vi.fn(),
}));

// Каркас (шапка/подвал/левая панель) в этом тесте не интересует —
// изолируем разметку экрана звонка.
vi.mock('@/components/chrome/PageChrome', () => ({
  PageChrome: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import ActiveCallScreen from '../../screens/active-call/ActiveCallScreen';
import { useCallStore } from '@/store/callStore';

function renderScreen(initial = '/active-call') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <ActiveCallScreen />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useCallStore.getState().reset();
});

describe('ActiveCallScreen — вёрстка по макету active-call.html', () => {
  it('хедер: аватар-октагон, имя собеседника, чип типа и «Завершить»', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Мария Андреева',
      callType: 'video',
      direction: 'outgoing',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });

    const { container } = renderScreen();

    // Имя есть и в хедере, и под видео-блоком говорящего
    expect(screen.getAllByText('Мария Андреева').length).toBeGreaterThan(0);
    expect(container.querySelector('.call-overlay__header')).not.toBeNull();
    // Аватар — октагон дизайн-системы (avatar--sm avatar--bordered), не самодельный блок
    expect(container.querySelector('.call-overlay__peer .avatar--sm.avatar--bordered')).not.toBeNull();
    expect(screen.getByText('📹 Видео')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Завершить' })).toBeInTheDocument();
  });

  it('говорящий: рамка accent (--speaking) и подпись «говорит 🎤»', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'incoming',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });
    useCallStore.getState().setSpeaking('peer', true);

    const { container } = renderScreen();

    expect(container.querySelector('.call-main-speaker')).not.toBeNull();
    expect(container.querySelector('.call-participant__video--speaking')).not.toBeNull();
    expect(screen.getByText('говорит 🎤')).toBeInTheDocument();
  });

  it('без видео собеседника показывается аватар-октагон (avatar--xl)', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Ольга',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    const { container } = renderScreen();

    expect(container.querySelector('.call-participant__video .avatar--xl')).not.toBeNull();
    // Статус «Вызов…» показан и в хедере, и под видео-блоком
    expect(screen.getAllByText('Вызов…').length).toBeGreaterThan(0);
  });

  it('контролы: mute/video/screen/hangup — октагон-кнопки макета, без инлайн-стилей', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'video',
      direction: 'incoming',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });

    const { container } = renderScreen();

    expect(container.querySelector('.call-overlay__controls')).not.toBeNull();
    expect(container.querySelector('.call-control--mute')).not.toBeNull();
    expect(container.querySelector('.call-control--video')).not.toBeNull();
    expect(container.querySelector('.call-control--screen')).not.toBeNull();
    expect(container.querySelector('.call-control--hangup')).not.toBeNull();
    // Инлайн-стилей в разметке звонка нет — всё оформлено классами дизайн-системы
    expect(container.querySelectorAll('.call-overlay [style]').length).toBe(0);
  });

  it('кнопка 📞 (hangup) завершает звонок', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ongoing',
      startedAt: Date.now(),
      statusMessage: null,
    });

    renderScreen();
    fireEvent.click(screen.getByTitle('Завершить звонок'));

    expect(hangupCall).toHaveBeenCalled();
  });

  it('исходящий до ответа: кнопка «Отменить»', () => {
    useCallStore.getState().setActive({
      callId: 'c1',
      peerId: 'u2',
      peerName: 'Мария',
      callType: 'audio',
      direction: 'outgoing',
      status: 'ringing',
      startedAt: null,
      statusMessage: null,
    });

    renderScreen();

    expect(screen.getByRole('button', { name: 'Отменить' })).toBeInTheDocument();
  });
});