/** 手書き図形の自動補正と「こすって消す」ジェスチャの判定(純関数)。points は [x, y, 筆圧] の繰り返し */

interface P { x: number; y: number }
export type ShapeKind = 'line' | 'ellipse' | 'rect' | 'triangle' | 'polygon';
export interface ShapeResult { kind: ShapeKind; points: number[] }

const toPts = (a: number[]): P[] => {
  const r: P[] = [];
  for (let i = 0; i + 2 < a.length + 0; i += 3) r.push({ x: a[i], y: a[i + 1] });
  return r;
};
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const pathLen = (p: P[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += dist(p[i - 1], p[i]); return l; };

function bbox(p: P[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const q of p) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function perpDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (!l2) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer–Douglas–Peucker */
export function rdp(p: P[], eps: number): P[] {
  if (p.length < 3) return p.slice();
  const keep = new Array<boolean>(p.length).fill(false);
  keep[0] = keep[p.length - 1] = true;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let md = 0, mi = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perpDist(p[i], p[s], p[e]);
      if (d > md) { md = d; mi = i; }
    }
    if (mi >= 0 && md > eps) { keep[mi] = true; stack.push([s, mi], [mi, e]); }
  }
  return p.filter((_, i) => keep[i]);
}

/** 頂点列を一定間隔で補間(角が丸まらないよう、描画側の平滑化に十分な密度を与える) */
function densify(poly: P[], step = 3): number[] {
  const out: number[] = [];
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i], b = poly[i + 1];
    const n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 0; k < n; k++) out.push(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 0.5);
  }
  const last = poly[poly.length - 1];
  out.push(last.x, last.y, 0.5);
  return out;
}

function ellipsePoly(cx: number, cy: number, a: number, b: number, n = 64): P[] {
  const r: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2 - Math.PI / 2;
    r.push({ x: cx + a * Math.cos(t), y: cy + b * Math.sin(t) });
  }
  return r;
}

/** 図形らしければ補正後の点列を返す。自信がなければ null(元の線をそのまま使う) */
export function recognizeShape(points: number[]): ShapeResult | null {
  const p = toPts(points);
  if (p.length < 6) return null;
  const bb = bbox(p);
  const diag = Math.hypot(bb.w, bb.h);
  if (diag < 40) return null;
  const len = pathLen(p);
  const gap = dist(p[0], p[p.length - 1]);

  // ---- 直線 ----
  if (gap > len * 0.8) {
    if (gap < 60) return null;
    let maxDev = 0;
    for (const q of p) maxDev = Math.max(maxDev, perpDist(q, p[0], p[p.length - 1]));
    if (maxDev <= gap * 0.05 && len <= gap * 1.2) {
      return { kind: 'line', points: densify([p[0], p[p.length - 1]], 4) };
    }
    return null;
  }

  // ---- 閉じた図形 ----
  const closed = gap <= len * 0.2 && len > diag * 1.5;
  if (!closed) return null;

  // 多角形(三角形・四角形)
  const simp = rdp([...p, p[0]], diag * 0.075);
  let verts = simp.slice(0, -1);
  if (verts.length > 1 && dist(verts[0], verts[verts.length - 1]) < diag * 0.1) verts = verts.slice(0, -1);
  if (verts.length === 3 || verts.length === 4) {
    const closedV = [...verts, verts[0]];
    const edges = pathLen(closedV);
    if (len > edges * 0.8 && len < edges * 1.35) {
      if (verts.length === 3) return { kind: 'triangle', points: densify(closedV) };
      // 四角形: 各辺がほぼ水平/垂直なら長方形に整える
      let axis = true;
      for (let i = 0; i < 4; i++) {
        const a = closedV[i], b = closedV[i + 1];
        const ang = Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) % 90;
        if (Math.min(ang, 90 - ang) > 16) axis = false;
      }
      if (axis) {
        const vb = bbox(verts);
        const r: P[] = [{ x: vb.minX, y: vb.minY }, { x: vb.maxX, y: vb.minY }, { x: vb.maxX, y: vb.maxY }, { x: vb.minX, y: vb.maxY }, { x: vb.minX, y: vb.minY }];
        return { kind: 'rect', points: densify(r) };
      }
      return { kind: 'polygon', points: densify(closedV) };
    }
  }

  // 楕円(円)
  const a = bb.w / 2, b = bb.h / 2;
  if (a < 15 || b < 15) return null;
  const cx = bb.minX + a, cy = bb.minY + b;
  let sum = 0, sum2 = 0;
  for (const q of p) {
    const r = Math.hypot((q.x - cx) / a, (q.y - cy) / b);
    sum += r; sum2 += r * r;
  }
  const mean = sum / p.length;
  const sd = Math.sqrt(Math.max(0, sum2 / p.length - mean * mean));
  if (Math.abs(mean - 1) < 0.13 && sd < 0.13) {
    // 縦横比がほぼ1なら真円にする
    const ratio = a / b;
    if (ratio > 0.85 && ratio < 1.18) { const r = (a + b) / 2; return { kind: 'ellipse', points: densify(ellipsePoly(cx, cy, r, r), 3) }; }
    return { kind: 'ellipse', points: densify(ellipsePoly(cx, cy, a, b), 3) };
  }
  return null;
}

/** 往復運動(ジグザグ)の折り返し回数 */
function reversals(vals: number[], thr: number): number {
  let n = 0;
  let dir = 0;
  let ext = vals[0];
  for (const v of vals) {
    if (dir >= 0 && v > ext) { ext = v; if (dir === 0) dir = 1; }
    else if (dir <= 0 && v < ext) { ext = v; if (dir === 0) dir = -1; }
    else if (dir === 1 && ext - v > thr) { n++; dir = -1; ext = v; }
    else if (dir === -1 && v - ext > thr) { n++; dir = 1; ext = v; }
  }
  return n;
}

/** 「こすって消す」ジェスチャ(細かい往復運動)かどうか。戻り値は覆った範囲 */
export function detectScrub(points: number[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  const p = toPts(points);
  if (p.length < 12) return null;
  const bb = bbox(p);
  const diag = Math.hypot(bb.w, bb.h);
  if (diag < 30) return null;
  const len = pathLen(p);
  if (len < diag * 3.5) return null;
  const rx = reversals(p.map((q) => q.x), Math.max(6, bb.w * 0.08));
  const ry = reversals(p.map((q) => q.y), Math.max(6, bb.h * 0.08));
  if (Math.max(rx, ry) < 4) return null;
  // 往復の向きが主軸に沿っていること(円を描く動きは除外)
  if (Math.min(rx, ry) > Math.max(rx, ry) * 0.7 && Math.min(rx, ry) >= 3) return null;
  return { minX: bb.minX, minY: bb.minY, maxX: bb.maxX, maxY: bb.maxY };
}
