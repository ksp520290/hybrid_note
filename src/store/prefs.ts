import { create } from 'zustand';
import { getSetting, setSetting } from '../db';

export type FlipSpeed = 'normal' | 'fast';
interface Prefs {
  flipEnabled: boolean;
  flipSpeed: FlipSpeed;
  /** 浮動ツールバー: 円形に最小化しているか / 位置(null=上部中央) */
  tbMin: boolean;
  tbPos: { x: number; y: number } | null;
  load(): Promise<void>;
  setFlipEnabled(v: boolean): void;
  setFlipSpeed(v: FlipSpeed): void;
  setTbMin(v: boolean): void;
  setTbPos(v: { x: number; y: number } | null): void;
}

export const usePrefs = create<Prefs>((set) => ({
  flipEnabled: true,
  flipSpeed: 'normal',
  tbMin: false,
  tbPos: null,
  async load() {
    try {
      set({
        flipEnabled: await getSetting('flipEnabled', true),
        flipSpeed: await getSetting<FlipSpeed>('flipSpeed', 'normal'),
        tbMin: await getSetting('tbMin', false),
        tbPos: await getSetting<{ x: number; y: number } | null>('tbPos', null)
      });
    } catch (e) { console.error(e); }
  },
  setFlipEnabled(v) { set({ flipEnabled: v }); void setSetting('flipEnabled', v); },
  setFlipSpeed(v) { set({ flipSpeed: v }); void setSetting('flipSpeed', v); },
  setTbMin(v) { set({ tbMin: v }); void setSetting('tbMin', v); },
  setTbPos(v) { set({ tbPos: v }); void setSetting('tbPos', v); }
}));

if (typeof window !== 'undefined') void usePrefs.getState().load();
