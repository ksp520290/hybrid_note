import { useEffect, useState } from 'react';
import Home from './screens/Home';
import Editor from './screens/Editor';
import { ReviewBanner } from './components/ReviewBanner';
import { usePrefs } from './store/prefs';
import { startReviewWatcher } from './lib/notify';

export default function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  // アプリが開いている間、復習期限を定期チェックして端末通知(設定でONのときだけ)
  useEffect(() => startReviewWatcher(() => usePrefs.getState().reviewNotify && usePrefs.getState().features.cards !== false), []);
  const m = hash.match(/^#\/note\/(.+)$/);
  return (
    <>
      {m ? <Editor key={m[1]} id={decodeURIComponent(m[1])} /> : <Home />}
      <ReviewBanner />
    </>
  );
}
