import { useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Modal } from './Modal';
import { useEditor } from '../store/editor';
import { exportPagePng, exportPdf } from '../lib/export';
import { isTocPage } from '../lib/toc';
import { downloadBlob, safeName } from '../lib/util';

/** 3層合成のPDF/PNG出力。編集データ(IndexedDB)は3層のまま変更されない */
export function ExportModal({ onClose }: { onClose: () => void }) {
  const nb = useEditor((s) => s.notebook);
  const pages = useEditor((s) => s.pages);
  const current = useEditor((s) => s.current);
  const [fmt, setFmt] = useState<'pdf' | 'png'>('pdf');
  const [scope, setScope] = useState<'all' | 'current'>('all');
  const [withToc, setWithToc] = useState(true);
  const [withTapes, setWithTapes] = useState(false);
  const [scale, setScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<[number, number]>([0, 0]);
  const [err, setErr] = useState('');
  const ctl = useRef<AbortController | null>(null);
  if (!nb) return null;
  const hasToc = nb.pageIds.some((id) => isTocPage(pages[id]));
  const curId = nb.pageIds[current];

  const run = async () => {
    setBusy(true); setErr('');
    ctl.current = new AbortController();
    try {
      const base = safeName(nb.title);
      if (fmt === 'png') {
        const blob = await exportPagePng(pages[curId], nb, scale, withTapes);
        downloadBlob(blob, `${base}_p${current + 1}.png`);
      } else {
        let ids = scope === 'current' ? [curId] : nb.pageIds;
        if (!withToc) ids = ids.filter((id) => !isTocPage(pages[id]));
        const blob = await exportPdf(nb, pages, ids, { scale, withTapes, signal: ctl.current.signal, onProgress: (d, t) => setProg([d, t]) });
        downloadBlob(blob, scope === 'current' ? `${base}_p${current + 1}.pdf` : `${base}.pdf`);
      }
      onClose();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { console.error(e); setErr('出力に失敗しました: ' + ((e as Error).message || '')); }
    } finally { setBusy(false); }
  };
  const opt = (on: boolean) => `flex-1 rounded-lg border py-1.5 ${on ? 'border-blue-500 bg-blue-50 font-bold' : ''} disabled:opacity-40`;
  return (
    <Modal title="PDF・画像として出力" onClose={busy ? () => ctl.current?.abort() : onClose}>
      <div className="space-y-3 text-sm">
        <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">背景(PDF/画像/罫線)+ タイピング文字 + 手書き の3層を1枚に合成して出力します。アプリ内のデータは3層のまま残ります。</p>
        <div>
          <label className="mb-1 block font-medium">形式</label>
          <div className="flex gap-2">
            <button className={opt(fmt === 'pdf')} onClick={() => setFmt('pdf')}>PDF</button>
            <button className={opt(fmt === 'png')} onClick={() => setFmt('png')}>PNG画像(現在のページ)</button>
          </div>
        </div>
        {fmt === 'pdf' && (
          <>
            <div>
              <label className="mb-1 block font-medium">範囲</label>
              <div className="flex gap-2">
                <button className={opt(scope === 'all')} onClick={() => setScope('all')}>全ページ ({nb.pageIds.length})</button>
                <button className={opt(scope === 'current')} onClick={() => setScope('current')}>現在のページのみ (p.{current + 1})</button>
              </div>
            </div>
            <label className={`flex items-center gap-2 ${hasToc ? '' : 'opacity-40'}`}>
              <input type="checkbox" checked={withToc} disabled={!hasToc} onChange={(e) => setWithToc(e.target.checked)} />目次ページを含める
            </label>
          </>
        )}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={withTapes} onChange={(e) => setWithTapes(e.target.checked)} />マスキングテープを隠した状態で含める(暗記用プリント)
        </label>
        <div>
          <label className="mb-1 block font-medium">画質</label>
          <div className="flex gap-2">
            {([[1.5, '標準'], [2, '高画質'], [3, '最高(重い)']] as const).map(([v, l]) => (
              <button key={v} className={opt(scale === v)} onClick={() => setScale(v)}>{l}</button>
            ))}
          </div>
        </div>
        {busy && fmt === 'pdf' && (
          <div>
            <div className="h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-600 transition-all" style={{ width: `${prog[1] ? (prog[0] / prog[1]) * 100 : 5}%` }} /></div>
            <p className="mt-1 text-xs text-slate-500">合成中… {prog[0]} / {prog[1] || '?'} ページ</p>
          </div>
        )}
        {err && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{err}</p>}
        <div className="flex gap-2">
          {busy && <button className="btn btn-ghost flex-1" onClick={() => ctl.current?.abort()}>中止</button>}
          <button className="btn btn-primary flex-1" disabled={busy} onClick={run}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}出力する
          </button>
        </div>
      </div>
    </Modal>
  );
}
