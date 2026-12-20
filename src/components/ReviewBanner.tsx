import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { dueCountByNotebook } from '../lib/cards';
import { FlashcardsModal } from './FlashcardsModal';
import { useFeature } from '../store/prefs';

let shown = false; // アプリを開いて最初の1回だけ表示

/** アプリ起動時の擬似通知バー: 復習期限のカードがあるときだけ、画面上部に通知風のバーを出す */
export function ReviewBanner() {
  const on = useFeature('cards');
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (shown) return;
    shown = true;
    void dueCountByNotebook().then((m) => setCount(Object.values(m).reduce((a, b) => a + b, 0))).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!count) return;
    const t = window.setTimeout(() => setCount(0), 20000);
    return () => window.clearTimeout(t);
  }, [count]);
  return (
    <>
      {on && count > 0 && (
        <div role="status" className="fixed left-1/2 top-3 z-[70] flex w-[min(92vw,420px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-amber-200 bg-white/95 px-3 py-2.5 shadow-xl backdrop-blur">
          <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-amber-100 text-amber-700"><Bell size={18} /></span>
          <button className="min-w-0 flex-1 text-left" onClick={() => { setOpen(true); setCount(0); }}>
            <span className="block text-sm font-bold text-slate-800">復習の時間です</span>
            <span className="block text-xs text-slate-500">復習するカードが {count} 枚あります。タップして始める</span>
          </button>
          <button aria-label="閉じる" className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => setCount(0)}><X size={16} /></button>
        </div>
      )}
      {on && open && <FlashcardsModal notebookId={null} onClose={() => setOpen(false)} />}
    </>
  );
}
