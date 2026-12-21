import { memo, useRef } from 'react';
import { useEditor } from '../store/editor';
import type { Background, Template } from '../types';
import { useAssetUrl } from '../lib/assets';
import { doubleTap, typeAt } from '../lib/input';
import { InkCanvas } from './InkCanvas';
import { TextLayer } from './TextLayer';
import { TocLayer } from './TocLayer';
import { TapeLayer } from './TapeLayer';
import { getToc, hitTocRow, isTocPage, layoutToc } from '../lib/toc';

export function templateStyle(t: Template): React.CSSProperties {
  switch (t) {
    case 'ruled':
      return {
        backgroundImage: 'linear-gradient(to bottom, transparent 31px, #bfd0e6 31px, #bfd0e6 32px)',
        backgroundSize: '100% 32px', backgroundPosition: '0 56px'
      };
    case 'ruledDot':
      // 細い横罫線 + 罫線上に等間隔で並ぶ黒いドット (罫線は 32px 間隔、ドットも 32px 間隔)
      return {
        backgroundImage: 'radial-gradient(circle at 16px 29.5px, #1f2937 1.6px, transparent 2.1px), linear-gradient(to bottom, transparent 29px, #9aa5b5 29px, #9aa5b5 30px, transparent 30px)',
        backgroundSize: '32px 32px, 100% 32px', backgroundPosition: '0 56px, 0 56px'
      };
    case 'grid':
      return {
        backgroundImage: 'linear-gradient(#d5deea 1px, transparent 1px), linear-gradient(90deg, #d5deea 1px, transparent 1px)',
        backgroundSize: '24px 24px'
      };
    case 'dot':
      return { backgroundImage: 'radial-gradient(circle, #94a3b8 1.3px, transparent 1.7px)', backgroundSize: '24px 24px', backgroundPosition: '12px 12px' };
    default:
      return {};
  }
}

/** 第1層: 背景レイヤー(誤操作防止のため pointer-events なし) */
function BackgroundLayer({ bg }: { bg: Background }) {
  const url = useAssetUrl(bg.kind === 'image' ? bg.assetId : undefined);
  if (bg.kind === 'image') {
    return (
      <div className="absolute inset-0 bg-white" style={{ pointerEvents: 'none' }}>
        {url && (
          <img src={url} alt="" draggable={false}
            style={{ position: 'absolute', left: bg.x, top: bg.y, width: bg.w, height: bg.h, maxWidth: 'none', userSelect: 'none' }} />
        )}
      </div>
    );
  }
  return (
    <div className="absolute inset-0 bg-white" style={{ pointerEvents: 'none', ...templateStyle(bg.template) }}>
      {bg.template === 'ruled' && <div className="absolute bottom-0 top-0" style={{ left: 72, width: 1, background: '#f0a8a8' }} />}
    </div>
  );
}

interface Props { pageId: string; scale: number; interactive: boolean; label?: string }

export const PageView = memo(function PageView({ pageId, scale, interactive, label }: Props) {
  const page = useEditor((s) => s.pages[pageId]);
  const paper = useEditor((s) => s.notebook?.paper);
  const adjust = useEditor((s) => s.adjustMode);
  const tap = useRef<{ x: number; y: number; t: number; type: string } | null>(null);
  const moved = useRef(false);
  const last = useRef({ t: 0, x: 0, y: 0 });
  if (!page || !paper) return null;
  const { width: W, height: H } = paper;
  const bg = page.background;
  const isToc = isTocPage(page);

  // 目次ページ: 項目をタップ/クリックで該当ページへジャンプ(ペンは筆記なので除外)
  const onTapUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = tap.current;
    tap.current = null;
    moved.current = !d || d.type === 'pen' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8;
    if (!d || !isToc || !interactive || adjust || d.type === 'pen' || e.pointerType === 'pen') return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || Date.now() - d.t > 500) return;
    const nb = useEditor.getState().notebook;
    if (!nb) return;
    const r = e.currentTarget.getBoundingClientRect();
    const L = layoutToc(W, H, getToc(nb), nb.pageIds);
    const row = hitTocRow(L, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
    const item = row && getToc(nb).items.find((i) => i.id === row.id);
    if (item && !row.broken) useEditor.getState().jumpToPage(item.pageId);
  };

  // タップ: 2回でペン/テキスト切替、テキストツール中の1回でその行から入力 (内蔵ペンは筆記なので除外)
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || adjust || isToc || moved.current) return;
    const el = e.target as HTMLElement;
    const box = el.closest('[data-tb]');
    const r = e.currentTarget.getBoundingClientRect();
    const at = { pageId, x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    const l = last.current, now = Date.now();
    const textOnly = !!useEditor.getState().notebook?.settings?.textOnly;
    if (!textOnly && now - l.t < 350 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30 && !(box && (el as HTMLTextAreaElement).value)) {
      last.current = { t: 0, x: 0, y: 0 };
      doubleTap(at);
      return;
    }
    last.current = { t: now, x: e.clientX, y: e.clientY };
    if (!box && useEditor.getState().tool === 'text') typeAt(at.pageId, at.x, at.y);
  };

  const startAdjust = (e: React.PointerEvent<HTMLDivElement>) => {
    if (bg.kind !== 'image') return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const sx = e.clientX, sy = e.clientY, ox = bg.x, oy = bg.y;
    const move = (ev: PointerEvent) => {
      useEditor.getState().setBackground(pageId, { ...bg, x: ox + (ev.clientX - sx) / scale, y: oy + (ev.clientY - sy) / scale }, 'bgadj-' + pageId);
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  return (
    <div
      data-page-id={pageId} data-scale={scale}
      className="relative flex-none bg-white shadow-xl"
      style={{ width: W * scale, height: H * scale }}
      onClick={onClick}
      onPointerDown={(e) => { tap.current = { x: e.clientX, y: e.clientY, t: Date.now(), type: e.pointerType }; }}
      onPointerUp={onTapUp}
    >
      <div className="absolute left-0 top-0 overflow-hidden" style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <BackgroundLayer bg={bg} />
        {isToc && <TocLayer W={W} H={H} />}
        <TextLayer pageId={pageId} scale={scale} interactive={interactive} />
      </div>
      <InkCanvas pageId={pageId} W={W} H={H} scale={scale} interactive={interactive} />
      <TapeLayer pageId={pageId} W={W} H={H} scale={scale} interactive={interactive} />
      {interactive && adjust && bg.kind === 'image' && (
        <div className="absolute inset-0" style={{ touchAction: 'none', cursor: 'move' }} onPointerDown={startAdjust}>
          <div className="absolute border-2 border-dashed border-orange-500 bg-orange-400/10"
            style={{ left: bg.x * scale, top: bg.y * scale, width: bg.w * scale, height: bg.h * scale }} />
        </div>
      )}
      {label && (
        <div className="pointer-events-none absolute bottom-1.5 left-0 right-0 text-center text-slate-400" style={{ fontSize: 11 }}>{label}</div>
      )}
    </div>
  );
});
