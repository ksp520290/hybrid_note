import { useRef, useState } from 'react';
import { useEditor } from '../store/editor';
import { usePrefs, useFeature } from '../store/prefs';
import type { Tape } from '../types';

const EMPTY: Tape[] = [];
const MIN = 6;

/** マスキングテープ層(暗記用)。手書き層の上に重なり、タップで外す/戻す。ページ座標 × scale で配置 */
export function TapeLayer({ pageId, W, H, scale, interactive }: { pageId: string; W: number; H: number; scale: number; interactive: boolean }) {
  const on = useFeature('tape');
  const tapes = useEditor((s) => s.pages[pageId]?.tapes) ?? EMPTY;
  const open = useEditor((s) => s.openTapes);
  const tool = useEditor((s) => s.tool);
  const mode = useEditor((s) => s.tapeMode);
  const adjust = useEditor((s) => s.adjustMode);
  const box = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drag = useRef<{ pid: number; x0: number; y0: number } | null>(null);

  const tapeTool = interactive && !adjust && tool === 'tape';
  const tapToggle = interactive && !adjust && (tool === 'tape' || tool === 'hand' || tool === 'laser');
  if (!on || (!tapes.length && !tapeTool)) return null;

  const pos = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!tapeTool || mode !== 'add' || e.target !== box.current) return;
    if (e.pointerType === 'touch' && !usePrefs.getState().touchDraw) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const { x, y } = pos(e);
    box.current!.setPointerCapture(e.pointerId);
    drag.current = { pid: e.pointerId, x0: x, y0: y };
    setDraft({ x0: x, y0: y, x1: x, y1: y });
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    const { x, y } = pos(e);
    setDraft({ x0: d.x0, y0: d.y0, x1: x, y1: y });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pid !== e.pointerId) return;
    drag.current = null;
    const { x, y } = pos(e);
    setDraft(null);
    const x0 = Math.max(0, Math.min(d.x0, x)), x1 = Math.min(W, Math.max(d.x0, x));
    const y0 = Math.max(0, Math.min(d.y0, y)), y1 = Math.min(H, Math.max(d.y0, y));
    if (x1 - x0 >= MIN && y1 - y0 >= MIN) useEditor.getState().addTape(pageId, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  };

  const click = (t: Tape) => {
    const st = useEditor.getState();
    if (st.tool === 'tape' && st.tapeMode === 'erase') st.removeTape(pageId, t.id);
    else st.toggleTape(t.id);
  };

  return (
    <div
      ref={box} data-tape-layer
      className="absolute left-0 top-0"
      style={{ width: W * scale, height: H * scale, pointerEvents: tapeTool ? 'auto' : 'none', touchAction: tapeTool ? 'none' : undefined, cursor: tapeTool ? (mode === 'add' ? 'crosshair' : 'pointer') : undefined }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
    >
      {tapes.map((t) => {
        const isOpen = !!open[t.id];
        return (
          <div
            key={t.id}
            onPointerDown={(e) => { if (tapToggle) e.stopPropagation(); }}
            onClick={() => { if (tapToggle) click(t); }}
            title={tapToggle ? (mode === 'erase' && tool === 'tape' ? 'タップでテープを削除' : 'タップで表示/非表示') : undefined}
            style={{
              position: 'absolute', left: t.x * scale, top: t.y * scale, width: t.w * scale, height: t.h * scale,
              background: isOpen ? 'transparent' : t.color,
              border: isOpen ? `${Math.max(1, scale)}px dashed ${t.color}` : 'none',
              borderRadius: 3 * scale, boxSizing: 'border-box',
              boxShadow: isOpen ? 'none' : '0 1px 2px rgba(0,0,0,.25)',
              opacity: isOpen ? 0.9 : 0.97,
              pointerEvents: tapToggle ? 'auto' : 'none', cursor: tapToggle ? 'pointer' : undefined
            }}
          />
        );
      })}
      {draft && (
        <div
          style={{
            position: 'absolute', left: Math.min(draft.x0, draft.x1) * scale, top: Math.min(draft.y0, draft.y1) * scale,
            width: Math.abs(draft.x1 - draft.x0) * scale, height: Math.abs(draft.y1 - draft.y0) * scale,
            background: 'rgba(250,204,21,.45)', border: '1px dashed #a16207', pointerEvents: 'none'
          }}
        />
      )}
    </div>
  );
}
