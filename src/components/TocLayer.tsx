import { useEditor } from '../store/editor';
import { FONT_CSS } from '../lib/util';
import { getToc, layoutToc } from '../lib/toc';

/** 目次ページの内容(第1層の一部)。ページ番号は pageIds から都度計算されるため自動追従する */
export function TocLayer({ W, H }: { W: number; H: number }) {
  const nb = useEditor((s) => s.notebook);
  if (!nb) return null;
  const toc = getToc(nb);
  const L = layoutToc(W, H, toc, nb.pageIds);
  const w = L.right - L.left;
  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none', fontFamily: FONT_CSS.gothic, color: '#111827' }}>
      <div style={{ position: 'absolute', left: L.left, top: L.titleY, fontSize: L.titleSize, fontWeight: 700, lineHeight: 1 }}>{toc.title}</div>
      <div style={{ position: 'absolute', left: L.left, width: w, top: L.titleY + L.titleSize + 14, height: 2, background: '#cbd5e1' }} />
      {L.rows.map((r) => (
        <div key={r.id} style={{
          position: 'absolute', left: L.left, width: w, top: r.y, height: r.h, display: 'flex', alignItems: 'center', gap: 8,
          fontSize: L.fs, borderBottom: toc.design === 'ruled' ? '1px solid #cbd5e1' : undefined, boxSizing: 'border-box'
        }}>
          <span style={{ flex: toc.design === 'dots' ? '0 1 auto' : '1 1 auto', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', color: r.broken ? '#94a3b8' : undefined }}>
            {r.title || '(無題)'}
          </span>
          {toc.design === 'dots' && <span style={{ flex: '1 1 0', minWidth: 12, alignSelf: 'flex-end', marginBottom: r.h * 0.3, borderBottom: '2px dotted #94a3b8' }} />}
          <span style={{ flex: 'none', minWidth: 28, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.broken ? '—' : r.no}</span>
        </div>
      ))}
      {L.hidden > 0 && <div style={{ position: 'absolute', left: L.left, top: L.noteY, fontSize: 12, color: '#94a3b8' }}>…ほか {L.hidden} 件(サイドバーの目次で確認)</div>}
    </div>
  );
}
