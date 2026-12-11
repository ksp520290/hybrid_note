import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, ListOrdered, Search, X } from 'lucide-react';
import { useEditor } from '../store/editor';
import { searchNotebook, type Hit } from '../lib/search';

/** ノート内キーワード検索(テキストボックスの文章 + 目次タイトル)。ヒットをタップでそのページへジャンプ */
export function SearchPanel() {
  const nb = useEditor((s) => s.notebook);
  const pages = useEditor((s) => s.pages);
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  const hits = useMemo(() => (nb ? searchNotebook(nb, pages, q) : []), [nb, pages, q]);
  const close = () => useEditor.getState().set_({ searchOpen: false });
  const go = (h: Hit, i: number) => {
    setIdx(i);
    const st = useEditor.getState();
    st.jumpToPage(h.pageId);
    st.flashText(h.pageId, h.textId);
  };
  return (
    <div className="fixed right-2 top-[52px] z-40 flex max-h-[70vh] w-[min(24rem,calc(100vw-1rem))] flex-col rounded-xl border bg-white shadow-xl">
      <div className="flex items-center gap-2 border-b p-2">
        <Search size={16} className="flex-none text-slate-400" />
        <input ref={input} className="min-w-0 flex-1 text-sm outline-none" placeholder="ノート内を検索(文字・目次タイトル)" value={q}
          onChange={(e) => { setQ(e.target.value); setIdx(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') close();
            if (e.key === 'Enter' && hits.length) { const n = e.shiftKey ? (idx - 1 + hits.length) % hits.length : (idx + 1) % hits.length; go(hits[n], n); }
          }} />
        {q.trim() && <span className="flex-none text-xs text-slate-500">{hits.length}件</span>}
        <button className="rounded p-1 hover:bg-slate-100" onClick={close} aria-label="閉じる"><X size={16} /></button>
      </div>
      <div className="overflow-auto">
        {q.trim() && hits.length === 0 && <p className="p-4 text-center text-sm text-slate-500">見つかりませんでした</p>}
        {hits.map((h, i) => (
          <button key={i} onClick={() => go(h, i)} className={`flex w-full items-start gap-2 border-b px-3 py-2 text-left text-sm hover:bg-slate-50 ${i === idx ? 'bg-blue-50' : ''}`}>
            {h.kind === 'toc' ? <ListOrdered size={15} className="mt-0.5 flex-none text-blue-600" /> : <FileText size={15} className="mt-0.5 flex-none text-slate-400" />}
            <span className="min-w-0 flex-1 break-all">{h.snippet}</span>
            <span className="flex-none rounded bg-slate-100 px-1.5 text-xs text-slate-600">p.{h.pageNo}</span>
          </button>
        ))}
        {!q.trim() && <p className="p-4 text-center text-xs text-slate-400">Enterで次のヒット / Shift+Enterで前のヒット</p>}
      </div>
    </div>
  );
}
