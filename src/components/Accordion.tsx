import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { usePrefs } from '../store/prefs';

/** 設定画面用のアコーディオン。開閉状態は設定(accOpen)に保存され、次回も保たれる */
export function Accordion({ id, title, desc, children, forceOpen }: { id: string; title: string; desc?: string; children: ReactNode; forceOpen?: boolean }) {
  const saved = usePrefs((p) => p.accOpen);
  const [local, setLocal] = useState<boolean | null>(forceOpen ? true : null);
  const open = local ?? saved.includes(id);
  const toggle = () => {
    const next = !open;
    setLocal(next);
    const cur = usePrefs.getState().accOpen;
    usePrefs.getState().setPref('accOpen', next ? [...new Set([...cur, id])] : cur.filter((x) => x !== id));
  };
  return (
    <section className="mb-2 overflow-hidden rounded-xl border bg-white">
      <button type="button" aria-expanded={open} onClick={toggle} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-slate-800">{title}</span>
          {desc && <span className="block truncate text-[11px] text-slate-500">{desc}</span>}
        </span>
        <ChevronDown size={18} className={`flex-none text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="border-t p-3">{children}</div>}
    </section>
  );
}

export function Toggle({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" role="switch" className="mt-1 h-4 w-4 flex-none" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {desc && <span className="block text-xs text-slate-500">{desc}</span>}
      </span>
    </label>
  );
}
