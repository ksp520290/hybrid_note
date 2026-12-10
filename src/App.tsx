import { useEffect, useState } from 'react';
import Home from './screens/Home';
import Editor from './screens/Editor';

export default function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const m = hash.match(/^#\/note\/(.+)$/);
  return m ? <Editor key={m[1]} id={decodeURIComponent(m[1])} /> : <Home />;
}
