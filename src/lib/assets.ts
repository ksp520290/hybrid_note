import { useEffect, useState } from 'react';
import { db } from '../db';

const cache = new Map<string, Promise<string | null>>();

export function getAssetUrl(id: string): Promise<string | null> {
  let p = cache.get(id);
  if (!p) {
    p = db.assets.get(id).then((a) => (a ? URL.createObjectURL(a.blob) : null));
    cache.set(id, p);
  }
  return p;
}
export function forgetAssetUrl(id: string) { cache.delete(id); }
/** 他端末から背景画像などが届いたとき、表示中のコンポーネントに再読み込みを促す */
const listeners = new Set<() => void>();
export function notifyAssetChanged(id: string) {
  cache.delete(id);
  listeners.forEach((f) => f());
}
export async function getAssetBlob(id: string): Promise<Blob | null> {
  const a = await db.assets.get(id);
  return a ? a.blob : null;
}
export function useAssetUrl(id?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  useEffect(() => {
    const f = () => setVer((v) => v + 1);
    listeners.add(f);
    return () => { listeners.delete(f); };
  }, []);
  useEffect(() => {
    let ok = true;
    if (!id) { setUrl(null); return; }
    getAssetUrl(id).then((u) => ok && setUrl(u));
    return () => { ok = false; };
  }, [id, ver]);
  return url;
}
