import type { Notebook, Page, TocDesign, TocSettings } from '../types';
import { FONT_CSS, clamp } from './util';

export const defaultToc = (): TocSettings => ({ title: '目次', design: 'dots', items: [] });
export const getToc = (nb: Notebook | null | undefined): TocSettings => nb?.settings?.toc ?? defaultToc();
export const isTocPage = (p?: Page | null): boolean => !!p && p.extra?.toc === true;

export const TOC_DESIGNS: { key: TocDesign; label: string }[] = [
  { key: 'simple', label: 'シンプル' },
  { key: 'ruled', label: '罫線' },
  { key: 'dots', label: 'ドットリーダー' }
];

export interface TocRow { id: string; title: string; no: number; y: number; h: number; broken: boolean }
export interface TocLayout {
  left: number; right: number; titleY: number; titleSize: number; fs: number;
  rows: TocRow[]; hidden: number; noteY: number;
}

/** 目次ページのレイアウト計算 (画面表示とPDF/PNG出力で共用)。ページ番号は pageIds から毎回計算するので、
 *  ページの挿入・複製・削除・並び替えに自動追従する。 */
export function layoutToc(W: number, H: number, toc: TocSettings, pageIds: string[]): TocLayout {
  const left = Math.round(W * 0.1), right = W - left;
  const titleSize = Math.round(W * 0.045), titleY = Math.round(H * 0.06);
  const start = titleY + titleSize + 36;
  const bottom = H - Math.round(H * 0.07);
  const avail = Math.max(0, bottom - start);
  const n = toc.items.length;
  const rowH = clamp(Math.floor(avail / Math.max(n, 1)), 26, 44);
  const maxRows = Math.max(0, Math.floor(avail / rowH));
  const rows: TocRow[] = toc.items.slice(0, maxRows).map((it, i) => {
    const no = pageIds.indexOf(it.pageId) + 1;
    return { id: it.id, title: it.title, no, y: start + i * rowH, h: rowH, broken: no === 0 };
  });
  return { left, right, titleY, titleSize, fs: rowH >= 40 ? 20 : Math.round(rowH * 0.5), rows, hidden: n - rows.length, noteY: bottom + 6 };
}

export function hitTocRow(L: TocLayout, x: number, y: number): TocRow | null {
  if (x < L.left - 12 || x > L.right + 12) return null;
  return L.rows.find((r) => y >= r.y && y < r.y + r.h) ?? null;
}

function fit(ctx: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (ctx.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

/** 目次ページをCanvasへ描画 (合成PDF・PNG出力用) */
export function drawTocCanvas(ctx: CanvasRenderingContext2D, W: number, H: number, toc: TocSettings, pageIds: string[]) {
  const L = layoutToc(W, H, toc, pageIds);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#111827';
  ctx.font = `700 ${L.titleSize}px ${FONT_CSS.gothic}`;
  ctx.textAlign = 'left';
  ctx.fillText(toc.title, L.left, L.titleY + L.titleSize / 2);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(L.left, L.titleY + L.titleSize + 14, L.right - L.left, 2);
  ctx.font = `400 ${L.fs}px ${FONT_CSS.gothic}`;
  for (const r of L.rows) {
    const cy = r.y + r.h / 2;
    const noText = r.broken ? '—' : String(r.no);
    const noW = Math.max(28, ctx.measureText(noText).width);
    const maxTitle = L.right - L.left - noW - 16;
    const title = fit(ctx, r.title || '(無題)', maxTitle);
    ctx.fillStyle = r.broken ? '#94a3b8' : '#111827';
    ctx.textAlign = 'left';
    ctx.fillText(title, L.left, cy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111827';
    ctx.fillText(noText, L.right, cy);
    if (toc.design === 'ruled') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(L.left, r.y + r.h - 1, L.right - L.left, 1);
    } else if (toc.design === 'dots') {
      ctx.textAlign = 'left';
      const x0 = L.left + ctx.measureText(title).width + 10;
      const x1 = L.right - noW - 8;
      ctx.fillStyle = '#94a3b8';
      for (let x = x0; x < x1; x += 7) {
        ctx.beginPath(); ctx.arc(x, cy + L.fs * 0.35, 1.1, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (L.hidden > 0) {
    ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'left'; ctx.font = `400 12px ${FONT_CSS.gothic}`;
    ctx.fillText(`…ほか ${L.hidden} 件(サイドバーの目次で確認)`, L.left, L.noteY + 8);
  }
  ctx.restore();
}

/** 目次項目の初期タイトル: ページ最初のテキスト or 「ページN」 */
export function suggestTitle(page: Page | undefined, no: number): string {
  const t = page?.texts.map((x) => x.text.trim().split('\n')[0]).find((x) => x);
  return t ? t.slice(0, 24) : `ページ ${no}`;
}
