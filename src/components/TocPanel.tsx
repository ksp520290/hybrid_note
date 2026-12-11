import { useState } from 'react';
import { ArrowDown, ArrowUp, CornerDownRight, GripVertical, Plus, X } from 'lucide-react';
import { useEditor } from '../store/editor';
import { TOC_DESIGNS, getToc, isTocPage, suggestTitle } from '../lib/toc';
import { uid } from '../lib/util';
import type { TocDesign } from '../types';

/** 左サイドバーの「目次」タブ。冒頭の目次ページとデータ(notebook.settings.toc)を共有する */
export function TocPanel() {
  const nb = useEditor((s) => s.notebook);
  const pages = useEditor((s) => s.pages);
  const current = useEditor((s) => s.current);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  if (!nb) return null;
  const st = useEditor.getState;
  const toc = getToc(nb);
  const hasTocPage = nb.pageIds.some((id) => isTocPage(pages[id]));
  const curId = nb.pageIds[current];
  const move = (from: number, to: number) => st().patchToc((t) => {
    if (to < 0 || to >= t.items.length || from === to) return t;
    const items = t.items.slice();
    const [m] = items.splice(from, 1);
    items.splice(to, 0, m);
    return { ...t, items };
  });
  const add = (pageId: string) => {
    const no = nb.pageIds.indexOf(pageId) + 1;
    st().patchToc((t) => ({ ...t, items: [...t.items, { id: uid(), title: suggestTitle(pages[pageId], no), pageId }] }));
  };
  const toggleTocPage = (on: boolean) => {
    if (!on) {
      const tp = nb.pageIds.map((id) => pages[id]).find((p) => isTocPage(p));
      if (tp && (tp.texts.length || tp.strokes.length) && !confirm('目次ページに書き込んだ文字・手書きも一緒に削除されます(元に戻すで復元可)。続けますか?')) return;
    }
    st().setTocPage(on);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-xs">
      <div className="space-y-2 border-b p-2">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={hasTocPage} onChange={(e) => toggleTocPage(e.target.checked)} />
          冒頭に目次ページを表示
        </label>
        <div className="flex gap-1">
          <input className="input !py-1 !text-xs" value={toc.title} onChange={(e) => st().patchToc((t) => ({ ...t, title: e.target.value }))} title="目次の見出し" />
          <select className="input !w-auto !py-1 !text-xs" value={toc.design} onChange={(e) => st().patchToc((t) => ({ ...t, design: e.target.value as TocDesign }))} title="デザイン">
            {TOC_DESIGNS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select>
        </div>
        <button className="btn btn-primary w-full !py-1 !text-xs" onClick={() => add(curId)}><Plus size={14} />現在のページを目次に追加</button>
      </div>
      <div className="flex-1 space-y-1.5 overflow-auto p-2">
        {toc.items.length === 0 && <p className="p-2 leading-relaxed text-slate-500">項目がありません。ページを開いて「現在のページを目次に追加」を押してください。ページ番号は自動で追従します。</p>}
        {toc.items.map((it, i) => {
          const idx = nb.pageIds.indexOf(it.pageId);
          return (
            <div key={it.id}
              onDragOver={(e) => { e.preventDefault(); setOver(i); }}
              onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}
              className={`rounded-lg border p-1.5 ${it.pageId === curId ? 'border-blue-400 bg-blue-50' : 'bg-white'} ${over === i && drag !== null && drag !== i ? 'outline outline-2 outline-orange-400' : ''}`}>
              <div className="flex items-center gap-1">
                <span draggable className="cursor-grab text-slate-400" title="ドラッグで並び替え"
                  onDragStart={() => setDrag(i)} onDragEnd={() => { setDrag(null); setOver(null); }}><GripVertical size={14} /></span>
                <input className="input !px-1.5 !py-0.5 !text-xs" value={it.title}
                  onChange={(e) => st().patchToc((t) => ({ ...t, items: t.items.map((x) => (x.id === it.id ? { ...x, title: e.target.value } : x)) }))} />
                <button className="rounded p-1 text-red-600 hover:bg-red-50" title="項目を削除"
                  onClick={() => st().patchToc((t) => ({ ...t, items: t.items.filter((x) => x.id !== it.id) }))}><X size={14} /></button>
              </div>
              <div className="mt-1 flex items-center gap-1">
                <button className="rounded p-1 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, i - 1)} title="上へ"><ArrowUp size={14} /></button>
                <button className="rounded p-1 hover:bg-slate-100 disabled:opacity-30" disabled={i === toc.items.length - 1} onClick={() => move(i, i + 1)} title="下へ"><ArrowDown size={14} /></button>
                <select className="input !w-auto flex-1 !px-1 !py-0.5 !text-xs" value={idx} title="リンク先ページ"
                  onChange={(e) => { const pid = nb.pageIds[Number(e.target.value)]; if (pid) st().patchToc((t) => ({ ...t, items: t.items.map((x) => (x.id === it.id ? { ...x, pageId: pid } : x)) })); }}>
                  {idx < 0 && <option value={-1}>(削除されたページ)</option>}
                  {nb.pageIds.map((_, n) => <option key={n} value={n}>p.{n + 1}</option>)}
                </select>
                <button className="btn btn-ghost !px-2 !py-0.5 !text-xs" disabled={idx < 0} onClick={() => st().jumpToPage(it.pageId)} title="ジャンプ"><CornerDownRight size={13} />移動</button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
