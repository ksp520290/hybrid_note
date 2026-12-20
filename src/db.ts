import Dexie, { type Table } from 'dexie';
import type { AssetRec, Background, Bundle, Cover, Flashcard, Notebook, Page, Paper, Template } from './types';
import { defaultToc } from './lib/toc';
import { uid } from './lib/util';

class NoteDB extends Dexie {
  notebooks!: Table<Notebook, string>;
  pages!: Table<Page, string>;
  assets!: Table<AssetRec, string>;
  settings!: Table<{ key: string; value: unknown }, string>;
  cards!: Table<Flashcard, string>;
  constructor() {
    super('hybrid-note');
    this.version(1).stores({
      notebooks: 'id,updatedAt,createdAt,title',
      pages: 'id,notebookId',
      assets: 'id,notebookId',
      settings: 'key'
    });
    // v2: フラッシュカード(間隔反復)。public/review-sw.js がこの構造(cards の due インデックス)を直接読むので変更時は合わせること
    this.version(2).stores({
      notebooks: 'id,updatedAt,createdAt,title',
      pages: 'id,notebookId',
      assets: 'id,notebookId',
      settings: 'key',
      cards: 'id,notebookId,due'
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
  /** 先頭に目次ページを置く(既定: 白紙/テンプレートから作る時のみ true、PDF・画像取り込み時は false) */
  tocPage?: boolean;
}
export async function createNotebook(o: NewNotebookOpts): Promise<Notebook> {
  const id = o.id ?? uid();
  const bgs: Background[] = o.backgrounds?.length ? o.backgrounds : [{ kind: 'template', template: o.template }];
  const pages: Page[] = bgs.map((background) => ({ id: uid(), notebookId: id, background, texts: [], strokes: [] }));
  if (o.tocPage ?? !o.backgrounds?.length) {
    pages.unshift({ id: uid(), notebookId: id, background: { kind: 'template', template: 'blank' }, texts: [], strokes: [], extra: { toc: true } });
  }
  const now = Date.now();
  const nb: Notebook = {
    id, title: o.title || '無題のノート', createdAt: now, updatedAt: now,
    cover: o.cover, paper: o.paper, template: o.template,
    pageIds: pages.map((p) => p.id), schemaVersion: 1,
    settings: { toc: defaultToc() }
  };
  await db.transaction('rw', db.notebooks, db.pages, async () => {
    await db.pages.bulkPut(pages);
    await db.notebooks.put(nb);
  });
  return nb;
}

export async function deleteNotebook(id: string) {
  await db.transaction('rw', db.notebooks, db.pages, db.assets, db.cards, async () => {
    await db.pages.where('notebookId').equals(id).delete();
    await db.assets.where('notebookId').equals(id).delete();
    await db.cards.where('notebookId').equals(id).delete();
    await db.notebooks.delete(id);
  });
}

export async function patchNotebook(id: string, patch: Partial<Notebook>) {
  await db.notebooks.update(id, { ...patch, updatedAt: Date.now() });
}

export async function loadBundle(id: string): Promise<Bundle | null> {
  const notebook = await db.notebooks.get(id);
  if (!notebook) return null;
  const pages = await db.pages.where('notebookId').equals(id).toArray();
  const assets = await db.assets.where('notebookId').equals(id).toArray();
  const cards = await db.cards.where('notebookId').equals(id).toArray();
  return { notebook, pages, assets, cards };
}

/** バンドルのID(ノート/ページ/アセット)を全て振り直す(複製・インポート用) */
export function remapBundle(b: Bundle): Bundle {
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
  const toc = b.notebook.settings?.toc;
  const settings = toc
    ? { ...b.notebook.settings, toc: { ...toc, items: toc.items.map((i) => ({ ...i, pageId: pmap.get(i.pageId) ?? i.pageId })) } }
    : b.notebook.settings;
  const notebook: Notebook = {
    ...b.notebook, id: nid, cover, settings,
    pageIds: b.notebook.pageIds.map((x) => pmap.get(x)).filter((x): x is string => !!x)
  };
  const cards = (b.cards ?? []).map((c) => ({ ...c, id: uid(), notebookId: nid, pageId: c.pageId ? pmap.get(c.pageId) : undefined }));
  return { notebook, pages, assets, cards };
}

export async function saveBundle(b: Bundle) {
  await db.transaction('rw', db.notebooks, db.pages, db.assets, db.cards, async () => {
    await db.assets.bulkPut(b.assets);
    await db.pages.bulkPut(b.pages);
    if (b.cards?.length) await db.cards.bulkPut(b.cards);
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
