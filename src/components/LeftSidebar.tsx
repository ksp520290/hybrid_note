import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Settings, Trash2 } from 'lucide-react';
import { useEditor } from '../store/editor';
import { PageView } from './PageView';
import { TocPanel } from './TocPanel';

const TW = 124; // サムネイル幅

function LazyThumb({ pageId }: { pageId: string }) {
  const paper = useEditor((s) => s.notebook?.paper);
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) { setVis(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  if (!paper) return null;
  const sc = TW / paper.width;
  return (
    <div ref={ref} className="bg-white" style={{ width: TW, height: paper.height * sc }}>
      {vis && <PageView pageId={pageId} scale={sc} interactive={false} />}
    </div>
  );
}

export function LeftSidebar({ onSettings }: { onSettings: () => void }) {
  const nb = useEditor((s) => s.notebook);
  const current = useEditor((s) => s.current);
  const viewMode = useEditor((s) => s.viewMode);
  const [tab, setTab] = useState<'pages' | 'toc'>('pages');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const curRef = useRef<HTMLDivElement>(null);
  useEffect(() => { curRef.current?.scrollIntoView({ block: 'nearest' }); }, [current]);
  if (!nb) return null;
  const st = useEditor.getState;
  const start = viewMode === 'spread' ? current - (current % 2) : current;
  const inView = (i: number) => (viewMode === 'spread' ? i === start || i === start + 1 : i === current);

  return (
    <aside className={`flex flex-none flex-col border-r bg-white ${tab === 'toc' ? 'w-[248px]' : 'w-[176px]'}`}>
      <div className="flex border-b text-xs">
        <button className={`flex-1 py-2 ${tab === 'pages' ? 'border-b-2 border-blue-600 font-bold text-blue-700' : 'text-slate-500'}`} onClick={() => setTab('pages')}>ページ</button>
        <button className={`flex-1 py-2 ${tab === 'toc' ? 'border-b-2 border-blue-600 font-bold text-blue-700' : 'text-slate-500'}`} onClick={() => setTab('toc')}>目次</button>
        <button className="flex-none border-l px-2.5 text-slate-500 hover:bg-slate-100" title="このノートの設定(暗記テープ・赤文字の一括隠し など)" aria-label="このノートの設定" onClick={onSettings}><Settings size={15} /></button>
      </div>
      {tab === 'toc' ? (
        <TocPanel />
      ) : (
        <>
          <div className="flex flex-wrap gap-1 border-b p-1.5">
            <button className="btn btn-ghost !p-1.5" title="現在のページの次に追加" onClick={() => st().addPage()}><Plus size={15} /></button>
            <button className="btn btn-ghost !p-1.5" title="複製" onClick={() => st().duplicatePage(nb.pageIds[current])}><Copy size={15} /></button>
            <button className="btn btn-ghost !p-1.5" title="上へ移動" disabled={current <= 0} onClick={() => st().movePage(current, current - 1)}><ArrowUp size={15} /></button>
            <button className="btn btn-ghost !p-1.5" title="下へ移動" disabled={current >= nb.pageIds.length - 1} onClick={() => st().movePage(current, current + 1)}><ArrowDown size={15} /></button>
            <button className="btn btn-ghost !p-1.5 !text-red-600" title="削除" disabled={nb.pageIds.length <= 1}
              onClick={() => { if (confirm('このページを削除しますか?(元に戻すで復元できます)')) st().deletePage(nb.pageIds[current]); }}><Trash2 size={15} /></button>
          </div>
          <div className="flex-1 space-y-2 overflow-auto p-2">
            {nb.pageIds.map((id, i) => (
              <div
                key={id} ref={i === current ? curRef : undefined} draggable
                onDragStart={() => setDragIdx(i)}
                onDragOver={(e) => { e.preventDefault(); setOverIdx(i); }}
                onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}
                onDrop={() => { if (dragIdx !== null) st().movePage(dragIdx, i); setDragIdx(null); setOverIdx(null); }}
                onClick={() => st().setCurrent(i)}
                className={`cursor-pointer rounded p-1 ${inView(i) ? 'bg-blue-100 ring-2 ring-blue-500' : 'hover:bg-slate-100'} ${overIdx === i && dragIdx !== null && dragIdx !== i ? 'outline outline-2 outline-orange-400' : ''}`}
              >
                <div className="pointer-events-none overflow-hidden border border-slate-200"><LazyThumb pageId={id} /></div>
                <div className="mt-0.5 text-center text-[11px] text-slate-500">{i + 1}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
