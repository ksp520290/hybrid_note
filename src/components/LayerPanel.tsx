import { useEffect, useRef } from 'react';
import { Eye, EyeOff, Layers } from 'lucide-react';
import { useEditor, type LayerTarget } from '../store/editor';

const OPTS: { key: LayerTarget; label: string }[] = [
  { key: 'all', label: '両方' },
  { key: 'text', label: 'テキスト' },
  { key: 'ink', label: '手書き' }
];

/** レイヤー選択UI: 編集する層(テキスト/手書き)の切り替えと、各層の表示ON/OFF。
 *  端末ごとに担当の層を分けておくと、複数端末の同時操作でも互いの層を触らずに済む。 */
export function LayerPanel({ inline }: { inline?: boolean }) {
  const shown = useEditor((s) => s.layerPanel);
  const box = useRef<HTMLDivElement>(null);
  // 起動時: 紙面と重なる場合は隠す(サイドバーから操作・再表示できる)
  useEffect(() => {
    if (inline) return;
    const t = window.setTimeout(() => {
      const a = box.current?.getBoundingClientRect();
      const hit = !!a && [...document.querySelectorAll('[data-page-id]')].some((p) => { const b = p.getBoundingClientRect(); return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top; });
      useEditor.getState().set_({ layerPanel: !hit });
    }, 120);
    return () => window.clearTimeout(t);
  }, [inline]);
  const layer = useEditor((s) => s.layer);
  const showText = useEditor((s) => s.showText);
  const showInk = useEditor((s) => s.showInk);
  const textOnly = useEditor((s) => !!s.notebook?.settings?.textOnly);
  if (textOnly) return null;
  const eye = (on: boolean, label: string, toggle: () => void) => (
    <button onClick={toggle} title={`${label}を${on ? '隠す' : '表示'}`} aria-label={`${label}の表示切替`}
      className={`rounded p-1 ${on ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-100'}`}>
      {on ? <Eye size={14} /> : <EyeOff size={14} />}
    </button>
  );
  return (
    <div ref={box} data-nopan className={inline ? 'flex flex-col gap-2 text-xs' : `absolute left-3 top-14 z-10 flex flex-col gap-1 rounded-lg bg-white/95 p-1.5 text-xs shadow ${shown ? '' : 'invisible'}`}>
      <div className="flex items-center gap-1 px-1 font-bold text-slate-500"><Layers size={13} />編集レイヤー</div>
      <div className="flex overflow-hidden rounded-md border">
        {OPTS.map((o) => (
          <button key={o.key} onClick={() => useEditor.getState().setLayer(o.key)}
            className={`px-2 py-1 ${layer === o.key ? 'bg-blue-600 text-white' : 'hover:bg-slate-100'}`}>{o.label}</button>
        ))}
      </div>
      <div className="flex items-center justify-between px-1 text-slate-600">
        <span className="flex items-center">テキスト{eye(showText, 'テキスト', () => useEditor.setState({ showText: !showText }))}</span>
        <span className="flex items-center">手書き{eye(showInk, '手書き', () => useEditor.setState({ showInk: !showInk }))}</span>
      </div>
    </div>
  );
}
