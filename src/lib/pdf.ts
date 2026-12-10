import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// pdfjs は必要になった時だけ動的 import (初期表示を軽くするため)
// workerUrl は Vite が base(./ やサブパス)を考慮したURLに解決します。
export async function openPdf(file: File): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const data = new Uint8Array(await file.arrayBuffer());
  return pdfjs.getDocument({ data }).promise;
}

export interface RenderedPage { blob: Blob; w: number; h: number; naturalW: number; naturalH: number }

export async function renderPdfPage(
  pdf: PDFDocumentProxy, num: number, targetWidth: number, type: 'image/jpeg' | 'image/png' = 'image/jpeg', quality = 0.9
): Promise<RenderedPage> {
  const page = await pdf.getPage(num);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: targetWidth / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  page.cleanup();
  const blob: Blob = await new Promise((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('画像変換に失敗しました'))), type, quality)
  );
  const r = { blob, w: canvas.width, h: canvas.height, naturalW: base.width, naturalH: base.height };
  canvas.width = canvas.height = 0;
  return r;
}
