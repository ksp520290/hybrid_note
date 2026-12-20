import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { create } from 'zustand';
import { db, getSetting, saveBundle } from '../db';
import { notifyAssetChanged } from './assets';
import { setSyncEmitter, useEditor } from '../store/editor';
import type { AssetRec, Flashcard, Notebook, Page } from '../types';
import type { Op } from './syncOps';
import { SELF } from './syncOps';

/**
 * 複数端末の同時操作(WebRTCのP2P通信)。サーバー費用はかからない構成:
 *  - 端末どうしのデータは直接やり取りする。接続の「きっかけ」だけ PeerJS の無料の公開仲介サーバーを使う。
 *  - ホスト(ルームを作った端末)を中心に、他の端末がつながる(スター型)。ホストが他端末へ中継する。
 *  - 競合は lib/syncOps.ts のとおり、レイヤー(テキスト/手書き/テープ)と要素(id)単位で統合する。
 * 制約: ホストと参加端末が同時にオンラインである必要あり。厳しいNAT/企業ネットワークでは直接接続できないことがある
 *      (無料のTURN中継は無いため)。その場合は同じWi-Fiにつなぐか、バックアップのエクスポート/インポートを使う。
 */

export type SyncStatus = 'idle' | 'connecting' | 'hosting' | 'joined' | 'error';
interface SyncState {
  status: SyncStatus;
  code: string;
  peers: number;
  notebookId: string | null;
  error: string;
  /** 参加直後の取り込み中メッセージ */
  info: string;
}
export const useSync = create<SyncState>(() => ({ status: 'idle', code: '', peers: 0, notebookId: null, error: '', info: '' }));
const setS = (p: Partial<SyncState>) => useSync.setState(p);

const PREFIX = 'hnote-';

/** 接続の仲介サーバー。既定は PeerJS の無料の公開サーバー。自前で立てた(無料の)PeerServer を使う場合は設定の URL で指定できる */
export const PEER_SERVER_KEY = 'peerServer';
async function peerOptions(): Promise<PeerOptions> {
  const url = (await getSetting<string>(PEER_SERVER_KEY, '')).trim();
  if (!url) return { debug: 0 };
  try {
    const u = new URL(url);
    const secure = u.protocol === 'https:' || u.protocol === 'wss:';
    return { debug: 0, host: u.hostname, port: Number(u.port) || (secure ? 443 : 80), path: u.pathname || '/', secure };
  } catch { return { debug: 0 }; }
}
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');

type Msg =
  | { t: 'snap'; notebook: Notebook; pages: Page[]; assets: { id: string; name: string; mime: string; notebookId: string }[]; cards: Flashcard[] }
  | { t: 'ops'; nid: string; ops: Op[]; from: string }
  | { t: 'asset-get'; id: string }
  | { t: 'asset'; id: string; name: string; mime: string; notebookId: string; data: ArrayBuffer }
  | { t: 'asset-miss'; id: string }
  | { t: 'bye' };

let peer: Peer | null = null;
let isHost = false;
const conns = new Set<DataConnection>();
let boundNb: string | null = null;
const asking = new Map<string, number>();
/** 参加側: スナップショットを取り込んでエディタが開くまでに届いた操作を、いったん溜めておく */
let snapReady = false;
let pendingOps: Extract<Msg, { t: 'ops' }>[] = [];

function send(c: DataConnection, m: Msg) { try { if (c.open) c.send(m); } catch (e) { console.error(e); } }
function broadcast(m: Msg, except?: DataConnection) { for (const c of conns) if (c !== except) send(c, m); }
const refreshPeers = () => setS({ peers: [...conns].filter((c) => c.open).length });

async function hasAsset(id: string) { return !!(await db.assets.get(id)); }

async function requestAsset(id: string, via: DataConnection, tries = 0) {
  if (await hasAsset(id)) return;
  const n = asking.get(id) ?? 0;
  if (n > 6 && tries === 0) return;
  asking.set(id, n + 1);
  send(via, { t: 'asset-get', id });
  if (tries < 5) window.setTimeout(() => { void requestAsset(id, via, tries + 1); }, 2500);
}

async function onData(c: DataConnection, m: Msg) {
  switch (m.t) {
    case 'ops': {
      if (!isHost && !snapReady) { pendingOps.push(m); return; }
      if (m.nid !== boundNb) return;
      const ids = useEditor.getState().applyRemote(m.ops);
      if (isHost) broadcast(m, c); // 他の参加端末へ中継
      for (const id of ids) void requestAsset(id, c);
      return;
    }
    case 'snap': {
      if (isHost) return;
      await receiveSnapshot(c, m);
      return;
    }
    case 'asset-get': {
      const a = await db.assets.get(m.id);
      if (!a) { send(c, { t: 'asset-miss', id: m.id }); return; }
      send(c, { t: 'asset', id: a.id, name: a.name, mime: a.mime, notebookId: a.notebookId, data: await a.blob.arrayBuffer() });
      return;
    }
    case 'asset': {
      const rec: AssetRec = { id: m.id, notebookId: m.notebookId, name: m.name, mime: m.mime, blob: new Blob([m.data], { type: m.mime }) };
      await db.assets.put(rec);
      notifyAssetChanged(m.id); // 背景を表示している箇所に反映させる
      if (isHost) for (const o of conns) if (o !== c) send(o, m); // 他端末も必要なら受け取れるよう配る
      return;
    }
    case 'bye': {
      c.close();
      return;
    }
    default:
  }
}

async function receiveSnapshot(c: DataConnection, m: Extract<Msg, { t: 'snap' }>) {
  setS({ info: 'ノートを受信しています…' });
  const nb = m.notebook;
  // 手元に無いアセットは後から取得(受信中にもノートを開けるよう、ページ/メタを先に保存)
  const existing = await db.notebooks.get(nb.id);
  if (existing) {
    await db.transaction('rw', db.pages, db.cards, async () => {
      await db.pages.where('notebookId').equals(nb.id).delete();
      await db.cards.where('notebookId').equals(nb.id).delete();
    });
  }
  await saveBundle({ notebook: nb, pages: m.pages, assets: [], cards: m.cards });
  boundNb = nb.id;
  setS({ notebookId: nb.id, status: 'joined', info: '' });
  const cur = useEditor.getState().notebook;
  if (cur?.id === nb.id) await useEditor.getState().open(nb.id);
  else location.hash = '#/note/' + encodeURIComponent(nb.id);
  // エディタが対象ノートを読み込み終えるまで待つ
  for (let i = 0; i < 100; i++) {
    const st = useEditor.getState();
    if (st.notebook?.id === nb.id && !st.loading) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  snapReady = true;
  const queued = pendingOps;
  pendingOps = [];
  for (const q of queued) await onData(c, q);
  for (const a of m.assets) void requestAsset(a.id, c);
}

function buildSnapshot(): Msg | null {
  const s = useEditor.getState();
  const nb = s.notebook;
  if (!nb) return null;
  const pages = nb.pageIds.map((id) => s.pages[id]).filter(Boolean);
  const assetIds = new Set<string>();
  for (const p of pages) if (p.background.kind === 'image') assetIds.add(p.background.assetId);
  return { t: 'snap', notebook: nb, pages, assets: [...assetIds].map((id) => ({ id, name: '', mime: '', notebookId: nb.id })), cards: [] };
}

async function attach(c: DataConnection) {
  conns.add(c);
  c.on('data', (d) => { void onData(c, d as Msg); });
  c.on('close', () => {
    conns.delete(c); refreshPeers();
    if (!isHost) { setS({ status: 'error', error: 'ホストとの接続が切れました。もう一度参加してください。' }); stopPeer(); }
  });
  c.on('error', (e) => console.error('sync conn error', e));
  refreshPeers();
}

function emit(nid: string, ops: Op[]) {
  if (nid !== boundNb) return;
  broadcast({ t: 'ops', nid, ops, from: SELF });
}

function stopPeer() {
  setSyncEmitter(null);
  for (const c of conns) { try { c.close(); } catch { /* noop */ } }
  conns.clear();
  try { peer?.destroy(); } catch { /* noop */ }
  peer = null; boundNb = null; isHost = false; snapReady = false; pendingOps = [];
}

export function leaveSync() {
  for (const c of conns) send(c, { t: 'bye' });
  stopPeer();
  setS({ status: 'idle', code: '', peers: 0, notebookId: null, error: '', info: '' });
}

const explain = (e: unknown): string => {
  const type = (e as { type?: string })?.type;
  if (type === 'peer-unavailable') return 'ルームが見つかりません。コードを確認し、ホスト側が開いたままか確かめてください。';
  if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') return '仲介サーバーに接続できません。インターネット接続を確認してください。';
  if (type === 'browser-incompatible') return 'このブラウザは同期に必要な機能(WebRTC)に対応していません。';
  return '接続に失敗しました。' + ((e as Error)?.message ?? '');
};

/** ホストになる: 現在開いているノートを他の端末と共有する */
export async function startHost(): Promise<void> {
  const nb = useEditor.getState().notebook;
  if (!nb) { setS({ status: 'error', error: '先に共有したいノートを開いてください。' }); return; }
  leaveSync();
  isHost = true;
  setS({ status: 'connecting', error: '', info: '', notebookId: nb.id });
  const opts = await peerOptions();
  const open = (code: string) => {
    const p = new Peer(PREFIX + code, opts);
    peer = p;
    p.on('open', () => {
      boundNb = nb.id;
      setSyncEmitter(emit);
      setS({ status: 'hosting', code, notebookId: nb.id });
    });
    p.on('connection', (c) => {
      c.on('open', () => {
        const snap = buildSnapshot();
        if (snap) send(c, snap);
        void attach(c);
      });
    });
    p.on('error', (e) => {
      if ((e as { type?: string }).type === 'unavailable-id') { try { p.destroy(); } catch { /* noop */ } open(newCode()); return; }
      setS({ status: 'error', error: explain(e) }); stopPeer();
    });
    p.on('disconnected', () => { try { p.reconnect(); } catch { /* noop */ } });
  };
  open(newCode());
}

/** 参加する: コードを入れてホストのノートを受信し、以後リアルタイムに同期する */
export async function joinRoom(codeRaw: string): Promise<void> {
  const code = codeRaw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 4) { setS({ status: 'error', error: 'コードを入力してください。' }); return; }
  leaveSync();
  isHost = false;
  setS({ status: 'connecting', error: '', info: '接続しています…' });
  const p = new Peer(await peerOptions());
  peer = p;
  p.on('open', () => {
    const c = p.connect(PREFIX + code, { reliable: true });
    const timer = window.setTimeout(() => {
      if (useSync.getState().status === 'connecting') { setS({ status: 'error', error: '接続がタイムアウトしました。ネットワーク環境により直接接続できない場合があります。' }); stopPeer(); }
    }, 20000);
    c.on('open', () => {
      window.clearTimeout(timer);
      setSyncEmitter(emit);
      setS({ code, info: 'ホストのノートを待っています…' });
      void attach(c);
    });
    c.on('error', (e) => { window.clearTimeout(timer); setS({ status: 'error', error: explain(e) }); stopPeer(); });
  });
  p.on('error', (e) => { setS({ status: 'error', error: explain(e) }); stopPeer(); });
}
