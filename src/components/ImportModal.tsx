import { useRef, useState } from 'react';
import { Check, FileUp, Loader2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Modal } from './Modal';
import { createNotebook, putAsset } from '../db';
import { openPdf, renderPdfPage } from '../lib/pdf';
import { fitContain, imageSize, makePaper, uid } from '../lib/util';
import type { Background, Notebook, Paper } from '../types';
import { useEditor } from '../store/editor';

interface Item { key: string; label: string; thumb: string; pageNum?: number; file?: File }

async function thumbOfImage(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = 160 / bmp.width;
  const c = document.createElement('canvas');
  c.width = 160; c.height = Math.max(1, Math.round(bmp.height * s));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.7);
}

export function ImportModal({ notebook, onClose, onCreated }: {
  notebook?: Notebook | null; onClose: () => void; onCreated: (id: string) => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState<'new' | 'current'>(notebook ? 'current' : 'new');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [err, setErr] = useState('');
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const isPdf = useRef(false);

  const pick = async (files: FileList | null) => {
    if (!files || !files.length) return;
    setErr(''); setItems([]); setSel(new Set()); pdfRef.current = null;
    setLoading(true);
    try {
      const first = files[0];
      if (first.type === 'application/pdf' || first.name.toLowerCase().endsWith('.pdf')) {
        isPdf.current = true;
        setTitle(first.name.replace(/\.pdf$/i, ''));
        const pdf = await openPdf(first);
        pdfRef.current = pdf;
        const acc: Item[] = [];
        for (let n = 1; n <= pdf.numPages; n++) {
          const r = await renderPdfPage(pdf, n, 160, 'image/jpeg', 0.6);
          acc.push({ key: 'p' + n, label: String(n), thumb: URL.createObjectURL(r.blob), pageNum: n });
          if (n % 4 === 0 || n === pdf.numPages) { setItems([...acc]); setSel(new Set(acc.map((a) => a.key))); }
        }
      } else {
        isPdf.current = false;
        setTitle(first.name.replace(/\.[^.]+$/, ''));
        const acc: Item[] = [];
        for (const f of Array.from(files)) {
          if (!/^image\/(png|jpeg|webp)$/.test(f.type)) continue;
          acc.push({ key: uid(), label: f.name, thumb: await thumbOfImage(f), file: f });
        }
        if (!acc.length) throw new Error('PDF または PNG/JPG/WebP 画像を選択してください');
        setItems(acc); setSel(new Set(acc.map((a) => a.key)));
      }
    } catch (e) {
      console.error(e);
      setErr((e as Error).message || '読み込みに失敗しました');
    } finally { setLoading(false); }
  };

  const toggle = (k: string) => setSel((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const run = async () => {
    const chosen = items.filter((i) => sel.has(i.key));
    if (!chosen.length) return;
    setBusy(true); setErr('');
    try {
      const nbId = target === 'new' || !notebook ? uid() : notebook.id;
      const dims: { w: number; h: number }[] = [];
      const assets: { id: string; w: number; h: number; source: 'pdf' | 'image' }[] = [];
      let i = 0;
      for (const it of chosen) {
        setProgress(`${++i} / ${chosen.length} ページを変換中…`);
        if (it.pageNum && pdfRef.current) {
          const r = await renderPdfPage(pdfRef.current, it.pageNum, 1600);
          const id = await putAsset(nbId, r.blob, `pdf-p${it.pageNum}.jpg`);
          assets.push({ id, w: r.naturalW, h: r.naturalH, source: 'pdf' });
          dims.push({ w: r.naturalW, h: r.naturalH });
        } else if (it.file) {
          const id = await putAsset(nbId, it.file, it.file.name);
          const sz = await imageSize(it.file);
          assets.push({ id, w: sz.w, h: sz.h, source: 'image' });
          dims.push({ w: sz.w, h: sz.h });
        }
      }
      let paper: Paper;
      if (target === 'new' || !notebook) {
        const d = dims[0];
        const ratio = d.h / d.w;
        paper = Math.abs(ratio - 1.4142) < 0.012 ? makePaper('A4') : makePaper('free', 794, 794 * ratio);
      } else paper = notebook.paper;
      const bgs: Background[] = assets.map((a) => {
        const f = fitContain(a.w, a.h, paper.width, paper.height);
        return { kind: 'image', source: a.source, assetId: a.id, naturalW: a.w, naturalH: a.h, ...f };
      });
      if (target === 'new' || !notebook) {
        const nb = await createNotebook({
          id: nbId, title: title || '取り込みノート', cover: { kind: 'preset', preset: 4 }, paper, template: 'blank', backgrounds: bgs
        });
        onCreated(nb.id);
      } else {
        const st = useEditor.getState();
        st.insertBackgroundPages(bgs, st.current);
        onClose();
      }
    } catch (e) {
      console.error(e);
      setErr('取り込み中にエラーが発生しました: ' + ((e as Error).message || ''));
    } finally { setBusy(false); setProgress(''); }
  };

  return (
    <Modal title="PDF・画像を読み込み" onClose={busy ? () => {} : onClose} size="xl">
      <div className="space-y-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 hover:bg-slate-100">
          <FileUp size={18} />PDF(.pdf)または画像(.png/.jpg/.webp・複数可)を選択
          <input type="file" className="hidden" multiple accept=".pdf,application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { void pick(e.target.files); e.target.value = ''; }} />
        </label>
        {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} />プレビューを作成中… ({items.length}ページ)</p>}
        {items.length > 0 && (
          <>
            <div className="flex items-center justify-between text-sm">
              <span>{sel.size} / {items.length} ページを選択中</span>
              <span className="space-x-2">
                <button className="text-blue-600 underline" onClick={() => setSel(new Set(items.map((i) => i.key)))}>全選択</button>
                <button className="text-blue-600 underline" onClick={() => setSel(new Set())}>全解除</button>
              </span>
            </div>
            <div className="grid max-h-72 grid-cols-3 gap-2 overflow-auto rounded-lg border bg-slate-100 p-2 sm:grid-cols-5 md:grid-cols-6">
              {items.map((it) => (
                <button key={it.key} onClick={() => toggle(it.key)} className={`relative overflow-hidden rounded border-2 bg-white ${sel.has(it.key) ? 'border-blue-500' : 'border-transparent opacity-50'}`}>
                  <img src={it.thumb} alt="" className="block w-full" />
                  <span className="absolute bottom-0 left-0 right-0 truncate bg-black/50 px-1 text-[10px] text-white">{it.label}</span>
                  {sel.has(it.key) && <span className="absolute right-1 top-1 rounded-full bg-blue-600 p-0.5 text-white"><Check size={12} /></span>}
                </button>
              ))}
            </div>
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={target === 'new'} onChange={() => setTarget('new')} />このPDF/画像を背景にした<b>新規ノートを作成</b></label>
              {target === 'new' && <input className="input" placeholder="ノートのタイトル" value={title} onChange={(e) => setTitle(e.target.value)} />}
              {notebook && (
                <label className="flex items-center gap-2"><input type="radio" checked={target === 'current'} onChange={() => setTarget('current')} />現在開いているノートに<b>背景ページとして一括追加</b>(現在のページの後ろ)</label>
              )}
            </div>
          </>
        )}
        {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
        <div className="flex items-center justify-end gap-2">
          {progress && <span className="text-xs text-slate-500">{progress}</span>}
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>キャンセル</button>
          <button className="btn btn-primary" disabled={busy || loading || !sel.size} onClick={run}>
            {busy && <Loader2 size={14} className="animate-spin" />}取り込む
          </button>
        </div>
      </div>
    </Modal>
  );
}
