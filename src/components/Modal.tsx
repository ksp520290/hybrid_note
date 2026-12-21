import { createContext, useContext, type ReactNode } from 'react';

/** true の中では Modal を枠なしで描画する(右サイドバーのアコーディオン内) */
export const InlineModal = createContext(false);
import { X } from 'lucide-react';

export function Modal({ title, onClose, children, size = 'md' }: {
  title: string; onClose: () => void; children: ReactNode; size?: 'md' | 'lg' | 'xl';
}) {
  const inline = useContext(InlineModal);
  if (inline) return <div className="text-sm">{children}</div>;
  const w = size === 'xl' ? 'max-w-4xl' : size === 'lg' ? 'max-w-2xl' : 'max-w-md';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`flex max-h-[92vh] w-full ${w} flex-col rounded-xl bg-white shadow-2xl`}>
        <header className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="text-base font-bold text-slate-800">{title}</h2>
          <button className="rounded p-1 hover:bg-slate-100" onClick={onClose} aria-label="閉じる"><X size={18} /></button>
        </header>
        <div className="overflow-auto p-4">{children}</div>
      </div>
    </div>
  );
}
