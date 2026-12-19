// Единый источник публичных планов (prisma/roadmap.json, тик. 1797603531).
// Контракт: все 4 вехи на месте; в публичных текстах нет ожидаемых дат
// и цен/баллов (тик. 1797603533, ответы владельца 52, 53); планы сборок —
// PWA доступна, остальные платформы planned.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

interface Milestone {
  id: string;
  version: string;
  title: string;
  icon: string;
  type: string;
  summary: string;
  items: string[];
}

interface BuildPlan {
  platform: string;
  status: string;
  note: string;
}

const roadmap = JSON.parse(
  readFileSync(join(__dirname, '../../prisma/roadmap.json'), 'utf8')
) as { milestones: Milestone[]; buildPlans: BuildPlan[] };

// Календарные даты (ДД.ММ.ГГГГ, ГГГГ-ММ-ДД, год 20xx); версии («v0.9.9»,
// «Android 8.0») датами не считаются. Цены/баллы в публичных текстах запрещены.
const DATE_RE = /\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2}|\b20\d{2}\b/;
const PRICE_RE = /балл|₽|рубл|стоимост/i;

describe('roadmap.json — единый источник планов', () => {
  it('содержит все 4 вехи (MVP1, MVP2, MVP3, v2)', () => {
    expect(roadmap.milestones.map((m) => m.version)).toEqual([
      'MVP1',
      'MVP2',
      'MVP3',
      'v2.0.0',
    ]);
  });

  it('у каждой вехи есть непустые title/summary/items', () => {
    for (const m of roadmap.milestones) {
      expect(m.title.length, m.id).toBeGreaterThan(0);
      expect(m.summary.length, m.id).toBeGreaterThan(0);
      expect(m.items.length, m.id).toBeGreaterThan(0);
    }
  });

  it('в публичных текстах вех нет ожидаемых дат', () => {
    for (const m of roadmap.milestones) {
      const texts = [m.title, m.summary, ...m.items];
      for (const text of texts) {
        expect(DATE_RE.test(text), `${m.id}: ${text}`).toBe(false);
      }
    }
  });

  it('в публичных текстах вех нет цен и баллов', () => {
    for (const m of roadmap.milestones) {
      const texts = [m.title, m.summary, ...m.items];
      for (const text of texts) {
        expect(PRICE_RE.test(text), `${m.id}: ${text}`).toBe(false);
      }
    }
  });

  it('планы сборок: PWA доступна, остальные платформы planned', () => {
    const pwa = roadmap.buildPlans.find((p) => p.platform === 'pwa');
    expect(pwa?.status).toBe('available');
    const native = roadmap.buildPlans.filter((p) => p.platform !== 'pwa');
    expect(native.length).toBe(5);
    for (const p of native) {
      expect(p.status, p.platform).toBe('planned');
    }
  });

  it('в планах сборок нет дат и цен', () => {
    for (const p of roadmap.buildPlans) {
      expect(DATE_RE.test(p.note), p.platform).toBe(false);
      expect(PRICE_RE.test(p.note), p.platform).toBe(false);
    }
  });
});