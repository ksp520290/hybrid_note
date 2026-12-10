import { Bold, Eraser, Hand, Highlighter, Italic, Lasso, MousePointer2, PenLine, ScanText, Trash2, Type, Underline, AlignLeft, AlignCenter, AlignRight, Square, Move } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEditor, type Tool, type TextDefaults } from '../store/editor';
import { FONT_CSS, FONT_LABEL, TEMPLATES, clamp } from '../lib/util';
import type { FontKey } from '../types';

const PEN_COLORS = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
const MARKER_COLORS = ['#facc15', '#fb923c', '#4ade80', '#38bdf8', '#f472b6', '#c084fc'];
const PEN_WIDTHS = [1.5, 3, 5, 8];
const MARKER_WIDTHS = [14, 22, 32];
const SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64];

function Sec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b p-3">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</h3>
      {children}
    </section>
  );
}

export function ToolPalette({ onOcr }: { onOcr: () => void }) {
  const s = useEditor();
  const nb = s.notebook;
  if (!nb) return null;
  const pageId = nb.pageIds[s.current];
  const page = s.pages[pageId];
  const bg = page?.background;

  const toolBtn = (t: Tool, icon: ReactNode, label: string) => (
    <button
      key={t} title={label}
      onClick={() => s.set_({ tool: t, selection: { pageId: null, strokeIds: [], region: null, textId: null }, adjustMode: false })}
      className={`flex flex-col items-center gap-0.5 rounded-lg py-2 text-[10px] ${s.tool === t ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
    >{icon}{label}</button>
  );

  const selText = s.selection.textId && s.selection.pageId ? s.pages[s.selection.pageId]?.texts.find((t) => t.id === s.selection.textId) : undefined;
  const ts: TextDefaults = selText ?? s.textDefaults;
  const applyText = (patch: Partial<TextDefaults>) => {
    s.set_({ textDefaults: { ...s.textDefaults, ...patch } });
    if (selText && s.selection.pageId) s.updateText(s.selection.pageId, selText.id, patch);
  };

  const showTextSec = s.tool === 'text' || !!selText;
  const hasSel = s.selection.strokeIds.length > 0;
  const canOcr = !!s.selection.pageId && (hasSel || !!s.selection.region);

  const cols = s.tool === 'marker' ? MARKER_COLORS : PEN_COLORS;
  const ws = s.tool === 'marker' ? MARKER_WIDTHS : PEN_WIDTHS;

  const setBgScale = (ratio: number) => {
    if (!bg || bg.kind !== 'image') return;
    const w = nb.paper.width * ratio;
    const h = w * (bg.naturalH / bg.naturalW);
    const cx = bg.x + bg.w / 2, cy = bg.y + bg.h / 2;
    s.setBackground(pageId, { ...bg, w, h, x: cx - w / 2, y: cy - h / 2 }, 'bgscale-' + pageId);
  };
  const resetBg = () => {
    if (!bg || bg.kind !== 'image') return;
    const sc = Math.min(nb.paper.width / bg.naturalW, nb.paper.height / bg.naturalH);
    const w = bg.naturalW * sc, h = bg.naturalH * sc;
    s.setBackground(pageId, { ...bg, w, h, x: (nb.paper.width - w) / 2, y: (nb.paper.height - h) / 2 });
  };

  return (
    <aside data-keepfocus className="no-select w-[232px] flex-none overflow-y-auto border-l bg-white">
      <Sec title="ツール">
        <div className="grid grid-cols-3 gap-1.5">
          {toolBtn('pen', <PenLine size={18} />, 'ペン')}
          {toolBtn('marker', <Highlighter size={18} />, 'マーカー')}
          {toolBtn('eraser', <Eraser size={18} />, '消しゴム')}
          {toolBtn('select', <Lasso size={18} />, '選択')}
          {toolBtn('text', <Type size={18} />, 'テキスト')}
          {toolBtn('hand', <Hand size={18} />, '移動')}
        </div>
        <p className="mt-2 text-[10px] leading-snug text-slate-400">
          ペン: 手書き / 指: スクロール・ピンチ拡大 / ダブルタップ(クリック): テキスト作成
        </p>
      </Sec>

      {(s.tool === 'pen' || s.tool === 'marker') && (
        <Sec title={s.tool === 'pen' ? 'ペンの色・太さ' : 'マーカーの色・太さ'}>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {cols.map((c) => (
              <button key={c} onClick={() => s.set_({ colors: { ...s.colors, [s.tool]: c } })} aria-label={c}
                className={`h-6 w-6 rounded-full border ${s.colors[s.tool as 'pen' | 'marker'] === c ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`} style={{ background: c }} />
            ))}
            <input type="color" className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              value={s.colors[s.tool as 'pen' | 'marker']} onChange={(e) => s.set_({ colors: { ...s.colors, [s.tool]: e.target.value } })} />
          </div>
          <div className="flex gap-1.5">
            {ws.map((w) => (
              <button key={w} onClick={() => s.set_({ widths: { ...s.widths, [s.tool]: w } })}
                className={`flex h-9 flex-1 items-center justify-center rounded-lg border ${s.widths[s.tool as 'pen' | 'marker'] === w ? 'border-blue-500 bg-blue-50' : 'bg-white'}`}>
                <span className="rounded-full" style={{ width: Math.min(26, w + 2), height: Math.min(26, w + 2), background: s.colors[s.tool as 'pen' | 'marker'], opacity: s.tool === 'marker' ? 0.5 : 1 }} />
              </button>
            ))}
          </div>
        </Sec>
      )}

      {s.tool === 'eraser' && (
        <Sec title="消しゴム">
          <div className="mb-2 flex gap-1.5">
            {(['stroke', 'partial'] as const).map((m) => (
              <button key={m} onClick={() => s.set_({ eraserMode: m })}
                className={`flex-1 rounded-lg border py-1.5 text-xs ${s.eraserMode === m ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>
                {m === 'stroke' ? 'ストローク単位' : '部分消去'}
              </button>
            ))}
          </div>
          <label className="text-xs text-slate-500">サイズ: {s.eraserSize}</label>
          <input type="range" min={8} max={80} className="w-full" value={s.eraserSize} onChange={(e) => s.set_({ eraserSize: Number(e.target.value) })} />
        </Sec>
      )}

      {s.tool === 'select' && (
        <Sec title="選択">
          <div className="mb-2 flex gap-1.5">
            <button onClick={() => s.set_({ selectMode: 'lasso' })} className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-xs ${s.selectMode === 'lasso' ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}><Lasso size={14} />投げ縄</button>
            <button onClick={() => s.set_({ selectMode: 'rect' })} className={`flex flex-1 items-center justify-center gap-1 rounded-lg border py-1.5 text-xs ${s.selectMode === 'rect' ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}><Square size={14} />矩形</button>
          </div>
          <p className="mb-2 text-[11px] text-slate-500">囲んで選択 → 内側ドラッグで移動、右下の□で拡大縮小。</p>
          <div className="flex gap-1.5">
            <button className="btn btn-ghost flex-1 !text-red-600" disabled={!hasSel} onClick={() => s.deleteSelectedStrokes()}><Trash2 size={14} />削除</button>
            <button className="btn btn-primary flex-1" disabled={!canOcr} onClick={onOcr}><ScanText size={14} />文字起こし</button>
          </div>
          <p className="mt-1 text-[10px] text-slate-400">手書きを選択して「文字起こし」(OCR)でテキスト化できます。</p>
        </Sec>
      )}

      {showTextSec && (
        <Sec title="テキスト書式">
          <select className="input mb-2" value={ts.fontFamily} onChange={(e) => applyText({ fontFamily: e.target.value as FontKey })}>
            {(Object.keys(FONT_LABEL) as FontKey[]).map((k) => <option key={k} value={k} style={{ fontFamily: FONT_CSS[k] }}>{FONT_LABEL[k]}</option>)}
          </select>
          <div className="mb-2 flex items-center gap-2">
            <select className="input !w-20" value={ts.fontSize} onChange={(e) => applyText({ fontSize: Number(e.target.value) })}>
              {(SIZES.includes(ts.fontSize) ? SIZES : [...SIZES, ts.fontSize].sort((a, b) => a - b)).map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
            <input type="color" className="h-8 w-10 cursor-pointer rounded border" value={ts.color} onChange={(e) => applyText({ color: e.target.value })} />
          </div>
          <div className="mb-2 flex gap-1">
            {([['bold', <Bold size={15} key="b" />], ['italic', <Italic size={15} key="i" />], ['underline', <Underline size={15} key="u" />]] as const).map(([k, ic]) => (
              <button key={k} onClick={() => applyText({ [k]: !ts[k] } as Partial<TextDefaults>)} className={`flex-1 rounded-lg border py-1.5 ${ts[k] ? 'border-blue-500 bg-blue-50' : ''}`}>{ic}</button>
            ))}
          </div>
          <div className="mb-2 flex gap-1">
            {([['left', <AlignLeft size={15} key="l" />], ['center', <AlignCenter size={15} key="c" />], ['right', <AlignRight size={15} key="r" />]] as const).map(([k, ic]) => (
              <button key={k} onClick={() => applyText({ align: k })} className={`flex-1 rounded-lg border py-1.5 ${ts.align === k ? 'border-blue-500 bg-blue-50' : ''}`}>{ic}</button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button className="btn btn-ghost flex-1 text-xs" onClick={() => s.addTextAt(pageId, nb.paper.width / 2 - 140, nb.paper.height / 3)}><Type size={14} />追加</button>
            <button className="btn btn-ghost flex-1 text-xs !text-red-600" disabled={!selText} onClick={() => selText && s.selection.pageId && s.deleteText(s.selection.pageId, selText.id)}><Trash2 size={14} />削除</button>
          </div>
          <p className="mt-1 text-[10px] text-slate-400">ページの空白をダブルクリック/ダブルタップでも作成できます。</p>
        </Sec>
      )}

      <Sec title="背景">
        <div className="mb-2 grid grid-cols-4 gap-1">
          {TEMPLATES.map((t) => (
            <button key={t.key} onClick={() => s.setPageTemplate('page', pageId, t.key)}
              className={`rounded-lg border py-1.5 text-[11px] ${bg?.kind === 'template' && bg.template === t.key ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{t.label}</button>
          ))}
        </div>
        <div className="flex gap-1">
          {TEMPLATES.map((t) => (
            <button key={t.key} title={`全ページを${t.label}に`} onClick={() => { if (confirm(`全ページ(PDF・画像背景を除く)を「${t.label}」にしますか?`)) s.setPageTemplate('all', pageId, t.key); }}
              className="flex-1 rounded border py-0.5 text-[10px] text-slate-500 hover:bg-slate-100">全:{t.label}</button>
          ))}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">背景を変えても文字・手書きは消えません。</p>
        {bg?.kind === 'image' && (
          <div className="mt-3 rounded-lg bg-orange-50 p-2">
            <button onClick={() => s.set_({ adjustMode: !s.adjustMode, tool: s.adjustMode ? s.tool : 'hand' })}
              className={`btn w-full text-xs ${s.adjustMode ? 'btn-primary' : 'btn-ghost'}`}><Move size={14} />背景調整モード {s.adjustMode ? 'ON' : 'OFF'}</button>
            {s.adjustMode && (
              <div className="mt-2">
                <p className="mb-1 text-[10px] text-slate-500">ページ上をドラッグで位置調整</p>
                <label className="text-xs text-slate-500">拡大率: {Math.round((bg.w / nb.paper.width) * 100)}%</label>
                <input type="range" min={0.2} max={3} step={0.01} className="w-full" value={clamp(bg.w / nb.paper.width, 0.2, 3)} onChange={(e) => setBgScale(Number(e.target.value))} />
                <button className="btn btn-ghost mt-1 w-full text-xs" onClick={resetBg}>ページに合わせる</button>
              </div>
            )}
            {!s.adjustMode && <p className="mt-1 text-[10px] text-slate-500">通常時は背景がロックされています。</p>}
          </div>
        )}
      </Sec>
      <div className="p-3"><MousePointer2 size={0} /></div>
    </aside>
  );
}
