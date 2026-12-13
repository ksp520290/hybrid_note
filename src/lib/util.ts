import type { CoverStyle, FontKey, Paper, PaperKind, Template } from '../types';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const PAPER_PRESETS = {
  A4: { width: 794, height: 1123 },
  B5: { width: 665, height: 945 }
} as const;

export function makePaper(kind: PaperKind, w = 794, h = 1123): Paper {
  if (kind === 'A4' || kind === 'B5') return { kind, ...PAPER_PRESETS[kind] };
  return { kind: 'free', width: clamp(Math.round(w), 200, 4000), height: clamp(Math.round(h), 200, 4000) };
}

/** ノートの厚み(px) = 基本厚み + k * sqrt(ページ数) 、上限付き */
export const THICK_BASE = 4;
export const THICK_K = 2.4;
export const THICK_MAX = 40;
export const THICK_K_MIN = 0.5;
export const THICK_K_MAX = 6;
export const thickness = (pages: number, k: number = THICK_K) =>
  Math.min(THICK_MAX, THICK_BASE + k * Math.sqrt(Math.max(1, pages)));

export const COVERS = [
  { name: '紺', bg: 'linear-gradient(135deg,#1e3a8a,#3b82f6)' },
  { name: '赤', bg: 'linear-gradient(135deg,#991b1b,#ef4444)' },
  { name: '緑', bg: 'linear-gradient(135deg,#14532d,#22c55e)' },
  { name: '黒', bg: 'linear-gradient(135deg,#0f172a,#475569)' },
  { name: 'クラフト', bg: 'linear-gradient(135deg,#a16207,#d6a85c)' },
  { name: 'ピンク', bg: 'linear-gradient(135deg,#be185d,#f9a8d4)' },
  { name: '紫', bg: 'linear-gradient(135deg,#5b21b6,#a78bfa)' },
  { name: '白', bg: 'linear-gradient(135deg,#e2e8f0,#f8fafc)' }
];

export const COVER_STYLES: { key: CoverStyle; label: string }[] = [
  { key: 'plain', label: '標準' },
  { key: 'hard', label: 'ハードカバー風' },
  { key: 'campus', label: 'キャンパスノート風' },
  { key: 'leather', label: 'レザー風' }
];

export const TEMPLATES: { key: Template; label: string }[] = [
  { key: 'blank', label: '白紙' },
  { key: 'ruled', label: '横罫線' },
  { key: 'ruledDot', label: 'ドット罫線' },
  { key: 'grid', label: '方眼' },
  { key: 'dot', label: 'ドット' }
];

export const FONT_CSS: Record<FontKey, string> = {
  gothic: "'Hiragino Kaku Gothic ProN','Hiragino Sans','Noto Sans JP','Yu Gothic',Meiryo,sans-serif",
  mincho: "'Hiragino Mincho ProN','Noto Serif JP','Yu Mincho',serif",
  mono: "'SF Mono',Menlo,Consolas,'Courier New',monospace",
  hand: "'Klee One','Yusei Magic','Bradley Hand','Comic Sans MS',cursive"
};
export const FONT_LABEL: Record<FontKey, string> = { gothic: 'ゴシック', mincho: '明朝', mono: '等幅', hand: '手書き風' };

export function fmtDate(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatBytes(n: number): string {
  if (!isFinite(n) || n <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const v = n / Math.pow(1024, i);
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(1)} ${u[i]}`;
}
export function bytesToBlob(data: Uint8Array, type: string): Blob {
  return new Blob([data as unknown as BlobPart], { type });
}
export const safeName = (s: string) => (s.trim() || 'note').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);

export function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
export async function dataURLToBlob(url: string): Promise<Blob> {
  const r = await fetch(url);
  return r.blob();
}
export function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export async function imageSize(blob: Blob): Promise<{ w: number; h: number }> {
  const bmp = await createImageBitmap(blob);
  const r = { w: bmp.width, h: bmp.height };
  bmp.close();
  return r;
}
/** 画像をページ内に収める(contain)配置を計算 */
export function fitContain(nw: number, nh: number, pw: number, ph: number) {
  const s = Math.min(pw / nw, ph / nh);
  const w = nw * s, h = nh * s;
  return { x: (pw - w) / 2, y: (ph - h) / 2, w, h };
}
