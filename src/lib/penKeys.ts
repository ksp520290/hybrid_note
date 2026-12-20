import { useEditor, type Tool } from '../store/editor';

/**
 * 外付けペン(Bluetooth接続でキーボードのショートカット信号を送るタイプ)の割り当て。
 *
 * 設計: デバイス依存の部分は「PEN_PRESETS(機種ごとの初期割り当て表)」と「bindings(アクション→キーの表)」に閉じ込め、
 * 処理内容は「PEN_ACTIONS(アクション定義表)」にまとめている。
 * 他の機種・別のキーを足すときは、PEN_PRESETS か PEN_ACTIONS に1項目足すだけでよい。
 */
export type PenActionId =
  | 'undo' | 'redo' | 'toggleEraser' | 'togglePen' | 'toggleText' | 'toggleSelect' | 'toggleLaser' | 'toggleHand' | 'nextPage' | 'prevPage';

export type PenBindings = Partial<Record<PenActionId, string[]>>;

/** 直前のツールへ戻れるトグル(同じ操作をもう一度送ると元のツールに戻る) */
function toggleTool(t: Tool) {
  const s = useEditor.getState();
  if (s.tool === t) s.setTool(s.prevTool !== t ? s.prevTool : 'pen');
  else s.setTool(t);
}

export interface PenAction { id: PenActionId; label: string; desc: string; run: () => void }
export const PEN_ACTIONS: PenAction[] = [
  { id: 'undo', label: '一つ戻す', desc: '直前の操作を取り消します', run: () => useEditor.getState().undo() },
  { id: 'redo', label: 'やり直す', desc: '取り消した操作をやり直します', run: () => useEditor.getState().redo() },
  { id: 'toggleEraser', label: '消しゴム切り替え', desc: '消しゴムに切り替え。もう一度で元のツールへ戻ります', run: () => toggleTool('eraser') },
  {
    id: 'togglePen', label: 'ペン切り替え', desc: 'ペンに切り替え。ペン使用中はマーカーと交互に切り替わります',
    run: () => { const s = useEditor.getState(); s.setTool(s.tool === 'pen' ? 'marker' : 'pen'); }
  },
  { id: 'toggleText', label: 'テキストボックス切り替え', desc: 'テキストツールに切り替え。もう一度で元のツールへ戻ります', run: () => toggleTool('text') },
  { id: 'toggleSelect', label: 'なげなわ切り替え', desc: 'なげなわ(選択)ツールに切り替え。もう一度で元へ戻ります', run: () => toggleTool('select') },
  { id: 'toggleLaser', label: 'レーザーポインター切り替え', desc: 'レーザーポインターに切り替え。もう一度で元へ戻ります', run: () => toggleTool('laser') },
  { id: 'toggleHand', label: '移動ツール切り替え', desc: '移動(スクロール)ツールに切り替え。もう一度で元へ戻ります', run: () => toggleTool('hand') },
  { id: 'nextPage', label: '次のページ', desc: 'ページを進めます', run: () => { const s = useEditor.getState(); s.setCurrent(s.current + (s.viewMode === 'spread' ? 2 : 1)); } },
  { id: 'prevPage', label: '前のページ', desc: 'ページを戻します', run: () => { const s = useEditor.getState(); s.setCurrent(s.current - (s.viewMode === 'spread' ? 2 : 1)); } }
];

export interface PenPreset { id: string; name: string; note: string; bindings: PenBindings }
/** 機種ごとの初期割り当て。'mod' は Ctrl と Command(⌘) のどちらでも一致する。 */
export const PEN_PRESETS: PenPreset[] = [
  {
    id: 'default', name: '標準(キーボード互換)', note: 'Ctrl/⌘+Z で戻す、Ctrl/⌘+Shift+Z・Ctrl/⌘+Y でやり直し',
    bindings: { undo: ['mod+z'], redo: ['mod+shift+z', 'mod+y'] }
  },
  {
    id: 'elecom-p-tpacstap14', name: 'エレコム P-TPACSTAP14',
    note: '戻す=⌘+Z を初期設定。ペン側のボタンが送るキーは機種・設定で異なるため、残りは「キーを登録」で押して覚えさせてください',
    bindings: { undo: ['mod+z'], redo: ['mod+shift+z', 'mod+y'] }
  }
];
export const DEFAULT_PEN_PRESET = 'default';
export const presetBindings = (id: string): PenBindings => {
  const p = PEN_PRESETS.find((x) => x.id === id) ?? PEN_PRESETS[0];
  return JSON.parse(JSON.stringify(p.bindings)) as PenBindings;
};

// ---- キー判定 ----
const MOD_ONLY = new Set(['shift', 'control', 'alt', 'meta', 'os', 'altgraph', 'capslock', 'dead', 'process', 'unidentified']);
const KEY_ALIAS: Record<string, string> = { ' ': 'space', esc: 'escape', del: 'delete' };

/** キーイベント → 正規化した文字列(例: 'meta+z', 'ctrl+shift+z', 'f5')。修飾キーのみ等は null */
export function comboFromEvent(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): string | null {
  let k = (e.key ?? '').toLowerCase();
  if (!k || MOD_ONLY.has(k)) return null;
  k = KEY_ALIAS[k] ?? k;
  const m: string[] = [];
  if (e.ctrlKey) m.push('ctrl');
  if (e.altKey) m.push('alt');
  if (e.shiftKey) m.push('shift');
  if (e.metaKey) m.push('meta');
  return [...m, k].join('+');
}

/** 保存形式('mod+z' など)を、実際に比較する具体形(ctrl+z / meta+z)へ展開 */
function expand(b: string): string[] {
  const parts = b.toLowerCase().split('+').map((x) => x.trim()).filter(Boolean);
  const key = parts.pop();
  if (!key) return [];
  const mods = new Set(parts);
  const build = (m: Set<string>) => [...['ctrl', 'alt', 'shift', 'meta'].filter((x) => m.has(x)), key].join('+');
  if (mods.has('mod')) {
    mods.delete('mod');
    return [build(new Set([...mods, 'ctrl'])), build(new Set([...mods, 'meta']))];
  }
  return [build(mods)];
}

export function matchAction(bindings: PenBindings, combo: string): PenActionId | null {
  for (const a of PEN_ACTIONS) {
    for (const b of bindings[a.id] ?? []) if (expand(b).includes(combo)) return a.id;
  }
  return null;
}

const KEY_LABEL: Record<string, string> = {
  meta: '⌘', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', mod: 'Ctrl/⌘', space: 'Space', escape: 'Esc',
  arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', delete: 'Delete', backspace: 'Backspace', enter: 'Enter', tab: 'Tab'
};
export function comboLabel(c: string): string {
  return c.split('+').map((p) => KEY_LABEL[p] ?? (p.length === 1 ? p.toUpperCase() : p.toUpperCase())).join(' + ');
}

/** 設定画面の「キーを登録」中は true。この間は通常のショートカット処理を止める */
export const penLearn = { active: false };

export function runPenAction(id: PenActionId) {
  PEN_ACTIONS.find((a) => a.id === id)?.run();
}
