import { useEffect, useState } from 'react';
import { Copy, Loader2, LogOut, Radio } from 'lucide-react';
import { PEER_SERVER_KEY, joinRoom, leaveSync, startHost, useSync } from '../lib/sync';
import { getSetting, setSetting } from '../db';
import { useEditor } from '../store/editor';

/** 複数端末の同時操作(WebRTC P2P)。無料の公開仲介サーバーで接続の「きっかけ」だけ作り、データは端末どうしで直接やり取りする */
export function SyncPanel() {
  const sy = useSync();
  const nb = useEditor((s) => s.notebook);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [server, setServer] = useState('');
  useEffect(() => { void getSetting<string>(PEER_SERVER_KEY, '').then(setServer); }, []);
  const live = sy.status === 'hosting' || sy.status === 'joined';
  const copy = async () => { try { await navigator.clipboard.writeText(sy.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 手動コピー */ } };
  return (
    <div className="space-y-3 text-sm">
      <p className="rounded-lg bg-slate-50 p-2 text-xs leading-relaxed text-slate-600">
        2台以上の端末で同じノートを同時に編集できます。<b>テキスト</b>と<b>手書き</b>は別のレイヤーとして扱うので、
        例えば片方でタイピング・もう片方でペン書きをしても、互いの内容は消えず両方表示されます(同じ要素を同時に直したときだけ新しい方が残ります)。
        費用はかかりません。接続の仲介は無料の公開サーバー、データは端末どうしの直接通信です。
      </p>

      {live && (
        <div className="space-y-2 rounded-xl border border-green-300 bg-green-50 p-3">
          <div className="flex items-center gap-2 font-bold text-green-800"><Radio size={16} />{sy.status === 'hosting' ? 'ホストとして共有中' : '参加中'}(接続中の他端末: {sy.peers}台)</div>
          {sy.status === 'hosting' && (
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white px-3 py-2 font-mono text-2xl font-bold tracking-widest">{sy.code}</span>
              <button className="btn btn-ghost" onClick={() => void copy()}><Copy size={14} />{copied ? 'コピー済み' : 'コピー'}</button>
            </div>
          )}
          <p className="text-xs text-green-900">同期中はこのノートを開いたままにしてください。ノート画面を閉じる/ホームへ戻ると同期は終了します。</p>
          <button className="btn btn-ghost" onClick={leaveSync}><LogOut size={14} />同期をやめる</button>
        </div>
      )}

      {sy.status === 'connecting' && <p className="flex items-center gap-2 text-slate-600"><Loader2 size={16} className="animate-spin" />{sy.info || '接続しています…'}</p>}
      {sy.error && <p className="rounded bg-red-50 p-2 text-xs text-red-700">{sy.error}</p>}

      {!live && (
        <>
          <div className="rounded-xl border p-3">
            <div className="mb-1 font-bold">① この端末のノートを共有する(ホスト)</div>
            <p className="mb-2 text-xs text-slate-500">{nb ? `いま開いている「${nb.title}」を共有します。表示された6文字のコードを、もう一方の端末に入力してください。` : '共有したいノートを開いた状態で、ノート画面の「同期」ボタンから実行してください。'}</p>
            <button className="btn btn-primary" disabled={!nb || sy.status === 'connecting'} onClick={() => void startHost()}>共有を始める</button>
          </div>
          <div className="rounded-xl border p-3">
            <div className="mb-1 font-bold">② コードを入力して参加する</div>
            <p className="mb-2 text-xs text-amber-700">参加すると、この端末に同じノート(同じID)がある場合、ホストの内容で置き換わります。必要なら先にバックアップを取ってください。</p>
            <div className="flex gap-2">
              <input className="input font-mono uppercase tracking-widest" placeholder="例: K7M2QX" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
              <button className="btn btn-primary flex-none" disabled={code.trim().length < 4 || sy.status === 'connecting'} onClick={() => void joinRoom(code)}>参加</button>
            </div>
          </div>
        </>
      )}
      <details className="rounded-lg border p-2 text-xs">
        <summary className="cursor-pointer font-bold text-slate-600">接続用サーバーの設定(上級者向け・任意)</summary>
        <p className="my-1 text-slate-500">空欄なら PeerJS の無料の公開サーバーを使います。自分で無料のPeerServerを用意した場合は、そのURL(例: https://example.com/)を入れてください。ホストと参加側で同じ設定にします。</p>
        <input className="input" placeholder="空欄 = 公開サーバー" value={server} onChange={(e) => setServer(e.target.value)} onBlur={() => void setSetting(PEER_SERVER_KEY, server.trim())} disabled={live} />
      </details>
      <p className="text-[11px] leading-relaxed text-slate-500">
        うまくつながらないとき: ①両方の端末がオンラインで、ホスト側の画面が開いている ②同じWi-Fiにする ③会社・学校など制限の強いネットワークでは直接通信できないことがあります(無料の中継サーバーは使っていません)。
        その場合は「データ」のバックアップ(エクスポート/インポート)で受け渡してください。
      </p>
    </div>
  );
}
