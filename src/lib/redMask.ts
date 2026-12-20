import type { Notebook, Page, RedSource, Tape } from '../types';
import { strokeBounds, type Bounds } from './ink';
import { wrapText } from './export';
import { FONT_CSS, uid } from './util';

/** 色文字列(#rgb / #rrggbb / rgb()) → [r,g,b] (0-255)。解釈できなければ null */
export function parseColor(c: string): [number, number, number] | null {
  const s = c.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return [...m[1]].map((h) => parseInt(h + h, 16)) as [number, number, number];
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
  m = s.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

/** 「赤い文字」かどうか(色相が赤付近で、彩度・明度が十分にあるもの)。ピンクや茶色は除外する */
export function isRedColor(c: string): boolean {
  const rgb = parseColor(c);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return false;
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  const hueOk = h <= 14 || h >= 346;
  return hueOk && s >= 0.5 && l >= 0.22 && l <= 0.68;
}

export interface Rect { x: number; y: number; w: number; h: number }

let measureCtx: CanvasRenderingContext2D | null = null;
function ctx2d(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  return measureCtx;
}

/** テキストボックス内の赤文字: 行ごとの矩形(実際に文字がある範囲)を返す */
export function detectRedText(page: Page): Rect[] {
  const ctx = ctx2d();
  const out: Rect[] = [];
  for (const t of page.texts) {
    if (!t.text.trim() || !isRedColor(t.color)) continue;
    const lh = t.fontSize * 1.4;
    if (!ctx) { out.push({ x: t.x, y: t.y, w: t.w, h: t.h }); continue; }
    ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700' : '400'} ${t.fontSize}px ${FONT_CSS[t.fontFamily]}`;
    wrapText(ctx, t.text, t.w - 8).forEach((ln, i) => {
      if (!ln.trim()) return;
      const lw = Math.min(t.w - 8, ctx.measureText(ln).width);
      const x0 = t.align === 'left' ? t.x + 4 : t.align === 'center' ? t.x + t.w / 2 - lw / 2 : t.x + t.w - 4 - lw;
      out.push({ x: x0 - 3, y: t.y + 4 + i * lh + 1, w: lw + 6, h: lh - 2 });
    });
  }
  return out;
}

/** 手書き(ペン)の赤い線: 近接する線をまとめて矩形にする */
export function detectRedInk(page: Page): Rect[] {
  const boxes: Bounds[] = page.strokes.filter((s) => s.tool === 'pen' && isRedColor(s.color)).map(strokeBounds);
  const near = (a: Bounds, b: Bounds, g: number) => a.minX - g <= b.maxX && b.minX - g <= a.maxX && a.minY - g <= b.maxY && b.minY - g <= a.maxY;
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (near(boxes[i], boxes[j], 6)) {
          const a = boxes[i], b = boxes[j];
          boxes[i] = { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
          boxes.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }
  return boxes.map((b) => ({ x: b.minX - 2, y: b.minY - 2, w: b.maxX - b.minX + 4, h: b.maxY - b.minY + 4 }));
}

/** 赤文字の検知対象の定義表。新しい対象(画像内の赤など)を足すときはここに1項目追加し、型 RedSource にも追加する */
export interface RedDetector { key: RedSource; label: string; note?: string; available: boolean; detect: (page: Page) => Rect[] }
export const DETECTORS: RedDetector[] = [
  { key: 'text', label: 'テキストボックス内の赤文字', available: true, detect: detectRedText },
  { key: 'ink', label: '手書き(ペン)の赤い線', available: true, detect: detectRedInk },
  { key: 'image', label: 'PDF・画像背景内の赤文字', note: '今後対応予定', available: false, detect: () => [] }
];

export const DEFAULT_RED_SOURCES: RedSource[] = ['text'];
export const AUTO_TAPE_COLOR = '#fdba74';
export const MANUAL_TAPE_COLORS = ['#fde047', '#fdba74', '#86efac', '#7dd3fc', '#f9a8d4', '#cbd5e1'];

export function getRedSources(nb: Notebook | null | undefined): RedSource[] {
  return nb?.settings?.redMask?.sources ?? DEFAULT_RED_SOURCES;
}

/** ページ内の赤文字をテープ(auto)にして返す。既存の自動テープは置き換え、手動テープは残す */
export function buildAutoTapes(page: Page, sources: RedSource[]): Tape[] {
  const rects: Rect[] = [];
  for (const d of DETECTORS) if (d.available && sources.includes(d.key)) rects.push(...d.detect(page));
  const manual = (page.tapes ?? []).filter((t) => !t.auto);
  const auto: Tape[] = rects.map((r) => ({ id: uid(), x: r.x, y: r.y, w: r.w, h: r.h, color: AUTO_TAPE_COLOR, auto: true }));
  return [...manual, ...auto];
}
