import type { ElementStroke, ElementText, Stroke, StampElement, TextBox } from '../types';
import { uid } from './util';

const P = 0.5;
const tri = (pts: [number, number][]) => pts.flatMap(([x, y]) => [x, y, P]);

function densify(poly: [number, number][], step: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < poly.length - 1; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, P);
  }
  const l = poly[poly.length - 1];
  out.push(l[0], l[1], P);
  return out;
}

const stroke = (points: number[]): ElementStroke => ({ tool: 'pen', color: null, width: 3, points });

/** 既定のエレメント(正方形・正三角形・円・矢印)。color:null は挿入時に現在のペン色を使う */
export const BUILTIN_ELEMENTS: StampElement[] = [
  {
    id: 'builtin-square', name: '正方形', builtin: true, aspect: 1,
    strokes: [stroke(densify([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], 0.02))]
  },
  {
    id: 'builtin-triangle', name: '正三角形', builtin: true, aspect: 1 / 0.8660254,
    strokes: [stroke(densify([[0.5, 0], [1, 1], [0, 1], [0.5, 0]], 0.02))]
  },
  {
    id: 'builtin-circle', name: '円', builtin: true, aspect: 1,
    strokes: [stroke((() => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 72; i++) { const t = (i / 72) * Math.PI * 2 - Math.PI / 2; pts.push([0.5 + 0.5 * Math.cos(t), 0.5 + 0.5 * Math.sin(t)]); }
      return tri(pts);
    })())]
  },
  {
    id: 'builtin-arrow', name: '矢印', builtin: true, aspect: 2.2,
    strokes: [
      stroke(densify([[0, 0.5], [1, 0.5]], 0.01)),
      stroke(densify([[0.8, 0.12], [1, 0.5], [0.8, 0.88]], 0.01))
    ]
  }
];

interface Placed { strokes: Stroke[]; texts: TextBox[] }

/** エレメントをページに配置する。(cx,cy)が中心、size が長辺の長さ(ページ座標) */
export function instantiateElement(el: StampElement, cx: number, cy: number, size: number, penColor: string, penWidth: number): Placed {
  const w = el.aspect >= 1 ? size : size * el.aspect;
  const h = el.aspect >= 1 ? size / el.aspect : size;
  const x0 = cx - w / 2, y0 = cy - h / 2;
  const sc = el.refW ? w / el.refW : 1;
  const strokes: Stroke[] = el.strokes.map((s) => {
    const pts = s.points.slice();
    for (let i = 0; i < pts.length; i += 3) { pts[i] = x0 + pts[i] * w; pts[i + 1] = y0 + pts[i + 1] * h; }
    const width = s.color === null ? penWidth : Math.min(60, Math.max(0.8, s.width * sc));
    return { id: uid(), tool: s.tool, color: s.color ?? penColor, width, points: pts };
  });
  const texts: TextBox[] = (el.texts ?? []).map((t) => ({
    id: uid(), x: x0 + t.x * w, y: y0 + t.y * h, w: Math.max(40, t.w * w), h: Math.max(20, t.h * h), text: t.text,
    fontSize: Math.max(8, Math.round(t.fontSize * sc)), color: t.color, fontFamily: t.fontFamily,
    bold: t.bold, italic: t.italic, underline: t.underline, align: t.align
  }));
  return { strokes, texts };
}

/** 選択中のストローク(+テキスト)から新しいエレメントを作る(0..1に正規化) */
export function captureElement(name: string, strokes: Stroke[], texts: TextBox[] = []): StampElement | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  for (const s of strokes) for (let i = 0; i < s.points.length; i += 3) grow(s.points[i], s.points[i + 1]);
  for (const t of texts) { grow(t.x, t.y); grow(t.x + t.w, t.y + t.h); }
  if (!isFinite(minX)) return null;
  const w = Math.max(8, maxX - minX), h = Math.max(8, maxY - minY);
  const es: ElementStroke[] = strokes.map((s) => {
    const pts = s.points.slice();
    for (let i = 0; i < pts.length; i += 3) { pts[i] = (pts[i] - minX) / w; pts[i + 1] = (pts[i + 1] - minY) / h; }
    return { tool: s.tool, color: s.color, width: s.width, points: pts };
  });
  const et: ElementText[] = texts.map((t) => ({
    x: (t.x - minX) / w, y: (t.y - minY) / h, w: t.w / w, h: t.h / h, text: t.text, fontSize: t.fontSize, color: t.color,
    fontFamily: t.fontFamily, bold: t.bold, italic: t.italic, underline: t.underline, align: t.align
  }));
  return { id: uid(), name, aspect: w / h, refW: w, strokes: es, texts: et.length ? et : undefined };
}
