import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Crosshair, Eraser, FileText, GripVertical, Hand, Highlighter, Italic, Lasso, Minimize2,
  PenLine, Presentation, RectangleHorizontal, Redo2, ScanText, Shapes, Square, Stamp, Trash2, Type, Underline, Undo2, X
} from 'lucide-react';
import { useEditor, type TextDefaults, type Tool } from '../store/editor';
import { usePrefs } from '../store/prefs';
import { useElements } from '../store/elements';
import { BUILTIN_ELEMENTS } from '../lib/elements';
import { TOOLBAR_ITEMS, type ToolbarItemId } from '../lib/toolbar';
import { toolEnabled } from '../lib/features';
import { MANUAL_TAPE_COLORS } from '../lib/redMask';
import { FONT_CSS, FONT_LABEL } from '../lib/util';
import type { FontKey } from '../types';

const PEN_COLORS = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
const MARKER_COLORS = ['#facc15', '#fb923c', '#4ade80', '#38bdf8', '#f472b6', '#c084fc'];
const PEN_WIDTHS = [1.5, 3, 5, 8];
const MARKER_WIDTHS = [14, 22, 32];
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];

const ICONS: Record<ToolbarItemId, ReactNode> = {
  pen: <PenLine size={18} />, marker: <Highlighter size={18} />, eraser: <Eraser size={18} />, select: <Lasso size={18} />,
  stamp: <Shapes size={18} />, tape: <RectangleHorizontal size={18} />, text: <Type size={18} />, hand: <Hand size={18} />,
  laser: <Crosshair size={18} />, present: <Presentation size={18} />, undo: <Undo2 size={18} />, redo: <Redo2 size={18} />
};
const TOOL_IDS: (ToolbarItemId & Tool)[] = ['pen', 'marker', 'eraser', 'select', 'stamp', 'tape', 'text', 'hand', 'laser'];
const label = (id: ToolbarItemId) => TOOLBAR_ITEMS.find((x) => x.id === id)?.label ?? id;

type Pos = { x: number; y: number };
const MARGIN = 6;

function clampPos(p: Pos, el: HTMLElement, par: HTMLElement): Pos {
  const maxX = Math.max(MARGIN, par.clientWidth - el.offsetWidth - MARGIN);
  const maxY = Math.max(MARGIN, par.clientHeight - el.offsetHeight - MARGIN);
  return { x: Math.min(Math.max(MARGIN, p.x), maxX), y: Math.min(Math.max(MARGIN, p.y), maxY) };
}

/** ペン・マーカー等のツール選択と各ツールの設定を、ページ上部に浮かべるツールバー。
 *  ドラッグで移動でき、円形ボタンに最小化できる(最小化・位置は保存される)。 */
export function FloatingToolbar({ onOcr }: { onOcr: (mode?: 'insert' | 'replace') => void }) {
  const s = useEditor();
  const min = usePrefs((p) => p.tbMin);
  const savedPos = usePrefs((p) => p.tbPos);
  const hidden = usePrefs((p) => p.tbHidden);
  const features = usePrefs((p) => p.features);
  const elUser = useElements((e) => e.user);
  const elSel = useElements((e) => e.selectedId);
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
  const curIcon = ICONS[(TOOL_IDS as string[]).includes(s.tool) ? (s.tool as ToolbarItemId) : 'pen'];

  // ---- 最小化(円形) ----
  if (min) {
    return (
      <div ref={box} data-keepfocus data-nopan className="no-select absolute z-30" style={{ ...style, touchAction: 'none' }}>
        <button
          {...dragProps(true)}
          title="ツールバーを開く(ドラッグで移動)" aria-label="ツールバーを開く"
          className="flex h-12 w-12 cursor-grab items-center justify-center rounded-full bg-slate-800 text-white shadow-lg ring-2 ring-white/70 active:cursor-grabbing"
          style={{ touchAction: 'none' }}
        >{curIcon}</button>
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
  const hasContext = isInk || ['eraser', 'select', 'stamp', 'tape', 'laser'].includes(s.tool) || showTextSec;
  const visible = (id: ToolbarItemId) => !hidden.includes(id) && toolEnabled(id, features);
  const allEls = [...BUILTIN_ELEMENTS, ...elUser];

  const seg = (on: boolean) => `rounded-lg border px-2 py-1 text-xs ${on ? 'border-blue-500 bg-blue-50 font-bold' : 'bg-white'}`;
  const sel = 'rounded-lg border bg-white px-1.5 py-1 text-xs';

  return (
    <div
      ref={box} data-keepfocus data-nopan
      className="no-select absolute z-30 rounded-xl border bg-white/95 shadow-lg backdrop-blur"
      style={{ ...style, width: 'max-content', maxWidth: 'calc(100% - 12px)' }}
    >
      <div className="flex flex-wrap items-center gap-1 p-1.5">
        <div
          {...dragProps(false)} title="ドラッグで移動"
          className="flex h-9 w-5 flex-none cursor-grab items-center justify-center rounded text-slate-400 hover:bg-slate-100 active:cursor-grabbing"
          style={{ touchAction: 'none' }}
        ><GripVertical size={16} /></div>
        {TOOL_IDS.filter(visible).map((id) => (
          <button
            key={id} title={label(id)} aria-label={label(id)}
            onClick={() => s.setTool(id)}
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${s.tool === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >{ICONS[id]}</button>
        ))}
        {visible('present') && (
          <button title="プレゼンモード" aria-label="プレゼンモード" onClick={() => s.startPresent()}
            className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200">{ICONS.present}</button>
        )}
        {visible('undo') && (
          <button title="元に戻す" aria-label="元に戻す" disabled={!s.undoStack.length} onClick={() => s.undo()}
            className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-30">{ICONS.undo}</button>
        )}
        {visible('redo') && (
          <button title="やり直す" aria-label="やり直す" disabled={!s.redoStack.length} onClick={() => s.redo()}
            className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-30">{ICONS.redo}</button>
        )}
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
              <div className="flex flex-wrap items-center gap-1.5" title="選択した手書きの色を変更">
                <span className="text-xs text-slate-500">色</span>
                {PEN_COLORS.map((c) => (
                  <button key={c} aria-label={`色を${c}に変更`} disabled={!hasSel} onClick={() => s.recolorSelected(c)}
                    className="h-6 w-6 rounded-full border disabled:opacity-30" style={{ background: c }} />
                ))}
                <input type="color" disabled={!hasSel} className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0 disabled:opacity-30"
                  onChange={(e) => s.recolorSelected(e.target.value)} aria-label="色を選んで変更" />
              </div>
              <div className="flex flex-wrap gap-1">
                <button className="btn btn-ghost !px-2 !py-1 text-xs !text-red-600" disabled={!hasSel} onClick={() => s.deleteSelectedStrokes()}><Trash2 size={14} />削除</button>
                <button className="btn btn-primary !px-2 !py-1 text-xs" disabled={!canOcr} onClick={() => onOcr('replace')} title="囲んだ手書きをAIでテキストに変換して置き換えます"><FileText size={14} />テキスト変換</button>
                <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={!canOcr} onClick={() => onOcr('insert')}><ScanText size={14} />文字起こし</button>
                <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={!hasSel}
                  onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); s.set_({ elementMenu: { x: r.left, y: r.bottom + 4 } }); }}><Stamp size={14} />スタンプ登録</button>
              </div>
              <p className="w-full text-[10px] text-slate-400">囲んだ範囲の中をドラッグで移動 / 右下の□で拡大縮小 / 長押しでスタンプ登録</p>
            </>
          )}

          {s.tool === 'stamp' && (
            <div className="flex w-full flex-wrap items-center gap-1.5">
              {allEls.map((el) => (
                <span key={el.id} className="relative">
                  <button onClick={() => useElements.getState().select(el.id)} data-stamp
                    className={`rounded-lg border px-2 py-1 text-xs ${elSel === el.id ? 'border-blue-500 bg-blue-50 font-bold' : 'bg-white'}`}>{el.name}</button>
                  {!el.builtin && (
                    <button aria-label={`${el.name}を削除`} onClick={() => { if (confirm(`スタンプ「${el.name}」を削除しますか?`)) useElements.getState().remove(el.id); }}
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-600 p-0.5 text-white"><X size={10} /></button>
                  )}
                </span>
              ))}
              <p className="w-full text-[10px] text-slate-400">ページをタップして配置(色・太さは現在のペン設定)。自作は「なげなわ」で囲んで長押し→登録</p>
            </div>
          )}

          {s.tool === 'tape' && (
            <>
              <div className="flex gap-1">
                <button onClick={() => s.set_({ tapeMode: 'add' })} className={seg(s.tapeMode === 'add')}>テープを貼る</button>
                <button onClick={() => s.set_({ tapeMode: 'erase' })} className={seg(s.tapeMode === 'erase')}>テープを剥がす</button>
              </div>
              <div className="flex items-center gap-1.5">
                {MANUAL_TAPE_COLORS.map((c) => (
                  <button key={c} aria-label={c} onClick={() => s.set_({ tapeColor: c })}
                    className={`h-6 w-6 rounded border ${s.tapeColor === c ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`} style={{ background: c }} />
                ))}
              </div>
              <div className="flex gap-1">
                <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => s.setAllTapes(false)}>すべて隠す</button>
                <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => s.setAllTapes(true)}>すべて表示</button>
              </div>
              <p className="w-full text-[10px] text-slate-400">ドラッグで貼る / テープをタップで表示・非表示。赤文字の一括隠しは、左のページ一覧の ⚙ から</p>
            </>
          )}

          {s.tool === 'laser' && (
            <p className="text-xs text-slate-500">書き込みは無効です。ペン(マウス)の位置に赤い光を表示します。<button className="ml-2 font-bold text-blue-700 underline" onClick={() => s.startPresent()}>プレゼンモードにする</button></p>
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

/** プレゼンモード中の最小バー(レーザーポインターのみ・書き込み無効)。ページ送りと終了ボタンだけを出す */
export function PresentBar() {
  const s = useEditor();
  const nb = s.notebook;
  if (!nb) return null;
  return (
    <div data-nopan className="no-select absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full bg-slate-900/85 px-2 py-1 text-white shadow-lg">
      <span className="flex items-center gap-1 px-2 text-xs"><Crosshair size={14} className="text-red-400" />プレゼン中(書き込み無効)</span>
      <button className="rounded-full px-2 py-1 text-xs hover:bg-white/15" disabled={s.current <= 0} onClick={() => s.setCurrent(s.current - (s.viewMode === 'spread' ? 2 : 1))}>前へ</button>
      <button className="rounded-full px-2 py-1 text-xs hover:bg-white/15" disabled={s.current >= nb.pageIds.length - 1} onClick={() => s.setCurrent(s.current + (s.viewMode === 'spread' ? 2 : 1))}>次へ</button>
      <button className="rounded-full bg-white/20 px-3 py-1 text-xs font-bold hover:bg-white/30" onClick={() => s.stopPresent()}>終了 (Esc)</button>
    </div>
  );
}
