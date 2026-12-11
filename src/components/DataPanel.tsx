import { useCallback, useEffect, useRef, useState } from 'react';
import { Archive, Download, HardDrive, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { exportBackup, getUsage, importBackup, requestPersist, type UsageInfo } from '../lib/backup';
import { downloadBlob, formatBytes } from '../lib/util';

/** 設定: IndexedDB使用容量の目安 + 完全バックアップ(ZIP/JSON)・復元 */
export function DataPanel({ onChanged }: { onChanged?: () => void }) {
  const [u, setU] = useState<UsageInfo | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [overwrite, setOverwrite] = useState(false);
  const [restoreSettings, setRestoreSettings] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const reload = useCallback(() => { void getUsage().then(setU).catch(console.error); }, []);
  useEffect(reload, [reload]);

  const doExport = async (format: 'zip' | 'json') => {
    setBusy('export'); setMsg(null);
    try {
      const { blob, ext } = await exportBackup({ format, settings: true });
      downloadBlob(blob, `hybrid-note-backup-${new Date().toISOString().slice(0, 10)}.${ext}`);
      setMsg({ ok: true, text: `バックアップを書き出しました(${formatBytes(blob.size)})` });
    } catch (e) { setMsg({ ok: false, text: 'エクスポートに失敗: ' + (e as Error).message }); }
    setBusy('');
  };
  const doImport = async (f?: File) => {
    if (!f) return;
    if (overwrite && !confirm('バックアップ内と同じIDのノートを上書きします。よろしいですか?')) return;
    setBusy('import'); setMsg(null);
    try {
      const n = await importBackup(f, { overwrite, restoreSettings });
      setMsg({ ok: true, text: `${n}冊を${overwrite ? '復元' : '追加'}しました` });
      reload(); onChanged?.();
    } catch (e) { setMsg({ ok: false, text: 'インポートに失敗: ' + (e as Error).message }); }
    setBusy('');
  };
  const appBytes = u ? u.assetBytes + u.pageBytes : 0;
  const pct = u?.usage && u.quota ? Math.min(100, (u.usage / u.quota) * 100) : 0;

  return (
    <div className="space-y-4 text-sm">
      <section className="rounded-xl border p-3">
        <h3 className="mb-2 flex items-center gap-1 font-bold"><HardDrive size={16} />保存容量の目安 (IndexedDB)</h3>
        {!u ? <Loader2 className="animate-spin" size={16} /> : (
          <>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
              <span>ノート数</span><b className="text-right text-slate-800">{u.notebooks}冊</b>
              <span>PDF・画像データ ({u.assetCount}点)</span><b className="text-right text-slate-800">{formatBytes(u.assetBytes)}</b>
              <span>ページ(文字・手書き)</span><b className="text-right text-slate-800">{formatBytes(u.pageBytes)}</b>
              <span>アプリ使用量の合計</span><b className="text-right text-slate-800">{formatBytes(appBytes)}</b>
            </div>
            {u.usage !== undefined && u.quota ? (
              <div className="mt-2">
                <div className="h-2 overflow-hidden rounded bg-slate-200"><div className={`h-full ${pct > 80 ? 'bg-red-500' : 'bg-blue-600'}`} style={{ width: `${Math.max(pct, 1)}%` }} /></div>
                <p className="mt-1 text-[11px] text-slate-500">ブラウザ全体の見積り: {formatBytes(u.usage)} / 上限の目安 {formatBytes(u.quota)} ({pct.toFixed(1)}%)</p>
              </div>
            ) : <p className="mt-2 text-[11px] text-slate-500">このブラウザは容量の見積りに対応していません。</p>}
            <button className="btn btn-ghost mt-2 !text-xs" onClick={async () => { const ok = await requestPersist(); setMsg({ ok, text: ok ? '永続ストレージが許可されました(自動削除されにくくなります)' : '許可されませんでした(ブラウザの判断です)' }); reload(); }}>
              <ShieldCheck size={14} />{u.persisted ? '永続ストレージ: 許可済み' : '永続ストレージを要求'}
            </button>
          </>
        )}
      </section>

      <section className="rounded-xl border p-3">
        <h3 className="mb-2 flex items-center gap-1 font-bold"><Archive size={16} />完全バックアップ</h3>
        <p className="mb-2 text-xs text-slate-500">全ノート・ページ・PDF/画像データ・アプリ設定をまとめて保存します。ZIPが推奨(軽量・高速)。OCRのAPIキーは含まれません。</p>
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1" disabled={!!busy} onClick={() => doExport('zip')}>
            {busy === 'export' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}ZIPで書き出し
          </button>
          <button className="btn btn-ghost flex-1" disabled={!!busy} onClick={() => doExport('json')}><Download size={14} />JSONで書き出し</button>
        </div>
      </section>

      <section className="rounded-xl border p-3">
        <h3 className="mb-2 flex items-center gap-1 font-bold"><Upload size={16} />インポート・復元</h3>
        <label className="mb-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />同じIDのノートを上書きして復元する(未チェック=コピーとして追加)</label>
        <label className="mb-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={restoreSettings} onChange={(e) => setRestoreSettings(e.target.checked)} />アプリ設定(ページめくり等)も復元する</label>
        <button className="btn btn-ghost w-full" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          {busy === 'import' ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}バックアップファイル(.zip / .json)を選択
        </button>
        <input ref={fileRef} type="file" accept=".zip,.json,application/zip,application/json" className="hidden" onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ''; }} />
      </section>
      {msg && <p className={`rounded p-2 text-xs ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
    </div>
  );
}
