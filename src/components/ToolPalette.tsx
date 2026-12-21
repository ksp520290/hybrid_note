import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Download, FileUp, GraduationCap, HelpCircle, Image, Layers, Presentation, Users } from 'lucide-react';
import { useEditor } from '../store/editor';
import { useFeature } from '../store/prefs';
import { InlineModal } from './Modal';
import { BackgroundPicker } from './BackgroundPicker';
import { LayerPanel } from './LayerPanel';
import { ImportModal } from './ImportModal';
import { ExportModal } from './ExportModal';
import { SettingsModal } from './SettingsModal';
import { FlashcardsModal } from './FlashcardsModal';
import { SyncPanel } from './SyncPanel';
import { toolEnabled } from '../lib/features';
import { usePrefs } from '../store/prefs';

/** 右サイドバー: アイコンでジャンプできる単一展開アコーディオン */
export function ToolPalette({ onOcrSettings }: { onOcrSettings: () => void }) {
  const nb = useEditor((s) => s.notebook);
  useEditor((s) => s.layerPanel);
  const cards = useFeature('cards'), sync = useFeature('sync');
  const present = usePrefs((p) => toolEnabled('laser', p.features));
  const [open, setOpen] = useState<string | null>('bg');
  const refs = useRef<Record<string, HTMLElement | null>>({});
  if (!nb) return null;
  const none = () => {};
  const items: [string, string, ReactNode, () => ReactNode][] = ([
    ['bg', '背景', <Image size={18} />, () => <BackgroundPicker />],
    ['layer', '編集レイヤー', <Layers size={18} />, () => <><LayerPanel inline /><label className="mt-2 flex gap-1 text-xs"><input type="checkbox" checked={useEditor.getState().layerPanel} onChange={(e) => useEditor.getState().set_({ layerPanel: e.target.checked })} />ノート上にも表示</label></>],
    present && ['present', 'プレゼンモード', <Presentation size={18} />, () => <button className="btn btn-primary w-full" onClick={() => useEditor.getState().startPresent()}>プレゼンを開始</button>],
    cards && ['cards', 'フラッシュカード', <GraduationCap size={18} />, () => <FlashcardsModal notebookId={nb.id} onClose={none} onOpenSettings={onOcrSettings} />],
    sync && ['sync', '複数端末で同期', <Users size={18} />, () => <SyncPanel />],
    ['import', 'PDF・画像を読み込み', <FileUp size={18} />, () => <ImportModal notebook={nb} onClose={() => setOpen(null)} onCreated={(id) => { location.hash = '#/note/' + id; }} />],
    ['export', 'PDF・画像として出力', <Download size={18} />, () => <ExportModal onClose={() => setOpen(null)} />],
    ['settings', '設定・ヘルプ', <HelpCircle size={18} />, () => <SettingsModal onClose={none} />]
  ] as const).filter(Boolean) as [string, string, ReactNode, () => ReactNode][];
  const jump = (id: string) => {
    setOpen(id);
    requestAnimationFrame(() => refs.current[id]?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };
  return (
    <aside data-keepfocus className="flex w-72 max-w-[85vw] flex-none flex-col border-l bg-white max-sm:absolute max-sm:bottom-0 max-sm:right-0 max-sm:top-12 max-sm:z-40 max-sm:shadow-xl">
      <nav className="flex flex-wrap gap-1 border-b p-2">
        {items.map(([id, label, icon]) => (
          <button key={id} title={label} aria-label={label} onClick={() => jump(id)}
            className={`rounded-lg p-2 ${open === id ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{icon}</button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <InlineModal.Provider value={true}>
          {items.map(([id, label, , body]) => (
            <section key={id} ref={(el) => { refs.current[id] = el; }} className="border-b">
              <button aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)} className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-bold text-slate-800">
                {label}<ChevronDown size={16} className={open === id ? 'rotate-180' : ''} />
              </button>
              {open === id && <div className="p-3 pt-0">{body()}</div>}
            </section>
          ))}
        </InlineModal.Provider>
      </div>
    </aside>
  );
}
