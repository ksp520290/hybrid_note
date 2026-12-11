import { create } from 'zustand';
import { getSetting, setSetting } from '../db';

export type FlipSpeed = 'normal' | 'fast';
interface Prefs {
  flipEnabled: boolean;
  flipSpeed: FlipSpeed;
  load(): Promise<void>;
  setFlipEnabled(v: boolean): void;
  setFlipSpeed(v: FlipSpeed): void;
}

export const usePrefs = create<Prefs>((set) => ({
  flipEnabled: true,
  flipSpeed: 'normal',
  async load() {
    try {
      set({
        flipEnabled: await getSetting('flipEnabled', true),
        flipSpeed: await getSetting<FlipSpeed>('flipSpeed', 'normal')
      });
    } catch (e) { console.error(e); }
  },
  setFlipEnabled(v) { set({ flipEnabled: v }); void setSetting('flipEnabled', v); },
  setFlipSpeed(v) { set({ flipSpeed: v }); void setSetting('flipSpeed', v); }
}));

if (typeof window !== 'undefined') void usePrefs.getState().load();
