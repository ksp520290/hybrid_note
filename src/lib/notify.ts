import { db, getSetting, setSetting } from '../db';

/** 復習の端末通知。
 *  無料構成(サーバーなし)では、サーバーからのWeb Push(アプリを閉じていても届く通知)は使えないため、次の2段構えにしている。
 *   1) アプリ(タブ/PWA)が開いている間: 定期チェックして通知(Notification API)
 *   2) インストール済みPWA(主にChromium系): Periodic Background Sync でサービスワーカーが定期的に確認して通知(public/review-sw.js)
 *  どちらも使えない環境(iOSなど)では、アプリ起動時の擬似通知バーと本棚の発光表示で気づけるようにしている。 */
export const notificationSupported = () => typeof window !== 'undefined' && 'Notification' in window;

export async function ensureNotifyPermission(): Promise<NotificationPermission> {
  if (!notificationSupported()) return 'denied';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

const PERIODIC_TAG = 'review-check';

/** Periodic Background Sync を登録。戻り値: ok / unsupported(非対応) / denied(許可されない) */
export async function registerPeriodicCheck(): Promise<'ok' | 'unsupported' | 'denied'> {
  try {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      periodicSync?: { register(tag: string, o: { minInterval: number }): Promise<void> };
    };
    if (!reg.periodicSync) return 'unsupported';
    await reg.periodicSync.register(PERIODIC_TAG, { minInterval: 6 * 60 * 60 * 1000 });
    return 'ok';
  } catch { return 'denied'; }
}

export async function unregisterPeriodicCheck() {
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & { periodicSync?: { unregister(tag: string): Promise<void> } };
    await reg.periodicSync?.unregister(PERIODIC_TAG);
  } catch { /* 非対応なら何もしない */ }
}

export async function showReviewNotification(count: number) {
  const title = '復習の時間です';
  const body = `復習するカードが ${count} 枚あります。`;
  const opts: NotificationOptions = { body, icon: './icon-192.png', badge: './icon-192.png', tag: 'review' };
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) { await reg.showNotification(title, { ...opts, data: { url: './#/review' } }); return; }
  } catch { /* 下のフォールバックへ */ }
  try { new Notification(title, opts); } catch { /* 通知できない環境 */ }
}

const MIN_GAP = 6 * 60 * 60 * 1000;

/** アプリが開いている間、定期的に復習期限を確認して通知する。解除関数を返す */
export function startReviewWatcher(getEnabled: () => boolean): () => void {
  let stopped = false;
  const check = async () => {
    if (stopped || !getEnabled() || !notificationSupported() || Notification.permission !== 'granted') return;
    try {
      const now = Date.now();
      const n = await db.cards.where('due').belowOrEqual(now).count();
      if (!n) return;
      const last = await getSetting<number>('reviewLastNotify', 0);
      if (now - last < MIN_GAP) return;
      await setSetting('reviewLastNotify', now);
      await showReviewNotification(n);
    } catch (e) { console.error(e); }
  };
  const t = window.setInterval(() => { void check(); }, 5 * 60 * 1000);
  const first = window.setTimeout(() => { void check(); }, 4000);
  return () => { stopped = true; window.clearInterval(t); window.clearTimeout(first); };
}
