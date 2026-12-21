import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookPlus, Download, FileUp, GraduationCap, HelpCircle, MoreVertical, Search, Upload, Users } from 'lucide-react';
import { Modal } from '../components/Modal';
import { ImportModal } from '../components/ImportModal';
import { SettingsModal } from '../components/SettingsModal';
import { Book3D } from '../components/Book3D';
import { FlashcardsModal } from '../components/FlashcardsModal';
import { dueCountByNotebook } from '../lib/cards';
import { useFeature, usePrefs } from '../store/prefs';
import { NotebookLookPanel } from '../components/NotebookLookPanel';
import { createNotebook, db, deleteNotebook, duplicateNotebook, patchNotebook, putAsset } from '../db';
import { exportBackup, importBackup } from '../lib/backup';
import { forgetAssetUrl } from '../lib/assets';
import { COVERS, COVER_STYLES, TEMPLATES, downloadBlob, fmtDate, makePaper, uid } from '../lib/util';
import type { Cover, CoverStyle, Notebook, PaperKind, Template } from '../types';

type Sort = 'updated' | 'created' | 'title';
type Dialog =
  | null | { t: 'new' } | { t: 'rename'; nb: Notebook } | { t: 'cover'; nb: Notebook }
  | { t: 'delete'; nb: Notebook } | { t: 'look'; nb: Notebook } | { t: 'settings' } | { t: 'settings-sync' } | { t: 'settings-ocr' } | { t: 'import' }
  | { t: 'cards'; nid: string | null };

function CoverPicker({ preset, setPreset, file, setFile, style, setStyle }: { preset: number; setPreset: (n: number) => void; file: File | null; setFile: (f: File | null) => void; style: CoverStyle; setStyle: (s: CoverStyle) => void }) {
  return (
    <div>
      <div className="grid grid-cols-8 gap-1.5">
        {COVERS.map((c, i) => (
          <button key={i} title={c.name} onClick={() => { setPreset(i); setFile(null); }}
            className={`h-10 rounded border ${!file && preset === i ? 'ring-2 ring-blue-500 ring-offset-1' : ''}`} style={{ background: c.bg }} />
        ))}
      </div>
      <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-blue-700">
        <FileUp size={14} />画像を表紙にする{file && <b className="truncate text-slate-700">: {file.name}</b>}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
        {COVER_STYLES.map((c) => (
          <button key={c.key} onClick={() => setStyle(c.key)} className={`rounded-lg border py-1.5 ${style === c.key ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{c.label}</button>
        ))}
      </div>
    </div>
  );
}

function NewNotebookModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState('');
  const [textOnly, setTextOnly] = useState(window.innerWidth < 640);
  const [preset, setPreset] = useState(0);
  const [cstyle, setCstyle] = useState<CoverStyle>('hard');
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<PaperKind>('A4');
  const [fw, setFw] = useState(800);
  const [fh, setFh] = useState(1000);
  const [template, setTemplate] = useState<Template>('ruled');
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    const id = uid();
    let cover: Cover = { kind: 'preset', preset, style: cstyle };
    if (file) cover = { kind: 'image', preset, style: cstyle, assetId: await putAsset(id, file, file.name) };
    const nb = await createNotebook({ id, title: title.trim() || '無題のノート', cover, paper: makePaper(kind, fw, fh), template, ...(textOnly ? { tocPage: false } : {}) });
    if (textOnly) await patchNotebook(nb.id, { settings: { ...nb.settings, textOnly: true } });
    onCreated(nb.id);
  };
  return (
    <Modal title="新規ノート" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <label className="flex gap-2"><input type="checkbox" checked={textOnly} onChange={(e) => setTextOnly(e.target.checked)} />テキスト専用ノート(小画面向け・キーボード入力のみ)</label>
        <div><label className="mb-1 block font-medium">タイトル</label><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="無題のノート" /></div>
        <div><label className="mb-1 block font-medium">表紙</label><CoverPicker preset={preset} setPreset={setPreset} file={file} setFile={setFile} style={cstyle} setStyle={setCstyle} /></div>
        <div>
          <label className="mb-1 block font-medium">用紙サイズ</label>
          <div className="flex gap-2">
            {(['A4', 'B5', 'free'] as const).map((k) => (
              <button key={k} onClick={() => setKind(k)} className={`flex-1 rounded-lg border py-1.5 ${kind === k ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{k === 'free' ? '自由指定' : k}</button>
            ))}
          </div>
          {kind === 'free' && (
            <div className="mt-2 flex items-center gap-2">
              <input type="number" className="input" min={200} max={4000} value={fw} onChange={(e) => setFw(Number(e.target.value))} />×
              <input type="number" className="input" min={200} max={4000} value={fh} onChange={(e) => setFh(Number(e.target.value))} /><span className="text-xs text-slate-500">px</span>
            </div>
          )}
        </div>
        <div>
          <label className="mb-1 block font-medium">初期背景</label>
          <div className="grid grid-cols-3 gap-2">
            {TEMPLATES.map((t) => (
              <button key={t.key} onClick={() => setTemplate(t.key)} className={`rounded-lg border py-1.5 ${template === t.key ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{t.label}</button>
            ))}
          </div>
        </div>
        <button className="btn btn-primary w-full" disabled={busy} onClick={create}>作成</button>
      </div>
    </Modal>
  );
}

const usePrefsHasCards = () => usePrefs.getState().features.cards !== false;

export default function Home() {
  const [list, setList] = useState<Notebook[]>([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [cvPreset, setCvPreset] = useState(0);
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvStyle, setCvStyle] = useState<CoverStyle>('plain');
  const [toast, setToast] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const cardsOn = useFeature('cards');
  const syncOn = useFeature('sync');
  const [dueRaw, setDue] = useState<Record<string, number>>({});
  const due = cardsOn ? dueRaw : {};
  const reload = useCallback(async () => {
    setList(await db.notebooks.toArray());
    try { setDue(await dueCountByNotebook()); } catch (e) { console.error(e); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  // 通知から開いた場合(#/review)は復習を開く
  useEffect(() => { if (location.hash === '#/review' && usePrefsHasCards()) setDialog({ t: 'cards', nid: null }); }, []);
  const dueTotal = Object.values(due).reduce((a, b) => a + b, 0);
  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  const shown = useMemo(() => {
    const f = list.filter((n) => n.title.toLowerCase().includes(q.trim().toLowerCase()));
    return f.sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title, 'ja') : sort === 'created' ? b.createdAt - a.createdAt : b.updatedAt - a.updatedAt);
  }, [list, q, sort]);

  const open = (id: string) => { location.hash = '#/note/' + id; };
  const doExport = async (ids?: string[], name = 'hybrid-note-backup') => {
    const { blob, ext } = await exportBackup({ ids, format: 'zip', settings: !ids });
    downloadBlob(blob, `${name}-${new Date().toISOString().slice(0, 10)}.${ext}`);
  };
  const doImport = async (f: File | undefined) => {
    if (!f) return;
    try { const n = await importBackup(f, { overwrite: false, restoreSettings: false }); await reload(); say(`${n}冊をインポートしました`); } catch (e) { say((e as Error).message); }
  };

  return (
    <div className="mx-auto flex h-full max-w-6xl flex-col px-4">
      <header className="flex flex-wrap items-center gap-2 py-4">
        <h1 className="mr-auto text-xl font-bold text-slate-800">📚 ハイブリッドノート</h1>
        <button className="btn btn-primary" onClick={() => setDialog({ t: 'new' })}><BookPlus size={16} />新規ノート</button>
        <button className="btn btn-ghost" onClick={() => setDialog({ t: 'import' })}><FileUp size={16} />PDF/画像から作成</button>
        <button className="btn btn-ghost" onClick={() => void doExport()} title="全ノートをZIPでバックアップ"><Download size={16} />全体エクスポート</button>
        <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}><Upload size={16} />インポート</button>
        <input ref={fileRef} type="file" accept=".zip,.json,application/zip,application/json" className="hidden" onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ''; }} />
        {cardsOn && <button className={`btn ${dueTotal ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setDialog({ t: 'cards', nid: null })}><GraduationCap size={16} />復習・カード{dueTotal ? `(${dueTotal})` : ''}</button>}
        {syncOn && <button className="btn btn-ghost" onClick={() => setDialog({ t: 'settings-sync' })} title="他の端末のノートに参加"><Users size={16} />同期</button>}
        <button className="btn btn-ghost" onClick={() => setDialog({ t: 'settings' })}><HelpCircle size={16} />設定・ヘルプ</button>
      </header>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1" style={{ minWidth: 200 }}>
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input className="input !pl-9" placeholder="タイトルで検索" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input !w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="updated">最終編集日時順</option><option value="created">作成日時順</option><option value="title">タイトル順</option>
        </select>
      </div>

      <main className="flex-1 overflow-auto pb-10">
        {shown.length === 0 ? (
          <div className="mt-20 text-center text-slate-500">
            {list.length === 0 ? <>ノートがありません。<br />「新規ノート」から作成しましょう。</> : '該当するノートがありません。'}
          </div>
        ) : (
          <div className="grid gap-x-4 gap-y-6" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
            {shown.map((nb) => (
              <div key={nb.id} className={`group relative rounded-xl bg-gradient-to-b from-stone-50 to-stone-200 px-2 pb-3 pt-4 shadow-sm ${due[nb.id] ? 'review-glow' : ''}`}>
                {due[nb.id] > 0 && (
                  <button className="absolute right-2 top-2 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-amber-950 shadow" onClick={() => setDialog({ t: 'cards', nid: nb.id })}>復習 {due[nb.id]}</button>
                )}
                <button className="block w-full" onClick={() => open(nb.id)}><Book3D nb={nb} /></button>
                <div className="mx-1 -mt-1 h-2 rounded bg-gradient-to-b from-amber-700/40 to-amber-900/30" />
                <div className="mt-2 flex items-start gap-1 px-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-slate-800">{nb.title}</div>
                    <div className="text-[11px] text-slate-500">{nb.pageIds.length}ページ・{nb.paper.kind === 'free' ? `${nb.paper.width}×${nb.paper.height}` : nb.paper.kind}</div>
                    <div className="text-[11px] text-slate-400">編集: {fmtDate(nb.updatedAt)}</div>
                  </div>
                  <button className="rounded p-1 hover:bg-black/10" aria-label="メニュー" onClick={(e) => { e.stopPropagation(); setMenu(menu === nb.id ? null : nb.id); }}><MoreVertical size={16} /></button>
                </div>
                {menu === nb.id && (
                  <div className="absolute bottom-10 right-2 z-10 w-40 overflow-hidden rounded-lg border bg-white text-sm shadow-lg" onClick={(e) => e.stopPropagation()}>
                    {[
                      ['開く', () => open(nb.id)],
                      ['名前変更', () => { setText(nb.title); setDialog({ t: 'rename', nb }); }],
                      ['表紙デザイン変更', () => { setCvPreset(nb.cover.preset); setCvStyle(nb.cover.style ?? 'plain'); setCvFile(null); setDialog({ t: 'cover', nb }); }],
                      ['厚み・質感の設定', () => setDialog({ t: 'look', nb })],
                      ['複製', async () => { await duplicateNotebook(nb.id); await reload(); say('複製しました'); }],
                      ['エクスポート(ZIP)', () => doExport([nb.id], nb.title)],
                      ['削除', () => setDialog({ t: 'delete', nb })]
                    ].map(([label, fn]) => (
                      <button key={label as string} className={`block w-full px-3 py-2 text-left hover:bg-slate-100 ${label === '削除' ? 'text-red-600' : ''}`}
                        onClick={() => { setMenu(null); void (fn as () => unknown)(); }}>{label as string}</button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {dialog?.t === 'new' && <NewNotebookModal onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {dialog?.t === 'import' && <ImportModal onClose={() => setDialog(null)} onCreated={(id) => { setDialog(null); open(id); }} />}
      {dialog?.t === 'settings' && <SettingsModal onClose={() => setDialog(null)} onDataChanged={() => void reload()} />}
      {dialog?.t === 'settings-sync' && <SettingsModal initialTab="sync" onClose={() => { setDialog(null); void reload(); }} onDataChanged={() => void reload()} />}
      {dialog?.t === 'settings-ocr' && <SettingsModal initialTab="ocr" onClose={() => setDialog(null)} />}
      {dialog?.t === 'cards' && <FlashcardsModal notebookId={dialog.nid} onClose={() => { setDialog(null); if (location.hash === '#/review') location.hash = '#/'; void reload(); }} onOpenSettings={() => setDialog({ t: 'settings-ocr' })} />}
      {dialog?.t === 'look' && (
        <Modal title="厚み・表紙の質感" onClose={() => { setDialog(null); void reload(); }}>
          <NotebookLookPanel nb={dialog.nb} onChange={async (c) => {
            const nb = dialog.nb;
            await patchNotebook(nb.id, { ...(c.cover ? { cover: c.cover } : {}), ...(c.settings ? { settings: { ...nb.settings, ...c.settings } } : {}) });
            const fresh = await db.notebooks.get(nb.id);
            if (fresh) setDialog({ t: 'look', nb: fresh });
          }} />
        </Modal>
      )}
      {dialog?.t === 'rename' && (
        <Modal title="名前変更" onClose={() => setDialog(null)}>
          <input className="input mb-3" autoFocus value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn btn-primary w-full" onClick={async () => { await patchNotebook(dialog.nb.id, { title: text.trim() || '無題のノート' }); setDialog(null); await reload(); }}>保存</button>
        </Modal>
      )}
      {dialog?.t === 'cover' && (
        <Modal title="表紙デザイン変更" onClose={() => setDialog(null)}>
          <CoverPicker preset={cvPreset} setPreset={setCvPreset} file={cvFile} setFile={setCvFile} style={cvStyle} setStyle={setCvStyle} />
          <button className="btn btn-primary mt-4 w-full" onClick={async () => {
            const nb = dialog.nb;
            let cover: Cover = { kind: 'preset', preset: cvPreset, style: cvStyle };
            if (cvFile) cover = { kind: 'image', preset: cvPreset, style: cvStyle, assetId: await putAsset(nb.id, cvFile, cvFile.name) };
            if (nb.cover.assetId && nb.cover.assetId !== cover.assetId) { await db.assets.delete(nb.cover.assetId); forgetAssetUrl(nb.cover.assetId); }
            await db.notebooks.update(nb.id, { cover });
            setDialog(null); await reload();
          }}>適用</button>
        </Modal>
      )}
      {dialog?.t === 'delete' && (
        <Modal title="ノートの削除" onClose={() => setDialog(null)}>
          <p className="mb-4 text-sm">「{dialog.nb.title}」を削除します。この操作は元に戻せません。(必要ならバックアップをエクスポートしてください)</p>
          <div className="flex gap-2">
            <button className="btn btn-ghost flex-1" onClick={() => setDialog(null)}>キャンセル</button>
            <button className="btn btn-danger flex-1" onClick={async () => { await deleteNotebook(dialog.nb.id); setDialog(null); await reload(); }}>削除する</button>
          </div>
        </Modal>
      )}
      {toast && <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-slate-800 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
    </div>
  );
}
