import { useEffect, useRef } from 'react';
import { usePrefs } from '../store/prefs';
import { toolEnabled } from '../lib/features';
import { useEditor } from '../store/editor';
import type { TextBox } from '../types';
import { editTodo } from '../lib/input';
import { FONT_CSS } from '../lib/util';

const EMPTY: TextBox[] = [];

/** 第2層: テキストボックス群 (ページ座標系・scale変換済みコンテナの内側に置く) */
export function TextLayer({ pageId, scale, interactive }: { pageId: string; scale: number; interactive: boolean }) {
  const texts = useEditor((s) => s.pages[pageId]?.texts ?? EMPTY);
  const showText = useEditor((s) => s.showText);
  if (!showText) return null;
  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none' }}>
      {texts.map((t) => <TextBoxView key={t.id} pageId={pageId} t={t} scale={scale} interactive={interactive} />)}
    </div>
  );
}

function TextBoxView({ pageId, t, scale, interactive }: { pageId: string; t: TextBox; scale: number; interactive: boolean }) {
  const tool = useEditor((s) => s.tool);
  const selected = useEditor((s) => s.selection.textId === t.id && s.selection.pageId === pageId);
  const focusId = useEditor((s) => s.focusTextId);
  const hit = useEditor((s) => s.highlight?.textId === t.id && s.highlight.pageId === pageId);
  const layer = useEditor((s) => s.layer);
  const ref = useRef<HTMLTextAreaElement>(null);
  const editable = interactive && tool === 'text' && layer !== 'ink';
  const u = 1 / scale;

  useEffect(() => {
    if (focusId === t.id && ref.current) {
      ref.current.focus();
      useEditor.getState().set_({ focusTextId: null });
    }
  }, [focusId, t.id]);

  const textStyle: React.CSSProperties = {
    fontSize: t.fontSize, color: t.color, fontFamily: FONT_CSS[t.fontFamily],
    fontWeight: t.bold ? 700 : 400, fontStyle: t.italic ? 'italic' : 'normal',
    textDecoration: t.underline ? 'underline' : 'none', textAlign: t.align,
    lineHeight: t.lineH ? `${t.lineH}px` : 1.4, padding: 4, margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    width: '100%', height: '100%', background: 'transparent', border: 'none', outline: 'none',
    resize: 'none', overflow: 'hidden', display: 'block', boxSizing: 'border-box'
  };

  const todo = (el: HTMLTextAreaElement, op: 'mark' | 'check' | 'enter') => {
    const r = editTodo(el.value, el.selectionStart, op);
    if (!r) return false;
    useEditor.getState().updateText(pageId, t.id, { text: r[0], h: Math.max(t.h, r[0].split('\n').length * (t.lineH ?? t.fontSize * 1.4) + 8) });
    requestAnimationFrame(() => el.setSelectionRange(r[1], r[1]));
    return true;
  };

  const drag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY, ox = t.x, oy = t.y, ow = t.w, oh = t.h;
    const st = useEditor.getState();
    let lpTimer: number | undefined;
    let lastX = sx, lastY = sy;
    const clean = () => { window.clearTimeout(lpTimer); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    // 「移動」つまみの長押し → このテキストボックスをスタンプ(エレメント)として登録
    if (mode === 'move') {
      lpTimer = window.setTimeout(() => {
        clean();
        if (!toolEnabled('stamp', usePrefs.getState().features)) return;
        useEditor.setState({ elementMenu: { x: lastX, y: lastY } });
      }, 650);
    }
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / scale, dy = (ev.clientY - sy) / scale;
      lastX = ev.clientX; lastY = ev.clientY;
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) window.clearTimeout(lpTimer);
      if (mode === 'move') st.updateText(pageId, t.id, { x: ox + dx, y: oy + dy }, 'tbmove-' + t.id);
      else st.updateText(pageId, t.id, { w: Math.max(40, ow + dx), h: Math.max(t.fontSize * 1.4 + 8, oh + dy) }, 'tbsize-' + t.id);
    };
    const up = () => clean();
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  const gripBelow = t.y < 24 * u;
  return (
    <div
      data-tb="1"
      style={{
        position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h,
        pointerEvents: editable ? 'auto' : 'none',
        background: hit ? 'rgba(250,204,21,.45)' : undefined, transition: 'background .3s',
        outline: selected && editable ? `${2 * u}px solid #3b82f6` : editable ? `${1 * u}px dashed #94a3b8` : 'none'
      }}
    >
      {interactive ? (
        <textarea
          ref={ref} value={t.text} readOnly={!editable} spellCheck={false} style={textStyle}
          onFocus={() => useEditor.getState().setSelection({ pageId, strokeIds: [], region: null, textId: t.id })}
          onChange={(e) => {
            const el = e.currentTarget;
            const patch: Partial<TextBox> = { text: el.value };
            if (el.scrollHeight > t.h + 1) patch.h = el.scrollHeight;
            useEditor.getState().updateText(pageId, t.id, patch, 'type-' + t.id);
          }}
          onBlur={(e) => {
            const rt = e.relatedTarget as HTMLElement | null;
            if (rt && rt.closest('[data-keepfocus]')) return;
            if (!t.text.trim()) useEditor.getState().deleteText(pageId, t.id);
          }}
          onClick={(e) => { if (editable) todo(e.currentTarget, 'check'); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur();
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && todo(e.currentTarget, 'enter')) e.preventDefault();
          }}
        />
      ) : (
        <div style={textStyle}>{t.text}</div>
      )}
      {selected && editable && (
        <>
          <div
            onPointerDown={(e) => drag(e, 'move')}
            title="ドラッグで移動"
            style={{
              position: 'absolute', left: 0, [gripBelow ? 'top' : 'bottom']: '100%', height: 20 * u, width: 54 * u,
              background: '#3b82f6', cursor: 'move', borderRadius: 4 * u, touchAction: 'none', opacity: 0.9,
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 11 * u
            }}
          >移動</div>
          <button
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => { if (ref.current) todo(ref.current, 'mark'); }}
            style={{ position: 'absolute', left: 60 * u, [gripBelow ? 'top' : 'bottom']: '100%', height: 20 * u, padding: `0 ${8 * u}px`, fontSize: 11 * u, background: '#1e293b', color: '#fff', borderRadius: 4 * u, pointerEvents: 'auto' }}
          >☐ ToDo</button>
          <div
            onPointerDown={(e) => drag(e, 'resize')}
            title="ドラッグでリサイズ"
            style={{
              position: 'absolute', right: -9 * u, bottom: -9 * u, width: 18 * u, height: 18 * u,
              background: '#fff', border: `${2 * u}px solid #3b82f6`, borderRadius: 4 * u, cursor: 'nwse-resize', touchAction: 'none'
            }}
          />
        </>
      )}
    </div>
  );
}
