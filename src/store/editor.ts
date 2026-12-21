import { create } from 'zustand';
import { db } from '../db';
import type { Align, Background, Cover, FontKey, Notebook, NotebookSettings, Page, Stroke, Tape, Template, TextBox, TocSettings } from '../types';
import { clamp, uid } from '../lib/util';
import { defaultToc, isTocPage } from '../lib/toc';
import { applyOps, diffDocs, resetStamps, type NbLike, type Op } from '../lib/syncOps';
import { buildAutoTapes, getRedSources } from '../lib/redMask';
import { captureElement, instantiateElement } from '../lib/elements';
import { useElements } from './elements';
import { usePrefs } from './prefs';
import { toolEnabled } from '../lib/features';

export type Tool = 'pen' | 'marker' | 'eraser' | 'select' | 'text' | 'hand' | 'stamp' | 'tape' | 'laser';
/** 編集の対象レイヤー: all=テキストと手書きの両方 / text=テキストのみ / ink=手書きのみ */
export type LayerTarget = 'all' | 'text' | 'ink';
const INK_TOOLS: Tool[] = ['pen', 'marker', 'eraser', 'select', 'stamp'];
export interface TextDefaults {
  fontSize: number; color: string; fontFamily: FontKey;
  bold: boolean; italic: boolean; underline: boolean; align: Align;
}
export interface Selection {
  pageId: string | null;
  strokeIds: string[];
  region: { x: number; y: number; w: number; h: number } | null;
  textId: string | null;
}
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';
export interface Doc { pageIds: string[]; pages: Record<string, Page> }
interface Snap { pageIds: string[]; pages: Record<string, Page | null> }
interface Patch { before: Snap; after: Snap; key?: string; t: number }

export const EMPTY_SEL: Selection = { pageId: null, strokeIds: [], region: null, textId: null };

// ---- 複数端末同期との連携 (lib/sync.ts が登録する) ----
type Emitter = (notebookId: string, ops: Op[]) => void;
let emitter: Emitter | null = null;
export const setSyncEmitter = (fn: Emitter | null) => { emitter = fn; };
export const isSyncActive = () => emitter !== null;
const nbLike = (n: Notebook): NbLike => ({ title: n.title, settings: n.settings, template: n.template });

// ---- 自動保存の内部状態 ----
const dirty = new Set<string>();
let metaDirty = false;
let timer: number | undefined;
let saving = false;
let again = false;
const SAVE_DELAY = 700;

export function newPage(notebookId: string, template: Template, bg?: Background): Page {
  return { id: uid(), notebookId, background: bg ?? { kind: 'template', template }, texts: [], strokes: [] };
}

interface EditorState {
  notebook: Notebook | null;
  pages: Record<string, Page>;
  loading: boolean;
  error: string | null;
  current: number;
  viewMode: 'single' | 'spread';
  undoStack: Patch[];
  redoStack: Patch[];
  saveStatus: SaveStatus;
  tool: Tool;
  colors: { pen: string; marker: string };
  widths: { pen: number; marker: number };
  eraserMode: 'stroke' | 'partial';
  eraserSize: number;
  selectMode: 'lasso' | 'rect';
  textDefaults: TextDefaults;
  adjustMode: boolean;
  selection: Selection;
  focusTextId: string | null;
  leftOpen: boolean;
  rightOpen: boolean;
  layerPanel: boolean;
  searchOpen: boolean;
  highlight: { pageId: string; textId?: string; t: number } | null;
  // ---- 追加: レイヤー / プレゼン / テープ / トースト ----
  layer: LayerTarget;
  showText: boolean;
  showInk: boolean;
  prevTool: Tool;
  tapeMode: 'add' | 'erase';
  tapeColor: string;
  /** 一時的に表示(テープを外した)状態のテープID。保存はしない */
  openTapes: Record<string, true>;
  presenting: boolean;
  toast: string | null;
  /** 長押しメニュー(エレメント登録)の表示位置。null=非表示 */
  elementMenu: { x: number; y: number } | null;

  open(id: string): Promise<void>;
  close(): Promise<void>;
  flush(): Promise<void>;
  commit(fn: (d: Doc) => Doc, key?: string): void;
  undo(): void;
  redo(): void;
  set_(p: Partial<EditorState>): void;
  setSelection(s: Selection): void;
  setCurrent(i: number): void;
  updatePage(pageId: string, fn: (p: Page) => Page, key?: string): void;
  setStrokes(pageId: string, strokes: Stroke[], key?: string): void;
  deleteSelectedStrokes(): void;
  addTextAt(pageId: string, x: number, y: number, text?: string, w?: number): string | null;
  updateText(pageId: string, id: string, patch: Partial<TextBox>, key?: string): void;
  deleteText(pageId: string, id: string): void;
  setBackground(pageId: string, bg: Background, key?: string): void;
  setPageTemplate(scope: 'page' | 'all', pageId: string, t: Template): void;
  addPage(): void;
  duplicatePage(id: string): void;
  deletePage(id: string): boolean;
  movePage(from: number, to: number): void;
  insertBackgroundPages(bgs: Background[], afterIndex: number): void;
  // ---- Phase 4/5 ----
  jumpToPage(pageId: string): void;
  flashText(pageId: string, textId?: string): void;
  patchSettings(fn: (s: NotebookSettings) => NotebookSettings): void;
  patchToc(fn: (t: TocSettings) => TocSettings): void;
  patchCover(cover: Cover): void;
  setTocPage(on: boolean): void;
  // ---- 追加 ----
  setTool(t: Tool): void;
  setLayer(l: LayerTarget): void;
  say(msg: string): void;
  recolorSelected(color: string): void;
  replaceStrokesWithText(pageId: string, strokeIds: string[], text: string, region: { x: number; y: number; w: number; h: number }): void;
  addTape(pageId: string, r: { x: number; y: number; w: number; h: number }): void;
  removeTape(pageId: string, id: string): void;
  toggleTape(id: string): void;
  setAllTapes(open: boolean): void;
  maskRed(scope: 'page' | 'all'): number;
  clearAutoTapes(scope: 'page' | 'all'): number;
  placeElement(pageId: string, x: number, y: number): void;
  registerSelectionAsElement(name?: string): boolean;
  startPresent(): void;
  stopPresent(): void;
  /** 他の端末から届いた操作を取り込む(Undo履歴には積まない)。手元に無い背景アセットIDを返す */
  applyRemote(ops: Op[]): string[];
}

export const useEditor = create<EditorState>((set, get) => {
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { void get().flush(); }, SAVE_DELAY);
  };

  const emit = (prev: Doc, next: Doc, a?: Notebook, b?: Notebook) => {
    if (!emitter) return;
    const nb = get().notebook;
    if (!nb) return;
    const ops = diffDocs(prev, next, a ? nbLike(a) : undefined, b ? nbLike(b) : undefined);
    if (ops.length) emitter(nb.id, ops);
  };

  /** 同期中のUndo/Redo: 他端末の編集を巻き戻さないよう、「その操作が変えた分」だけを要素単位で逆適用する */
  const applySnapDelta = (from: Snap, to: Snap) => {
    const s = get();
    if (!s.notebook) return;
    const strip = (sn: Snap): Doc => {
      const pages: Record<string, Page> = {};
      for (const id of Object.keys(sn.pages)) { const p = sn.pages[id]; if (p) pages[id] = p; }
      return { pageIds: sn.pageIds, pages };
    };
    const ops = diffDocs(strip(from), strip(to));
    if (!ops.length) return;
    const r = applyOps({ pageIds: s.notebook.pageIds, pages: s.pages }, nbLike(s.notebook), ops, true);
    r.changed.forEach((id) => dirty.add(id));
    metaDirty = true;
    set({
      pages: r.doc.pages, notebook: { ...s.notebook, pageIds: r.doc.pageIds },
      current: clamp(s.current, 0, Math.max(0, r.doc.pageIds.length - 1)), selection: EMPTY_SEL, saveStatus: 'dirty'
    });
    schedule();
    if (emitter) emitter(s.notebook.id, ops);
  };

  const applySnap = (snap: Snap, from?: Snap) => {
    if (emitter && from) { applySnapDelta(from, snap); return; }
    const s = get();
    if (!s.notebook) return;
    const pages = { ...s.pages };
    for (const id of Object.keys(snap.pages)) {
      const p = snap.pages[id];
      if (p) pages[id] = p; else delete pages[id];
      dirty.add(id);
    }
    metaDirty = true;
    set({
      pages,
      notebook: { ...s.notebook, pageIds: snap.pageIds },
      current: clamp(s.current, 0, Math.max(0, snap.pageIds.length - 1)),
      selection: EMPTY_SEL
    });
    set({ saveStatus: 'dirty' });
    schedule();
  };

  return {
    notebook: null, pages: {}, loading: false, error: null,
    current: 0, viewMode: 'single',
    undoStack: [], redoStack: [], saveStatus: 'saved',
    tool: 'pen',
    colors: { pen: '#111827', marker: '#facc15' },
    widths: { pen: 3, marker: 20 },
    eraserMode: 'stroke', eraserSize: 20, selectMode: 'lasso',
    textDefaults: { fontSize: 20, color: '#111827', fontFamily: 'gothic', bold: false, italic: false, underline: false, align: 'left' },
    adjustMode: false,
    selection: EMPTY_SEL, focusTextId: null,
    leftOpen: window.innerWidth >= 900, rightOpen: window.innerWidth >= 900, layerPanel: false, searchOpen: false, highlight: null,
    layer: 'all', showText: true, showInk: true, prevTool: 'pen',
    tapeMode: 'add', tapeColor: '#fde047', openTapes: {}, presenting: false, toast: null, elementMenu: null,

    async open(id) {
      set({ loading: true, error: null });
      try {
        const nb = await db.notebooks.get(id);
        if (!nb) { set({ loading: false, error: 'ノートが見つかりません' }); return; }
        const list = await db.pages.where('notebookId').equals(id).toArray();
        const pages: Record<string, Page> = {};
        for (const p of list) pages[p.id] = p;
        let ids = nb.pageIds.filter((x) => pages[x]);
        dirty.clear(); metaDirty = false;
        if (!ids.length) {
          const p = newPage(id, nb.template);
          pages[p.id] = p; ids = [p.id];
          dirty.add(p.id); metaDirty = true;
        }
        resetStamps();
        set({
          notebook: { ...nb, pageIds: ids }, pages, loading: false, current: 0,
          undoStack: [], redoStack: [], selection: EMPTY_SEL, adjustMode: false,
          saveStatus: dirty.size ? 'dirty' : 'saved', openTapes: {}, presenting: false, layer: 'all', showText: true, showInk: true
        });
        if (dirty.size) schedule();
      } catch (e) {
        console.error(e);
        set({ loading: false, error: 'ノートを開けませんでした' });
      }
    },

    async close() {
      window.clearTimeout(timer);
      await get().flush();
      set({ notebook: null, pages: {}, undoStack: [], redoStack: [], selection: EMPTY_SEL, saveStatus: 'saved' });
    },

    async flush() {
      if (saving) { again = true; return; }
      const nb0 = get().notebook;
      if (!nb0) return;
      if (!dirty.size && !metaDirty) { if (get().saveStatus !== 'saved') set({ saveStatus: 'saved' }); return; }
      saving = true;
      set({ saveStatus: 'saving' });
      const ids = [...dirty];
      dirty.clear(); metaDirty = false;
      try {
        const s = get();
        const nb = { ...s.notebook!, updatedAt: Date.now() };
        await db.transaction('rw', db.notebooks, db.pages, async () => {
          for (const id of ids) {
            const p = s.pages[id];
            if (p) await db.pages.put(p); else await db.pages.delete(id);
          }
          await db.notebooks.put(nb);
        });
        set((st) => ({ notebook: st.notebook && st.notebook.id === nb.id ? { ...st.notebook, updatedAt: nb.updatedAt } : st.notebook }));
        saving = false;
        if (again || dirty.size) { again = false; await get().flush(); } else set({ saveStatus: 'saved' });
      } catch (e) {
        console.error(e);
        ids.forEach((i) => dirty.add(i)); metaDirty = true;
        saving = false;
        set({ saveStatus: 'error' });
      }
    },

    commit(fn, key) {
      const s = get();
      const nb = s.notebook;
      if (!nb) return;
      const cur: Doc = { pageIds: nb.pageIds, pages: s.pages };
      const next = fn(cur);
      const before: Snap = { pageIds: cur.pageIds, pages: {} };
      const after: Snap = { pageIds: next.pageIds, pages: {} };
      let changed = next.pageIds !== cur.pageIds && next.pageIds.join() !== cur.pageIds.join();
      const ids = new Set([...Object.keys(cur.pages), ...Object.keys(next.pages)]);
      ids.forEach((id) => {
        if (cur.pages[id] !== next.pages[id]) {
          before.pages[id] = cur.pages[id] ?? null;
          after.pages[id] = next.pages[id] ?? null;
          changed = true;
        }
      });
      if (!changed) return;
      const now = Date.now();
      const undo = s.undoStack.slice();
      const last = undo[undo.length - 1];
      if (key && last && last.key === key && now - last.t < 1500) {
        undo[undo.length - 1] = {
          before: { pageIds: last.before.pageIds, pages: { ...before.pages, ...last.before.pages } },
          after: { pageIds: after.pageIds, pages: { ...last.after.pages, ...after.pages } },
          key, t: now
        };
      } else {
        undo.push({ before, after, key, t: now });
        if (undo.length > 200) undo.shift();
      }
      Object.keys(after.pages).forEach((id) => dirty.add(id));
      metaDirty = true;
      set({
        notebook: { ...nb, pageIds: next.pageIds },
        pages: next.pages,
        undoStack: undo, redoStack: [],
        saveStatus: 'dirty',
        current: clamp(s.current, 0, Math.max(0, next.pageIds.length - 1))
      });
      schedule();
      emit(cur, next);
    },

    undo() {
      const s = get();
      const p = s.undoStack[s.undoStack.length - 1];
      if (!p) return;
      set({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, p] });
      applySnap(p.before, p.after);
    },
    redo() {
      const s = get();
      const p = s.redoStack[s.redoStack.length - 1];
      if (!p) return;
      set({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, p] });
      applySnap(p.after, p.before);
    },

    set_(p) { set(p as Partial<EditorState>); },
    setSelection(sel) { set({ selection: sel }); },
    setCurrent(i) {
      const n = get().notebook?.pageIds.length ?? 1;
      set({ current: clamp(Math.round(i), 0, n - 1), selection: EMPTY_SEL });
    },

    updatePage(pageId, fn, key) {
      get().commit((d) => {
        const p = d.pages[pageId];
        if (!p) return d;
        const np = fn(p);
        if (np === p) return d;
        return { pageIds: d.pageIds, pages: { ...d.pages, [pageId]: np } };
      }, key);
    },
    setStrokes(pageId, strokes, key) {
      get().updatePage(pageId, (p) => ({ ...p, strokes }), key);
    },
    deleteSelectedStrokes() {
      const sel = get().selection;
      if (!sel.pageId || !sel.strokeIds.length) return;
      const ids = new Set(sel.strokeIds);
      get().updatePage(sel.pageId, (p) => ({ ...p, strokes: p.strokes.filter((s) => !ids.has(s.id)) }));
      set({ selection: EMPTY_SEL });
    },

    addTextAt(pageId, x, y, text = '', wIn) {
      const s = get();
      const nb = s.notebook;
      if (!nb || !s.pages[pageId]) return null;
      const d = s.textDefaults;
      const W = nb.paper.width;
      const w = wIn ?? Math.max(80, Math.min(280, W - x - 4));
      const lines = Math.max(1, text.split('\n').length);
      const tb: TextBox = {
        id: uid(), x: clamp(x, 0, Math.max(0, W - 80)), y: Math.max(0, y - d.fontSize / 2), w,
        h: Math.round(d.fontSize * 1.4 * lines + 10), text, ...d
      };
      s.updatePage(pageId, (p) => ({ ...p, texts: [...p.texts, tb] }));
      set({ selection: { ...EMPTY_SEL, pageId, textId: tb.id }, focusTextId: tb.id, tool: 'text', layer: s.layer === 'ink' ? 'all' : s.layer });
      return tb.id;
    },
    updateText(pageId, id, patch, key) {
      get().updatePage(pageId, (p) => ({ ...p, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }), key);
    },
    deleteText(pageId, id) {
      get().updatePage(pageId, (p) => ({ ...p, texts: p.texts.filter((t) => t.id !== id) }));
      if (get().selection.textId === id) set({ selection: EMPTY_SEL });
    },

    setBackground(pageId, bg, key) {
      get().updatePage(pageId, (p) => ({ ...p, background: bg }), key);
    },
    setPageTemplate(scope, pageId, t) {
      get().commit((d) => {
        const pages = { ...d.pages };
        const targets = scope === 'all' ? d.pageIds : [pageId];
        for (const id of targets) {
          const p = pages[id];
          if (!p) continue;
          if (scope === 'all' && p.background.kind === 'image') continue; // PDF/画像背景は維持
          pages[id] = { ...p, background: { kind: 'template', template: t } };
        }
        return { pageIds: d.pageIds, pages };
      });
      if (scope === 'all') {
        const nb = get().notebook;
        if (nb) {
          const next = { ...nb, template: t };
          set({ notebook: next }); metaDirty = true; schedule();
          const doc = { pageIds: next.pageIds, pages: get().pages };
          emit(doc, doc, nb, next);
        }
      }
    },

    addPage() {
      const s = get();
      const nb = s.notebook;
      if (!nb) return;
      const i = clamp(s.current, 0, nb.pageIds.length - 1);
      const p = newPage(nb.id, nb.template);
      s.commit((d) => ({
        pageIds: [...d.pageIds.slice(0, i + 1), p.id, ...d.pageIds.slice(i + 1)],
        pages: { ...d.pages, [p.id]: p }
      }));
      set({ current: i + 1 });
    },
    duplicatePage(id) {
      const s = get();
      const src = s.pages[id];
      const nb = s.notebook;
      if (!src || !nb) return;
      if (isTocPage(src)) return; // 目次ページは1つだけ
      // 要素IDはノート内で一意に保つ(複数端末の同期が要素IDで判定するため、複製時は振り直す)
      const copy: Page = {
        ...src, id: uid(),
        texts: src.texts.map((t) => ({ ...t, id: uid() })),
        strokes: src.strokes.map((x) => ({ ...x, id: uid() })),
        ...(src.tapes ? { tapes: src.tapes.map((t) => ({ ...t, id: uid() })) } : {})
      };
      const i = nb.pageIds.indexOf(id);
      s.commit((d) => ({
        pageIds: [...d.pageIds.slice(0, i + 1), copy.id, ...d.pageIds.slice(i + 1)],
        pages: { ...d.pages, [copy.id]: copy }
      }));
      set({ current: i + 1 });
    },
    deletePage(id) {
      const s = get();
      const nb = s.notebook;
      if (!nb || nb.pageIds.length <= 1) return false;
      s.commit((d) => {
        const pages = { ...d.pages };
        delete pages[id];
        return { pageIds: d.pageIds.filter((x) => x !== id), pages };
      });
      set({ selection: EMPTY_SEL });
      return true;
    },
    movePage(from, to) {
      const s = get();
      const nb = s.notebook;
      if (!nb || from === to || to < 0 || to >= nb.pageIds.length) return;
      if (isTocPage(s.pages[nb.pageIds[0]]) && (from === 0 || to === 0)) return; // 目次ページは常に先頭
      s.commit((d) => {
        const ids = d.pageIds.slice();
        const [m] = ids.splice(from, 1);
        ids.splice(to, 0, m);
        return { pageIds: ids, pages: d.pages };
      });
      set({ current: to });
    },
    insertBackgroundPages(bgs, afterIndex) {
      const s = get();
      const nb = s.notebook;
      if (!nb || !bgs.length) return;
      const np = bgs.map((bg) => newPage(nb.id, nb.template, bg));
      s.commit((d) => {
        const pages = { ...d.pages };
        np.forEach((p) => { pages[p.id] = p; });
        return {
          pageIds: [...d.pageIds.slice(0, afterIndex + 1), ...np.map((p) => p.id), ...d.pageIds.slice(afterIndex + 1)],
          pages
        };
      });
      set({ current: afterIndex + 1 });
    },

    jumpToPage(pageId) {
      const i = get().notebook?.pageIds.indexOf(pageId) ?? -1;
      if (i >= 0) get().setCurrent(i);
    },
    flashText(pageId, textId) {
      const t = Date.now();
      set({ highlight: { pageId, textId, t } });
      window.setTimeout(() => { if (get().highlight?.t === t) set({ highlight: null }); }, 2500);
    },
    patchSettings(fn) {
      const nb = get().notebook;
      if (!nb) return;
      const next = { ...nb, settings: fn({ ...(nb.settings ?? {}) }) };
      set({ notebook: next, saveStatus: 'dirty' });
      metaDirty = true;
      schedule();
      const doc = { pageIds: next.pageIds, pages: get().pages };
      emit(doc, doc, nb, next);
    },
    patchToc(fn) {
      get().patchSettings((st) => ({ ...st, toc: fn(st.toc ?? defaultToc()) }));
    },
    patchCover(cover) {
      const nb = get().notebook;
      if (!nb) return;
      set({ notebook: { ...nb, cover }, saveStatus: 'dirty' });
      metaDirty = true;
      schedule();
    },
    setTocPage(on) {
      const s = get();
      const nb = s.notebook;
      if (!nb) return;
      const tocId = nb.pageIds.find((id) => isTocPage(s.pages[id]));
      if (on && !tocId) {
        const p: Page = { ...newPage(nb.id, 'blank'), extra: { toc: true } };
        s.commit((d) => ({ pageIds: [p.id, ...d.pageIds], pages: { ...d.pages, [p.id]: p } }));
        set({ current: 0 });
      } else if (!on && tocId && nb.pageIds.length > 1) {
        s.commit((d) => {
          const pages = { ...d.pages };
          delete pages[tocId];
          return { pageIds: d.pageIds.filter((x) => x !== tocId), pages };
        });
      }
    },

    // ================= レイヤー / ツール =================
    setTool(t) {
      const s = get();
      if (!toolEnabled(t, usePrefs.getState().features)) return; // OFFにした機能のツールには切り替えない
      const inkOk = s.layer !== 'text', textOk = s.layer !== 'ink';
      let layer = s.layer;
      if (t === 'text' && !textOk) layer = 'all';
      if (INK_TOOLS.includes(t) && !inkOk) layer = 'all';
      set({ tool: t, layer, prevTool: s.tool !== t ? s.tool : s.prevTool, selection: EMPTY_SEL, adjustMode: false });
    },
    setLayer(l) {
      const s = get();
      let tool = s.tool;
      if (l === 'text' && INK_TOOLS.includes(tool)) tool = 'text';
      if (l === 'ink' && tool === 'text') tool = 'pen';
      set({ layer: l, tool, prevTool: tool !== s.tool ? s.tool : s.prevTool, selection: EMPTY_SEL, showText: l === 'text' ? true : s.showText, showInk: l === 'ink' ? true : s.showInk });
    },
    say(msg) {
      set({ toast: msg });
      window.setTimeout(() => { if (get().toast === msg) set({ toast: null }); }, 2800);
    },

    // ================= なげなわ: 色変更 / テキスト変換 =================
    recolorSelected(color) {
      const sel = get().selection;
      if (!sel.pageId || !sel.strokeIds.length) return;
      const ids = new Set(sel.strokeIds);
      get().updatePage(sel.pageId, (p) => ({ ...p, strokes: p.strokes.map((x) => (ids.has(x.id) ? { ...x, color } : x)) }), 'recolor-' + sel.pageId);
    },
    replaceStrokesWithText(pageId, strokeIds, text, region) {
      const s = get();
      const nb = s.notebook;
      if (!nb || !s.pages[pageId]) return;
      const d = s.textDefaults;
      const W = nb.paper.width;
      const x = clamp(region.x, 0, Math.max(0, W - 80));
      const w = Math.max(120, Math.min(W - x - 4, Math.max(region.w, 240)));
      const lines = Math.max(1, text.split('\n').length);
      const tb: TextBox = { id: uid(), x, y: Math.max(0, region.y), w, h: Math.round(d.fontSize * 1.4 * lines + 10), text, ...d };
      const ids = new Set(strokeIds);
      s.updatePage(pageId, (p) => ({ ...p, strokes: p.strokes.filter((x2) => !ids.has(x2.id)), texts: [...p.texts, tb] }));
      set({ selection: { ...EMPTY_SEL, pageId, textId: tb.id }, tool: 'text', layer: get().layer === 'ink' ? 'all' : get().layer });
    },

    // ================= マスキングテープ =================
    addTape(pageId, r) {
      const t: Tape = { id: uid(), x: r.x, y: r.y, w: r.w, h: r.h, color: get().tapeColor };
      get().updatePage(pageId, (p) => ({ ...p, tapes: [...(p.tapes ?? []), t] }));
    },
    removeTape(pageId, id) {
      get().updatePage(pageId, (p) => ({ ...p, tapes: (p.tapes ?? []).filter((t) => t.id !== id) }));
      const o = { ...get().openTapes };
      delete o[id];
      set({ openTapes: o });
    },
    toggleTape(id) {
      const o = { ...get().openTapes };
      if (o[id]) delete o[id]; else o[id] = true;
      set({ openTapes: o });
    },
    setAllTapes(open) {
      const s = get();
      if (!open) { set({ openTapes: {} }); return; }
      const o: Record<string, true> = {};
      for (const id of s.notebook?.pageIds ?? []) for (const t of s.pages[id]?.tapes ?? []) o[t.id] = true;
      set({ openTapes: o });
    },
    maskRed(scope) {
      const s = get();
      const nb = s.notebook;
      if (!nb) return 0;
      const sources = getRedSources(nb);
      const start = s.viewMode === 'spread' ? s.current - (s.current % 2) : s.current;
      const targets = scope === 'all' ? nb.pageIds : (s.viewMode === 'spread' ? [nb.pageIds[start], nb.pageIds[start + 1]] : [nb.pageIds[s.current]]).filter(Boolean);
      let count = 0;
      s.commit((d) => {
        const pages = { ...d.pages };
        for (const id of targets) {
          const p = pages[id];
          if (!p || isTocPage(p)) continue;
          const tapes = buildAutoTapes(p, sources);
          const nAuto = tapes.filter((t) => t.auto).length;
          const hadAuto = (p.tapes ?? []).some((t) => t.auto);
          count += nAuto;
          if (!nAuto && !hadAuto) continue;
          pages[id] = { ...p, tapes };
        }
        return { pageIds: d.pageIds, pages };
      });
      set({ openTapes: {} });
      return count;
    },
    clearAutoTapes(scope) {
      const s = get();
      const nb = s.notebook;
      if (!nb) return 0;
      const start = s.viewMode === 'spread' ? s.current - (s.current % 2) : s.current;
      const targets = scope === 'all' ? nb.pageIds : (s.viewMode === 'spread' ? [nb.pageIds[start], nb.pageIds[start + 1]] : [nb.pageIds[s.current]]).filter(Boolean);
      let count = 0;
      s.commit((d) => {
        const pages = { ...d.pages };
        for (const id of targets) {
          const p = pages[id];
          if (!p?.tapes?.some((t) => t.auto)) continue;
          count += p.tapes.filter((t) => t.auto).length;
          pages[id] = { ...p, tapes: p.tapes.filter((t) => !t.auto) };
        }
        return { pageIds: d.pageIds, pages };
      });
      return count;
    },

    // ================= エレメント(スタンプ) =================
    placeElement(pageId, x, y) {
      const s = get();
      const nb = s.notebook;
      if (!nb || !s.pages[pageId]) return;
      const el = useElements.getState().all().find((e) => e.id === useElements.getState().selectedId);
      if (!el) return;
      const size = Math.round(Math.min(nb.paper.width, nb.paper.height) * 0.18);
      const { strokes, texts } = instantiateElement(el, x, y, size, s.colors.pen, s.widths.pen);
      s.updatePage(pageId, (p) => ({ ...p, strokes: [...p.strokes, ...strokes], texts: [...p.texts, ...texts] }));
    },
    registerSelectionAsElement(name) {
      const s = get();
      const sel = s.selection;
      const page = sel.pageId ? s.pages[sel.pageId] : undefined;
      if (!page) return false;
      const ids = new Set(sel.strokeIds);
      const strokes = page.strokes.filter((x) => ids.has(x.id));
      const texts = sel.textId ? page.texts.filter((t) => t.id === sel.textId) : [];
      const el = captureElement(name?.trim() || `スタンプ${useElements.getState().user.length + 1}`, strokes, texts);
      if (!el) return false;
      useElements.getState().add(el);
      return true;
    },

    // ================= プレゼンモード =================
    startPresent() {
      const s = get();
      if (!toolEnabled('laser', usePrefs.getState().features)) return;
      set({ presenting: true, tool: 'laser', prevTool: s.tool === 'laser' ? s.prevTool : s.tool, selection: EMPTY_SEL, adjustMode: false });
    },
    stopPresent() {
      const s = get();
      set({ presenting: false, tool: s.prevTool === 'laser' ? 'pen' : s.prevTool });
    },

    // ================= 複数端末同期 =================
    applyRemote(ops) {
      const s = get();
      const nb = s.notebook;
      if (!nb || !ops.length) return [];
      const r = applyOps({ pageIds: nb.pageIds, pages: s.pages }, nbLike(nb), ops);
      const orderChanged = r.doc.pageIds.join('|') !== nb.pageIds.join('|');
      if (!r.changed.size && !r.metaChanged && !orderChanged) return r.assetIds;
      r.changed.forEach((id) => dirty.add(id));
      metaDirty = true;
      set({
        pages: r.doc.pages,
        notebook: {
          ...nb, pageIds: r.doc.pageIds,
          ...(r.nb && r.metaChanged ? { title: r.nb.title, settings: r.nb.settings, template: r.nb.template } : {})
        },
        current: clamp(s.current, 0, Math.max(0, r.doc.pageIds.length - 1)),
        saveStatus: 'dirty'
      });
      schedule();
      return r.assetIds;
    }
  };
});

// ブラウザを閉じる/隠す直前に保存を試みる
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void useEditor.getState().flush();
  });
  window.addEventListener('pagehide', () => { void useEditor.getState().flush(); });
}
