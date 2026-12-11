import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useEditor } from '../store/editor';
import { PageView } from './PageView';

export interface FlipState { key: number; dir: 1 | -1; from: string[]; to: string[]; spread: boolean }

const GAP = 16; // Viewer の gap-4 と一致
const PERSP = 'perspective(2400px)';

/** ページめくりの演出。操作は一切ブロックしない(pointer-events: none)オーバーレイで、
 *  実際の表示は先に新しいページへ切り替わっている。見開き=本物の紙のように裏表のある1枚が回転する。 */
export function PageFlip({ flip, scale, ms, onDone }: { flip: FlipState; scale: number; ms: number; onDone: () => void }) {
  const nb = useEditor((s) => s.notebook);
  const leaf = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const { dir, from, to, spread } = flip;

  useEffect(() => {
    const el = leaf.current;
    if (!el) { done.current(); return; }
    const ease = 'cubic-bezier(.45,.05,.25,1)';
    let frames: Keyframe[];
    if (spread) frames = dir === 1
      ? [{ transform: `${PERSP} rotateY(0deg)` }, { transform: `${PERSP} rotateY(-180deg)` }]
      : [{ transform: `${PERSP} rotateY(0deg)` }, { transform: `${PERSP} rotateY(180deg)` }];
    else frames = dir === 1
      ? [{ transform: `${PERSP} rotateY(0deg)` }, { transform: `${PERSP} rotateY(-100deg)` }]
      : [{ transform: `${PERSP} rotateY(-100deg)` }, { transform: `${PERSP} rotateY(0deg)` }];
    const anim = el.animate(frames, { duration: ms, easing: ease, fill: 'forwards' });
    anim.onfinish = () => done.current();
    return () => anim.cancel();
  }, [flip.key, ms, dir, spread]);

  if (!nb) return null;
  const { width: W, height: H } = nb.paper;
  const pw = W * scale, ph = H * scale;
  const page = (id: string | undefined): ReactNode =>
    id ? <PageView pageId={id} scale={scale} interactive={false} label={String(nb.pageIds.indexOf(id) + 1)} /> : <div className="bg-white" style={{ width: pw, height: ph }} />;
  const slot = (x: number): CSSProperties => ({ position: 'absolute', left: x, top: 0, width: pw, height: ph });
  const face: CSSProperties = { position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', boxShadow: '0 0 18px rgba(0,0,0,.35)' };
  const leafStyle = (x: number, origin: string): CSSProperties => ({ ...slot(x), transformStyle: 'preserve-3d', transformOrigin: origin, willChange: 'transform' });

  let content: ReactNode;
  if (!spread) {
    content = dir === 1 ? (
      <div ref={leaf} style={leafStyle(0, '0% 50%')}><div style={face}>{page(from[0])}</div></div>
    ) : (
      <>
        <div style={slot(0)}>{page(from[0])}</div>
        <div ref={leaf} style={leafStyle(0, '0% 50%')}><div style={face}>{page(to[0])}</div></div>
      </>
    );
  } else if (dir === 1) {
    // 右ページをめくる: 表=旧右ページ / 裏=新左ページ。回転軸は綴じ目(右スロット左端からGAP/2外側)
    content = (
      <>
        <div style={slot(0)}>{page(from[0])}</div>
        <div ref={leaf} style={leafStyle(pw + GAP, `${-GAP / 2}px 50%`)}>
          <div style={face}>{page(from[1])}</div>
          <div style={{ ...face, transform: 'rotateY(180deg)' }}>{page(to[0])}</div>
        </div>
      </>
    );
  } else {
    // 左ページを戻す: 表=旧左ページ / 裏=新右ページ
    content = (
      <>
        <div style={slot(pw + GAP)}>{page(from[1])}</div>
        <div ref={leaf} style={leafStyle(0, `${pw + GAP / 2}px 50%`)}>
          <div style={face}>{page(from[0])}</div>
          <div style={{ ...face, transform: 'rotateY(180deg)' }}>{page(to[1])}</div>
        </div>
      </>
    );
  }
  return <div className="pointer-events-none absolute inset-0 z-20" aria-hidden>{content}</div>;
}
