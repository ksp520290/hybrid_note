import { create } from 'zustand';
import { getSetting, setSetting } from '../db';
import { DEFAULT_TB_HIDDEN } from '../lib/toolbar';
import { DEFAULT_FEATURES, type FeatureMap } from '../lib/features';
import { DEFAULT_PEN_PRESET, presetBindings, type PenBindings } from '../lib/penKeys';

export type FlipSpeed = 'normal' | 'fast';

/** 永続化する設定(IndexedDB の settings テーブルに key 名のまま保存される) */
export interface PenState { tool: 'pen' | 'marker'; color: string; width: number }

interface Persisted {
  flipEnabled: boolean;
  flipSpeed: FlipSpeed;
  /** 浮動ツールバー: 円形に最小化しているか / 位置(null=上部中央) */
  tbMin: boolean;
  tbPos: { x: number; y: number } | null;
  /** 指・外付けペンでも描画する(既定ON)。OFFなら従来どおり内蔵ペン(pen)のみ描画し、指はスクロール専用 */
  touchDraw: boolean;
  /** 手書き図形の自動補正(既定OFF) */
  shapeSnap: boolean;
  /** こすって消去ジェスチャ(既定OFF) */
  scrubErase: boolean;
  /** ツールバーで非表示にする項目 */
  tbHidden: string[];
  /** 外付けペンのショートカット割り当て */
  penBindings: PenBindings;
  penPreset: string;
  /** 復習の端末通知(既定OFF。ONにするには通知の許可が必要) */
  reviewNotify: boolean;
  /** 設定画面でひらいているアコーディオン */
  accOpen: string[];
  /** 機能ごとのON/OFF(OFFの機能はUIから完全に非表示) */
  features: FeatureMap;
  dblTap: 'toggle' | 'text' | 'pen' | 'off';
  penDefault: PenState;
  lastPen: PenState | null;
}

interface Prefs extends Persisted {
  loaded: boolean;
  load(): Promise<void>;
  setPref<K extends keyof Persisted>(key: K, value: Persisted[K]): void;
  setFlipEnabled(v: boolean): void;
  setFlipSpeed(v: FlipSpeed): void;
  setTbMin(v: boolean): void;
  setTbPos(v: { x: number; y: number } | null): void;
}

const DEFAULTS: Persisted = {
  flipEnabled: true, flipSpeed: 'normal', tbMin: false, tbPos: null,
  touchDraw: true, shapeSnap: false, scrubErase: false,
  tbHidden: [...DEFAULT_TB_HIDDEN], penBindings: presetBindings(DEFAULT_PEN_PRESET), penPreset: DEFAULT_PEN_PRESET,
  reviewNotify: false, accOpen: ['input'], features: { ...DEFAULT_FEATURES },
  dblTap: 'toggle', penDefault: { tool: 'pen', color: '#111827', width: 3 }, lastPen: null
};

export const usePrefs = create<Prefs>((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  async load() {
    try {
      const out: Partial<Persisted> = {};
      for (const k of Object.keys(DEFAULTS) as (keyof Persisted)[]) {
        (out as Record<string, unknown>)[k] = await getSetting(k, DEFAULTS[k]);
      }
      out.features = { ...DEFAULT_FEATURES, ...(out.features ?? {}) }; // 新しい機能が増えても既定でONになる
      set({ ...out, loaded: true });
    } catch (e) { console.error(e); set({ loaded: true }); }
  },
  setPref(key, value) {
    set({ [key]: value } as Partial<Prefs>);
    void setSetting(key, value);
  },
  setFlipEnabled(v) { get().setPref('flipEnabled', v); },
  setFlipSpeed(v) { get().setPref('flipSpeed', v); },
  setTbMin(v) { get().setPref('tbMin', v); },
  setTbPos(v) { get().setPref('tbPos', v); }
}));

if (typeof window !== 'undefined') void usePrefs.getState().load();

/** 機能がONか(コンポーネント用) */
export const useFeature = (id: keyof FeatureMap) => usePrefs((p) => p.features[id] !== false);
