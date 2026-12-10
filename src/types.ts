// ===== データ型定義 (IndexedDBスキーマと共通) =====
// 将来のフェーズ(目次・ページめくり・合成PDF出力・デザイン設定)用に
// extra / settings などの拡張フィールドを予約しています。

export type Template = 'blank' | 'ruled' | 'grid' | 'dot';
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
  extra?: Record<string, unknown>; // 将来拡張(目次マーク等)
}

export interface Cover { kind: 'preset' | 'image'; preset: number; assetId?: string }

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
  settings?: Record<string, unknown>; // 将来拡張(デザイン設定等)
}

export interface AssetRec { id: string; notebookId: string; name: string; mime: string; blob: Blob }
export interface Bundle { notebook: Notebook; pages: Page[]; assets: AssetRec[] }
