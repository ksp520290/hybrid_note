import { db } from '../db';
import type { Flashcard } from '../types';
import { makeCard, schedule, type Grade } from './srs';

/** ノートごとの「復習時刻を過ぎたカード数」 */
export async function dueCountByNotebook(now = Date.now()): Promise<Record<string, number>> {
  const due = await db.cards.where('due').belowOrEqual(now).toArray();
  const m: Record<string, number> = {};
  for (const c of due) m[c.notebookId] = (m[c.notebookId] ?? 0) + 1;
  return m;
}

export async function dueCards(notebookId: string | null, now = Date.now()): Promise<Flashcard[]> {
  const all = await db.cards.where('due').belowOrEqual(now).toArray();
  const list = notebookId ? all.filter((c) => c.notebookId === notebookId) : all;
  return list.sort((a, b) => a.due - b.due);
}

export async function listCards(notebookId: string | null): Promise<Flashcard[]> {
  const list = notebookId ? await db.cards.where('notebookId').equals(notebookId).toArray() : await db.cards.toArray();
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addCards(notebookId: string, items: { front: string; back: string; pageId?: string; source?: 'manual' | 'ai' }[]): Promise<number> {
  const cards = items
    .filter((i) => i.front.trim() && i.back.trim())
    .map((i) => makeCard(notebookId, i.front.trim(), i.back.trim(), { pageId: i.pageId, source: i.source ?? 'manual' }));
  if (cards.length) await db.cards.bulkPut(cards);
  return cards.length;
}

export async function gradeCard(card: Flashcard, g: Grade): Promise<Flashcard> {
  const next = schedule(card, g);
  await db.cards.put(next);
  return next;
}

export const updateCard = (c: Flashcard) => db.cards.put(c);
export const deleteCard = (id: string) => db.cards.delete(id);
