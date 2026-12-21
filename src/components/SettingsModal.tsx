import { DblTapPanel } from './DblTapPanel';
import { useEffect, useState } from 'react';
import { ArrowDown, CheckCircle2, ExternalLink, Eye, EyeOff, Loader2, Smartphone, Cloud, WifiOff, X } from 'lucide-react';
import { Modal } from './Modal';
import { Accordion, Toggle } from './Accordion';
import { MaskPanel } from './MaskPanel';
import { SyncPanel } from './SyncPanel';
import { getSetting, setSetting, db } from '../db';
import { DEFAULT_MODEL, getGeminiUsage, testConnection } from '../lib/gemini';
import { useEditor } from '../store/editor';
import { usePrefs, useFeature } from '../store/prefs';
import { FEATURES } from '../lib/features';
import { DataPanel } from './DataPanel';
import { NotebookLookPanel } from './NotebookLookPanel';
import { TOOLBAR_ITEMS, DEFAULT_TB_HIDDEN } from '../lib/toolbar';
import {
  PEN_ACTIONS, PEN_PRESETS, comboFromEvent, comboLabel, penLearn, presetBindings, type PenActionId, type PenBindings
} from '../lib/penKeys';
import { ensureNotifyPermission, notificationSupported, registerPeriodicCheck, showReviewNotification, unregisterPeriodicCheck } from '../lib/notify';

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
    ['指・外付けペン', '初期設定では指や外付けペンでも描けます(設定「入力方式」でOFFにすると、指はスクロール/ピンチ専用・ダブルタップでテキスト作成になります)。描画系ツールでは、2本指でスクロール・ピンチ拡大。'],
    ['マウス', '選んだツールで操作。「移動」ツールでドラッグスクロール、Ctrl+ホイールで拡大縮小。'],
    ['テキスト', 'ページの空白をダブルクリック/ダブルタップ。「テキスト」ツール中に枠のドラッグ移動・右下でリサイズ。その上から手書きで囲み・下線も自由に重ねられます。'],
    ['なげなわ', '手書きを囲み、中をドラッグで移動、右下の□で拡大縮小、色の変更、AIでテキストに変換(置き換え)、削除。囲んだ範囲の長押しでスタンプ登録。'],
    ['スタンプ', '正方形・正三角形・円・矢印と自作スタンプ。ページをタップして配置します。'],
    ['暗記テープ', 'ドラッグでテープを貼り、タップで表示/非表示。赤文字の一括隠しは、ページ一覧の ⚙ から。'],
    ['レーザー/プレゼン', '書き込みを無効にして、ペン(マウス)位置に赤い光だけを表示します。プレゼンモードは画面を最小構成にします(Escで終了)。'],
    ['フラッシュカード', '上部の帽子アイコンから。手動作成・AI作成・間隔反復での復習。復習の時間になると通知やホームの発光でお知らせします。'],
    ['PDF・画像', '上部の読み込みボタンから。新規ノート化、または今のノートへ背景として一括追加。背景は「背景調整モード」でのみ動かせます。'],
    ['ショートカット', 'Ctrl+Z 元に戻す / Ctrl+Y(Shift+Z) やり直し / ←→ ページ移動 / Delete 選択削除 / P ペン M マーカー E 消しゴム V なげなわ T テキスト H 移動 L レーザー / 外付けペンの信号は設定の「外付けペンのショートカット」で割り当て'],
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

function InputPanel() {
  const touchDraw = usePrefs((p) => p.touchDraw);
  const set = usePrefs.getState().setPref;
  return (
    <div className="space-y-2">
      {/* この設定画面の最上部の項目(入力方式のON/OFF) */}
      <Toggle checked={touchDraw} onChange={(v) => set('touchDraw', v)} label="指・外付けペンでも描画・操作する"
        desc="ONの間は、内蔵ペン(Apple Pencil等)だけでなく、指やBluetooth等の外付けペン(タッチペン)でも描けます。OFFにすると従来どおり内蔵ペンのみで描き、指はスクロール/ピンチ専用になります。" />
      <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
        ONのときの操作: 描画系ツール(ペン・マーカー・消しゴム・なげなわ・スタンプ・テープ)では<b>1本指/ペンで描き、2本指でスクロール・ピンチ拡大</b>します。
        内蔵ペンの使用中は手のひらの触れを無視します。テキスト・移動ツールでは従来どおり1本指でスクロールできます。
      </p>
    </div>
  );
}

function ToolbarPanel() {
  const hidden = usePrefs((p) => p.tbHidden);
  const set = usePrefs.getState().setPref;
  return (
    <div>
      <p className="mb-2 text-xs text-slate-500">ONの項目だけがツールバーに表示されます。OFFにした項目は非表示になり、空いた場所は詰めて並びます。</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {TOOLBAR_ITEMS.map((t) => (
          <Toggle key={t.id} checked={!hidden.includes(t.id)} label={t.label} desc={t.hint}
            onChange={(on) => set('tbHidden', on ? hidden.filter((x) => x !== t.id) : [...hidden, t.id])} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button className="btn btn-ghost" onClick={() => set('tbHidden', [...DEFAULT_TB_HIDDEN])}>初期状態に戻す</button>
        <button className="btn btn-ghost" onClick={() => set('tbHidden', [])}>すべて表示</button>
      </div>
    </div>
  );
}

function PenKeysPanel() {
  const bindings = usePrefs((p) => p.penBindings);
  const preset = usePrefs((p) => p.penPreset);
  const set = usePrefs.getState().setPref;
  const [mode, setMode] = useState<null | { kind: 'learn'; id: PenActionId } | { kind: 'monitor' }>(null);
  const [last, setLast] = useState('');

  useEffect(() => {
    if (!mode) { penLearn.active = false; return; }
    penLearn.active = true;
    const timeout = window.setTimeout(() => setMode(null), 20000);
    const onKey = (e: KeyboardEvent) => {
      const combo = comboFromEvent(e);
      e.preventDefault(); e.stopPropagation();
      if (!combo) return;
      setLast(combo);
      if (mode.kind === 'learn') {
        if (combo === 'escape') { setMode(null); return; }
        const next: PenBindings = {};
        for (const a of PEN_ACTIONS) next[a.id] = (usePrefs.getState().penBindings[a.id] ?? []).filter((c) => c !== combo); // 同じキーは1つの動作にだけ
        next[mode.id] = [...(next[mode.id] ?? []), combo];
        set('penBindings', next); set('penPreset', 'custom');
        setMode(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.clearTimeout(timeout); penLearn.active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  useEffect(() => () => { penLearn.active = false; }, []);

  const remove = (id: PenActionId, combo: string) => {
    set('penBindings', { ...bindings, [id]: (bindings[id] ?? []).filter((c) => c !== combo) }); set('penPreset', 'custom');
  };
  const chosen = PEN_PRESETS.find((p) => p.id === preset);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-slate-500">
        Bluetoothで接続すると、ボタンを押すたびにキーボードのショートカット(例: ⌘+Z)を送るタイプの外付けペンに対応しています(エレコム P-TPACSTAP14 など)。
        ペンのボタンに割り当てるキーは、各動作の「キーを登録」を押してからペンのボタンを押すだけで覚えさせられます。
      </p>
      <div>
        <label className="mb-1 block text-xs font-bold text-slate-500">機種のプリセット</label>
        <select className="input" value={preset} onChange={(e) => { const id = e.target.value; if (id === 'custom') { set('penPreset', 'custom'); return; } set('penBindings', presetBindings(id)); set('penPreset', id); }}>
          {PEN_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {preset === 'custom' && <option value="custom">カスタム(手動で変更済み)</option>}
        </select>
        {chosen && <p className="mt-1 text-[11px] text-slate-500">{chosen.note}</p>}
      </div>
      <ul className="space-y-2">
        {PEN_ACTIONS.map((a) => (
          <li key={a.id} className="rounded-lg border p-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1"><div className="font-medium">{a.label}</div><div className="text-[11px] text-slate-500">{a.desc}</div></div>
              <button className={`btn !py-1 text-xs ${mode?.kind === 'learn' && mode.id === a.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode(mode?.kind === 'learn' && mode.id === a.id ? null : { kind: 'learn', id: a.id })}>
                {mode?.kind === 'learn' && mode.id === a.id ? 'ペンのボタンを押してください…' : 'キーを登録'}
              </button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {(bindings[a.id] ?? []).length === 0 && <span className="text-[11px] text-slate-400">未割り当て</span>}
              {(bindings[a.id] ?? []).map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs">
                  {comboLabel(c)}<button aria-label="割り当てを解除" onClick={() => remove(a.id, c)}><X size={11} /></button>
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="rounded-lg bg-slate-50 p-2">
        <div className="flex items-center gap-2">
          <button className={`btn !py-1 text-xs ${mode?.kind === 'monitor' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode(mode?.kind === 'monitor' ? null : { kind: 'monitor' })}>
            {mode?.kind === 'monitor' ? '確認を終了' : 'ペンの信号を確認'}
          </button>
          <span className="text-xs text-slate-600">{mode?.kind === 'monitor' ? `最後に届いたキー: ${last ? comboLabel(last) : '(まだありません)'}` : 'ペンのボタンがどんなキーを送るかを調べられます(確認中は動作を実行しません)'}</span>
        </div>
      </div>
      <button className="btn btn-ghost" onClick={() => { set('penBindings', presetBindings('default')); set('penPreset', 'default'); }}>割り当てを初期値に戻す</button>
    </div>
  );
}

function FeaturesPanel() {
  const features = usePrefs((p) => p.features);
  const snap = usePrefs((p) => p.shapeSnap);
  const scrub = usePrefs((p) => p.scrubErase);
  const set = usePrefs.getState().setPref;
  return (
    <div className="space-y-1">
      <p className="mb-1 text-xs text-slate-500">使わない機能はOFFにすると、ツールバー・上部バー・ホーム・設定などから完全に非表示になり、空いた場所は詰めて並びます。データは消えません(ONに戻せばそのまま使えます)。</p>
      {FEATURES.map((f) => (
        <Toggle key={f.id} checked={features[f.id] !== false} label={f.label} desc={f.desc}
          onChange={(v) => set('features', { ...features, [f.id]: v })} />
      ))}
      <hr className="my-2" />
      <Toggle checked={snap} onChange={(v) => set('shapeSnap', v)} label="図形の自動補正(初期設定: OFF)"
        desc="ペンで線や図形を描き、ペン先を止めたまま約0.5秒待つと、直線・円/楕円・三角形・四角形にきれいに整えます。" />
      <Toggle checked={scrub} onChange={(v) => set('scrubErase', v)} label="こすって消去(初期設定: OFF)"
        desc="ペン/マーカーのまま、消したい手書きの上をジグザグに素早く往復すると、その範囲の手書きを消します。" />
    </div>
  );
}

function StudyPanel() {
  const notify = usePrefs((p) => p.reviewNotify);
  const set = usePrefs.getState().setPref;
  const [msg, setMsg] = useState('');
  const [usage, setUsage] = useState(0);
  useEffect(() => { void getGeminiUsage().then((u) => setUsage(u.count)); }, []);
  const toggle = async (on: boolean) => {
    setMsg('');
    if (!on) { set('reviewNotify', false); await unregisterPeriodicCheck(); return; }
    const perm = await ensureNotifyPermission();
    if (perm !== 'granted') { setMsg('通知が許可されませんでした。ブラウザ/端末の設定で、このサイトの通知を許可してください。'); set('reviewNotify', false); return; }
    set('reviewNotify', true);
    const r = await registerPeriodicCheck();
    setMsg(r === 'ok'
      ? '通知をONにしました。アプリを開いている間に加え、インストール済みPWAでは定期的に自動確認して通知します。'
      : 'アプリを開いている間は通知します。この環境では、アプリを閉じたままの定期通知は使えません(起動時のバナーとホームの発光でお知らせします)。');
  };
  const test = async () => { const n = await db.cards.where('due').belowOrEqual(Date.now()).count(); await showReviewNotification(n); };
  return (
    <div className="space-y-2 text-sm">
      <Toggle checked={notify} onChange={(v) => void toggle(v)} label="復習の時間を端末通知でお知らせ"
        desc="復習期限のカードがあると通知します。ブラウザの通知許可が必要です。" />
      {!notificationSupported() && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">このブラウザは通知に対応していません。起動時のバナーとホームの発光で復習をお知らせします。</p>}
      {msg && <p className="rounded bg-blue-50 p-2 text-xs text-blue-900">{msg}</p>}
      <button className="btn btn-ghost" onClick={() => void test()} disabled={!notify}>テスト通知を出す</button>
      <p className="text-[11px] leading-relaxed text-slate-500">
        無料構成(サーバーなし)のため、アプリを完全に閉じていても即座に届く「Web Push」は使えません。代わりに ①アプリを開いている間の定期チェック
        ②インストール済みPWAの定期バックグラウンド確認(主にChrome/Edge系。iPhone/iPadのSafariは非対応) ③アプリ起動時の擬似通知バー、④復習すべきノートが本棚で淡く光る表示、の組み合わせでお知らせします。
      </p>
      <p className="text-xs text-slate-600">AI(カード生成・文字起こし)の本日のこの端末での呼び出し回数: <b>{usage}回</b>(無料枠の目安確認用)</p>
    </div>
  );
}

type Tab = 'help' | 'view' | 'notebook' | 'data' | 'ocr' | 'sync' | 'input' | 'study';
const TAB_TO_ID: Record<Tab, string> = { help: 'help', view: 'view', notebook: 'note-mask', data: 'data', ocr: 'ocr', sync: 'sync', input: 'input', study: 'study' };

/** ホーム画面・ノート画面の設定。項目グループごとのアコーディオン。「入力方式」は最上部 */
export function SettingsModal({ onClose, initialTab, onDataChanged }: { onClose: () => void; initialTab?: Tab; onDataChanged?: () => void }) {
  const hasNb = !!useEditor((s) => s.notebook);
  const cardsOn = useFeature('cards');
  const syncOn = useFeature('sync');
  const tapeOn = useFeature('tape');
  const init = initialTab ? TAB_TO_ID[initialTab] : undefined;
  const fo = (id: string) => init === id;
  return (
    <Modal title="設定・ヘルプ" onClose={onClose} size="lg">
      <Accordion id="input" title="入力モード設定" desc="指・外付けペン・マウスでの描画・操作 ON/OFF" forceOpen={fo('input')}><InputPanel /></Accordion>
      <Accordion id="dbltap" title="ダブルタップとペンの初期値" forceOpen={fo('dbltap')}><DblTapPanel /></Accordion>
      <Accordion id="features" title="機能のON/OFF" desc="使わない機能はUIから完全に非表示" forceOpen={fo('features')}><FeaturesPanel /></Accordion>
      <Accordion id="toolbar" title="ツールバーの表示項目" desc="使わない機能を隠してすっきりさせる" forceOpen={fo('toolbar')}><ToolbarPanel /></Accordion>
      <Accordion id="pen" title="外付けペンのショートカット" desc="戻す・消しゴム・ペン・テキストボックスの切り替え など" forceOpen={fo('pen')}><PenKeysPanel /></Accordion>
      {cardsOn && <Accordion id="study" title="学習・復習" desc="復習の通知・AIの利用状況" forceOpen={fo('study')}><StudyPanel /></Accordion>}
      {syncOn && <Accordion id="sync" title="複数端末で同期" desc="ホスト/参加コードで同時に編集" forceOpen={fo('sync')}><SyncPanel /></Accordion>}
      <Accordion id="view" title="表示" desc="ページめくりアニメーション" forceOpen={fo('view')}><ViewPanel /></Accordion>
      {hasNb && (
        <>
          {tapeOn && <Accordion id="note-mask" title="このノート: 暗記テープ・赤文字" desc="検知対象の切り替えと一括隠し" forceOpen={fo('note-mask')}><MaskPanel /></Accordion>}
          <Accordion id="note-look" title="このノート: 見た目" desc="厚み・表紙の質感"><NotebookTab /></Accordion>
        </>
      )}
      <Accordion id="data" title="データ・バックアップ" desc="容量・エクスポート/インポート" forceOpen={fo('data')}><DataPanel onChanged={onDataChanged} /></Accordion>
      <Accordion id="ocr" title="AI(文字起こし・カード生成)の設定" desc="Gemini APIキー(無料枠)" forceOpen={fo('ocr')}><OcrGuide /></Accordion>
      <Accordion id="help" title="使い方" forceOpen={fo('help')}><Help /></Accordion>
    </Modal>
  );
}
