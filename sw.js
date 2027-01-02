// Keeps a copy of the app on the phone. Pages and code come fresh from the internet whenever there is internet, so an
// update shows up by itself the next time she opens the app. Voices and fonts do not change, so the saved copy is used first.
const KEPT = 'english-practice-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function saved(request) { return (await caches.open(KEPT)).match(request, { ignoreSearch: true }); }
async function fresh(request) {
  const reply = await fetch(request);
  if (reply.ok) (await caches.open(KEPT)).put(request, reply.clone());
  return reply;
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('/dev-key.js') || url.pathname.includes('/test/')) return;
  const still = /\/(audio|fonts)\//.test(url.pathname);
  e.respondWith(still ? saved(e.request).then(r => r || fresh(e.request)) : fresh(e.request).catch(async () => (await saved(e.request)) || Response.error()));
});

// The daily reminder. The sender's message is empty; reminder.js left the words here.
self.addEventListener('push', e => e.waitUntil((async () => {
  const open = await self.clients.matchAll({ type: 'window' });
  if (open.some(c => c.visibilityState === 'visible')) return; // she is already in the app
  const words = await (await caches.open('english-practice-reminder')).match('reminder-text');
  await self.registration.showNotification('Time for English practice', { body: words ? await words.text() : 'A few minutes is enough.', tag: 'reminder', icon: 'icon-192.png', badge: 'badge-96.png' });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' }))[0];
    if (!open) return self.clients.openWindow('./');
    open.postMessage('reminder'); return open.focus();
  })());
});
