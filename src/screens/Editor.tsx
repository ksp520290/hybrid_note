import { useEffect, useState } from 'react';
import { useEditor } from '../store/editor';
import { TopBar } from '../components/TopBar';
import { LeftSidebar } from '../components/LeftSidebar';
import { Viewer } from '../components/Viewer';
import { ToolPalette } from '../components/ToolPalette';
import { FloatingToolbar } from '../components/FloatingToolbar';
import { ImportModal } from '../components/ImportModal';
import { SettingsModal } from '../components/SettingsModal';
import { OcrDialog } from '../components/OcrDialog';
import { ExportModal } from '../components/ExportModal';
import { SearchPanel } from '../components/SearchPanel';

export default function Editor({ id }: { id: string }) {
  const loading = useEditor((s) => s.loading);
  const error = useEditor((s) => s.error);
  const nb = useEditor((s) => s.notebook);
  const left = useEditor((s) => s.leftOpen);
  const right = useEditor((s) => s.rightOpen);
  const searchOpen = useEditor((s) => s.searchOpen);
  const [modal, setModal] = useState<null | 'import' | 'settings' | 'ocr' | 'settings-ocr' | 'export'>(null);

  useEffect(() => {
    void useEditor.getState().open(id);
    return () => { void useEditor.getState().close(); };
  }, [id]);

  // ショートカット
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'f') { e.preventDefault(); st.set_({ searchOpen: true }); return; }
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) st.redo(); else st.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); st.redo(); return; }
      const t = e.target as HTMLElement;
      if (t.closest('textarea,input,select') || mod || e.altKey) return;
      if (k === 'delete' || k === 'backspace') {
        if (st.selection.strokeIds.length) { e.preventDefault(); st.deleteSelectedStrokes(); }
        else if (st.selection.textId && st.selection.pageId) { e.preventDefault(); st.deleteText(st.selection.pageId, st.selection.textId); }
        return;
      }
      const map: Record<string, 'pen' | 'marker' | 'eraser' | 'select' | 'text' | 'hand'> = { p: 'pen', m: 'marker', e: 'eraser', v: 'select', t: 'text', h: 'hand' };
      if (map[k]) st.set_({ tool: map[k], adjustMode: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const goHome = async () => {
    await useEditor.getState().close();
    location.hash = '#/';
  };

  if (error) return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <p>{error}</p><button className="btn btn-primary" onClick={() => { location.hash = '#/'; }}>ホームへ戻る</button>
    </div>
  );
  if (loading || !nb) return <div className="flex h-full items-center justify-center text-slate-500">読み込み中…</div>;

  return (
    <div className="flex h-full flex-col">
      <TopBar onHome={goHome} onImport={() => setModal('import')} onSettings={() => setModal('settings')} onExport={() => setModal('export')} />
      <div className="flex min-h-0 flex-1">
        {left && <LeftSidebar />}
        <div className="relative flex min-w-0 flex-1">
          <Viewer />
          <FloatingToolbar onOcr={() => setModal('ocr')} />
        </div>
        {right && <ToolPalette />}
      </div>
      {searchOpen && <SearchPanel />}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportModal notebook={nb} onClose={() => setModal(null)} onCreated={(nid) => { setModal(null); location.hash = '#/note/' + nid; }} />}
      {modal === 'settings' && <SettingsModal onClose={() => setModal(null)} />}
      {modal === 'settings-ocr' && <SettingsModal initialTab="ocr" onClose={() => setModal(null)} />}
      {modal === 'ocr' && <OcrDialog onClose={() => setModal(null)} onOpenSettings={() => setModal('settings-ocr')} />}
    </div>
  );
}
