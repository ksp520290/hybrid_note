import { memo } from 'react';
import { useEditor } from '../store/editor';
import type { Background, Template } from '../types';
import { useAssetUrl } from '../lib/assets';
import { InkCanvas } from './InkCanvas';
import { TextLayer } from './TextLayer';

function templateStyle(t: Template): React.CSSProperties {
  switch (t) {
    case 'ruled':
      return {
        backgroundImage: 'linear-gradient(to bottom, transparent 31px, #bfd0e6 31px, #bfd0e6 32px)',
        backgroundSize: '100% 32px', backgroundPosition: '0 56px'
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
  if (!page || !paper) return null;
  const { width: W, height: H } = paper;
  const bg = page.background;

  const onDouble = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-tb]')) return;
    const r = e.currentTarget.getBoundingClientRect();
    useEditor.getState().addTextAt(pageId, (e.clientX - r.left) / scale, (e.clientY - r.top) / scale);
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
      onDoubleClick={interactive ? onDouble : undefined}
    >
      <div className="absolute left-0 top-0 overflow-hidden" style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0' }}>
        <BackgroundLayer bg={bg} />
        <TextLayer pageId={pageId} scale={scale} interactive={interactive} />
      </div>
      <InkCanvas pageId={pageId} W={W} H={H} scale={scale} interactive={interactive} />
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
