/** ツールバーに並べられる項目の定義表。項目を増やすときはここに1行足す(表示のON/OFFは設定画面から切り替え可能) */
export type ToolbarItemId =
  | 'pen' | 'marker' | 'eraser' | 'select' | 'stamp' | 'tape' | 'text' | 'hand' | 'laser' | 'present' | 'undo' | 'redo';

export interface ToolbarItemDef { id: ToolbarItemId; label: string; hint: string }

export const TOOLBAR_ITEMS: ToolbarItemDef[] = [
  { id: 'pen', label: 'ペン', hint: '手書き' },
  { id: 'marker', label: 'マーカー', hint: '蛍光ペン' },
  { id: 'eraser', label: '消しゴム', hint: 'ストローク/部分消去' },
  { id: 'select', label: 'なげなわ', hint: '囲んで移動・色変更・テキスト変換' },
  { id: 'stamp', label: 'スタンプ', hint: '図形・自作スタンプ' },
  { id: 'tape', label: 'マスキングテープ', hint: '暗記用の隠しテープ' },
  { id: 'text', label: 'テキスト', hint: 'テキストボックス' },
  { id: 'hand', label: '移動', hint: 'ドラッグでスクロール' },
  { id: 'laser', label: 'レーザーポインター', hint: '赤い光だけを表示(書き込み無効)' },
  { id: 'present', label: 'プレゼンモード', hint: '画面を最小構成にしてレーザーを使う' },
  { id: 'undo', label: '元に戻す', hint: 'ツールバー上のボタン' },
  { id: 'redo', label: 'やり直す', hint: 'ツールバー上のボタン' }
];

/** 初期状態で非表示にする項目(上部バーに同じ操作があるため) */
export const DEFAULT_TB_HIDDEN: ToolbarItemId[] = ['undo', 'redo'];
