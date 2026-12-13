import type { Notebook, Page } from '../types';
import { getToc } from './toc';

export interface Hit {
  kind: 'text' | 'toc';
  pageId: string;
  /** kind === 'text' のときヒットしたテキストボックスID */
  textId?: string;
  /** 1始まりのページ番号 */
  pageNo: number;
  snippet: string;
}

const norm = (s: string) => s.normalize('NFKC').toLowerCase();

/** ヒット位置の前後を切り出した表示用スニペット */
function makeSnippet(text: string, pos: number, len: number): string {
  const flat = text.replace(/\s+/g, ' ');
  const start = Math.max(0, pos - 12);
  const end = Math.min(flat.length, pos + len + 28);
  return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
}

/** ノート内検索: 目次タイトル + 各ページのテキストボックス。ページ順に並べて返す */
export function searchNotebook(nb: Notebook, pages: Record<string, Page> | Page[], query: string): Hit[] {
  const q = norm(query.trim());
  if (!q) return [];
  const byId = (id: string): Page | undefined =>
    Array.isArray(pages) ? pages.find((p) => p.id === id) : pages[id];
  const hits: Hit[] = [];

  const toc = getToc(nb);
  for (const it of toc.items) {
    const no = nb.pageIds.indexOf(it.pageId) + 1;
    if (no === 0) continue;
    const pos = norm(it.title).indexOf(q);
    if (pos >= 0) hits.push({ kind: 'toc', pageId: it.pageId, pageNo: no, snippet: makeSnippet(it.title, pos, q.length) });
  }

  nb.pageIds.forEach((pid, i) => {
    const page = byId(pid);
    if (!page) return;
    for (const t of page.texts) {
      const pos = norm(t.text).indexOf(q);
      if (pos >= 0) hits.push({ kind: 'text', pageId: pid, textId: t.id, pageNo: i + 1, snippet: makeSnippet(t.text, pos, q.length) });
    }
  });

  return hits.sort((a, b) => a.pageNo - b.pageNo || (a.kind === b.kind ? 0 : a.kind === 'toc' ? -1 : 1));
}
