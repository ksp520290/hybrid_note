import type { Background, Notebook, NotebookSettings, Page, Stroke, Tape, TextBox } from '../types';
import { uid } from './util';

/**
 * 複数端末同期の「操作(Op)」。レイヤー(テキスト/手書き/テープ)ごと・要素(id)ごとの差分として送る。
 * 競合ルール: レイヤーを分けて両方残す + 同じ要素を同時に編集した場合のみ「新しい方が勝つ」(LWW)。
 *  - テキスト端末とペン端末が同時に操作しても、互いのレイヤーは上書きし合わない。
 *  - 同じレイヤーでも、別々の要素の追加/削除は両方残る。
 */
export type Layer = 'texts' | 'strokes' | 'tapes';
type Item = TextBox | Stroke | Tape;

export type Op =
  | { k: 'el'; pageId: string; layer: Layer; put?: Item[]; del?: string[]; ts: number; by: string }
  | { k: 'bg'; pageId: string; bg: Background; ts: number; by: string }
  | { k: 'page+'; page: Page; ts: number; by: string }
  | { k: 'page-'; pageId: string; ts: number; by: string }
  | { k: 'order'; pageIds: string[]; ts: number; by: string }
  | { k: 'meta'; title?: string; settings?: NotebookSettings; template?: Notebook['template']; ts: number; by: string };

export interface DocLike { pageIds: string[]; pages: Record<string, Page> }
export interface NbLike { title: string; settings?: NotebookSettings; template: Notebook['template'] }

/** この端末の識別子(同時刻の更新の勝敗を決めるタイブレークにも使う) */
export const SELF = uid();

// ---- ハイブリッド論理時計 ----
let clock = 0;
export const tick = (): number => (clock = Math.max(Date.now(), clock + 1));
export const observe = (ts: number) => { if (ts > clock) clock = ts; };

// ---- 要素ごとの最終更新スタンプ(削除済みも保持=墓石) ----
interface Stamp { ts: number; by: string }
const stamps = new Map<string, Stamp>();
export const resetStamps = () => stamps.clear();
const newer = (key: string, ts: number, by: string) => {
  const s = stamps.get(key);
  return !s || ts > s.ts || (ts === s.ts && by > s.by);
};
const stamp = (key: string, ts: number, by: string) => stamps.set(key, { ts, by });

const LAYERS: Layer[] = ['texts', 'strokes', 'tapes'];
const layerOf = (p: Page | undefined, l: Layer): Item[] => ((p?.[l] as Item[] | undefined) ?? []);

/** 2つのドキュメントの差分を、(自分の)新しいスタンプ付きの Op 列にする。変更が無ければ空配列 */
export function diffDocs(prev: DocLike, next: DocLike, prevNb?: NbLike, nextNb?: NbLike): Op[] {
  const ops: Op[] = [];
  const ts = tick();
  const by = SELF;
  for (const id of Object.keys(next.pages)) {
    if (!prev.pages[id]) {
      ops.push({ k: 'page+', page: next.pages[id], ts, by });
      stamp('p:' + id, ts, by);
      next.pages[id].texts.forEach((t) => stamp('e:' + t.id, ts, by));
      next.pages[id].strokes.forEach((t) => stamp('e:' + t.id, ts, by));
      (next.pages[id].tapes ?? []).forEach((t) => stamp('e:' + t.id, ts, by));
    }
  }
  for (const id of Object.keys(prev.pages)) {
    if (!next.pages[id]) { ops.push({ k: 'page-', pageId: id, ts, by }); stamp('p:' + id, ts, by); }
  }
  for (const id of Object.keys(next.pages)) {
    const a = prev.pages[id], b = next.pages[id];
    if (!a || a === b) continue;
    if (a.background !== b.background) { ops.push({ k: 'bg', pageId: id, bg: b.background, ts, by }); stamp('bg:' + id, ts, by); }
    for (const layer of LAYERS) {
      const la = layerOf(a, layer), lb = layerOf(b, layer);
      if (la === lb) continue;
      const am = new Map(la.map((x) => [x.id, x]));
      const bm = new Set(lb.map((x) => x.id));
      const put = lb.filter((x) => am.get(x.id) !== x);
      const del = la.filter((x) => !bm.has(x.id)).map((x) => x.id);
      if (put.length || del.length) {
        ops.push({ k: 'el', pageId: id, layer, ...(put.length ? { put } : {}), ...(del.length ? { del } : {}), ts, by });
        put.forEach((x) => stamp('e:' + x.id, ts, by));
        del.forEach((x) => stamp('e:' + x, ts, by));
      }
    }
  }
  if (prev.pageIds !== next.pageIds && prev.pageIds.join('|') !== next.pageIds.join('|')) {
    ops.push({ k: 'order', pageIds: next.pageIds, ts, by });
    stamp('order', ts, by);
  }
  if (prevNb && nextNb) {
    const m: Op = { k: 'meta', ts, by };
    let ch = false;
    if (prevNb.title !== nextNb.title) { m.title = nextNb.title; ch = true; }
    if (prevNb.settings !== nextNb.settings) { m.settings = nextNb.settings; ch = true; }
    if (prevNb.template !== nextNb.template) { m.template = nextNb.template; ch = true; }
    if (ch) { ops.push(m); stamp('meta', ts, by); }
  }
  return ops;
}

export interface ApplyResult {
  doc: DocLike;
  nb: NbLike | null;
  /** 内容が変わったページ(保存対象) */
  changed: Set<string>;
  metaChanged: boolean;
  /** 背景に使われているが手元に無いアセットID */
  assetIds: string[];
}

/** Op を適用して新しいドキュメントを返す(元は変更しない)。force=true はスタンプ比較を省く(自分の操作の再適用用) */
export function applyOps(doc: DocLike, nb: NbLike | null, ops: Op[], force = false): ApplyResult {
  let pages = doc.pages;
  let pageIds = doc.pageIds;
  let meta = nb;
  const copied = new Set<string>();
  const changed = new Set<string>();
  let metaChanged = false;
  const assetIds: string[] = [];
  const own = () => { if (pages === doc.pages) pages = { ...doc.pages }; };
  const editPage = (id: string): Page | null => {
    const p = pages[id];
    if (!p) return null;
    own();
    if (!copied.has(id)) { pages[id] = { ...p }; copied.add(id); }
    changed.add(id);
    return pages[id];
  };

  for (const op of ops) {
    observe(op.ts);
    switch (op.k) {
      case 'page+': {
        const key = 'p:' + op.page.id;
        if (!force && !newer(key, op.ts, op.by)) break;
        stamp(key, op.ts, op.by);
        if (!pages[op.page.id]) { own(); pages[op.page.id] = op.page; changed.add(op.page.id); copied.add(op.page.id); }
        for (const l of LAYERS) layerOf(op.page, l).forEach((x) => stamp('e:' + x.id, op.ts, op.by));
        if (op.page.background.kind === 'image') assetIds.push(op.page.background.assetId);
        break;
      }
      case 'page-': {
        const key = 'p:' + op.pageId;
        if (!force && !newer(key, op.ts, op.by)) break;
        stamp(key, op.ts, op.by);
        if (pages[op.pageId]) { own(); delete pages[op.pageId]; changed.add(op.pageId); }
        break;
      }
      case 'order': {
        if (!force && !newer('order', op.ts, op.by)) break;
        stamp('order', op.ts, op.by);
        const keep = op.pageIds.filter((id) => pages[id]);
        const rest = pageIds.filter((id) => pages[id] && !keep.includes(id));
        pageIds = [...keep, ...rest];
        break;
      }
      case 'bg': {
        const key = 'bg:' + op.pageId;
        if (!force && !newer(key, op.ts, op.by)) break;
        stamp(key, op.ts, op.by);
        const p = editPage(op.pageId);
        if (p) { p.background = op.bg; if (op.bg.kind === 'image') assetIds.push(op.bg.assetId); }
        break;
      }
      case 'el': {
        const base = pages[op.pageId];
        if (!base) break;
        let list = layerOf(base, op.layer).slice();
        let touched = false;
        for (const it of op.put ?? []) {
          const key = 'e:' + it.id;
          if (!force && !newer(key, op.ts, op.by)) continue;
          stamp(key, op.ts, op.by);
          const i = list.findIndex((x) => x.id === it.id);
          if (i >= 0) list[i] = it; else list.push(it);
          touched = true;
        }
        for (const id of op.del ?? []) {
          const key = 'e:' + id;
          if (!force && !newer(key, op.ts, op.by)) continue;
          stamp(key, op.ts, op.by);
          const n = list.length;
          list = list.filter((x) => x.id !== id);
          if (list.length !== n) touched = true;
        }
        if (touched) {
          const p = editPage(op.pageId);
          if (p) (p as unknown as Record<string, Item[]>)[op.layer] = list;
        }
        break;
      }
      case 'meta': {
        if (!force && !newer('meta', op.ts, op.by)) break;
        stamp('meta', op.ts, op.by);
        if (meta) {
          meta = {
            title: op.title ?? meta.title,
            settings: op.settings ?? meta.settings,
            template: op.template ?? meta.template
          };
          metaChanged = true;
        }
        break;
      }
    }
  }
  // 削除済みページを順序から除く
  if (pageIds.some((id) => !pages[id])) pageIds = pageIds.filter((id) => pages[id]);
  // 追加されたが順序に載っていないページは末尾へ
  for (const id of Object.keys(pages)) if (!pageIds.includes(id)) pageIds = [...pageIds, id];
  return { doc: { pageIds, pages }, nb: meta, changed, metaChanged, assetIds };
}
