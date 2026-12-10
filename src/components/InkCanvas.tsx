import { useLayoutEffect, useRef } from 'react';
import { EMPTY_SEL, useEditor, type Tool } from '../store/editor';
import type { Stroke } from '../types';
import {
  drawStroke, eraseAt, insideRatio, pointInPoly, pushPoint, strokeBounds, transformStroke, unionBounds, type Bounds
} from '../lib/ink';
import { uid } from '../lib/util';

const EMPTY: Stroke[] = [];

interface Props { pageId: string; W: number; H: number; scale: number; interactive: boolean }
type Xf = { kind: 'move' | 'scale'; sx: number; sy: number; b: Bounds; ids: Set<string>; base: Stroke[] };

/** 第3層: 手書きレイヤー。ベクターのストロークをキャンバスに描画(拡大時は高解像度で再描画) */
export function InkCanvas({ pageId, W, H, scale, interactive }: Props) {
  const strokes = useEditor((s) => s.pages[pageId]?.strokes ?? EMPTY);
  const tool = useEditor((s) => s.tool);
  const adjust = useEditor((s) => s.adjustMode);
  const selection = useEditor((s) => s.selection);

  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const override = useRef<Stroke[] | null>(null);
  const cur = useRef<Stroke | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const lasso = useRef<number[] | null>(null);
  const rect = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const op = useRef<{ t: Tool; pointerType: string } | null>(null);
  const xf = useRef<Xf | null>(null);

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const k = Math.min(scale * dpr, 4096 / Math.max(W, H));
  const cw = Math.max(1, Math.round(W * k));
  const ch = Math.max(1, Math.round(H * k));
  const px = 1 / scale;
  const canDraw = interactive && !adjust && (tool === 'pen' || tool === 'marker' || tool === 'eraser' || tool === 'select');
  const selActive = interactive && tool === 'select' && selection.pageId === pageId && selection.strokeIds.length > 0;

  const selBounds = (list: Stroke[]): Bounds | null => {
    if (!selActive) return null;
    const ids = new Set(selection.strokeIds);
    return unionBounds(list.filter((s) => ids.has(s.id)).map(strokeBounds), 6 * px);
  };

  const redrawBase = () => {
    const c = baseRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    for (const s of override.current ?? strokes) drawStroke(ctx, s);
  };

  const drawLive = () => {
    const c = liveRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (cur.current) drawStroke(ctx, cur.current);
    const b = selBounds(override.current ?? strokes);
    if (b) {
      ctx.save();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.5 * px;
      ctx.setLineDash([6 * px, 4 * px]);
      ctx.strokeRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      const hs = 14 * px;
      ctx.fillRect(b.maxX - hs / 2, b.maxY - hs / 2, hs, hs);
      ctx.strokeRect(b.maxX - hs / 2, b.maxY - hs / 2, hs, hs);
      ctx.restore();
    }
    if (lasso.current && lasso.current.length >= 4) {
      ctx.save();
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([5 * px, 4 * px]);
      ctx.beginPath();
      const l = lasso.current;
      ctx.moveTo(l[0], l[1]);
      for (let i = 2; i < l.length; i += 2) ctx.lineTo(l[i], l[i + 1]);
      ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
    if (rect.current) {
      const r = rect.current;
      ctx.save();
      ctx.strokeStyle = '#2563eb'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([5 * px, 4 * px]);
      ctx.fillStyle = 'rgba(37,99,235,0.08)';
      ctx.fillRect(Math.min(r.x0, r.x1), Math.min(r.y0, r.y1), Math.abs(r.x1 - r.x0), Math.abs(r.y1 - r.y0));
      ctx.strokeRect(Math.min(r.x0, r.x1), Math.min(r.y0, r.y1), Math.abs(r.x1 - r.x0), Math.abs(r.y1 - r.y0));
      ctx.restore();
    }
    if (hover.current && tool === 'eraser' && !op.current?.t) {
      ctx.save();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1.2 * px;
      ctx.beginPath();
      ctx.arc(hover.current.x, hover.current.y, useEditor.getState().eraserSize / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };

  useLayoutEffect(() => {
    override.current = null;
    redrawBase();
    drawLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, cw, ch, selection, tool, adjust]);

  const pt = (cx: number, cy: number) => {
    const r = liveRef.current!.getBoundingClientRect();
    return { x: (cx - r.left) / scale, y: (cy - r.top) / scale };
  };
  const latest = () => useEditor.getState().pages[pageId]?.strokes ?? EMPTY;

  const erase = (x: number, y: number) => {
    const st = useEditor.getState();
    const base = override.current ?? latest();
    const next = eraseAt(base, x, y, st.eraserSize / 2, st.eraserMode);
    if (next !== base) { override.current = next; redrawBase(); }
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = useEditor.getState();
    const t: Tool = e.pointerType === 'pen' && (e.buttons & 32) ? 'eraser' : st.tool;
    if (t !== 'pen' && t !== 'marker' && t !== 'eraser' && t !== 'select') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = pt(e.clientX, e.clientY);
    const p = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    op.current = { t, pointerType: e.pointerType };
    if (t === 'pen' || t === 'marker') {
      cur.current = { id: uid(), tool: t, color: st.colors[t], width: st.widths[t], points: [x, y, t === 'pen' ? p : 0.5] };
    } else if (t === 'eraser') {
      hover.current = { x, y };
      erase(x, y);
    } else {
      const list = override.current ?? latest();
      const b = selBounds(list);
      if (b) {
        const hs = 16 * px;
        const ids = new Set(selection.strokeIds);
        if (Math.abs(x - b.maxX) < hs && Math.abs(y - b.maxY) < hs) xf.current = { kind: 'scale', sx: x, sy: y, b, ids, base: list };
        else if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) xf.current = { kind: 'move', sx: x, sy: y, b, ids, base: list };
      }
      if (!xf.current) {
        st.setSelection({ ...EMPTY_SEL, pageId });
        if (st.selectMode === 'lasso') lasso.current = [x, y];
        else rect.current = { x0: x, y0: y, x1: x, y1: y };
      }
    }
    drawLive();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || e.pointerType === 'touch') return;
    const o = op.current;
    if (!o) {
      if (canDraw && tool === 'eraser') { hover.current = pt(e.clientX, e.clientY); drawLive(); }
      return;
    }
    const native = e.nativeEvent;
    const co = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const list: PointerEvent[] = co.length ? co : [native];
    for (const ev of list) {
      const { x, y } = pt(ev.clientX, ev.clientY);
      const p = ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5;
      if (o.t === 'pen' && cur.current) pushPoint(cur.current.points, x, y, p);
      else if (o.t === 'marker' && cur.current) pushPoint(cur.current.points, x, y, 0.5);
      else if (o.t === 'eraser') { hover.current = { x, y }; erase(x, y); }
      else if (o.t === 'select') {
        if (xf.current) {
          const f = xf.current;
          let fn: (s: Stroke) => Stroke;
          if (f.kind === 'move') {
            const dx = x - f.sx, dy = y - f.sy;
            fn = (s) => transformStroke(s, 1, 0, 0, dx, dy);
          } else {
            const bw = f.b.maxX - f.b.minX, bh = f.b.maxY - f.b.minY;
            const sc = Math.max(0.1, ((x - f.b.minX) * bw + (y - f.b.minY) * bh) / (bw * bw + bh * bh));
            fn = (s) => transformStroke(s, sc, f.b.minX, f.b.minY, 0, 0);
          }
          override.current = f.base.map((s) => (f.ids.has(s.id) ? fn(s) : s));
          redrawBase();
        } else if (lasso.current) lasso.current.push(x, y);
        else if (rect.current) { rect.current.x1 = x; rect.current.y1 = y; }
      }
    }
    drawLive();
  };

  const onUp = () => {
    const o = op.current;
    if (!o) return;
    op.current = null;
    const st = useEditor.getState();
    const now = latest();
    if (cur.current) {
      const s = cur.current;
      cur.current = null;
      // マウスのクリックだけ(1点)の線は破棄 (ダブルクリックでのテキスト作成を妨げない)。ペンの点は有効
      if (s.points.length >= 6 || o.pointerType === 'pen') st.setStrokes(pageId, [...now, s]);
    } else if (o.t === 'eraser') {
      if (override.current && override.current !== now) st.setStrokes(pageId, override.current);
      else override.current = null;
    } else if (o.t === 'select') {
      if (xf.current) {
        if (override.current) st.setStrokes(pageId, override.current);
        xf.current = null;
      } else if (lasso.current) {
        const poly = lasso.current;
        lasso.current = null;
        if (poly.length >= 6) {
          const ids = now.filter((s) => insideRatio(s, (x, y) => pointInPoly(x, y, poly)) >= 0.5).map((s) => s.id);
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          for (let i = 0; i < poly.length; i += 2) {
            minX = Math.min(minX, poly[i]); maxX = Math.max(maxX, poly[i]);
            minY = Math.min(minY, poly[i + 1]); maxY = Math.max(maxY, poly[i + 1]);
          }
          st.setSelection({ pageId, strokeIds: ids, region: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, textId: null });
        }
      } else if (rect.current) {
        const r = rect.current;
        rect.current = null;
        const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1), y0 = Math.min(r.y0, r.y1), y1 = Math.max(r.y0, r.y1);
        if (x1 - x0 > 3 && y1 - y0 > 3) {
          const ids = now.filter((s) => insideRatio(s, (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1) >= 0.5).map((s) => s.id);
          st.setSelection({ pageId, strokeIds: ids, region: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, textId: null });
        }
      }
    }
    drawLive();
  };

  const style = { width: W * scale, height: H * scale } as const;
  return (
    <>
      <canvas ref={baseRef} width={cw} height={ch} className="pointer-events-none absolute left-0 top-0" style={style} />
      {interactive && (
        <canvas
          ref={liveRef} width={cw} height={ch} className="absolute left-0 top-0"
          style={{ ...style, touchAction: 'none', pointerEvents: canDraw ? 'auto' : 'none', cursor: tool === 'select' ? 'crosshair' : tool === 'eraser' ? 'none' : 'crosshair' }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onPointerLeave={() => { if (!op.current) { hover.current = null; drawLive(); } }}
        />
      )}
    </>
  );
}
