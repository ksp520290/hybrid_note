// ===== データ型定義 (IndexedDBスキーマと共通) =====

export type Template = 'blank' | 'ruled' | 'ruledDot' | 'grid' | 'dot';
export type PaperKind = 'A4' | 'B5' | 'free';
export interface Paper { kind: PaperKind; width: number; height: number }
export type FontKey = 'gothic' | 'mincho' | 'mono' | 'hand';
export type Align = 'left' | 'center' | 'right';

/** 第1層: 背景レイヤー */
export interface TemplateBackground { kind: 'template'; template: Template }
export interface ImageBackground {
  kind: 'image';
  source: 'pdf' | 'image';
  assetId: string;
  x: number; y: number; w: number; h: number; // ページ座標系での配置
  naturalW: number; naturalH: number;
}
export type Background = TemplateBackground | ImageBackground;

/** 第2層: テキストボックス */
export interface TextBox {
  id: string;
  x: number; y: number; w: number; h: number;
  text: string;
  fontSize: number;
  color: string;
  fontFamily: FontKey;
  bold: boolean; italic: boolean; underline: boolean;
  align: Align;
  lineH?: number; // 直接入力の行高(px)
}

/** マスキングテープ(暗記用の隠しテープ)。ページ座標系の矩形。auto=true は赤文字の自動検知で作られたもの */
export interface Tape {
  id: string;
  x: number; y: number; w: number; h: number;
  color: string;
  auto?: boolean;
}

/** 第3層: 手書きストローク(ベクター)。points は [x, y, 筆圧] の繰り返し */
export interface Stroke {
  id: string;
  tool: 'pen' | 'marker';
  color: string;
  width: number;
  points: number[];
}

export interface Page {
  id: string;
  notebookId: string;
  background: Background;
  texts: TextBox[];
  strokes: Stroke[];
  /** マスキングテープ(任意。無い場合は空扱い) */
  tapes?: Tape[];
  /** 拡張領域。extra.toc === true のページは「目次ページ」 */
  extra?: Record<string, unknown>;
}

/** 表紙の質感 (Phase 4) */
export type CoverStyle = 'plain' | 'hard' | 'campus' | 'leather';
export interface Cover { kind: 'preset' | 'image'; preset: number; assetId?: string; style?: CoverStyle }

/** 目次 (Phase 5): 項目はページIDで紐づく。ページ番号は pageIds から都度計算する */
export type TocDesign = 'simple' | 'ruled' | 'dots';
export interface TocItem { id: string; title: string; pageId: string }
export interface TocSettings { title: string; design: TocDesign; items: TocItem[] }

/** 赤文字の自動検知の対象範囲(ノートごと)。新しい対象を足すときは lib/redMask.ts の DETECTORS にも追加する */
export type RedSource = 'text' | 'ink' | 'image';
export interface RedMaskSettings { sources: RedSource[] }

export interface NotebookSettings {
  /** 厚み係数 k (厚み = 基本厚み + k * sqrt(ページ数)) */
  thickK?: number;
  toc?: TocSettings;
  /** 赤文字の自動検知の対象。未設定時は「テキストボックス内のみ」 */
  redMask?: RedMaskSettings;
  [key: string]: unknown;
}

export interface Notebook {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  cover: Cover;
  paper: Paper;
  template: Template; // 新規ページの既定背景
  pageIds: string[];
  schemaVersion: 1;
  settings?: NotebookSettings;
}

export interface AssetRec { id: string; notebookId: string; name: string; mime: string; blob: Blob }
export interface Bundle { notebook: Notebook; pages: Page[]; assets: AssetRec[]; cards?: Flashcard[] }

/** フラッシュカード(間隔反復 SM-2 風)。due は次回復習の時刻(ms) */
export interface Flashcard {
  id: string;
  notebookId: string;
  front: string;
  back: string;
  createdAt: number;
  due: number;
  /** 復習間隔(日) */
  interval: number;
  ease: number;
  reps: number;
  lapses: number;
  /** 作成元(ページ)。任意 */
  pageId?: string;
  source?: 'manual' | 'ai';
}

/** エレメント(スタンプ・図表): 0..1 に正規化したストローク群(+任意でテキスト) */
export interface ElementStroke { tool: 'pen' | 'marker'; color: string | null; width: number; points: number[] }
export interface ElementText {
  x: number; y: number; w: number; h: number; text: string; fontSize: number; color: string;
  fontFamily: FontKey; bold: boolean; italic: boolean; underline: boolean; align: Align;
}
export interface StampElement {
  id: string;
  name: string;
  builtin?: boolean;
  /** 幅/高さの比 */
  aspect: number;
  /** 登録時の幅(px)。線の太さ・文字サイズを挿入サイズに合わせて拡縮する基準 */
  refW?: number;
  strokes: ElementStroke[];
  texts?: ElementText[];
}
