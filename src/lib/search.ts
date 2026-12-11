import type { Notebook, Page } from '../types';
import { getToc } from './toc';

export interface Hit { kind: 'text' | 'toc'; pageId: string; pageNo: number; textId?: string; snippet: string }
const norm = (s: string) => s.normalize('NFKC').toLowerCase();

/** ノート内検索: テキストボックスの文章 + 目次タイトルを横断 */
export function searchNotebook(nb: Notebook, pages: Record<string, Page>, q: string, limit = 200): Hit[] {
  const nq = norm(q.trim());
  if (!nq) return [];
  const out: Hit[] = [];
  const no = (id: string) => nb.pageIds.indexOf(id) + 1;
  for (const it of getToc(nb).items) {
    if (no(it.pageId) > 0 && norm(it.title).includes(nq)) out.push({ kind: 'toc', pageId: it.pageId, pageNo: no(it.pageId), snippet: it.title });
  }
  for (const id of nb.pageIds) {
    for (const t of pages[id]?.texts ?? []) {
      const flat = t.text.replace(/\s+/g, ' ');
      const i = norm(flat).indexOf(nq);
      if (i < 0) continue;
      out.push({ kind: 'text', pageId: id, pageNo: no(id), textId: t.id, snippet: (i > 12 ? '…' : '') + flat.slice(Math.max(0, i - 12), i + nq.length + 28) });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
