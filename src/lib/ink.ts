import type { Stroke } from '../types';
import { uid } from './util';

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

/** 1本のストロークを描画(座標はページ座標。呼び出し側でスケール変換済みとする) */
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, overrideColor?: string) {
  const p = s.points;
  const n = p.length / 3;
  if (!n) return;
  const color = overrideColor ?? s.color;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  if (s.tool === 'marker') {
    ctx.globalAlpha = 0.35;
    ctx.lineCap = 'butt';
    if (n === 1) {
      ctx.fillRect(p[0] - s.width / 2, p[1] - s.width / 2, s.width, s.width);
    } else {
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  ctx.lineCap = 'round';
  const w = (i: number) => s.width * (0.35 + 1.3 * p[i * 3 + 2]);
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], w(0) / 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (n === 2) {
    ctx.lineWidth = (w(0) + w(1)) / 2;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[3], p[4]);
    ctx.stroke();
  } else {
    let mx = (p[0] + p[3]) / 2, my = (p[1] + p[4]) / 2;
    ctx.lineWidth = w(0);
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(mx, my); ctx.stroke();
    for (let i = 1; i < n - 1; i++) {
      const nx = (p[i * 3] + p[(i + 1) * 3]) / 2, ny = (p[i * 3 + 1] + p[(i + 1) * 3 + 1]) / 2;
      ctx.lineWidth = w(i);
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.quadraticCurveTo(p[i * 3], p[i * 3 + 1], nx, ny); ctx.stroke();
      mx = nx; my = ny;
    }
    ctx.lineWidth = w(n - 1);
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(p[(n - 1) * 3], p[(n - 1) * 3 + 1]); ctx.stroke();
  }
  ctx.restore();
}

export function strokeBounds(s: Stroke): Bounds {
  const p = s.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (p[i] < minX) minX = p[i];
    if (p[i] > maxX) maxX = p[i];
    if (p[i + 1] < minY) minY = p[i + 1];
    if (p[i + 1] > maxY) maxY = p[i + 1];
  }
  const h = s.width * 0.9;
  return { minX: minX - h, minY: minY - h, maxX: maxX + h, maxY: maxY + h };
}

export function unionBounds(list: Bounds[], pad = 0): Bounds | null {
  if (!list.length) return null;
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const x of list) {
    b.minX = Math.min(b.minX, x.minX); b.minY = Math.min(b.minY, x.minY);
    b.maxX = Math.max(b.maxX, x.maxX); b.maxY = Math.max(b.maxY, x.maxY);
  }
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
}

/** 点を追加。間隔が空きすぎている場合は補間して密度を保つ(部分消しゴム用) */
export function pushPoint(points: number[], x: number, y: number, p: number, gap = 3) {
  const n = points.length;
  if (n >= 3) {
    const lx = points[n - 3], ly = points[n - 2], lp = points[n - 1];
    const d = Math.hypot(x - lx, y - ly);
    if (d < 0.4) return;
    if (d > gap) {
      const steps = Math.floor(d / gap);
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1);
        points.push(lx + (x - lx) * t, ly + (y - ly) * t, lp + (p - lp) * t);
      }
    }
  }
  points.push(x, y, p);
}

export function pointInPoly(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function insideRatio(s: Stroke, test: (x: number, y: number) => boolean): number {
  const n = s.points.length / 3;
  if (!n) return 0;
  let c = 0;
  for (let i = 0; i < n; i++) if (test(s.points[i * 3], s.points[i * 3 + 1])) c++;
  return c / n;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** 消しゴム。変更が無ければ同じ配列参照を返す */
export function eraseAt(strokes: Stroke[], x: number, y: number, r: number, mode: 'stroke' | 'partial'): Stroke[] {
  let changed = false;
  const out: Stroke[] = [];
  for (const s of strokes) {
    const b = strokeBounds(s);
    const rr = r + s.width / 2;
    if (x < b.minX - r || x > b.maxX + r || y < b.minY - r || y > b.maxY + r) { out.push(s); continue; }
    const p = s.points;
    const n = p.length / 3;
    const hit: boolean[] = new Array(n).fill(false);
    let any = false;
    for (let i = 0; i < n; i++) {
      if (Math.hypot(p[i * 3] - x, p[i * 3 + 1] - y) <= rr) { hit[i] = true; any = true; }
      if (i < n - 1 && segDist(x, y, p[i * 3], p[i * 3 + 1], p[i * 3 + 3], p[i * 3 + 4]) <= rr) {
        hit[i] = true; hit[i + 1] = true; any = true;
      }
    }
    if (!any) { out.push(s); continue; }
    changed = true;
    if (mode === 'stroke') continue;
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 6) out.push({ ...s, id: uid(), points: run });
      run = [];
    };
    for (let i = 0; i < n; i++) {
      if (hit[i]) flush();
      else run.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    }
    flush();
  }
  return changed ? out : strokes;
}

/** 拡大縮小(アンカー基準) + 平行移動 */
export function transformStroke(s: Stroke, sc: number, ax: number, ay: number, dx: number, dy: number): Stroke {
  const pts = s.points.slice();
  for (let i = 0; i < pts.length; i += 3) {
    pts[i] = ax + (pts[i] - ax) * sc + dx;
    pts[i + 1] = ay + (pts[i + 1] - ay) * sc + dy;
  }
  return { ...s, points: pts, width: Math.min(80, Math.max(0.5, s.width * sc)) };
}
