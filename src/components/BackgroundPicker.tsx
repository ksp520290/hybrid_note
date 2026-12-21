import { useState } from 'react';
import { Move } from 'lucide-react';
import { useEditor } from '../store/editor';
import { TEMPLATES, clamp } from '../lib/util';
import { templateStyle } from './PageView';

export function BackgroundPicker() {
  const s = useEditor();
  const [preview, setPreview] = useState(true);
  const [all, setAll] = useState(false);
  const nb = s.notebook;
  if (!nb) return null;
  const pageId = nb.pageIds[s.current];
  const bg = s.pages[pageId]?.background;
  const scale = (r: number) => {
    if (bg?.kind !== 'image') return;
    const w = nb.paper.width * r, h = w * (bg.naturalH / bg.naturalW);
    s.setBackground(pageId, { ...bg, w, h, x: bg.x + (bg.w - w) / 2, y: bg.y + (bg.h - h) / 2 }, 'bgscale-' + pageId);
  };
  return (
    <div className="space-y-2 text-xs">
      <label className="flex justify-end gap-1">プレビュー<input type="checkbox" role="switch" checked={preview} onChange={(e) => setPreview(e.target.checked)} /></label>
      <div className={preview ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-1'}>
        {TEMPLATES.map((t) => (
          <button key={t.key} className={`rounded-lg border p-1.5 ${bg?.kind === 'template' && bg.template === t.key ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}
            onClick={() => { if (!all || confirm(`全ページ(PDF・画像背景を除く)を「${t.label}」にしますか?`)) s.setPageTemplate(all ? 'all' : 'page', pageId, t.key); }}>
            {preview && <span className="mb-1 block h-16 rounded border bg-white" style={{ ...templateStyle(t.key), backgroundPosition: t.key === 'dot' ? '12px 12px' : '0 0' }} />}
            {t.label}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-1"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />全ページに適用</label>
      {bg?.kind === 'image' && (
        <div className="rounded-lg bg-orange-50 p-2">
          <button className={`btn w-full text-xs ${s.adjustMode ? 'btn-primary' : 'btn-ghost'}`} onClick={() => s.set_({ adjustMode: !s.adjustMode, tool: s.adjustMode ? s.tool : 'hand' })}><Move size={14} />背景調整モード {s.adjustMode ? 'ON' : 'OFF'}</button>
          {s.adjustMode && <input type="range" aria-label="拡大率" min={0.2} max={3} step={0.01} className="w-full" value={clamp(bg.w / nb.paper.width, 0.2, 3)} onChange={(e) => scale(Number(e.target.value))} />}
        </div>
      )}
    </div>
  );
}
