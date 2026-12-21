import { usePrefs, type PenState } from '../store/prefs';

export function DblTapPanel() {
  const mode = usePrefs((p) => p.dblTap);
  const pen = usePrefs((p) => p.penDefault);
  const set = usePrefs((p) => p.setPref);
  const upd = (v: Partial<PenState>) => set('penDefault', { ...pen, ...v });
  return (
    <div className="space-y-2 text-sm">
      <label className="block">ダブルタップの動作
        <select className="input" value={mode} onChange={(e) => set('dblTap', e.target.value as typeof mode)}>
          <option value="toggle">ペン⇔テキストを交互に切替</option><option value="text">テキストのみ</option><option value="pen">ペンのみ</option><option value="off">オフ</option>
        </select>
      </label>
      <label className="block">初期のペンの種類
        <select className="input" value={pen.tool} onChange={(e) => upd({ tool: e.target.value as PenState['tool'], width: e.target.value === 'marker' ? 22 : 3 })}>
          <option value="pen">ペン</option><option value="marker">マーカー</option>
        </select>
      </label>
      <label className="flex items-center gap-2">色<input type="color" value={pen.color} onChange={(e) => upd({ color: e.target.value })} /></label>
      <label className="block">太さ: {pen.width}<input type="range" className="w-full" min={1} max={32} step={0.5} value={pen.width} onChange={(e) => upd({ width: Number(e.target.value) })} /></label>
      <p className="text-xs text-slate-500">初期値は、ペンの使用履歴がないときに使います。内蔵ペン(スタイラス)のダブルタップは筆記として扱います。</p>
    </div>
  );
}
