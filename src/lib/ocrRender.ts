import type { Page, Stroke } from '../types';
import { drawStroke } from './ink';
import { getAssetBlob } from './assets';
import { FONT_CSS } from './util';

export interface Region { x: number; y: number; w: number; h: number }

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  }
  return out;
}

/** 選択範囲を画像(PNG)化。OCR精度のため、背景を含めない場合は黒インクのみで描画する */
export async function renderRegionPng(
  page: Page, region: Region, opts: { includeBg: boolean; onlyIds?: string[] }
): Promise<{ dataUrl: string; base64: string }> {
  const k = Math.max(1, Math.min(3, 1800 / Math.max(region.w, region.h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(region.w * k));
  canvas.height = Math.max(1, Math.round(region.h * k));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k, 0, 0, k, -region.x * k, -region.y * k);
  if (opts.includeBg) {
    const bg = page.background;
    if (bg.kind === 'image') {
      const blob = await getAssetBlob(bg.assetId);
      if (blob) {
        const bmp = await createImageBitmap(blob);
        ctx.drawImage(bmp, bg.x, bg.y, bg.w, bg.h);
        bmp.close();
      }
    }
    for (const t of page.texts) {
      ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.fontSize}px ${FONT_CSS[t.fontFamily]}`;
      ctx.fillStyle = t.color;
      ctx.textBaseline = 'top';
      ctx.textAlign = t.align;
      const lines = wrapLines(ctx, t.text, t.w - 8);
      const ax = t.align === 'left' ? t.x + 4 : t.align === 'center' ? t.x + t.w / 2 : t.x + t.w - 4;
      lines.forEach((ln, i) => ctx.fillText(ln, ax, t.y + 4 + i * t.fontSize * 1.4));
    }
  }
  const ids = opts.onlyIds && opts.onlyIds.length ? new Set(opts.onlyIds) : null;
  const strokes: Stroke[] = page.strokes.filter((s) => (ids ? ids.has(s.id) : true));
  for (const s of strokes) {
    if (!opts.includeBg) {
      if (s.tool === 'marker') continue;
      drawStroke(ctx, s, '#000000');
    } else drawStroke(ctx, s);
  }
  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, base64: dataUrl.split(',')[1] };
}
