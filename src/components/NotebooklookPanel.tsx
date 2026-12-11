import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Book3D } from './Book3D';
import { COVER_STYLES, THICK_K, THICK_K_MAX, THICK_K_MIN, THICK_BASE, THICK_MAX, thickness } from '../lib/util';
import type { Cover, CoverStyle, Notebook, NotebookSettings } from '../types';

/** ノートの見た目設定: 厚みの係数 k と表紙の質感。変更は即プレビューし、確定時に onChange へ通知 */
export function NotebookLookPanel({ nb, onChange }: { nb: Notebook; onChange: (p: { cover?: Cover; settings?: Partial<NotebookSettings> }) => void }) {
  const [k, setK] = useState(nb.settings?.thickK ?? THICK_K);
  const [style, setStyle] = useState<CoverStyle>(nb.cover.style ?? 'plain');
  const preview: Notebook = { ...nb, cover: { ...nb.cover, style }, settings: { ...nb.settings, thickK: k } };
  const commitK = (v: number) => onChange({ settings: { thickK: v } });
  return (
    <div className="space-y-4 text-sm">
      <div className="flex justify-center rounded-xl bg-gradient-to-b from-stone-50 to-stone-200 py-3"><Book3D nb={preview} /></div>
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="font-medium">厚みの係数 k <span className="text-xs font-normal text-slate-500">(ホバー/タップで背表紙側に回転します)</span></label>
          <button className="btn btn-ghost !px-2 !py-0.5 text-xs" onClick={() => { setK(THICK_K); commitK(THICK_K); }}><RotateCcw size={12} />標準</button>
        </div>
        <input type="range" className="w-full" min={THICK_K_MIN} max={THICK_K_MAX} step={0.1} value={k}
          onChange={(e) => setK(Number(e.target.value))}
          onMouseUp={() => commitK(k)} onTouchEnd={() => commitK(k)} onKeyUp={() => commitK(k)} />
        <p className="text-xs text-slate-500">
          厚み = {THICK_BASE} + k × √ページ数 (上限{THICK_MAX}px)。現在 k = <b>{k.toFixed(1)}</b> → {nb.pageIds.length}ページで約 <b>{Math.round(thickness(nb.pageIds.length, k))}px</b>
        </p>
      </div>
      <div>
        <label className="mb-1 block font-medium">表紙の質感</label>
        <div className="grid grid-cols-2 gap-2">
          {COVER_STYLES.map((c) => (
            <button key={c.key} onClick={() => { setStyle(c.key); onChange({ cover: { ...nb.cover, style: c.key } }); }}
              className={`rounded-lg border py-2 ${style === c.key ? 'border-blue-500 bg-blue-50 font-bold' : 'hover:bg-slate-50'}`}>{c.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
}
