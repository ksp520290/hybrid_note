import { useEffect, useRef, useState } from 'react';
import { Copy, Loader2, ScanText } from 'lucide-react';
import { Modal } from './Modal';
import { useEditor } from '../store/editor';
import { getSetting } from '../db';
import { DEFAULT_MODEL, ocrImage } from '../lib/gemini';
import { renderRegionPng, type Region } from '../lib/ocrRender';
import { strokeBounds, unionBounds } from '../lib/ink';

export function OcrDialog({ onClose, onOpenSettings, replace = false }: { onClose: () => void; onOpenSettings: () => void; replace?: boolean }) {
  const sel = useEditor((s) => s.selection);
  const page = useEditor((s) => (s.selection.pageId ? s.pages[s.selection.pageId] : undefined));
  const paper = useEditor((s) => s.notebook?.paper);
  const [includeBg, setIncludeBg] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [b64, setB64] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState('');
  const [needKey, setNeedKey] = useState(false);
  const [copied, setCopied] = useState(false);
  const autoRan = useRef(false);

  let region: Region | null = null;
  if (page && paper) {
    const hit = page.strokes.filter((s) => sel.strokeIds.includes(s.id));
    const ub = unionBounds(hit.map(strokeBounds), 14);
    const r = ub ? { x: ub.minX, y: ub.minY, w: ub.maxX - ub.minX, h: ub.maxY - ub.minY } : sel.region;
    if (r) {
      const x = Math.max(0, r.x), y = Math.max(0, r.y);
      region = { x, y, w: Math.max(10, Math.min(paper.width - x, r.w)), h: Math.max(10, Math.min(paper.height - y, r.h)) };
    }
  }
  const rkey = region ? `${region.x}|${region.y}|${region.w}|${region.h}` : '';

  useEffect(() => {
    let ok = true;
    if (!page || !region) return;
    renderRegionPng(page, region, { includeBg, onlyIds: includeBg ? undefined : sel.strokeIds }).then((r) => {
      if (ok) { setPreview(r.dataUrl); setB64(r.base64); }
    });
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includeBg, rkey]);

  const run = async () => {
    setErr(''); setNeedKey(false); setBusy(true);
    try {
      const key = await getSetting<string>('geminiKey', '');
      const model = await getSetting<string>('geminiModel', DEFAULT_MODEL);
      if (!key) { setNeedKey(true); return; }
      setResult(await ocrImage(key, model, b64));
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(false); }
  };

  // 「テキスト変換」から開いた場合は、画像の準備ができ次第そのまま変換を始める(APIキー未設定なら案内を表示)
  useEffect(() => {
    if (replace && b64 && !autoRan.current) { autoRan.current = true; void run(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replace, b64]);

  const replaceWithText = () => {
    if (!sel.pageId || !region || !result.trim()) return;
    useEditor.getState().replaceStrokesWithText(sel.pageId, sel.strokeIds, result, region);
    onClose();
  };

  const insert = () => {
    if (!sel.pageId || !region || !paper) return;
    const st = useEditor.getState();
    st.addTextAt(sel.pageId, region.x, Math.min(paper.height - 40, region.y + region.h + 24), result, Math.max(120, Math.min(paper.width - region.x - 4, Math.max(region.w, 240))));
    onClose();
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(result); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr('コピーに失敗しました。テキストを手動で選択してください。'); }
  };

  return (
    <Modal title={replace ? '手書きをテキストに変換' : '手書きの文字起こし(OCR)'} onClose={onClose} size="lg">
      {!region ? <p className="text-sm">範囲が選択されていません。</p> : (
        <div className="space-y-3">
          <div className="flex max-h-48 items-center justify-center overflow-auto rounded-lg border bg-slate-50 p-2">
            {preview ? <img src={preview} alt="選択範囲" className="max-h-44 object-contain" /> : <Loader2 className="animate-spin" />}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeBg} onChange={(e) => setIncludeBg(e.target.checked)} />
            背景(PDF/画像)・テキストも含めて認識する
          </label>
          <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">
            「文字起こし開始」を押した時だけ、この画像がGoogle(Gemini API)へ直接送信されます。ノートの保存・編集は常にオフラインです。
          </p>
          <button className="btn btn-primary w-full" disabled={busy || !b64} onClick={run}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <ScanText size={16} />}文字起こし開始
          </button>
          {needKey && (
            <div className="rounded-lg bg-blue-50 p-3 text-sm">
              Gemini APIキーが未設定です。
              <button className="ml-2 font-bold text-blue-700 underline" onClick={() => { onClose(); onOpenSettings(); }}>設定ガイドを開く</button>
            </div>
          )}
          {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
          {result && (
            <div>
              <textarea className="input h-40 font-mono" value={result} onChange={(e) => setResult(e.target.value)} />
              <div className="mt-2 flex gap-2">
                {replace && sel.strokeIds.length > 0 && <button className="btn btn-primary flex-1" onClick={replaceWithText}>手書きをテキストに置き換える</button>}
                <button className={`btn flex-1 ${replace && sel.strokeIds.length > 0 ? 'btn-ghost' : 'btn-primary'}`} onClick={insert}>テキストボックスとして挿入</button>
                <button className="btn btn-ghost flex-1" onClick={copy}><Copy size={14} />{copied ? 'コピーしました' : 'クリップボードへコピー'}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
