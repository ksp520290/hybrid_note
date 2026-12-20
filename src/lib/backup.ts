import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { db, deleteNotebook, loadBundle, remapBundle, saveBundle, setSetting } from '../db';
import type { AssetRec, Bundle, Flashcard, Notebook, Page } from '../types';
import { blobToDataURL, bytesToBlob, dataURLToBlob } from './util';
import { usePrefs } from '../store/prefs';

/** バックアップに含めるアプリ設定(APIキーは安全のため含めない) */
const SETTING_KEYS = [
  'flipEnabled', 'flipSpeed', 'geminiModel',
  'touchDraw', 'shapeSnap', 'scrubErase', 'tbHidden', 'penBindings', 'penPreset', 'elements', 'reviewNotify', 'accOpen', 'features'
];

interface ZipItem { notebook: Notebook; pages: Page[]; cards?: Flashcard[]; assets: { id: string; name: string; mime: string; file: string }[] }

async function collectSettings() {
  const out: { key: string; value: unknown }[] = [];
  for (const key of SETTING_KEYS) { const r = await db.settings.get(key); if (r) out.push({ key, value: r.value }); }
  return out;
}

/** 全ノート(画像・PDF背景バイナリ・設定含む)の一括エクスポート。ZIP(推奨)またはJSON(dataURL埋め込み) */
export async function exportBackup(o: { ids?: string[]; format: 'zip' | 'json'; settings: boolean }): Promise<{ blob: Blob; ext: string }> {
  const ids = o.ids ?? (await db.notebooks.toCollection().primaryKeys());
  const settings = o.settings ? await collectSettings() : [];
  if (o.format === 'json') {
    const notebooks: unknown[] = [];
    for (const id of ids) {
      const b = await loadBundle(id);
      if (!b) continue;
      const assets = [];
      for (const a of b.assets) assets.push({ id: a.id, name: a.name, mime: a.mime, data: await blobToDataURL(a.blob) });
      notebooks.push({ notebook: b.notebook, pages: b.pages, cards: b.cards ?? [], assets });
    }
    const json = JSON.stringify({ app: 'hybrid-note', schemaVersion: 1, exportedAt: Date.now(), settings, notebooks });
    return { blob: new Blob([json], { type: 'application/json' }), ext: 'json' };
  }
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  const items: ZipItem[] = [];
  for (const id of ids) {
    const b = await loadBundle(id);
    if (!b) continue;
    const metas: ZipItem['assets'] = [];
    for (const a of b.assets) {
      const file = `assets/${a.id}`;
      files[file] = [new Uint8Array(await a.blob.arrayBuffer()), { level: 0 }]; // 画像/PDFは既に圧縮済み
      metas.push({ id: a.id, name: a.name, mime: a.mime, file });
    }
    items.push({ notebook: b.notebook, pages: b.pages, cards: b.cards ?? [], assets: metas });
  }
  const manifest = { app: 'hybrid-note', format: 'zip', schemaVersion: 2, exportedAt: Date.now(), settings, notebooks: items };
  files['manifest.json'] = [strToU8(JSON.stringify(manifest)), { level: 6 }];
  return { blob: bytesToBlob(zipSync(files), 'application/zip'), ext: 'zip' };
}

/** インポート/復元。ZIP・JSONの両方に対応。overwrite=true なら同じIDのノートを上書き(復元)、false ならコピーとして追加 */
export async function importBackup(file: File, o: { overwrite: boolean; restoreSettings: boolean }): Promise<number> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  let files: Record<string, Uint8Array> = {};
  let data: any;
  if (isZip) {
    files = unzipSync(new Uint8Array(await file.arrayBuffer()));
    if (!files['manifest.json']) throw new Error('manifest.json が見つかりません');
    data = JSON.parse(strFromU8(files['manifest.json']));
  } else data = JSON.parse(await file.text());
  if (data?.app !== 'hybrid-note' || !Array.isArray(data.notebooks)) throw new Error('このアプリのバックアップファイルではありません');

  let n = 0;
  for (const item of data.notebooks) {
    if (!item?.notebook?.id) continue;
    const nid: string = item.notebook.id;
    const assets: AssetRec[] = [];
    for (const a of item.assets ?? []) {
      let blob: Blob;
      if (a.file) {
        const bytes = files[a.file];
        if (!bytes) continue;
        blob = bytesToBlob(bytes, a.mime);
      } else blob = await dataURLToBlob(a.data);
      assets.push({ id: a.id, notebookId: nid, name: a.name, mime: a.mime, blob });
    }
    let b: Bundle = { notebook: item.notebook, pages: item.pages ?? [], assets, cards: Array.isArray(item.cards) ? item.cards : [] };
    if (o.overwrite) await deleteNotebook(nid);
    else b = remapBundle(b);
    b.notebook = { ...b.notebook, updatedAt: Date.now() };
    await saveBundle(b);
    n++;
  }
  if (o.restoreSettings && Array.isArray(data.settings)) {
    for (const s of data.settings) if (SETTING_KEYS.includes(s?.key)) await setSetting(s.key, s.value);
    await usePrefs.getState().load();
  }
  return n;
}

export interface UsageInfo {
  notebooks: number; assetCount: number; assetBytes: number; pageBytes: number;
  usage?: number; quota?: number; persisted?: boolean;
}

/** IndexedDB使用容量の目安 */
export async function getUsage(): Promise<UsageInfo> {
  let assetBytes = 0, assetCount = 0, pageBytes = 0;
  await db.assets.each((a) => { assetBytes += a.blob.size; assetCount++; });
  await db.pages.each((p) => { pageBytes += JSON.stringify(p).length; });
  const notebooks = await db.notebooks.count();
  const info: UsageInfo = { notebooks, assetCount, assetBytes, pageBytes };
  try {
    const e = await navigator.storage?.estimate?.();
    info.usage = e?.usage; info.quota = e?.quota;
    info.persisted = await navigator.storage?.persisted?.();
  } catch { /* 非対応ブラウザ */ }
  return info;
}

export async function requestPersist(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}
