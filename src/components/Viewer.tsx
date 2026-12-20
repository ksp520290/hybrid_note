import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Maximize, Square, ZoomIn, ZoomOut } from 'lucide-react';
import { useEditor } from '../store/editor';
import { clamp } from '../lib/util';
import { PageView } from './PageView';
import { PageFlip, type FlipState } from './PageFlip';
import { usePrefs } from '../store/prefs';
import { LayerPanel } from './LayerPanel';

export function Viewer() {
  const nb = useEditor((s) => s.notebook);
  const current = useEditor((s) => s.current);
  const viewMode = useEditor((s) => s.viewMode);
  const tool = useEditor((s) => s.tool);
  const presenting = useEditor((s) => s.presenting);
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState(1);
  const [jumpOpen, setJumpOpen] = useState(false);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const anchor = useRef<{ fx: number; fy: number; ox: number; oy: number } | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const flipOn = usePrefs((s) => s.flipEnabled);
  const flipMs = usePrefs((s) => (s.flipSpeed === 'fast' ? 260 : 560));
  const [flip, setFlip] = useState<FlipState | null>(null);
  const prev = useRef<{ key: string; start: number; spread: boolean } | null>(null);
  const flipUntil = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  /** 2本指: 拡大縮小と平行移動を同時に行う(つまんだ位置のコンテンツが指に付いてくる) */
  const zoomPan = (nz: number, fx: number, fy: number, mx: number, my: number) => {
    const el = ref.current;
    if (!el) return;
    nz = clamp(nz, 0.3, 6);
    const r = el.getBoundingClientRect();
    const a = { fx, fy, ox: mx - r.left, oy: my - r.top };
    if (Math.abs(nz - zoomRef.current) < 1e-6) {
      el.scrollLeft = a.fx * el.scrollWidth - a.ox;
      el.scrollTop = a.fy * el.scrollHeight - a.oy;
      return;
    }
    anchor.current = a;
    zoomRef.current = nz;
    setZoom(nz);
  };

  const applyZoom = (nz: number, mx?: number, my?: number) => {
    const el = ref.current;
    if (!el) return;
    nz = clamp(nz, 0.3, 6);
    const r = el.getBoundingClientRect();
    const ox = (mx ?? r.left + r.width / 2) - r.left;
    const oy = (my ?? r.top + r.height / 2) - r.top;
    anchor.current = { fx: (el.scrollLeft + ox) / el.scrollWidth, fy: (el.scrollTop + oy) / el.scrollHeight, ox, oy };
    zoomRef.current = nz;
    setZoom(nz);
  };

  useLayoutEffect(() => {
    const a = anchor.current, el = ref.current;
    if (!a || !el) return;
    el.scrollLeft = a.fx * el.scrollWidth - a.ox;
    el.scrollTop = a.fy * el.scrollHeight - a.oy;
    anchor.current = null;
  }, [zoom]);

  // Ctrl+ホイール / トラックパッドのピンチでズーム
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      applyZoom(zoomRef.current * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  // ---- 指(touch)によるパン/ピンチ、マウスの手のひらツール ----
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({ mode: 'none' as 'none' | 'pan' | 'pinch', sx: 0, sy: 0, sl: 0, st: 0, d0: 1, z0: 1, fx: 0, fy: 0, moved: 0, t0: 0, pid: -1 });
  /** 指でも描画できる設定のとき、描画系ツールでは1本指はスクロールせず描画に使う(2本指でスクロール/ピンチ) */
  const touchDraws = () => {
    const t = toolRef.current;
    return usePrefs.getState().touchDraw && ['pen', 'marker', 'eraser', 'select', 'stamp', 'tape'].includes(t) && !useEditor.getState().adjustMode;
  };
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  const backToPen = () => useEditor.getState().set_({ tool: 'pen', selection: { pageId: null, strokeIds: [], region: null, textId: null }, adjustMode: false });
  const onDouble = (e: React.MouseEvent<HTMLDivElement>) => {
    if (toolRef.current !== 'text') return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-page-id],[data-nopan],textarea,input,button')) return;
    backToPen();
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current!;
    const tgt = e.target as HTMLElement;
    if (e.pointerType === 'pen') return;
    if (e.pointerType === 'touch') {
      if (tgt.closest('textarea,input,button,[data-nopan]')) return;
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const G = g.current;
      if (pts.current.size === 1) {
        if (touchDraws()) G.mode = 'none';
        else Object.assign(G, { mode: 'pan', sx: e.clientX, sy: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: 0, t0: Date.now() });
      } else if (pts.current.size === 2) {
        const [a, b] = [...pts.current.values()];
        const r = el.getBoundingClientRect();
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        Object.assign(G, {
          mode: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: zoomRef.current, moved: 99,
          fx: (el.scrollLeft + mx - r.left) / el.scrollWidth, fy: (el.scrollTop + my - r.top) / el.scrollHeight
        });
      }
    } else if (e.pointerType === 'mouse' && e.button === 0 && toolRef.current === 'hand') {
      el.setPointerCapture(e.pointerId);
      pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      Object.assign(g.current, { mode: 'pan', sx: e.clientX, sy: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: 99, t0: Date.now() });
    }
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pts.current.has(e.pointerId)) return;
    const el = ref.current!;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = g.current;
    if (G.mode === 'pinch' && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomPan(G.z0 * (d / G.d0), G.fx, G.fy, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (G.mode === 'pan') {
      const dx = e.clientX - G.sx, dy = e.clientY - G.sy;
      G.moved = Math.max(G.moved, Math.hypot(dx, dy));
      el.scrollLeft = G.sl - dx;
      el.scrollTop = G.st - dy;
    }
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.delete(e.pointerId);
    const G = g.current;
    if (e.pointerType === 'touch' && G.mode === 'pan' && G.moved < 10 && Date.now() - G.t0 < 300) {
      // ダブルタップでテキストボックス作成
      const now = Date.now();
      const lt = lastTap.current;
      if (now - lt.t < 350 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 30) {
        const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const pageEl = target?.closest('[data-page-id]') as HTMLElement | null;
        if (pageEl && !target?.closest('[data-tb]')) {
          const r = pageEl.getBoundingClientRect();
          const sc = Number(pageEl.dataset.scale) || 1;
          useEditor.getState().addTextAt(pageEl.dataset.pageId!, (e.clientX - r.left) / sc, (e.clientY - r.top) / sc);
        } else if (!pageEl && toolRef.current === 'text') {
          // テキストツール中に紙の外側(サイド)をダブルタップ → ペンに戻る
          backToPen();
        }
        lastTap.current = { t: 0, x: 0, y: 0 };
      } else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    }
    if (pts.current.size === 0) G.mode = 'none';
    else if (pts.current.size === 1) {
      const p = [...pts.current.values()][0];
      const el = ref.current!;
      if (touchDraws()) G.mode = 'none';
      else Object.assign(G, { mode: 'pan', sx: p.x, sy: p.y, sl: el.scrollLeft, st: el.scrollTop, moved: 99 });
    }
  };

  const total = nb?.pageIds.length ?? 1;
  const start = viewMode === 'spread' ? current - (current % 2) : current;
  const ids = nb ? (viewMode === 'spread' ? [nb.pageIds[start], nb.pageIds[start + 1]].filter(Boolean) : [nb.pageIds[current]]) : [];
  const step = viewMode === 'spread' ? 2 : 1;
  const idKey = ids.join('|');

  // ページ送りの検知 → めくり演出(連続送り中・見開き端ページ・モード切替直後・OFF設定時は演出なしで即時切替)
  useEffect(() => {
    const p = prev.current;
    prev.current = { key: idKey, start, spread: viewMode === 'spread' };
    if (!p || p.key === idKey || !flipOn || p.spread !== (viewMode === 'spread') || start === p.start) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const from = p.key.split('|'), to = idKey.split('|');
    if (Date.now() < flipUntil.current) { setFlip(null); return; }
    if (viewMode === 'spread' && (from.length !== 2 || to.length !== 2)) return;
    flipUntil.current = Date.now() + flipMs;
    setFlip({ key: Date.now(), dir: start > p.start ? 1 : -1, from, to, spread: viewMode === 'spread' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey]);

  const go = (d: number) => useEditor.getState().setCurrent(viewMode === 'spread' ? start + d * 2 : current + d);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea,input,select')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!nb) return null;
  const { width: W, height: H } = nb.paper;
  const totalW = ids.length * W + (ids.length - 1) * 16;
  const fit = Math.max(0.05, Math.min((box.w - 32) / totalW, (box.h - 32) / H));
  const scale = fit * zoom;

  return (
    <div className="relative min-w-0 flex-1 bg-slate-300">
      <div
        ref={ref}
        className="no-select absolute inset-0 flex overflow-auto"
        style={{ touchAction: 'none', cursor: tool === 'hand' ? 'grab' : undefined }}
        onDoubleClick={onDouble} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      >
        <div className="m-auto flex-none p-4">
          <div className="relative flex items-start gap-4">
            {ids.map((id) => (
              <PageView key={id} pageId={id} scale={scale} interactive label={String(nb.pageIds.indexOf(id) + 1)} />
            ))}
            {flip && <PageFlip key={flip.key} flip={flip} scale={scale} ms={flipMs} onDone={() => setFlip(null)} />}
          </div>
        </div>
      </div>

      {/* 表示モード切替 */}
      <div data-nopan className="absolute left-3 top-3 flex overflow-hidden rounded-lg bg-white/95 shadow">
        <button className={`flex items-center gap-1 px-2.5 py-1.5 text-xs ${viewMode === 'single' ? 'bg-blue-600 text-white' : 'hover:bg-slate-100'}`}
          onClick={() => useEditor.getState().set_({ viewMode: 'single' })}><Square size={14} />単ページ</button>
        <button className={`flex items-center gap-1 px-2.5 py-1.5 text-xs ${viewMode === 'spread' ? 'bg-blue-600 text-white' : 'hover:bg-slate-100'}`}
          onClick={() => useEditor.getState().set_({ viewMode: 'spread' })}><BookOpen size={14} />見開き</button>
      </div>

      {!presenting && <LayerPanel />}

      {/* 右上クイックページ移動 */}
      <div data-nopan className="absolute right-3 top-3 flex flex-col items-end gap-1">
        <button className="rounded-full bg-slate-800/85 px-3 py-1 text-xs text-white shadow" onClick={() => setJumpOpen((v) => !v)}>
          {viewMode === 'spread' && ids.length === 2 ? `${start + 1}-${start + 2}` : current + 1} / {total}
        </button>
        {jumpOpen && (
          <div className="w-64 rounded-xl bg-white p-3 shadow-lg">
            <div className="mb-1 flex justify-between text-xs text-slate-500"><span>1</span><b className="text-slate-800">{current + 1}</b><span>{total}</span></div>
            <input type="range" className="w-full" min={1} max={total} value={current + 1}
              onChange={(e) => useEditor.getState().setCurrent(Number(e.target.value) - 1)} />
            <div className="mt-1 flex justify-between">
              <button className="btn btn-ghost !px-2 !py-0.5 text-xs" onClick={() => useEditor.getState().setCurrent(0)}>最初</button>
              <button className="btn btn-ghost !px-2 !py-0.5 text-xs" onClick={() => useEditor.getState().setCurrent(total - 1)}>最後</button>
            </div>
          </div>
        )}
      </div>

      {/* ページ送り */}
      <button data-nopan disabled={start <= 0} onClick={() => go(-1)}
        className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow disabled:opacity-30"><ChevronLeft /></button>
      <button data-nopan disabled={start + step >= total} onClick={() => go(1)}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2 shadow disabled:opacity-30"><ChevronRight /></button>

      {/* ズーム */}
      <div data-nopan className="absolute bottom-3 right-3 flex items-center overflow-hidden rounded-lg bg-white/95 shadow">
        <button className="p-2 hover:bg-slate-100" onClick={() => applyZoom(zoom / 1.25)} aria-label="縮小"><ZoomOut size={16} /></button>
        <span className="w-12 text-center text-xs">{Math.round(zoom * 100)}%</span>
        <button className="p-2 hover:bg-slate-100" onClick={() => applyZoom(zoom * 1.25)} aria-label="拡大"><ZoomIn size={16} /></button>
        <button className="border-l p-2 hover:bg-slate-100" onClick={() => applyZoom(1)} aria-label="全体表示"><Maximize size={16} /></button>
      </div>
    </div>
  );
}
