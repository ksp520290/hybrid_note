import { useEffect, useRef, useState } from 'react';
import { Stamp } from 'lucide-react';
import { useEditor } from '../store/editor';

/** 長押しメニュー: 選択中の図形・手書き・テキストボックスを「エレメント(スタンプ)」として登録する */
export function ElementMenu() {
  const m = useEditor((s) => s.elementMenu);
  const [name, setName] = useState('スタンプ');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (m) { setName('スタンプ'); setTimeout(() => ref.current?.select(), 30); } }, [m]);
  if (!m) return null;
  const close = () => useEditor.setState({ elementMenu: null });
  const W = typeof window !== 'undefined' ? window.innerWidth : 1000;
  const H = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(m.x, W - 268));
  const top = Math.max(8, Math.min(m.y + 8, H - 150));
  const register = () => {
    const s = useEditor.getState();
    const ok = s.registerSelectionAsElement(name);
    s.say(ok ? 'エレメントに登録しました(ツールバーの「スタンプ」から使えます)' : '登録できる選択がありません');
    close();
  };
  return (
    <>
      <div className="fixed inset-0 z-[80]" onPointerDown={close} />
      <div data-nopan className="fixed z-[81] w-64 rounded-xl border bg-white p-3 shadow-xl" style={{ left, top }}>
        <div className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-700"><Stamp size={15} />エレメントとして登録</div>
        <input ref={ref} className="input mb-2" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') register(); if (e.key === 'Escape') close(); }} aria-label="エレメント名" />
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" onClick={register}>登録</button>
          <button className="btn btn-ghost flex-1" onClick={close}>キャンセル</button>
        </div>
      </div>
    </>
  );
}
