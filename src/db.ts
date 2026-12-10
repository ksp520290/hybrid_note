import Dexie, { type Table } from 'dexie';
import type { AssetRec, Background, Bundle, Cover, Notebook, Page, Paper, Template } from './types';
import { blobToDataURL, dataURLToBlob, uid } from './lib/util';

class NoteDB extends Dexie {
  notebooks!: Table<Notebook, string>;
  pages!: Table<Page, string>;
  assets!: Table<AssetRec, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super('hybrid-note');
    this.version(1).stores({
      notebooks: 'id,updatedAt,createdAt,title',
      pages: 'id,notebookId',
      assets: 'id,notebookId',
      settings: 'key'
    });
  }
}
export const db = new NoteDB();

export async function getSetting<T>(key: string, def: T): Promise<T> {
  const r = await db.settings.get(key);
  return r ? (r.value as T) : def;
}
export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value });

export async function putAsset(notebookId: string, blob: Blob, name: string): Promise<string> {
  const id = uid();
  await db.assets.put({ id, notebookId, name, mime: blob.type || 'application/octet-stream', blob });
  return id;
}

export interface NewNotebookOpts {
  id?: string;
  title: string;
  cover: Cover;
  paper: Paper;
  template: Template;
  backgrounds?: Background[];
}
export async function createNotebook(o: NewNotebookOpts): Promise<Notebook> {
  const id = o.id ?? uid();
  const bgs: Background[] = o.backgrounds?.length ? o.backgrounds : [{ kind: 'template', template: o.template }];
  const pages: Page[] = bgs.map((background) => ({ id: uid(), notebookId: id, background, texts: [], strokes: [] }));
  const now = Date.now();
  const nb: Notebook = {
    id, title: o.title || '無題のノート', createdAt: now, updatedAt: now,
    cover: o.cover, paper: o.paper, template: o.template,
    pageIds: pages.map((p) => p.id), schemaVersion: 1
  };
  await db.transaction('rw', db.notebooks, db.pages, async () => {
    await db.pages.bulkPut(pages);
    await db.notebooks.put(nb);
  });
  return nb;
}

export async function deleteNotebook(id: string) {
  await db.transaction('rw', db.notebooks, db.pages, db.assets, async () => {
    await db.pages.where('notebookId').equals(id).delete();
    await db.assets.where('notebookId').equals(id).delete();
    await db.notebooks.delete(id);
  });
}

export async function patchNotebook(id: string, patch: Partial<Notebook>) {
  await db.notebooks.update(id, { ...patch, updatedAt: Date.now() });
}

async function loadBundle(id: string): Promise<Bundle | null> {
  const notebook = await db.notebooks.get(id);
  if (!notebook) return null;
  const pages = await db.pages.where('notebookId').equals(id).toArray();
  const assets = await db.assets.where('notebookId').equals(id).toArray();
  return { notebook, pages, assets };
}

/** バンドルのID(ノート/ページ/アセット)を全て振り直す(複製・インポート用) */
function remapBundle(b: Bundle): Bundle {
  const nid = uid();
  const amap = new Map<string, string>();
  const pmap = new Map<string, string>();
  const assets = b.assets.map((a) => { const id = uid(); amap.set(a.id, id); return { ...a, id, notebookId: nid }; });
  const pages: Page[] = b.pages.map((p) => {
    const id = uid(); pmap.set(p.id, id);
    const bg = p.background;
    const background: Background = bg.kind === 'image' ? { ...bg, assetId: amap.get(bg.assetId) ?? bg.assetId } : bg;
    return { ...p, id, notebookId: nid, background };
  });
  const cover: Cover = { ...b.notebook.cover };
  if (cover.assetId) cover.assetId = amap.get(cover.assetId) ?? cover.assetId;
  const notebook: Notebook = {
    ...b.notebook, id: nid, cover,
    pageIds: b.notebook.pageIds.map((x) => pmap.get(x)).filter((x): x is string => !!x)
  };
  return { notebook, pages, assets };
}

async function saveBundle(b: Bundle) {
  await db.transaction('rw', db.notebooks, db.pages, db.assets, async () => {
    await db.assets.bulkPut(b.assets);
    await db.pages.bulkPut(b.pages);
    await db.notebooks.put(b.notebook);
  });
}

export async function duplicateNotebook(id: string): Promise<string | null> {
  const b = await loadBundle(id);
  if (!b) return null;
  const c = remapBundle(b);
  const now = Date.now();
  c.notebook = { ...c.notebook, title: b.notebook.title + ' のコピー', createdAt: now, updatedAt: now };
  await saveBundle(c);
  return c.notebook.id;
}

/** JSONエクスポート(画像・PDFページはdataURLとして埋め込み) */
export async function exportNotebooks(ids?: string[]): Promise<Blob> {
  const all = ids ?? (await db.notebooks.toCollection().primaryKeys());
  const out: unknown[] = [];
  for (const id of all) {
    const b = await loadBundle(id);
    if (!b) continue;
    const assets = [];
    for (const a of b.assets) assets.push({ id: a.id, name: a.name, mime: a.mime, data: await blobToDataURL(a.blob) });
    out.push({ notebook: b.notebook, pages: b.pages, assets });
  }
  const json = JSON.stringify({ app: 'hybrid-note', schemaVersion: 1, exportedAt: Date.now(), notebooks: out });
  return new Blob([json], { type: 'application/json' });
}

export async function importBackup(file: File): Promise<number> {
  const data = JSON.parse(await file.text());
  if (data?.app !== 'hybrid-note' || !Array.isArray(data.notebooks)) throw new Error('このアプリのバックアップファイルではありません');
  let n = 0;
  for (const item of data.notebooks) {
    const assets: AssetRec[] = [];
    for (const a of item.assets ?? []) {
      assets.push({ id: a.id, notebookId: item.notebook.id, name: a.name, mime: a.mime, blob: await dataURLToBlob(a.data) });
    }
    const b = remapBundle({ notebook: item.notebook, pages: item.pages ?? [], assets });
    b.notebook.updatedAt = Date.now();
    await saveBundle(b);
    n++;
  }
  return n;
}
