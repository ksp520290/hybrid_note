import type { Notebook, Page, Template } from '../types';
import { getAssetBlob } from './assets';
import { drawStroke } from './ink';
import { drawTocCanvas, getToc, isTocPage } from './toc';
import { FONT_CSS, bytesToBlob } from './util';

function drawTemplate(ctx: CanvasRenderingContext2D, t: Template, W: number, H: number) {
  if (t === 'ruled') {
    ctx.fillStyle = '#bfd0e6';
    for (let y = 23; y < H; y += 32) ctx.fillRect(0, y, W, 1);
    ctx.fillStyle = '#f0a8a8';
    ctx.fillRect(72, 0, 1, H);
  } else if (t === 'ruledDot') {
    ctx.fillStyle = '#9aa5b5';
    for (let y = 21; y < H; y += 32) ctx.fillRect(0, y, W, 1);
    ctx.fillStyle = '#1f2937';
    for (let y = 21.5; y < H; y += 32) for (let x = 16; x < W; x += 32) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
  } else if (t === 'grid') {
    ctx.fillStyle = '#d5deea';
    for (let x = 0; x < W; x += 24) ctx.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 24) ctx.fillRect(0, y, W, 1);
  } else if (t === 'dot') {
    ctx.fillStyle = '#94a3b8';
    for (let x = 12; x < W; x += 24) for (let y = 12; y < H; y += 24) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); }
  }
}

/** textarea の折り返し(英単語は単語単位・日本語は文字単位)に近い折り返し */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  const w = (s: string) => ctx.measureText(s).width;
  for (const para of text.split('\n')) {
    const tokens = para.match(/[\x21-\x7E]+|\s|[^\x21-\x7E\s]/gu) ?? [];
    let line = '';
    const push = (tk: string) => {
      if (!line || w(line + tk) <= maxW) { line += tk; return; }
      out.push(line.trimEnd()); line = /^\s$/.test(tk) ? '' : tk;
    };
    for (const tk of tokens) {
      if (w(tk) > maxW) {
        for (const ch of tk) push(ch);
      } else push(tk);
    }
    out.push(line);
  }
  return out;
}

/** 3層(背景→テキスト→手書き)を1枚のCanvasへ合成する。元データ(IndexedDB)には一切触れない。 */
export async function renderPageCanvas(page: Page, nb: Notebook, scale: number, withTapes = false): Promise<HTMLCanvasElement> {
  const { width: W, height: H } = nb.paper;
  const s = Math.min(scale, Math.sqrt(12e6 / (W * H))); // iOS等のCanvas面積上限対策
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * s);
  canvas.height = Math.round(H * s);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(s, s);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  try { await document.fonts?.ready; } catch { /* noop */ }

  // 第1層: 背景
  const bg = page.background;
  if (bg.kind === 'image') {
    const blob = await getAssetBlob(bg.assetId);
    if (blob) {
      const bmp = await createImageBitmap(blob);
      ctx.drawImage(bmp, bg.x, bg.y, bg.w, bg.h);
      bmp.close();
    }
  } else drawTemplate(ctx, bg.template, W, H);
  if (isTocPage(page)) drawTocCanvas(ctx, W, H, getToc(nb), nb.pageIds);

  // 第2層: テキスト
  for (const t of page.texts) {
    ctx.save();
    ctx.beginPath(); ctx.rect(t.x, t.y, t.w, Math.max(t.h, 1)); // はみ出しはDOM表示(overflow hidden)に合わせて切る
    if (t.h >= t.fontSize * 1.4) ctx.clip();
    ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700' : '400'} ${t.fontSize}px ${FONT_CSS[t.fontFamily]}`;
    ctx.fillStyle = t.color; ctx.textBaseline = 'middle'; ctx.textAlign = t.align;
    const lh = t.lineH ?? t.fontSize * 1.4;
    const ax = t.align === 'left' ? t.x + 4 : t.align === 'center' ? t.x + t.w / 2 : t.x + t.w - 4;
    wrapText(ctx, t.text, t.w - 8).forEach((ln, i) => {
      const cy = t.y + 4 + (i + 0.5) * lh;
      ctx.fillText(ln, ax, cy);
      if (t.underline && ln) {
        const lw = ctx.measureText(ln).width;
        const x0 = t.align === 'left' ? ax : t.align === 'center' ? ax - lw / 2 : ax - lw;
        ctx.fillRect(x0, cy + t.fontSize * 0.42, lw, Math.max(1, t.fontSize / 16));
      }
    });
    ctx.restore();
  }

  // 第3層: ベクター手書き
  for (const st of page.strokes) drawStroke(ctx, st);

  // 暗記用: マスキングテープを隠した状態で重ねる(オプション)
  if (withTapes) for (const tp of page.tapes ?? []) { ctx.fillStyle = tp.color; ctx.fillRect(tp.x, tp.y, tp.w, tp.h); }
  return canvas;
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('画像の生成に失敗しました'))), type, q));

export async function exportPagePng(page: Page, nb: Notebook, scale = 2, withTapes = false): Promise<Blob> {
  const c = await renderPageCanvas(page, nb, scale, withTapes);
  const b = await toBlob(c, 'image/png');
  c.width = c.height = 0;
  return b;
}

export interface PdfOpts { scale: number; withTapes?: boolean; onProgress?: (done: number, total: number) => void; signal?: AbortSignal }

/** 3層合成PDF。ページごとに合成画像をPDFページへ埋め込む(pdf-lib) */
export async function exportPdf(nb: Notebook, pages: Record<string, Page>, ids: string[], o: PdfOpts): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(nb.title); pdf.setCreator('Hybrid Note'); pdf.setProducer('Hybrid Note');
  const pw = nb.paper.width * 0.75, ph = nb.paper.height * 0.75; // CSS px → pt
  let n = 0;
  for (const id of ids) {
    if (o.signal?.aborted) throw new DOMException('中止しました', 'AbortError');
    const page = pages[id];
    if (!page) continue;
    const c = await renderPageCanvas(page, nb, o.scale, o.withTapes);
    const jpg = page.background.kind === 'image';
    const blob = await toBlob(c, jpg ? 'image/jpeg' : 'image/png', 0.92);
    c.width = c.height = 0;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const img = jpg ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
    pdf.addPage([pw, ph]).drawImage(img, { x: 0, y: 0, width: pw, height: ph });
    o.onProgress?.(++n, ids.length);
    await new Promise((r) => setTimeout(r, 0)); // UIを固めない
  }
  if (!n) throw new Error('出力するページがありません');
  return bytesToBlob(await pdf.save(), 'application/pdf');
}
