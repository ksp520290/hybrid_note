import type { Flashcard } from '../types';

/** 4段階の自己評価。0=もう一度 / 1=難しい / 2=普通 / 3=簡単 */
export type Grade = 0 | 1 | 2 | 3;
export const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: 0, label: 'もう一度', cls: 'bg-red-600 hover:bg-red-700' },
  { g: 1, label: '難しい', cls: 'bg-orange-500 hover:bg-orange-600' },
  { g: 2, label: '普通', cls: 'bg-blue-600 hover:bg-blue-700' },
  { g: 3, label: '簡単', cls: 'bg-green-600 hover:bg-green-700' }
];

export const DAY = 86_400_000;
const RELEARN_MS = 10 * 60_000;
const MIN_EASE = 1.3;

export function makeCard(notebookId: string, front: string, back: string, extra?: Partial<Flashcard>): Flashcard {
  const now = Date.now();
  return {
    id: (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : Math.random().toString(36).slice(2) + now.toString(36),
    notebookId, front, back, createdAt: now, due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, source: 'manual', ...extra
  };
}

/** 評価に応じた次回の状態を返す(SM-2 を簡略化)。純関数 */
export function schedule(c: Flashcard, g: Grade, now = Date.now()): Flashcard {
  if (g === 0) {
    return { ...c, reps: 0, lapses: c.lapses + 1, interval: 0, ease: Math.max(MIN_EASE, c.ease - 0.2), due: now + RELEARN_MS };
  }
  const reps = c.reps + 1;
  let ease = c.ease;
  let interval: number;
  if (g === 1) {
    interval = Math.max(1, Math.round(Math.max(c.interval, 1) * 1.2));
    ease = Math.max(MIN_EASE, ease - 0.15);
  } else if (g === 2) {
    interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.round(Math.max(c.interval, 1) * ease);
  } else {
    interval = reps === 1 ? 3 : reps === 2 ? 6 : Math.round(Math.max(c.interval, 1) * ease * 1.3);
    ease += 0.15;
  }
  interval = Math.max(1, Math.min(interval, 3650));
  return { ...c, reps, ease, interval, due: now + interval * DAY };
}

/** ボタンに表示する「次回までの目安」 */
export function intervalLabel(c: Flashcard, g: Grade, now = Date.now()): string {
  const n = schedule(c, g, now);
  const ms = n.due - now;
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))}分後`;
  if (ms < DAY) return `${Math.round(ms / 3_600_000)}時間後`;
  const d = Math.round(ms / DAY);
  if (d < 30) return `${d}日後`;
  if (d < 365) return `約${Math.round(d / 30)}か月後`;
  return `約${(d / 365).toFixed(1)}年後`;
}

export const isDue = (c: Flashcard, now = Date.now()) => c.due <= now;
