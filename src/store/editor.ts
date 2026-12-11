import { create } from 'zustand';
import { db } from '../db';
import type { Align, Background, Cover, FontKey, Notebook, NotebookSettings, Page, Stroke, Template, TextBox, TocSettings } from '../types';
import { clamp, uid } from '../lib/util';
import { defaultToc, isTocPage } from '../lib/toc';

export type Tool = 'pen' | 'marker' | 'eraser' | 'select' | 'text' | 'hand';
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
  searchOpen: boolean;
  highlight: { pageId: string; textId?: string; t: number } | null;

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
}

export const useEditor = create<EditorState>((set, get) => {
  const schedule = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { void get().flush(); }, SAVE_DELAY);
  };

  const applySnap = (snap: Snap) => {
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
    leftOpen: true, rightOpen: true, searchOpen: false, highlight: null,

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
        set({
          notebook: { ...nb, pageIds: ids }, pages, loading: false, current: 0,
          undoStack: [], redoStack: [], selection: EMPTY_SEL, adjustMode: false,
          saveStatus: dirty.size ? 'dirty' : 'saved'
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
    },

    undo() {
      const s = get();
      const p = s.undoStack[s.undoStack.length - 1];
      if (!p) return;
      set({ undoStack: s.undoStack.slice(0, -1), redoStack: [...s.redoStack, p] });
      applySnap(p.before);
    },
    redo() {
      const s = get();
      const p = s.redoStack[s.redoStack.length - 1];
      if (!p) return;
      set({ redoStack: s.redoStack.slice(0, -1), undoStack: [...s.undoStack, p] });
      applySnap(p.after);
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
      set({ selection: { ...EMPTY_SEL, pageId, textId: tb.id }, focusTextId: tb.id, tool: 'text' });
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
        if (nb) { set({ notebook: { ...nb, template: t } }); metaDirty = true; schedule(); }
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
      const copy: Page = { ...src, id: uid() };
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
      set({ notebook: { ...nb, settings: fn({ ...(nb.settings ?? {}) }) }, saveStatus: 'dirty' });
      metaDirty = true;
      schedule();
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
