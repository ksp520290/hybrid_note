import { GraduationCap } from 'lucide-react';
import { Modal } from './Modal';
import { Accordion } from './Accordion';
import { MaskPanel } from './MaskPanel';
import { NotebookLookPanel } from './NotebookLookPanel';
import { useEditor } from '../store/editor';
import { useFeature } from '../store/prefs';

/** ページ一覧(左サイドバー)の設定ボタンから開く、このノート用の設定 */
export function NoteSettingsModal({ onClose, onOpenCards }: { onClose: () => void; onOpenCards: () => void }) {
  const nb = useEditor((s) => s.notebook);
  const tapeOn = useFeature('tape');
  const cardsOn = useFeature('cards');
  if (!nb) return null;
  return (
    <Modal title={`「${nb.title}」の設定`} onClose={onClose} size="lg">
      {tapeOn && (
        <Accordion id="note-mask" title="暗記テープ(赤文字の一括隠し)" desc="赤文字を検知してテープで隠す / 検知対象の切り替え" forceOpen>
          <MaskPanel />
        </Accordion>
      )}
      {cardsOn && (
        <Accordion id="note-cards" title="フラッシュカード・復習" desc="このノートのカード作成・AI生成・復習">
          <button className="btn btn-primary" onClick={() => { onClose(); onOpenCards(); }}><GraduationCap size={15} />このノートのカードを開く</button>
        </Accordion>
      )}
      <Accordion id="note-look" title="見た目(厚み・表紙の質感)">
        <NotebookLookPanel key={nb.id} nb={nb} onChange={(c) => {
          const st = useEditor.getState();
          if (c.cover) st.patchCover(c.cover);
          if (c.settings) st.patchSettings((x) => ({ ...x, ...c.settings }));
        }} />
      </Accordion>
    </Modal>
  );
}
