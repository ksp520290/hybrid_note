/**
 * 機能ごとのON/OFF定義表。OFFにした機能は、ツールバー・ボタン・設定項目などのUIから完全に取り除かれる(DOMに出さない)。
 * 新しい機能を足すときは、FEATURES に1項目足し、UIを出す側で useFeature('id') を参照するだけでよい。
 * (図形の自動補正・こすって消去は、既定OFFの別項目 shapeSnap / scrubErase として prefs に持つ)
 */
export type FeatureId = 'cards' | 'tape' | 'lasso' | 'elements' | 'laser' | 'sync';
export type FeatureMap = Record<FeatureId, boolean>;

export interface FeatureDef {
  id: FeatureId;
  label: string;
  desc: string;
  /** この機能がOFFのとき、ツールバーから外すツールID */
  tools?: string[];
}

export const FEATURES: FeatureDef[] = [
  { id: 'cards', label: 'フラッシュカード・復習', desc: 'カードの作成/AI生成/復習、復習通知、起動時のバナー、本棚の発光' },
  { id: 'tape', label: 'マスキングテープ', desc: 'テープツールと、赤文字の一括隠し(ページ一覧の ⚙ 内)', tools: ['tape'] },
  { id: 'lasso', label: 'なげなわツール', desc: '囲んで移動・拡大縮小・色変更・テキスト変換', tools: ['select'] },
  { id: 'elements', label: 'エレメント(スタンプ)', desc: '標準図形と自作スタンプ。長押しメニューからの登録', tools: ['stamp'] },
  { id: 'laser', label: 'レーザーポインター・プレゼンモード', desc: '書き込み無効で赤い光(残像つき)だけを表示', tools: ['laser', 'present'] },
  { id: 'sync', label: '複数端末の同期', desc: 'ホスト/参加コードによるリアルタイム同期' }
];

export const DEFAULT_FEATURES: FeatureMap = { cards: true, tape: true, lasso: true, elements: true, laser: true, sync: true };

/** そのツール(ID)が、設定でOFFにされた機能に属していないか */
export function toolEnabled(tool: string, features: Partial<FeatureMap>): boolean {
  return !FEATURES.some((f) => f.tools?.includes(tool) && features[f.id] === false);
}
