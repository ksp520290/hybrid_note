import { useState, type CSSProperties, type ReactNode } from 'react';
import { useAssetUrl } from '../lib/assets';
import { COVERS, THICK_K, thickness } from '../lib/util';
import type { CoverStyle, Notebook } from '../types';

/** 本棚の立体ノート。表紙・裏表紙(わずかにはみ出す)・背表紙・小口(ページの束の紙の層)・天を CSS 3D で描画。
 *  ホバー(タップ)で背表紙側へ回転する。厚み = 基本厚み + k * sqrt(ページ数) (k はノートごとに設定可能)。 */
export function Book3D({ nb, w = 150, h = 200 }: { nb: Notebook; w?: number; h?: number }) {
  const [turn, setTurn] = useState(false);
  const k = nb.settings?.thickK ?? THICK_K;
  const pages = nb.pageIds.length;
  const d = Math.max(6, Math.round(thickness(pages, k)));
  const url = useAssetUrl(nb.cover.kind === 'image' ? nb.cover.assetId : undefined);
  const cv = COVERS[nb.cover.preset % COVERS.length];
  const style: CoverStyle = nb.cover.style ?? 'plain';
  const hasImg = nb.cover.kind === 'image' && !!url;
  const base: CSSProperties = hasImg
    ? { backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' }
    : { background: cv.bg };
  const light = nb.cover.kind === 'preset' && nb.cover.preset === 7;

  // 中心基準の3D面: 中心(cx,cy,cz)・幅fw・高さfh・回転rot
  const face = (cx: number, cy: number, cz: number, fw: number, fh: number, rot = ''): CSSProperties => ({
    position: 'absolute', left: w / 2 + cx - fw / 2, top: h / 2 + cy - fh / 2, width: fw, height: fh,
    transform: `translate3d(0,0,${cz}px) ${rot}`, backfaceVisibility: 'hidden'
  });

  // ページブロック(カバーより小さく、背表紙側に揃う → 表紙・裏表紙が縁からはみ出して見える)
  const pw = w - 6, ph = h - 8, pd = Math.max(2, d - 4);
  const xc = -w / 2 + 1 + pw / 2;
  const period = Math.min(3, Math.max(1.2, pd / Math.min(Math.max(pages, 2), 40)));
  const edgeV = `repeating-linear-gradient(90deg,#fff 0 ${period * 0.5}px,#d6d6dc ${period * 0.5}px ${period}px),repeating-linear-gradient(90deg,transparent 0 ${period * 1.7}px,rgba(0,0,0,.06) ${period * 1.7}px ${period * 2.3}px)`;
  const edgeH = `repeating-linear-gradient(180deg,#fff 0 ${period * 0.5}px,#d6d6dc ${period * 0.5}px ${period}px),repeating-linear-gradient(180deg,transparent 0 ${period * 1.7}px,rgba(0,0,0,.06) ${period * 1.7}px ${period * 2.3}px)`;
  const dark: CSSProperties = { ...base, filter: 'brightness(.62)' };

  const titleText = nb.title.length > 24 ? nb.title.slice(0, 24) + '…' : nb.title;
  const label = (cls: string, st?: CSSProperties): ReactNode => (
    <div className={`absolute text-center font-bold leading-tight ${cls}`} style={{ wordBreak: 'break-all', ...st }}>{titleText}</div>
  );

  // 表紙の質感ごとのオーバーレイ
  let overlay: ReactNode = null;
  let frame: CSSProperties = {};
  if (style === 'hard') {
    frame = { borderRadius: '2px 7px 7px 2px', boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.18), inset -3px 0 6px rgba(0,0,0,.25)' };
    overlay = (
      <>
        <div className="absolute inset-0" style={{ background: 'repeating-linear-gradient(45deg,rgba(255,255,255,.05) 0 1px,transparent 1px 3px),repeating-linear-gradient(-45deg,rgba(0,0,0,.07) 0 1px,transparent 1px 3px),linear-gradient(120deg,rgba(255,255,255,.2),transparent 40%)' }} />
        <div className="absolute inset-y-0" style={{ left: 16, width: 4, boxShadow: 'inset 1px 0 0 rgba(0,0,0,.4), 1px 0 0 rgba(255,255,255,.35)', background: 'rgba(0,0,0,.12)' }} />
        <div className="absolute rounded-sm" style={{ inset: 9, left: 26, border: '1px solid rgba(255,255,255,.4)' }} />
        {!hasImg && label(`inset-x-9 top-10 rounded-sm border px-2 py-2 text-sm ${light ? 'bg-white/80' : 'bg-white/90'} text-slate-800`, { borderColor: 'rgba(0,0,0,.25)', boxShadow: 'inset 0 0 0 2px rgba(255,255,255,.7)' })}
      </>
    );
  } else if (style === 'campus') {
    frame = { borderRadius: '1px 5px 5px 1px' };
    overlay = (
      <>
        {!hasImg && <div className="absolute inset-0" style={{ background: 'linear-gradient(#fdfdfb,#eeeee8)' }} />}
        <div className="absolute inset-x-0 top-0" style={{ height: '34%', ...(hasImg ? { background: 'rgba(255,255,255,.55)' } : { background: cv.bg }) }} />
        <div className="absolute inset-x-0" style={{ top: '34%', height: 3, background: 'rgba(0,0,0,.18)' }} />
        <div className="absolute inset-x-0 bottom-0" style={{ height: 10, background: hasImg ? 'rgba(0,0,0,.25)' : cv.bg }} />
        {!hasImg && label('inset-x-4 top-[42%] border border-slate-400 bg-white px-2 py-2 text-xs text-slate-800', { backgroundImage: 'linear-gradient(transparent 17px,#cbd5e1 17px)', backgroundSize: '100% 18px' })}
        <div className="absolute left-4 top-3 text-[10px] font-bold tracking-widest text-white/90">NOTE</div>
        <div className="absolute inset-0" style={{ background: 'radial-gradient(rgba(0,0,0,.05) .6px,transparent 1px) 0 0/3px 3px' }} />
      </>
    );
  } else if (style === 'leather') {
    frame = { borderRadius: '3px 9px 9px 3px', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.4), inset -4px 0 8px rgba(0,0,0,.35)' };
    overlay = (
      <>
        <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,.28)' }} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(rgba(255,255,255,.12) .6px,transparent 1.1px) 0 0/4px 4px,radial-gradient(rgba(0,0,0,.22) .7px,transparent 1.2px) 2px 2px/5px 5px,linear-gradient(125deg,rgba(255,255,255,.18),transparent 38%)' }} />
        <div className="absolute rounded" style={{ inset: 7, left: 14, border: '1.5px dashed rgba(255,235,190,.55)' }} />
        {!hasImg && label('inset-x-7 top-12 text-sm', { color: '#f5d98b', textShadow: '0 1px 0 rgba(0,0,0,.7), 0 0 6px rgba(245,217,139,.25)', letterSpacing: 1 })}
      </>
    );
  } else {
    frame = { borderRadius: '2px 4px 4px 2px' };
    overlay = !hasImg ? label(`inset-x-5 top-8 rounded px-2 py-2 text-sm ${light ? 'bg-white/70' : 'bg-white/85'} text-slate-800`) : null;
  }

  return (
    <div
      className="flex items-center justify-center"
      style={{ width: w + d + 40, height: h + 28, perspective: 900, filter: 'drop-shadow(6px 10px 7px rgba(0,0,0,.28))' }}
      onMouseEnter={() => setTurn(true)} onMouseLeave={() => setTurn(false)}
    >
      <div
        className="relative"
        style={{
          width: w, height: h, transformStyle: 'preserve-3d', transition: 'transform .45s ease',
          transform: `rotateX(-8deg) rotateY(${turn ? 32 : -28}deg) scale(${turn ? 1.05 : 1})`
        }}
      >
        {/* 裏表紙 */}
        <div style={{ ...face(0, 0, -d / 2, w, h, 'rotateY(180deg)'), ...dark }} />
        {/* 背表紙 */}
        <div className="overflow-hidden" style={{ ...face(-w / 2, 0, 0, d, h, 'rotateY(-90deg)'), ...base, filter: 'brightness(.78)' }}>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,rgba(0,0,0,.38),rgba(255,255,255,.2) 40%,rgba(0,0,0,.32))' }} />
          {d >= 12 && (
            <div className="absolute inset-0 flex items-center justify-center overflow-hidden px-0.5 font-bold text-white"
              style={{ writingMode: 'vertical-rl', fontSize: Math.min(13, d - 3), textShadow: '0 1px 2px rgba(0,0,0,.6)' }}>
              <span className="truncate" style={{ maxHeight: h - 16 }}>{nb.title}</span>
            </div>
          )}
        </div>
        {/* 表紙・裏表紙の厚み(小口側の縁と天) */}
        <div style={{ ...face(w / 2, 0, d / 2 - 1, 2, h, 'rotateY(90deg)'), ...dark }} />
        <div style={{ ...face(w / 2, 0, -d / 2 + 1, 2, h, 'rotateY(90deg)'), ...dark }} />
        <div style={{ ...face(0, -h / 2, d / 2 - 1, w, 2, 'rotateX(90deg)'), ...dark }} />
        <div style={{ ...face(0, -h / 2, -d / 2 + 1, w, 2, 'rotateX(90deg)'), ...dark }} />
        {/* ページの束: 小口(右)と天(上)に紙の層のストライプ */}
        <div style={{ ...face(xc + pw / 2, 0, 0, pd, ph, 'rotateY(90deg)'), backgroundImage: edgeV, boxShadow: 'inset 0 0 6px rgba(0,0,0,.3)' }}>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,rgba(0,0,0,.2),transparent 22%,transparent 78%,rgba(0,0,0,.2))' }} />
        </div>
        <div style={{ ...face(xc, -ph / 2, 0, pw, pd, 'rotateX(90deg)'), backgroundImage: edgeH, boxShadow: 'inset 0 0 5px rgba(0,0,0,.25)' }} />
        {/* 表紙 */}
        <div className="overflow-hidden" style={{ ...face(0, 0, d / 2, w, h), ...base, ...frame }}>
          <div className="absolute inset-y-0 left-0 w-3" style={{ background: 'linear-gradient(90deg,rgba(0,0,0,.3),rgba(255,255,255,.12) 60%,transparent)' }} />
          {overlay}
        </div>
      </div>
    </div>
  );
}
