import { Move } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePrefs } from '../store/prefs';
import { useEditor } from '../store/editor';
import { TEMPLATES, clamp } from '../lib/util';

function Sec({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b p-3">
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</h3>
      {children}
    </section>
  );
}

/** 右サイドバー: 背景の設定。ペン等のツール選択は上部の浮動ツールバー(FloatingToolbar)へ移動 */
export function ToolPalette() {
  const s = useEditor();
  const features = usePrefs((p) => p.features);
  const nb = s.notebook;
  if (!nb) return null;
  const pageId = nb.pageIds[s.current];
  const page = s.pages[pageId];
  const bg = page?.background;

  const setBgScale = (ratio: number) => {
    if (!bg || bg.kind !== 'image') return;
    const w = nb.paper.width * ratio;
    const h = w * (bg.naturalH / bg.naturalW);
    const cx = bg.x + bg.w / 2, cy = bg.y + bg.h / 2;
    s.setBackground(pageId, { ...bg, w, h, x: cx - w / 2, y: cy - h / 2 }, 'bgscale-' + pageId);
  };
  const resetBg = () => {
    if (!bg || bg.kind !== 'image') return;
    const sc = Math.min(nb.paper.width / bg.naturalW, nb.paper.height / bg.naturalH);
    const w = bg.naturalW * sc, h = bg.naturalH * sc;
    s.setBackground(pageId, { ...bg, w, h, x: (nb.paper.width - w) / 2, y: (nb.paper.height - h) / 2 });
  };

  return (
    <aside data-keepfocus className="no-select w-[232px] flex-none overflow-y-auto border-l bg-white">
      <Sec title="背景">
        <div className="mb-2 grid grid-cols-3 gap-1">
          {TEMPLATES.map((t) => (
            <button key={t.key} onClick={() => s.setPageTemplate('page', pageId, t.key)}
              className={`rounded-lg border py-1.5 text-[11px] ${bg?.kind === 'template' && bg.template === t.key ? 'border-blue-500 bg-blue-50 font-bold' : ''}`}>{t.label}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-1">
          {TEMPLATES.map((t) => (
            <button key={t.key} title={`全ページを${t.label}に`} onClick={() => { if (confirm(`全ページ(PDF・画像背景を除く)を「${t.label}」にしますか?`)) s.setPageTemplate('all', pageId, t.key); }}
              className="rounded border py-0.5 text-[10px] text-slate-500 hover:bg-slate-100">全:{t.label}</button>
          ))}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">背景を変えても文字・手書きは消えません。</p>
        {bg?.kind === 'image' && (
          <div className="mt-3 rounded-lg bg-orange-50 p-2">
            <button onClick={() => s.set_({ adjustMode: !s.adjustMode, tool: s.adjustMode ? s.tool : 'hand' })}
              className={`btn w-full text-xs ${s.adjustMode ? 'btn-primary' : 'btn-ghost'}`}><Move size={14} />背景調整モード {s.adjustMode ? 'ON' : 'OFF'}</button>
            {s.adjustMode && (
              <div className="mt-2">
                <p className="mb-1 text-[10px] text-slate-500">ページ上をドラッグで位置調整</p>
                <label className="text-xs text-slate-500">拡大率: {Math.round((bg.w / nb.paper.width) * 100)}%</label>
                <input type="range" min={0.2} max={3} step={0.01} className="w-full" value={clamp(bg.w / nb.paper.width, 0.2, 3)} onChange={(e) => setBgScale(Number(e.target.value))} />
                <button className="btn btn-ghost mt-1 w-full text-xs" onClick={resetBg}>ページに合わせる</button>
              </div>
            )}
            {!s.adjustMode && <p className="mt-1 text-[10px] text-slate-500">通常時は背景がロックされています。</p>}
          </div>
        )}
      </Sec>
      <Sec title="操作のヒント">
        <p className="text-[10px] leading-snug text-slate-400">
          ペン・指・外付けペン: 手書き(設定の「入力モード設定」で指の描画をOFFにもできます) / 2本指: スクロール・ピンチ拡大 /
          ページの空白をダブルタップ(クリック): テキスト作成 / テキストツール中に紙の外側(灰色の部分)をダブルタップ: ペンに戻る。
          ツールバーは左端のつまみをドラッグで移動、右端の縮小ボタンで円形に最小化できます。
        </p>
        {/* ONの機能だけヒントを出す(OFFの機能はここにも表示しない) */}
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px] leading-snug text-slate-400">
          {features.lasso !== false && <li>なげなわ: 囲んで移動・色変更・テキスト変換</li>}
          {features.elements !== false && <li>スタンプ: タップで配置 / 囲んで長押しで登録</li>}
          {features.tape !== false && <li>マスキングテープ: ドラッグで貼り、タップで表示/非表示</li>}
          {features.laser !== false && <li>レーザー: 書き込みなしで赤い光の軌跡を表示</li>}
        </ul>
      </Sec>
    </aside>
  );
}
