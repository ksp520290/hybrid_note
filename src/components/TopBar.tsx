import { AlertCircle, ArrowLeft, Check, Image, Loader2, PanelLeft, PanelRight, Presentation, Redo2, Search, Undo2 } from 'lucide-react';
import { usePrefs } from '../store/prefs';
import { toolEnabled } from '../lib/features';
import { useEditor } from '../store/editor';
export function TopBar({ onHome, onBackground }: { onHome: () => void; onBackground: () => void }) {
  const presentOn = usePrefs((p) => toolEnabled('laser', p.features) && !p.tbHidden.includes('present'));
  const nb = useEditor((s) => s.notebook);
  const status = useEditor((s) => s.saveStatus);
  const canUndo = useEditor((s) => s.undoStack.length > 0);
  const canRedo = useEditor((s) => s.redoStack.length > 0);
  const left = useEditor((s) => s.leftOpen);
  const right = useEditor((s) => s.rightOpen);
  const searchOpen = useEditor((s) => s.searchOpen);
  const st = useEditor.getState;
  const textOnly = !!nb?.settings?.textOnly;
  const ib = 'rounded-lg p-2 hover:bg-white/15 disabled:opacity-30';
  return (
    <header className="flex h-12 flex-none items-center gap-1 bg-slate-800 px-2 text-white">
      <button className={ib} onClick={onHome} title="ホーム(本棚)へ戻る"><ArrowLeft size={18} /></button>
      <button className={`${ib} ${left ? 'bg-white/10' : ''}`} onClick={() => st().set_({ leftOpen: !left })} title="ページ一覧・目次"><PanelLeft size={18} /></button>
      <button className={`${ib} ${right ? 'bg-white/10' : ''}`} onClick={() => st().set_({ rightOpen: !right })} title="ツールパレット"><PanelRight size={18} /></button>
      {!textOnly && <button className={ib} onClick={onBackground} title="背景"><Image size={18} /></button>}
      {!textOnly && presentOn && <button className={ib} onClick={() => st().startPresent()} title="プレゼンモード"><Presentation size={18} /></button>}
      <div className="mx-2 min-w-0 flex-1 truncate text-sm font-semibold">{nb?.title}</div>
      <div className="mr-2 flex items-center gap-1 text-xs text-slate-300">
        {status === 'saved' && <><Check size={14} className="text-green-400" />保存済み</>}
        {(status === 'dirty' || status === 'saving') && <><Loader2 size={14} className="animate-spin" />保存中…</>}
        {status === 'error' && <><AlertCircle size={14} className="text-red-400" />保存エラー</>}
      </div>
      {!textOnly && (<>
      <button className={`${ib} ${searchOpen ? 'bg-white/10' : ''}`} onClick={() => st().set_({ searchOpen: !searchOpen })} title="ノート内検索 (Ctrl+F)"><Search size={18} /></button>
      <button className={ib} disabled={!canUndo} onClick={() => st().undo()} title="元に戻す (Ctrl+Z)"><Undo2 size={18} /></button>
      <button className={ib} disabled={!canRedo} onClick={() => st().redo()} title="やり直す (Ctrl+Y)"><Redo2 size={18} /></button>
      </>)}
    </header>
  );
}
