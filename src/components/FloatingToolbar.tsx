import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Eraser, GripVertical, Hand, Highlighter, Italic, Lasso, Minimize2,
  PenLine, ScanText, Square, Trash2, Type, Underline
} from 'lucide-react';
import { EMPTY_SEL, useEditor, type TextDefaults, type Tool } from '../store/editor';
import { usePrefs } from '../store/prefs';
import { FONT_CSS, FONT_LABEL } from '../lib/util';
import type { FontKey } from '../types';

const PEN_COLORS = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
const MARKER_COLORS = ['#facc15', '#fb923c', '#4ade80', '#38bdf8', '#f472b6', '#c084fc'];
const PEN_WIDTHS = [1.5, 3, 5, 8];
const MARKER_WIDTHS = [14, 22, 32];
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];

const TOOLS: { key: Tool; label: string; icon: ReactNode }[] = [
  { key: 'pen', label: 'ペン', icon: <PenLine size={18} /> },
  { key: 'marker', label: 'マーカー', icon: <Highlighter size={18} /> },
  { key: 'eraser', label: '消しゴム', icon: <Eraser size={18} /> },
  { key: 'select', label: '選択', icon: <Lasso size={18} /> },
  { key: 'text', label: 'テキスト', icon: <Type size={18} /> },
  { key: 'hand', label: '移動', icon: <Hand size={18} /> }
];

type Pos = { x: number; y: number };
const MARGIN = 6;

function clampPos(p: Pos, el: HTMLElement, par: HTMLElement): Pos {
  const maxX = Math.max(MARGIN, par.clientWidth - el.offsetWidth - MARGIN);
  const maxY = Math.max(MARGIN, par.clientHeight - el.offsetHeight - MARGIN);
  return { x: Math.min(Math.max(MARGIN, p.x), maxX), y: Math.min(Math.max(MARGIN, p.y), maxY) };
}

/** ペン・マーカー等のツール選択と各ツールの設定を、ページ上部に浮かべるツールバー。
 *  ドラッグで移動でき、円形ボタンに最小化できる(最小化・位置は保存される)。 */
export function FloatingToolbar({ onOcr }: { onOcr: () => void }) {
  const s = useEditor();
  const min = usePrefs((p) => p.tbMin);
  const savedPos = usePrefs((p) => p.tbPos);
  const [pos, setPos] = useState<Pos | null>(savedPos);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean; last: Pos | null } | null>(null);

  useEffect(() => { if (!drag.current) setPos(savedPos); }, [savedPos]);

  // 親(ビューア)のサイズやツールバー自身のサイズが変わったら画面内に収める
  useLayoutEffect(() => {
    const el = box.current, par = el?.parentElement;
    if (!el || !par) return;
    const fix = () => setPos((p) => {
      if (!p) return p;
      const c = clampPos(p, el, par);
      return c.x === p.x && c.y === p.y ? p : c;
    });
    fix();
    const ro = new ResizeObserver(fix);
    ro.observe(par); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const nb = s.notebook;
  if (!nb) return null;
  const pageId = nb.pageIds[s.current];

  // ---- ドラッグ移動 (ハンドル or 円形ボタン) ----
  const onDragDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = box.current!, par = el.parentElement!;
    const r = el.getBoundingClientRect(), pr = par.getBoundingClientRect();
    drag.current = { sx: e.clientX, sy: e.clientY, ox: r.left - pr.left, oy: r.top - pr.top, moved: false, last: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onDragMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true;
    const el = box.current!;
    d.last = clampPos({ x: d.ox + dx, y: d.oy + dy }, el, el.parentElement!);
    setPos(d.last);
  };
  const onDragUp = (opts: { tapToggle: boolean }) => () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved && d.last) usePrefs.getState().setTbPos(d.last);
    else if (opts.tapToggle) usePrefs.getState().setTbMin(false);
  };
  const dragProps = (tapToggle: boolean) => ({
    onPointerDown: onDragDown, onPointerMove: onDragMove,
    onPointerUp: onDragUp({ tapToggle }), onPointerCancel: onDragUp({ tapToggle: false })
  });

  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y }
    : { left: '50%', top: 8, transform: 'translateX(-50%)' };
  const curTool = TOOLS.find((t) => t.key === s.tool) ?? TOOLS[0];

  // ---- 最小化(円形) ----
  if (min) {
    return (
      <div ref={box} data-keepfocus data-nopan className="no-select absolute z-30" style={{ ...style, touchAction: 'none' }}>
        <button
          {...dragProps(true)}
          title="ツールバーを開く(ドラッグで移動)" aria-label="ツールバーを開く"
          className="flex h-12 w-12 cursor-grab items-center justify-center rounded-full bg-slate-800 text-white shadow-lg ring-2 ring-white/70 active:cursor-grabbing"
          style={{ touchAction: 'none' }}
        >{curTool.icon}</button>
      </div>
    );
  }

  const selText = s.selection.textId && s.selection.pageId ? s.pages[s.selection.pageId]?.texts.find((t) => t.id === s.selection.textId) : undefined;
  const ts: TextDefaults = selText ?? s.textDefaults;
  const applyText = (patch: Partial<TextDefaults>) => {
    s.set_({ textDefaults: { ...s.textDefaults, ...patch } });
    if (selText && s.selection.pageId) s.updateText(s.selection.pageId, selText.id, patch);
  };
  const hasSel = s.selection.strokeIds.length > 0;
  const canOcr = !!s.selection.pageId && (hasSel || !!s.selection.region);
  const showTextSec = s.tool === 'text' || !!selText;
  const isInk = s.tool === 'pen' || s.tool === 'marker';
  const cols = s.tool === 'marker' ? MARKER_COLORS : PEN_COLORS;
  const ws = s.tool === 'marker' ? MARKER_WIDTHS : PEN_WIDTHS;
  const inkKey = s.tool as 'pen' | 'marker';
  const hasContext = isInk || s.tool === 'eraser' || s.tool === 'select' || showTextSec;

  const seg = (on: boolean) => `rounded-lg border px-2 py-1 text-xs ${on ? 'border-blue-500 bg-blue-50 font-bold' : 'bg-white'}`;
  const sel = 'rounded-lg border bg-white px-1.5 py-1 text-xs';

  return (
    <div
      ref={box} data-keepfocus data-nopan
      className="no-select absolute z-30 rounded-xl border bg-white/95 shadow-lg backdrop-blur"
      style={{ ...style, width: 'max-content', maxWidth: 'calc(100% - 12px)' }}
    >
      <div className="flex items-center gap-1 p-1.5">
        <div
          {...dragProps(false)} title="ドラッグで移動"
          className="flex h-9 w-5 flex-none cursor-grab items-center justify-center rounded text-slate-400 hover:bg-slate-100 active:cursor-grabbing"
          style={{ touchAction: 'none' }}
        ><GripVertical size={16} /></div>
        {TOOLS.map((t) => (
          <button
            key={t.key} title={t.label} aria-label={t.label}
            onClick={() => s.set_({ tool: t.key, selection: EMPTY_SEL, adjustMode: false })}
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${s.tool === t.key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >{t.icon}</button>
        ))}
        <button
          title="円形に最小化" aria-label="円形に最小化"
          onClick={() => usePrefs.getState().setTbMin(true)}
          className="ml-1 flex h-9 w-9 flex-none items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
        ><Minimize2 size={16} /></button>
      </div>

      {hasContext && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t px-2 py-1.5">
          {isInk && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {cols.map((c) => (
                  <button key={c} aria-label={c} onClick={() => s.set_({ colors: { ...s.colors, [inkKey]: c } })}
                    className={`h-6 w-6 rounded-full border ${s.colors[inkKey] === c ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`} style={{ background: c }} />
                ))}
                <input type="color" className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  value={s.colors[inkKey]} onChange={(e) => s.set_({ colors: { ...s.colors, [inkKey]: e.target.value } })} />
              </div>
              <div className="flex items-center gap-1">
                {ws.map((w) => (
                  <button key={w} aria-label={`太さ ${w}`} onClick={() => s.set_({ widths: { ...s.widths, [inkKey]: w } })}
                    className={`flex h-8 w-9 items-center justify-center rounded-lg border ${s.widths[inkKey] === w ? 'border-blue-500 bg-blue-50' : 'bg-white'}`}>
                    <span className="rounded-full" style={{ width: Math.min(22, w + 2), height: Math.min(22, w + 2), background: s.colors[inkKey], opacity: s.tool === 'marker' ? 0.5 : 1 }} />
                  </button>
                ))}
              </div>
            </>
          )}

          {s.tool === 'eraser' && (
            <>
              <div className="flex gap-1">
                {(['stroke', 'partial'] as const).map((m) => (
                  <button key={m} onClick={() => s.set_({ eraserMode: m })} className={seg(s.eraserMode === m)}>
                    {m === 'stroke' ? 'ストローク単位' : '部分消去'}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-500">サイズ {s.eraserSize}
                <input type="range" min={8} max={80} className="w-28" value={s.eraserSize} onChange={(e) => s.set_({ eraserSize: Number(e.target.value) })} />
              </label>
            </>
          )}

          {s.tool === 'select' && (
            <>
              <div className="flex gap-1">
                <button onClick={() => s.set_({ selectMode: 'lasso' })} className={`flex items-center gap-1 ${seg(s.selectMode === 'lasso')}`}><Lasso size={14} />投げ縄</button>
                <button onClick={() => s.set_({ selectMode: 'rect' })} className={`flex items-center gap-1 ${seg(s.selectMode === 'rect')}`}><Square size={14} />矩形</button>
              </div>
              <div className="flex gap-1">
                <button className="btn btn-ghost !px-2 !py-1 text-xs !text-red-600" disabled={!hasSel} onClick={() => s.deleteSelectedStrokes()}><Trash2 size={14} />削除</button>
                <button className="btn btn-primary !px-2 !py-1 text-xs" disabled={!canOcr} onClick={onOcr}><ScanText size={14} />文字起こし</button>
              </div>
            </>
          )}

          {showTextSec && (
            <>
              <select className={sel} value={ts.fontFamily} onChange={(e) => applyText({ fontFamily: e.target.value as FontKey })}>
                {(Object.keys(FONT_LABEL) as FontKey[]).map((k) => <option key={k} value={k} style={{ fontFamily: FONT_CSS[k] }}>{FONT_LABEL[k]}</option>)}
              </select>
              <select className={`${sel} w-16`} value={ts.fontSize} onChange={(e) => applyText({ fontSize: Number(e.target.value) })}>
                {(SIZES.includes(ts.fontSize) ? SIZES : [...SIZES, ts.fontSize].sort((a, b) => a - b)).map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
              <input type="color" className="h-7 w-8 cursor-pointer rounded border" value={ts.color} onChange={(e) => applyText({ color: e.target.value })} />
              <div className="flex gap-1">
                {([['bold', <Bold size={15} key="b" />], ['italic', <Italic size={15} key="i" />], ['underline', <Underline size={15} key="u" />]] as const).map(([k, ic]) => (
                  <button key={k} onClick={() => applyText({ [k]: !ts[k] } as Partial<TextDefaults>)} className={`${seg(!!ts[k])} !px-2`}>{ic}</button>
                ))}
              </div>
              <div className="flex gap-1">
                {([['left', <AlignLeft size={15} key="l" />], ['center', <AlignCenter size={15} key="c" />], ['right', <AlignRight size={15} key="r" />]] as const).map(([k, ic]) => (
                  <button key={k} onClick={() => applyText({ align: k })} className={`${seg(ts.align === k)} !px-2`}>{ic}</button>
                ))}
              </div>
              <div className="flex gap-1">
                <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => s.addTextAt(pageId, nb.paper.width / 2 - 140, nb.paper.height / 3)}><Type size={14} />追加</button>
                <button className="btn btn-ghost !px-2 !py-1 text-xs !text-red-600" disabled={!selText}
                  onClick={() => selText && s.selection.pageId && s.deleteText(s.selection.pageId, selText.id)}><Trash2 size={14} />削除</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
