/* 復習通知用の追加サービスワーカー処理(Workbox の生成SWから importScripts で読み込まれる)。
 * Periodic Background Sync(インストール済みPWA・主にChromium系)で定期的に起こされ、
 * IndexedDB 'hybrid-note' の cards ストア(due インデックス)を直接読んで、復習期限のカードがあれば通知する。
 * ※サーバーが無いため、アプリを完全に閉じた状態で即時に届くWeb Pushではありません。 */
const REVIEW_DB = 'hybrid-note';
const MIN_GAP_MS = 6 * 60 * 60 * 1000;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(REVIEW_DB);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function reqP(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

async function checkAndNotify() {
  let db;
  try { db = await openDb(); } catch (e) { return; }
  try {
    if (!db.objectStoreNames.contains('cards') || !db.objectStoreNames.contains('settings')) return;
    const st = db.transaction(['settings'], 'readonly').objectStore('settings');
    const enabled = await reqP(st.get('reviewNotify'));
    if (!enabled || enabled.value !== true) return;
    const lastRec = await reqP(db.transaction(['settings'], 'readonly').objectStore('settings').get('reviewLastNotify'));
    const now = Date.now();
    if (lastRec && typeof lastRec.value === 'number' && now - lastRec.value < MIN_GAP_MS) return;
    const idx = db.transaction(['cards'], 'readonly').objectStore('cards').index('due');
    const count = await reqP(idx.count(IDBKeyRange.upperBound(now)));
    if (!count) return;
    await reqP(db.transaction(['settings'], 'readwrite').objectStore('settings').put({ key: 'reviewLastNotify', value: now }));
    await self.registration.showNotification('復習の時間です', {
      body: '復習するカードが ' + count + ' 枚あります。',
      icon: './icon-192.png', badge: './icon-192.png', tag: 'review', data: { url: './#/review' }
    });
  } finally { db.close(); }
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'review-check') event.waitUntil(checkAndNotify());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './#/review';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          if ('navigate' in c) { try { c.navigate(url); } catch (e) { /* noop */ } }
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
