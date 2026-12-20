import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Modal } from './Modal';
import { db, getSetting } from '../db';
import { useEditor } from '../store/editor';
import type { Flashcard, Notebook } from '../types';
import { addCards, deleteCard, dueCards, listCards, updateCard, gradeCard } from '../lib/cards';
import { GRADES, intervalLabel, type Grade } from '../lib/srs';
import { DEFAULT_MODEL, generateCardsFromImage, generateCardsFromText, getGeminiUsage, type CardDraft } from '../lib/gemini';
import { renderRegionPng } from '../lib/ocrRender';
import { strokeBounds, unionBounds } from '../lib/ink';
import { fmtDate } from '../lib/util';

type Tab = 'review' | 'cards' | 'ai';

interface Props { notebookId: string | null; onClose: () => void; onOpenSettings?: () => void }

export function FlashcardsModal({ notebookId, onClose, onOpenSettings }: Props) {
  const [tab, setTab] = useState<Tab>('review');
  const [books, setBooks] = useState<Notebook[]>([]);
  useEffect(() => { void db.notebooks.toArray().then(setBooks); }, []);
  const titleOf = (id: string) => books.find((b) => b.id === id)?.title ?? '(削除されたノート)';
  const tabBtn = (k: Tab, l: string) => (
    <button key={k} className={`flex-1 rounded-md px-2 py-1.5 ${tab === k ? 'bg-white font-bold shadow' : ''}`} onClick={() => setTab(k)}>{l}</button>
  );
  return (
    <Modal title={notebookId ? `カード: ${titleOf(notebookId)}` : 'フラッシュカード(すべてのノート)'} onClose={onClose} size="lg">
      <div className="mb-3 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {tabBtn('review', '復習')}{tabBtn('cards', 'カード一覧・作成')}{tabBtn('ai', 'AIで作成')}
      </div>
      {tab === 'review' && <Review notebookId={notebookId} titleOf={titleOf} />}
      {tab === 'cards' && <Cards notebookId={notebookId} books={books} titleOf={titleOf} />}
      {tab === 'ai' && <AiGen notebookId={notebookId} books={books} onOpenSettings={onOpenSettings ? () => { onClose(); onOpenSettings(); } : undefined} />}
    </Modal>
  );
}

// ---------------- 復習 ----------------
function Review({ notebookId, titleOf }: { notebookId: string | null; titleOf: (id: string) => string }) {
  const [queue, setQueue] = useState<Flashcard[] | null>(null);
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const load = useCallback(async () => {
    const q = await dueCards(notebookId);
    setQueue(q); setTotal(q.length); setDone(0); setShow(false);
  }, [notebookId]);
  useEffect(() => { void load(); }, [load]);

  if (!queue) return <div className="flex justify-center py-10"><Loader2 className="animate-spin" /></div>;
  if (!queue.length) {
    return (
      <div className="py-8 text-center text-sm text-slate-600">
        {total ? <><Check className="mx-auto mb-2 text-green-600" size={32} /><p className="font-bold">今日の復習は完了です({total}枚)</p></> : <p>いま復習するカードはありません。</p>}
        <p className="mt-2 text-xs text-slate-500">「カード一覧・作成」「AIで作成」からカードを増やせます。</p>
        <button className="btn btn-ghost mt-3" onClick={() => void load()}>再読み込み</button>
      </div>
    );
  }
  const c = queue[0];
  const grade = async (g: Grade) => {
    const next = await gradeCard(c, g);
    const rest = queue.slice(1);
    // 「もう一度」は同じセッションの最後にもう一度出す
    setQueue(g === 0 ? [...rest, next] : rest);
    if (g !== 0) setDone((d) => d + 1);
    setShow(false);
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-500">
        <span>{done} / {total} 完了(残り {queue.length} 枚)</span>
        {!notebookId && <span className="truncate">{titleOf(c.notebookId)}</span>}
      </div>
      <div className="h-1.5 overflow-hidden rounded bg-slate-200"><div className="h-full bg-blue-600 transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
      <div className="min-h-[140px] whitespace-pre-wrap rounded-xl border bg-slate-50 p-4 text-base leading-relaxed">
        <div className="mb-1 text-[11px] font-bold text-slate-400">問題</div>{c.front}
        {show && <><hr className="my-3" /><div className="mb-1 text-[11px] font-bold text-slate-400">答え</div><div className="text-blue-900">{c.back}</div></>}
      </div>
      {!show ? (
        <button className="btn btn-primary w-full !py-3" onClick={() => setShow(true)}>答えを見る</button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map((g) => (
            <button key={g.g} onClick={() => void grade(g.g)} className={`rounded-lg px-1 py-2 text-white ${g.cls}`}>
              <div className="text-sm font-bold">{g.label}</div>
              <div className="text-[10px] opacity-90">{intervalLabel(c, g.g)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------- カード一覧・作成 ----------------
function Cards({ notebookId, books, titleOf }: { notebookId: string | null; books: Notebook[]; titleOf: (id: string) => string }) {
  const [list, setList] = useState<Flashcard[]>([]);
  const [target, setTarget] = useState(notebookId ?? '');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const [ef, setEf] = useState('');
  const [eb, setEb] = useState('');
  const reload = useCallback(async () => setList(await listCards(notebookId)), [notebookId]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { if (!target && books[0]) setTarget(books[0].id); }, [books, target]);

  const add = async () => {
    if (!target || !front.trim() || !back.trim()) return;
    await addCards(target, [{ front, back }]);
    setFront(''); setBack('');
    await reload();
  };
  return (
    <div className="space-y-3 text-sm">
      <div className="space-y-2 rounded-xl border p-3">
        {!notebookId && (
          <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
            {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
          </select>
        )}
        <textarea className="input h-16" placeholder="問題(表)" value={front} onChange={(e) => setFront(e.target.value)} />
        <textarea className="input h-16" placeholder="答え(裏)" value={back} onChange={(e) => setBack(e.target.value)} />
        <button className="btn btn-primary w-full" disabled={!target || !front.trim() || !back.trim()} onClick={() => void add()}><Plus size={15} />カードを追加</button>
      </div>
      <div className="text-xs text-slate-500">{list.length}枚</div>
      <ul className="space-y-2">
        {list.map((c) => (
          <li key={c.id} className="rounded-lg border p-2">
            {edit === c.id ? (
              <div className="space-y-1">
                <textarea className="input h-14" value={ef} onChange={(e) => setEf(e.target.value)} />
                <textarea className="input h-14" value={eb} onChange={(e) => setEb(e.target.value)} />
                <div className="flex gap-1">
                  <button className="btn btn-primary !py-1 text-xs" onClick={async () => { await updateCard({ ...c, front: ef.trim() || c.front, back: eb.trim() || c.back }); setEdit(null); await reload(); }}>保存</button>
                  <button className="btn btn-ghost !py-1 text-xs" onClick={() => setEdit(null)}>キャンセル</button>
                </div>
              </div>
            ) : (
              <>
                <div className="whitespace-pre-wrap font-medium">{c.front}</div>
                <div className="whitespace-pre-wrap text-slate-600">{c.back}</div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                  {!notebookId && <span>{titleOf(c.notebookId)}</span>}
                  <span>次回 {c.due <= Date.now() ? '復習待ち' : fmtDate(c.due)}</span>
                  {c.source === 'ai' && <span className="rounded bg-purple-50 px-1 text-purple-600">AI</span>}
                  <span className="ml-auto flex gap-2">
                    <button className="text-blue-700 underline" onClick={() => { setEdit(c.id); setEf(c.front); setEb(c.back); }}>編集</button>
                    <button className="text-red-600" aria-label="削除" onClick={async () => { if (confirm('このカードを削除しますか?')) { await deleteCard(c.id); await reload(); } }}><Trash2 size={13} /></button>
                  </span>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- AIで作成 ----------------
type Src = 'page' | 'note' | 'selection' | 'textbox';

async function collectText(nid: string, scope: 'page' | 'note'): Promise<string> {
  const st = useEditor.getState();
  let ids: string[]; let pages: Record<string, { texts: { text: string }[] }>;
  if (st.notebook?.id === nid) {
    ids = scope === 'page' ? [st.notebook.pageIds[st.current]] : st.notebook.pageIds;
    pages = st.pages;
  } else {
    const nb = await db.notebooks.get(nid);
    const ps = await db.pages.where('notebookId').equals(nid).toArray();
    pages = Object.fromEntries(ps.map((p) => [p.id, p]));
    ids = nb?.pageIds ?? [];
  }
  return ids.map((id) => (pages[id]?.texts ?? []).map((t) => t.text.trim()).filter(Boolean).join('\n')).filter(Boolean).join('\n\n');
}

function AiGen({ notebookId, books, onOpenSettings }: { notebookId: string | null; books: Notebook[]; onOpenSettings?: () => void }) {
  const [target, setTarget] = useState(notebookId ?? '');
  const [src, setSrc] = useState<Src>('note');
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [needKey, setNeedKey] = useState(false);
  const [drafts, setDrafts] = useState<(CardDraft & { on: boolean })[]>([]);
  const [added, setAdded] = useState(0);
  const [usage, setUsage] = useState(0);
  useEffect(() => { if (!target && books[0]) setTarget(books[0].id); }, [books, target]);
  useEffect(() => { void getGeminiUsage().then((u) => setUsage(u.count)); }, [busy]);

  const sel = useEditor((s) => s.selection);
  const edNb = useEditor((s) => s.notebook);
  const inEditor = edNb?.id === target;
  const hasSel = inEditor && !!sel.pageId && (sel.strokeIds.length > 0 || !!sel.region);
  const hasBox = inEditor && !!sel.pageId && !!sel.textId;
  const sources: [Src, string, boolean][] = useMemo(() => [
    ['note', 'ノート全体のテキスト', true],
    ['page', '現在のページのテキスト', inEditor],
    ['textbox', '選択中のテキストボックス', hasBox],
    ['selection', '選択した範囲(手書き・画像として読み取り)', hasSel]
  ], [inEditor, hasSel, hasBox]);
  useEffect(() => { if (!sources.find((x) => x[0] === src)?.[2]) setSrc('note'); }, [sources, src]);

  const run = async () => {
    setErr(''); setNeedKey(false); setAdded(0); setDrafts([]);
    const key = await getSetting<string>('geminiKey', '');
    const model = await getSetting<string>('geminiModel', DEFAULT_MODEL);
    if (!key) { setNeedKey(true); return; }
    setBusy(true);
    try {
      let out: CardDraft[];
      if (src === 'selection') {
        const st = useEditor.getState();
        const page = st.selection.pageId ? st.pages[st.selection.pageId] : undefined;
        if (!page) throw new Error('範囲が選択されていません。');
        const hit = page.strokes.filter((s) => st.selection.strokeIds.includes(s.id));
        const ub = unionBounds(hit.map(strokeBounds), 14);
        const r0 = ub ? { x: ub.minX, y: ub.minY, w: ub.maxX - ub.minX, h: ub.maxY - ub.minY } : st.selection.region;
        if (!r0) throw new Error('範囲が選択されていません。');
        const region = { x: Math.max(0, r0.x), y: Math.max(0, r0.y), w: Math.max(10, r0.w), h: Math.max(10, r0.h) };
        const img = await renderRegionPng(page, region, { includeBg: true });
        out = await generateCardsFromImage(key, model, img.base64, count);
      } else if (src === 'textbox') {
        const st = useEditor.getState();
        const box = st.selection.pageId ? st.pages[st.selection.pageId]?.texts.find((t) => t.id === st.selection.textId) : undefined;
        if (!box || box.text.trim().length < 5) throw new Error('テキストボックスを選択してください(文章が短すぎる場合は生成できません)。');
        out = await generateCardsFromText(key, model, box.text, count);
      } else {
        const text = await collectText(target, src);
        if (text.trim().length < 10) throw new Error('テキストボックスの文章が少なすぎます。手書きの場合は「選択した範囲」を使ってください。');
        out = await generateCardsFromText(key, model, text, count);
      }
      setDrafts(out.map((d) => ({ ...d, on: true })));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const addSel = async () => {
    const pick = drafts.filter((d) => d.on);
    const pageId = src === 'selection' || src === 'textbox' ? sel.pageId ?? undefined : undefined;
    const n = await addCards(target, pick.map((d) => ({ front: d.front, back: d.back, source: 'ai' as const, pageId })));
    setAdded(n); setDrafts([]);
  };

  return (
    <div className="space-y-3 text-sm">
      {!notebookId && (
        <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
      )}
      <div className="space-y-1">
        {sources.map(([k, l, ok]) => (
          <label key={k} className={`flex items-center gap-2 ${ok ? '' : 'opacity-40'}`}>
            <input type="radio" name="src" disabled={!ok} checked={src === k} onChange={() => setSrc(k)} />{l}
            {k === 'selection' && !ok && <span className="text-[11px] text-slate-500">(ノート画面で「なげなわ」で囲むと使えます)</span>}
            {k === 'textbox' && !ok && <span className="text-[11px] text-slate-500">(テキストツールでボックスを選ぶと使えます)</span>}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <span>最大</span>
        <select className="input !w-auto" value={count} onChange={(e) => setCount(Number(e.target.value))}>{[3, 5, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}</select>
        <span>枚</span>
        <button className="btn btn-primary ml-auto" disabled={busy || !target} onClick={() => void run()}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}カード案を作る
        </button>
      </div>
      <p className="rounded-lg bg-green-50 p-2 text-xs text-green-900">
        無料枠の範囲で使うために: 1回の生成でAPIリクエストは1回だけです(元の文章は先頭約12,000文字まで)。この端末での本日のAI呼び出し回数は <b>{usage}回</b>。
        回数・速度の上限はモデルごとにGoogle AI Studioで決まっており、超えるとエラーになるだけで課金はされません(クレジットカード未登録の場合)。
        送るのは「作る」を押した範囲の内容だけです。
      </p>
      {needKey && (
        <div className="rounded-lg bg-blue-50 p-3">Gemini APIキーが未設定です。
          {onOpenSettings && <button className="ml-2 font-bold text-blue-700 underline" onClick={onOpenSettings}>設定ガイドを開く</button>}
        </div>
      )}
      {err && <p className="rounded bg-red-50 p-2 text-red-700">{err}</p>}
      {added > 0 && <p className="rounded bg-green-50 p-2 text-green-800">{added}枚のカードを追加しました。「復習」タブですぐ復習できます。</p>}
      {drafts.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs text-slate-500">追加するカードを選んでください(内容は追加後に「カード一覧」で編集できます)</div>
          {drafts.map((d, i) => (
            <label key={i} className="flex gap-2 rounded-lg border p-2">
              <input type="checkbox" className="mt-1" checked={d.on} onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} />
              <span className="min-w-0 flex-1"><b className="whitespace-pre-wrap">{d.front}</b><br /><span className="whitespace-pre-wrap text-slate-600">{d.back}</span></span>
            </label>
          ))}
          <button className="btn btn-primary w-full" disabled={!drafts.some((d) => d.on)} onClick={() => void addSel()}>選んだ{drafts.filter((d) => d.on).length}枚を追加</button>
        </div>
      )}
    </div>
  );
}
