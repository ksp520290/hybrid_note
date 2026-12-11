import { useEffect, useState } from 'react';
import { ArrowDown, CheckCircle2, ExternalLink, Eye, EyeOff, Loader2, Smartphone, Cloud, WifiOff } from 'lucide-react';
import { Modal } from './Modal';
import { getSetting, setSetting } from '../db';
import { DEFAULT_MODEL, testConnection } from '../lib/gemini';
import { useEditor } from '../store/editor';
import { usePrefs } from '../store/prefs';
import { DataPanel } from './DataPanel';
import { NotebookLookPanel } from './NotebookLookPanel';

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">{n}</div>
        <div className="mt-1 w-px flex-1 bg-blue-200" />
      </div>
      <div className="mb-4 flex-1 rounded-xl border bg-white p-3 shadow-sm">
        <h4 className="mb-1 text-sm font-bold text-slate-800">{title}</h4>
        <div className="text-sm leading-relaxed text-slate-600">{children}</div>
      </div>
    </div>
  );
}

function OcrGuide() {
  const [key, setKey] = useState('');
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void (async () => {
      setKey(await getSetting('geminiKey', ''));
      setModel(await getSetting('geminiModel', DEFAULT_MODEL));
    })();
  }, []);

  const save = async () => {
    await setSetting('geminiKey', key.trim());
    await setSetting('geminiModel', model.trim() || DEFAULT_MODEL);
    setMsg({ ok: true, text: '保存しました(このブラウザ内にのみ保存されます)' });
  };
  const test = async () => {
    setBusy(true); setMsg(null);
    try {
      await testConnection(key.trim(), model.trim() || DEFAULT_MODEL);
      setMsg({ ok: true, text: '接続に成功しました!OCRが使えます。' });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <h3 className="mb-2 text-sm font-bold text-slate-700">① 仕組み</h3>
      <div className="mb-4 flex flex-col items-stretch gap-2 rounded-xl bg-slate-50 p-3 sm:flex-row sm:items-center">
        <div className="flex-1 rounded-lg border bg-white p-3 text-center text-xs">
          <WifiOff className="mx-auto mb-1 text-green-600" size={22} />
          <b>ノート機能</b><br />完全オフライン<br />(作成・編集・保存)
        </div>
        <div className="flex flex-col items-center text-[11px] text-slate-500">
          <ArrowDown className="sm:-rotate-90" size={18} />
          「OCR」ボタンを<br />押した時だけ
        </div>
        <div className="flex-1 rounded-lg border bg-white p-3 text-center text-xs">
          <Cloud className="mx-auto mb-1 text-blue-600" size={22} />
          <b>Google Gemini API</b><br />直接通信<br />(サーバー保存なし)
        </div>
      </div>
      <p className="mb-4 text-sm text-slate-600">
        普段のノート操作は一切通信しません。手書き範囲を選んで「文字起こし」を押した瞬間だけ、その範囲の画像がGoogleのAI(Gemini API)に直接送られ、結果が返ってきます。
        このアプリ側のサーバーにデータが保存されることはありません。
      </p>

      <h3 className="mb-2 text-sm font-bold text-slate-700">② 完全無料・課金リスクゼロの理由</h3>
      <ul className="mb-4 list-disc space-y-1 rounded-xl bg-green-50 p-3 pl-7 text-sm text-green-900">
        <li>Google AI Studio の<b>無料枠</b>を使うので、利用料はかかりません。</li>
        <li><b>クレジットカードの登録は不要</b>です(Googleアカウントだけで始められます)。</li>
        <li>無料枠には1分・1日あたりの回数制限があり、超えた場合はエラーになるだけで課金されません。</li>
      </ul>

      <h3 className="mb-2 text-sm font-bold text-slate-700">③ APIキーの取得〜設定(3ステップ)</h3>
      <Step n={1} title="Google AI Studio にログイン">
        下のボタンから <b>Google AI Studio</b> を開き、お使いのGoogleアカウントでログインします。
        <div className="mt-2">
          <a className="btn btn-primary" href="https://aistudio.google.com/" target="_blank" rel="noreferrer noopener"><ExternalLink size={14} />aistudio.google.com を開く</a>
        </div>
      </Step>
      <Step n={2} title="「Get API key」でキーを発行してコピー">
        画面左側(スマホは☰メニュー内)の <b>「Get API key」</b> をクリック →
        <b>「Create API key」</b> を押してキーを作成します。表示された <code className="rounded bg-slate-100 px-1">AIza…</code> で始まる文字列をコピーしてください。
        <div className="mt-1 text-xs text-slate-500">※ キーは他人に教えないでください。</div>
      </Step>
      <Step n={3} title="ここに貼り付けて保存 → 接続テスト">
        <div className="space-y-2">
          <div className="flex gap-1">
            <input className="input" type={show ? 'text' : 'password'} placeholder="AIza..." value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
            <button className="btn btn-ghost !px-2" onClick={() => setShow((v) => !v)} aria-label="表示切替">{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          <div>
            <label className="text-xs text-slate-500">モデル名(通常は変更不要)</label>
            <input className="input" value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={save} disabled={!key.trim()}>保存</button>
            <button className="btn btn-ghost flex-1" onClick={test} disabled={busy || !key.trim()}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}接続テスト
            </button>
          </div>
          {msg && <p className={`rounded p-2 text-xs ${msg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</p>}
          <p className="text-[11px] text-slate-500">APIキーはこの端末のブラウザ内(IndexedDB)にのみ保存され、OCR実行時にGoogleへ直接送られます。</p>
        </div>
      </Step>
      <div className="flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs text-blue-900">
        <Smartphone size={16} className="mt-0.5 flex-none" />
        使い方: 右パレットの「選択」ツールで手書きを囲む → 「文字起こし」→ 結果をテキストボックスとして挿入、またはコピー。
      </div>
    </div>
  );
}

function Help() {
  const rows: [string, string][] = [
    ['ペン(スタイラス)', '手書きします。筆圧で線の太さが変わります。'],
    ['指', 'スクロール・ピンチで拡大縮小・ダブルタップでテキスト作成(誤描画しません)。'],
    ['マウス', '選んだツールで操作。「移動」ツールでドラッグスクロール、Ctrl+ホイールで拡大縮小。'],
    ['テキスト', 'ページの空白をダブルクリック/ダブルタップ。「テキスト」ツール中に枠のドラッグ移動・右下でリサイズ。その上から手書きで囲み・下線も自由に重ねられます。'],
    ['選択', '投げ縄/矩形で手書きを囲み、移動・拡大縮小・削除。'],
    ['PDF・画像', '上部の読み込みボタンから。新規ノート化、または今のノートへ背景として一括追加。背景は「背景調整モード」でのみ動かせます。'],
    ['ショートカット', 'Ctrl+Z 元に戻す / Ctrl+Y(Shift+Z) やり直し / ←→ ページ移動 / Delete 選択削除 / P ペン M マーカー E 消しゴム V 選択 T テキスト H 移動'],
    ['目次', '左サイドバーの「目次」タブで項目の追加・編集・並び替え・デザイン変更。冒頭の目次ページと同期し、項目をタップでジャンプ。ページを挿入・削除・並び替えても番号は自動更新されます。'],
    ['検索', '上部の虫めがね(Ctrl+F)でノート内のテキストと目次タイトルを検索し、ヒットしたページへジャンプ。'],
    ['出力', '上部のダウンロードボタンから、背景+文字+手書きを合成したPDF(全ページ/現在のページ)・PNG画像を出力。'],
    ['保存', '変更は自動で端末内(IndexedDB)に保存されます。バックアップ・復元・使用容量は「データ」タブから。']
  ];
  return (
    <dl className="space-y-3">
      {rows.map(([t, d]) => (
        <div key={t} className="rounded-lg border p-3"><dt className="text-sm font-bold">{t}</dt><dd className="mt-0.5 text-sm text-slate-600">{d}</dd></div>
      ))}
    </dl>
  );
}

function ViewPanel() {
  const p = usePrefs();
  return (
    <div className="space-y-4 text-sm">
      <section className="rounded-xl border p-3">
        <h3 className="mb-2 font-bold">ページめくりアニメーション</h3>
        <label className="mb-3 flex items-center gap-2">
          <input type="checkbox" checked={p.flipEnabled} onChange={(e) => p.setFlipEnabled(e.target.checked)} />ページ送り・戻しで紙がめくれる演出を使う
        </label>
        <div className="flex gap-2">
          {([['normal', '標準'], ['fast', '高速']] as const).map(([k, l]) => (
            <button key={k} disabled={!p.flipEnabled} onClick={() => p.setFlipSpeed(k)}
              className={`flex-1 rounded-lg border py-1.5 disabled:opacity-40 ${p.flipSpeed === k ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{l}</button>
          ))}
        </div>
        <p className="mt-2 text-xs text-slate-500">演出中も手書き・入力は止まりません。連続でページを送ると演出は自動で省略されます。OSの「視差効果を減らす」設定も尊重します。</p>
      </section>
    </div>
  );
}

function NotebookTab() {
  const nb = useEditor((s) => s.notebook);
  if (!nb) return null;
  return <NotebookLookPanel key={nb.id} nb={nb} onChange={(c) => {
    const st = useEditor.getState();
    if (c.cover) st.patchCover(c.cover);
    if (c.settings) st.patchSettings((x) => ({ ...x, ...c.settings }));
  }} />;
}

type Tab = 'help' | 'view' | 'notebook' | 'data' | 'ocr';

export function SettingsModal({ onClose, initialTab = 'help', onDataChanged }: { onClose: () => void; initialTab?: Tab; onDataChanged?: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const hasNb = !!useEditor((s) => s.notebook);
  const tabs: [Tab, string][] = [['help', '使い方'], ['view', '表示'], ...(hasNb ? [['notebook', 'このノート'] as [Tab, string]] : []), ['data', 'データ'], ['ocr', 'OCR設定']];
  return (
    <Modal title="設定・ヘルプ" onClose={onClose} size="lg">
      <div className="mb-3 flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 text-sm">
        {tabs.map(([k, l]) => (
          <button key={k} className={`flex-1 whitespace-nowrap rounded-md px-2 py-1.5 ${tab === k ? 'bg-white font-bold shadow' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'help' && <Help />}
      {tab === 'view' && <ViewPanel />}
      {tab === 'notebook' && <NotebookTab />}
      {tab === 'data' && <DataPanel onChanged={onDataChanged} />}
      {tab === 'ocr' && <OcrGuide />}
    </Modal>
  );
}
