import { EyeOff, Eraser, Wand } from 'lucide-react';
import { useEditor } from '../store/editor';
import { DETECTORS, getRedSources } from '../lib/redMask';
import type { RedSource } from '../types';

/** 暗記テープの設定と実行: 赤文字の検知対象(ノートごと・初期値はテキストボックス内のみ)と、一括で隠す操作 */
export function MaskPanel() {
  const nb = useEditor((s) => s.notebook);
  if (!nb) return null;
  const sources = getRedSources(nb);
  const toggle = (k: RedSource, on: boolean) => {
    const next = on ? [...new Set([...sources, k])] : sources.filter((x) => x !== k);
    useEditor.getState().patchSettings((st) => ({ ...st, redMask: { sources: next } }));
  };
  const st = useEditor.getState;
  const run = (scope: 'page' | 'all') => {
    if (!sources.length) { st().say('検知対象が選ばれていません'); return; }
    const n = st().maskRed(scope);
    st().say(n ? `赤文字 ${n} か所をテープで隠しました` : '隠せる赤文字が見つかりませんでした(検知対象の設定を確認してください)');
  };
  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1 text-xs font-bold text-slate-500">赤文字の検知対象(このノート)</div>
        {DETECTORS.map((d) => (
          <label key={d.key} className={`flex items-start gap-2 py-0.5 ${d.available ? '' : 'opacity-50'}`}>
            <input type="checkbox" className="mt-1" disabled={!d.available} checked={sources.includes(d.key)} onChange={(e) => toggle(d.key, e.target.checked)} />
            <span>{d.label}{d.note && <span className="ml-1 text-[11px] text-slate-500">({d.note})</span>}</span>
          </label>
        ))}
        <p className="mt-1 text-[11px] text-slate-500">初期設定は「テキストボックス内のみ」です。実行するたびに前回の自動テープは作り直されます(手で貼ったテープは残ります)。</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary" onClick={() => run('page')}><EyeOff size={15} />表示中のページで隠す</button>
        <button className="btn btn-primary" onClick={() => run('all')}><EyeOff size={15} />全ページで隠す</button>
        <button className="btn btn-ghost" onClick={() => { const n = st().clearAutoTapes('page'); st().say(`自動テープ ${n} 個を消しました`); }}><Eraser size={15} />このページの自動テープを消す</button>
        <button className="btn btn-ghost" onClick={() => { const n = st().clearAutoTapes('all'); st().say(`自動テープ ${n} 個を消しました`); }}><Eraser size={15} />全ページの自動テープを消す</button>
      </div>
      <div className="flex gap-2">
        <button className="btn btn-ghost flex-1" onClick={() => st().setAllTapes(false)}><Wand size={14} />すべてのテープを隠す</button>
        <button className="btn btn-ghost flex-1" onClick={() => st().setAllTapes(true)}>すべて表示</button>
      </div>
      <p className="text-[11px] text-slate-500">テープはタップで表示/非表示を切り替えられます(ツールバーの「マスキングテープ」「移動」「レーザー」ツール中)。</p>
    </div>
  );
}
