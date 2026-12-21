import { flushSync } from 'react-dom';
import { useEditor } from '../store/editor';
import { usePrefs } from '../store/prefs';

export function restorePen() {
  const { lastPen, penDefault } = usePrefs.getState();
  const p = lastPen ?? penDefault;
  const s = useEditor.getState();
  s.setTool(p.tool);
  s.set_({ colors: { ...s.colors, [p.tool]: p.color }, widths: { ...s.widths, [p.tool]: p.width } });
}

/** タップ位置の行(32px間隔・横罫線に一致)から入力を始める。キーボードを開くため同期描画 */
export function typeAt(pageId: string, x: number, y: number) {
  const top = 23 + Math.max(0, Math.floor((y - 23) / 32)) * 32 - 4;
  flushSync(() => {
    const s = useEditor.getState();
    const W = s.notebook!.paper.width;
    const left = Math.min(Math.max(0, x - 4), W - 90);
    const id = s.addTextAt(pageId, left, top + s.textDefaults.fontSize / 2, '', W - left - 8);
    if (id) s.updateText(pageId, id, { lineH: 32, h: 40 });
  });
}

/** ダブルタップ: 設定に応じてペン/テキストを切り替える */
export function doubleTap(at?: { pageId: string; x: number; y: number }) {
  const mode = usePrefs.getState().dblTap;
  const tool = useEditor.getState().tool;
  if (mode === 'off' || useEditor.getState().notebook?.settings?.textOnly) return;
  if (tool === 'text' && mode !== 'text') {
    (document.activeElement as HTMLElement | null)?.blur();
    restorePen();
  } else if (at && mode !== 'pen') typeAt(at.pageId, at.x, at.y);
}

/** ToDo: 行頭の ☐ / ☑ 。pos のある行を書き換えて [本文, カーソル位置] を返す */
export function editTodo(text: string, pos: number, op: 'mark' | 'check' | 'enter'): [string, number] | null {
  const a = text.lastIndexOf('\n', pos - 1) + 1;
  const start = pos === 0 ? 0 : a;
  const head = text.slice(start, start + 2);
  const has = head === '☐ ' || head === '☑ ';
  const put = (from: number, len: number, s: string, c: number): [string, number] => [text.slice(0, from) + s + text.slice(from + len), c];
  if (op === 'mark') return has ? put(start, 2, '', Math.max(start, pos - 2)) : put(start, 0, '☐ ', pos + 2);
  if (!has) return null;
  if (op === 'check') return pos - start <= 1 ? put(start, 1, head[0] === '☐' ? '☑' : '☐', pos) : null;
  const end = text.indexOf('\n', start);
  if ((end < 0 ? text.length : end) === start + 2) return put(start, 2, '', start);
  return put(pos, 0, '\n☐ ', pos + 3);
}
