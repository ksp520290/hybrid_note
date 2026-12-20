import { create } from 'zustand';
import { getSetting, setSetting } from '../db';
import type { StampElement } from '../types';
import { BUILTIN_ELEMENTS } from '../lib/elements';

interface ElementsState {
  user: StampElement[];
  selectedId: string;
  load(): Promise<void>;
  add(el: StampElement): void;
  remove(id: string): void;
  rename(id: string, name: string): void;
  select(id: string): void;
  all(): StampElement[];
}

/** スタンプ(エレメント)はノートをまたいで再利用できるよう、アプリ設定(IndexedDB)に保存する */
export const useElements = create<ElementsState>((set, get) => {
  const persist = (user: StampElement[]) => { set({ user }); void setSetting('elements', user); };
  return {
    user: [], selectedId: BUILTIN_ELEMENTS[0].id,
    async load() {
      try { set({ user: await getSetting<StampElement[]>('elements', []) }); } catch (e) { console.error(e); }
    },
    add(el) { persist([...get().user, el]); set({ selectedId: el.id }); },
    remove(id) {
      persist(get().user.filter((e) => e.id !== id));
      if (get().selectedId === id) set({ selectedId: BUILTIN_ELEMENTS[0].id });
    },
    rename(id, name) { persist(get().user.map((e) => (e.id === id ? { ...e, name } : e))); },
    select(id) { set({ selectedId: id }); },
    all() { return [...BUILTIN_ELEMENTS, ...get().user]; }
  };
});

if (typeof window !== 'undefined') void useElements.getState().load();
