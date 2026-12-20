import { useEffect, useLayoutEffect, useRef } from 'react';
import { EMPTY_SEL, useEditor, type Tool } from '../store/editor';
import { usePrefs } from '../store/prefs';
import { toolEnabled } from '../lib/features';
import type { Stroke } from '../types';
import {
  drawStroke, eraseAt, insideRatio, pointInPoly, pushPoint, strokeBounds, transformStroke, unionBounds, type Bounds
} from '../lib/ink';
import { detectScrub, recognizeShape } from '../lib/shape';
import { uid } from '../lib/util';

const EMPTY: Stroke[] = [];
const INK_TOOLS: Tool[] = ['pen', 'marker', 'eraser', 'select', 'stamp'];
const LONG_PRESS_MS = 650;
/** 図形補正: ペン先を止めてからこの時間で整形する */
const HOLD_SNAP_MS = 500;
/** レーザーの残像が消えるまでの時間 */
const LASER_FADE_MS = 2500;

/** 直近にペン(pen)の入力があった時刻。ペン使用中の手のひら(palm)誤検知を無視するために使う */
let lastPenAt = 0;

interface Props { pageId: string; W: number; H: number; scale: number; interactive: boolean }
type Xf = { kind: 'move' | 'scale'; sx: number; sy: number; b: Bounds; ids: Set<string>; base: Stroke[] };
interface OpState { t: Tool; pointerType: string; pid: number; cancelled?: boolean; sx: number; sy: number; moved: boolean; cx: number; cy: number; hx: number; hy: number; snapped?: boolean }

/** 第3層: 手書きレイヤー。ベクターのストロークをキャンバスに描画(拡大時は高解像度で再描画) */
export function InkCanvas({ pageId, W, H, scale, interactive }: Props) {
  const strokes = useEditor((s) => s.pages[pageId]?.strokes ?? EMPTY);
  const tool = useEditor((s) => s.tool);
  const adjust = useEditor((s) => s.adjustMode);
  const selection = useEditor((s) => s.selection);
  const layer = useEditor((s) => s.layer);
  const showInk = useEditor((s) => s.showInk);

  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const override = useRef<Stroke[] | null>(null);
  const cur = useRef<Stroke | null>(null);
  const hover = useRef<{ x: number; y: number } | null>(null);
  const laser = useRef<{ x: number; y: number } | null>(null);
  const lasso = useRef<number[] | null>(null);
  const rect = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const op = useRef<OpState | null>(null);
  const xf = useRef<Xf | null>(null);
  const lp = useRef<number | undefined>(undefined);
  const hold = useRef<number | undefined>(undefined);
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const raf = useRef(0);
  const drawLiveRef = useRef<() => void>(() => undefined);

  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const k = Math.min(scale * dpr, 4096 / Math.max(W, H));
  const cw = Math.max(1, Math.round(W * k));
  const ch = Math.max(1, Math.round(H * k));
  const px = 1 / scale;
  const canDraw = interactive && !adjust && layer !== 'text' && showInk && INK_TOOLS.includes(tool);
  const laserOn = interactive && tool === 'laser';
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
    // レーザーポインター: 赤い光の軌跡(残像は数秒で消える)だけを表示。書き込みはしない
    if (tool === 'laser') {
      const now = Date.now();
      const tr = trail.current;
      while (tr.length && now - tr[0].t > LASER_FADE_MS) tr.shift();
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 1; i < tr.length; i++) {
        const al = 1 - (now - tr[i].t) / LASER_FADE_MS;
        if (al <= 0 || tr[i].t - tr[i - 1].t > 250) continue; // 長く止まった後の飛びは線でつながない
        ctx.strokeStyle = `rgba(255,40,40,${(al * 0.35).toFixed(3)})`;
        ctx.lineWidth = (6 + 8 * al) * px;
        ctx.beginPath(); ctx.moveTo(tr[i - 1].x, tr[i - 1].y); ctx.lineTo(tr[i].x, tr[i].y); ctx.stroke();
        ctx.strokeStyle = `rgba(255,70,70,${(al * 0.9).toFixed(3)})`;
        ctx.lineWidth = (2 + 3 * al) * px;
        ctx.beginPath(); ctx.moveTo(tr[i - 1].x, tr[i - 1].y); ctx.lineTo(tr[i].x, tr[i].y); ctx.stroke();
      }
      ctx.restore();
      if (laser.current) {
        const { x, y } = laser.current;
        const R = 22 * px;
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, 'rgba(255,40,40,0.95)');
        g.addColorStop(0.25, 'rgba(255,30,30,0.7)');
        g.addColorStop(1, 'rgba(255,0,0,0)');
        ctx.save();
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,230,230,0.95)';
        ctx.beginPath(); ctx.arc(x, y, 2.2 * px, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
  };
  drawLiveRef.current = drawLive;

  /** 残像が消えるまで再描画を続ける */
  const fadeLoop = () => {
    if (raf.current) return;
    const loop = () => {
      drawLiveRef.current();
      raf.current = trail.current.length ? requestAnimationFrame(loop) : 0;
    };
    raf.current = requestAnimationFrame(loop);
  };
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); window.clearTimeout(hold.current); }, []);
  useEffect(() => { if (tool !== 'laser') trail.current = []; }, [tool]);

  useLayoutEffect(() => {
    override.current = null;
    redrawBase();
    drawLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, cw, ch, selection, tool, adjust, showInk]);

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

  const clearLp = () => { if (lp.current !== undefined) { window.clearTimeout(lp.current); lp.current = undefined; } };
  const clearHold = () => { if (hold.current !== undefined) { window.clearTimeout(hold.current); hold.current = undefined; } };
  /** ペン先を止めたまま一定時間たったら、描きかけの線を図形(直線・円・三角形・四角形)に整える */
  const armHold = (o: OpState) => {
    clearHold();
    hold.current = window.setTimeout(() => {
      hold.current = undefined;
      if (op.current !== o || o.cancelled || o.snapped || !cur.current) return;
      const r = recognizeShape(cur.current.points);
      if (!r) return;
      cur.current = { ...cur.current, points: r.points };
      o.snapped = true;
      drawLive();
    }, HOLD_SNAP_MS);
  };

  /** 進行中の操作を取り消す(2本目の指が触れて、ピンチ/パンに切り替わるとき等) */
  const cancelOp = () => {
    clearLp(); clearHold();
    cur.current = null; override.current = null; lasso.current = null; rect.current = null; xf.current = null;
    if (op.current) op.current.cancelled = true;
    redrawBase(); drawLive();
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pf = usePrefs.getState();
    if (e.pointerType === 'pen') lastPenAt = Date.now();
    if (op.current) { if (e.pointerId !== op.current.pid) cancelOp(); return; }
    if (e.pointerType === 'touch') {
      // 指で描く設定がOFF、ペン使用中の手のひら、レーザー中の指はここでは扱わない(スクロール/ピンチは Viewer が担当)
      if (!pf.touchDraw || Date.now() - lastPenAt < 700 || tool === 'laser') return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = useEditor.getState();

    if (laserOn) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 既に離されたポインタ */ }
      laser.current = pt(e.clientX, e.clientY);
      op.current = { t: 'laser', pointerType: e.pointerType, pid: e.pointerId, sx: 0, sy: 0, moved: false, cx: e.clientX, cy: e.clientY, hx: 0, hy: 0 };
      trail.current.push({ ...laser.current, t: Date.now() }); fadeLoop();
      drawLive();
      return;
    }
    if (!canDraw) return;
    const t: Tool = e.pointerType === 'pen' && (e.buttons & 32) ? 'eraser' : st.tool;
    if (!INK_TOOLS.includes(t)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 既に離されたポインタ */ }
    const { x, y } = pt(e.clientX, e.clientY);
    const p = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    op.current = { t, pointerType: e.pointerType, pid: e.pointerId, sx: x, sy: y, moved: false, cx: e.clientX, cy: e.clientY, hx: x, hy: y };
    if (t === 'pen' || t === 'marker') {
      cur.current = { id: uid(), tool: t, color: st.colors[t], width: st.widths[t], points: [x, y, t === 'pen' ? p : 0.5] };
      if (t === 'pen' && pf.shapeSnap) armHold(op.current);
    } else if (t === 'eraser') {
      hover.current = { x, y };
      erase(x, y);
    } else if (t === 'select') {
      const list = override.current ?? latest();
      const b = selBounds(list);
      if (b) {
        const hs = 16 * px;
        const ids = new Set(selection.strokeIds);
        if (Math.abs(x - b.maxX) < hs && Math.abs(y - b.maxY) < hs) xf.current = { kind: 'scale', sx: x, sy: y, b, ids, base: list };
        else if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) {
          xf.current = { kind: 'move', sx: x, sy: y, b, ids, base: list };
          // 選択範囲を長押し → エレメント(スタンプ)として登録
          clearLp();
          lp.current = window.setTimeout(() => {
            lp.current = undefined;
            if (!op.current || op.current.moved || op.current.cancelled || xf.current?.kind !== 'move') return;
            const mx = op.current.cx, my = op.current.cy;
            op.current = null; xf.current = null; override.current = null;
            redrawBase(); drawLive();
            if (!toolEnabled('stamp', usePrefs.getState().features)) return;
            useEditor.setState({ elementMenu: { x: mx, y: my } }); // 長押しメニュー → エレメントとして登録
          }, LONG_PRESS_MS);
        }
      }
      if (!xf.current) {
        st.setSelection({ ...EMPTY_SEL, pageId });
        if (st.selectMode === 'lasso') lasso.current = [x, y];
        else rect.current = { x0: x, y0: y, x1: x, y1: y };
        // 選択していない図形・線の上を長押し → その図形を選択して、エレメント登録メニューを出す
        const near = list.filter((sk) => {
          const d = 10 * px;
          for (let i = 0; i < sk.points.length; i += 3) if (Math.hypot(sk.points[i] - x, sk.points[i + 1] - y) <= d) return true;
          return false;
        });
        if (near.length) {
          const target = near[near.length - 1];
          clearLp();
          lp.current = window.setTimeout(() => {
            lp.current = undefined;
            if (!op.current || op.current.moved || op.current.cancelled) return;
            const mx = op.current.cx, my = op.current.cy;
            op.current = null; lasso.current = null; rect.current = null;
            if (!toolEnabled('stamp', usePrefs.getState().features)) { drawLive(); return; }
            const b = strokeBounds(target);
            useEditor.getState().setSelection({ pageId, strokeIds: [target.id], region: { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY }, textId: null });
            useEditor.setState({ elementMenu: { x: mx, y: my } });
          }, LONG_PRESS_MS);
        }
      }
    }
    drawLive();
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return;
    if (e.pointerType === 'pen') lastPenAt = Date.now();
    const o = op.current;
    if (laserOn && e.pointerType !== 'touch') {
      // ホバー中(ペン先を浮かせた状態/マウス移動)でも光を追従させる
      if (!o || o.pid === e.pointerId) {
        const q = pt(e.clientX, e.clientY);
        laser.current = q;
        trail.current.push({ x: q.x, y: q.y, t: Date.now() });
        if (trail.current.length > 400) trail.current.splice(0, trail.current.length - 400);
        fadeLoop();
        drawLive();
      }
      return;
    }
    if (e.pointerType === 'touch' && !o) return;
    if (!o) {
      if (canDraw && tool === 'eraser' && e.pointerType !== 'touch') { hover.current = pt(e.clientX, e.clientY); drawLive(); }
      return;
    }
    if (o.cancelled || e.pointerId !== o.pid) return;
    o.cx = e.clientX; o.cy = e.clientY;
    const native = e.nativeEvent;
    const co = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const list: PointerEvent[] = co.length ? co : [native];
    for (const ev of list) {
      const { x, y } = pt(ev.clientX, ev.clientY);
      const p = ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5;
      if (Math.hypot(x - o.sx, y - o.sy) > 7 * px) { o.moved = true; clearLp(); }
      if (o.t === 'pen' && cur.current) {
        if (o.snapped) continue; // 整形後は、指を離すまで線を伸ばさない
        pushPoint(cur.current.points, x, y, p);
        if (usePrefs.getState().shapeSnap && Math.hypot(x - o.hx, y - o.hy) > 3 * px) { o.hx = x; o.hy = y; armHold(o); }
      }
      else if (o.t === 'marker' && cur.current) pushPoint(cur.current.points, x, y, 0.5);
      else if (o.t === 'eraser') { hover.current = { x, y }; erase(x, y); }
      else if (o.t === 'select') {
        if (xf.current) {
          if (!o.moved) continue; // 長押し判定中はまだ動かさない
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

  const onUp = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    const o = op.current;
    if (!o) return;
    if (e && e.pointerId !== o.pid) return;
    clearLp(); clearHold();
    op.current = null;
    if (o.cancelled) { drawLive(); return; }
    if (o.t === 'laser') { drawLive(); return; }
    const st = useEditor.getState();
    const pf = usePrefs.getState();
    const now = latest();
    if (cur.current) {
      const s = cur.current;
      cur.current = null;
      // こすって消去: 細かい往復運動で、重なっている手書きを消す(設定ON時のみ)
      if (pf.scrubErase && (o.t === 'pen' || o.t === 'marker') && !o.snapped) {
        const b = detectScrub(s.points);
        if (b) {
          const pad = 8 * px;
          const hit = new Set(
            now.filter((x) => insideRatio(x, (xx, yy) => xx >= b.minX - pad && xx <= b.maxX + pad && yy >= b.minY - pad && yy <= b.maxY + pad) >= 0.6).map((x) => x.id)
          );
          if (hit.size) { st.setStrokes(pageId, now.filter((x) => !hit.has(x.id))); drawLive(); return; }
        }
      }
      // マウスのクリックだけ(1点)の線は破棄 (ダブルクリックでのテキスト作成を妨げない)。ペンの点は有効
      if (s.points.length >= 6 || o.pointerType === 'pen') st.setStrokes(pageId, [...now, s]);
    } else if (o.t === 'stamp') {
      if (!o.moved) st.placeElement(pageId, o.sx, o.sy);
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
  const cursor = tool === 'laser' || tool === 'eraser' ? 'none' : 'crosshair';
  return (
    <>
      <canvas ref={baseRef} width={cw} height={ch} className="pointer-events-none absolute left-0 top-0" style={{ ...style, display: showInk ? 'block' : 'none' }} />
      {interactive && (
        <canvas
          ref={liveRef} width={cw} height={ch} className="absolute left-0 top-0"
          style={{ ...style, touchAction: 'none', pointerEvents: canDraw || laserOn ? 'auto' : 'none', cursor }}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onPointerLeave={() => { if (!op.current) { hover.current = null; laser.current = null; drawLive(); } }}
        />
      )}
    </>
  );
}
