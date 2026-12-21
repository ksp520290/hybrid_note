import { useEffect, useState } from 'react';
import { useEditor } from '../store/editor';
import { usePrefs } from '../store/prefs';
import { toolEnabled } from '../lib/features';
import { TopBar } from '../components/TopBar';
import { LeftSidebar } from '../components/LeftSidebar';
import { Viewer } from '../components/Viewer';
import { ToolPalette } from '../components/ToolPalette';
import { FloatingToolbar, PresentBar } from '../components/FloatingToolbar';
import { Modal } from '../components/Modal';
import { BackgroundPicker } from '../components/BackgroundPicker';
import { restorePen } from '../lib/input';
import { ImportModal } from '../components/ImportModal';
import { SettingsModal } from '../components/SettingsModal';
import { NoteSettingsModal } from '../components/NoteSettingsModal';
import { FlashcardsModal } from '../components/FlashcardsModal';
import { OcrDialog } from '../components/OcrDialog';
import { ExportModal } from '../components/ExportModal';
import { SearchPanel } from '../components/SearchPanel';
import { ElementMenu } from '../components/ElementMenu';
import { comboFromEvent, matchAction, penLearn, runPenAction } from '../lib/penKeys';
import { leaveSync, useSync } from '../lib/sync';

type ModalKind = null | 'import' | 'settings' | 'ocr' | 'settings-ocr' | 'settings-sync' | 'export' | 'note-settings' | 'cards' | 'background';

export default function Editor({ id }: { id: string }) {
  const loading = useEditor((s) => s.loading);
  const error = useEditor((s) => s.error);
  const nb = useEditor((s) => s.notebook);
  const left = useEditor((s) => s.leftOpen);
  const right = useEditor((s) => s.rightOpen);
  const searchOpen = useEditor((s) => s.searchOpen);
  const presenting = useEditor((s) => s.presenting);
  const toast = useEditor((s) => s.toast);
  const [modal, setModal] = useState<ModalKind>(null);
  const [ocrMode, setOcrMode] = useState<'insert' | 'replace'>('insert');

  // 機能をOFFにしたとき、使用中だったツールはペンに戻す
  const features = usePrefs((p) => p.features);
  const curTool = useEditor((s) => s.tool);
  useEffect(() => {
    const st = useEditor.getState();
    if (st.presenting && !toolEnabled('laser', features)) st.stopPresent();
    else if (!toolEnabled(curTool, features)) useEditor.setState({ tool: 'pen', selection: { pageId: null, strokeIds: [], region: null, textId: null } });
  }, [features, curTool]);

  // 起動時は最後のペン(なければ初期値)を復元し、以後の変更を記録。テキスト専用ノートは常にテキスト
  const ready = !loading && nb?.id === id;
  const prefsReady = usePrefs((p) => p.loaded);
  useEffect(() => {
    if (!ready || !prefsReady) return;
    if (useEditor.getState().notebook?.settings?.textOnly) { useEditor.getState().setLayer('text'); useEditor.getState().setTool('text'); return; }
    restorePen();
    return useEditor.subscribe((s) => {
      if (s.tool !== 'pen' && s.tool !== 'marker') return;
      const next = { tool: s.tool, color: s.colors[s.tool], width: s.widths[s.tool] };
      if (JSON.stringify(next) !== JSON.stringify(usePrefs.getState().lastPen)) usePrefs.getState().setPref('lastPen', next);
    });
  }, [ready, prefsReady]);

  useEffect(() => {
    void useEditor.getState().open(id);
    return () => {
      // このノートの同期中にノート画面を離れると、他端末の変更を取りこぼすため同期を終了する
      const sy = useSync.getState();
      if (sy.status !== 'idle' && sy.notebookId === id) leaveSync();
      void useEditor.getState().close();
    };
  }, [id]);

  // ショートカット(キーボード / 外付けペンが送るキー信号)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (penLearn.active) return; // 設定画面で「キーを登録」中
      const st = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const t = e.target as HTMLElement;
      const typing = !!t.closest?.('textarea,input,select');

      // 割り当て表(lib/penKeys.ts)に一致するキーはここで処理。文字入力中は修飾キー付きのときだけ反応する
      const combo = comboFromEvent(e);
      if (combo && !(typing && !mod && !e.altKey)) {
        const action = matchAction(usePrefs.getState().penBindings, combo);
        if (action) { e.preventDefault(); if (!e.repeat) runPenAction(action); return; }
      }
      if (e.key === 'Escape' && st.presenting) { e.preventDefault(); st.stopPresent(); return; }
      if (mod && k === 'f') { e.preventDefault(); st.set_({ searchOpen: true }); return; }
      if (typing || mod || e.altKey) return;
      if (k === 'delete' || k === 'backspace') {
        if (st.selection.strokeIds.length) { e.preventDefault(); st.deleteSelectedStrokes(); }
        else if (st.selection.textId && st.selection.pageId) { e.preventDefault(); st.deleteText(st.selection.pageId, st.selection.textId); }
        return;
      }
      const map: Record<string, 'pen' | 'marker' | 'eraser' | 'select' | 'text' | 'hand' | 'laser'> = { p: 'pen', m: 'marker', e: 'eraser', v: 'select', t: 'text', h: 'hand', l: 'laser' };
      if (map[k] && !st.notebook?.settings?.textOnly) st.setTool(map[k]);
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
      {!presenting && (
        <TopBar onHome={goHome} onBackground={() => setModal('background')} />
      )}
      <div className="flex min-h-0 flex-1">
        {left && !presenting && <LeftSidebar onSettings={() => setModal('note-settings')} />}
        <div className="relative flex min-w-0 flex-1">
          <Viewer />
          {presenting ? <PresentBar /> : !nb.settings?.textOnly && <FloatingToolbar onOcr={(m) => { setOcrMode(m ?? 'insert'); setModal('ocr'); }} />}
        </div>
        {right && !presenting && <ToolPalette onOcrSettings={() => setModal('settings-ocr')} />}
      </div>
      {modal === 'background' && <Modal title="背景" onClose={() => setModal(null)}><BackgroundPicker /></Modal>}
      {searchOpen && <SearchPanel />}
      <ElementMenu />
      {toast && <div className="pointer-events-none fixed bottom-16 left-1/2 z-[60] max-w-[90vw] -translate-x-1/2 rounded-full bg-slate-800 px-4 py-2 text-sm text-white shadow-lg">{toast}</div>}
      {modal === 'export' && <ExportModal onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportModal notebook={nb} onClose={() => setModal(null)} onCreated={(nid) => { setModal(null); location.hash = '#/note/' + nid; }} />}
      {modal === 'settings' && <SettingsModal onClose={() => setModal(null)} />}
      {modal === 'settings-ocr' && <SettingsModal initialTab="ocr" onClose={() => setModal(null)} />}
      {modal === 'settings-sync' && <SettingsModal initialTab="sync" onClose={() => setModal(null)} />}
      {modal === 'note-settings' && <NoteSettingsModal onClose={() => setModal(null)} onOpenCards={() => setModal('cards')} />}
      {modal === 'cards' && <FlashcardsModal notebookId={nb.id} onClose={() => setModal(null)} onOpenSettings={() => setModal('settings-ocr')} />}
      {modal === 'ocr' && <OcrDialog replace={ocrMode === 'replace'} onClose={() => setModal(null)} onOpenSettings={() => setModal('settings-ocr')} />}
    </div>
  );
}
