/* Bao Chinese PWA service worker.
 * This worker deliberately leaves API requests and application responses network-driven.
 * It enables the browser's installable-app lifecycle without caching private lesson/account data.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // No response interception yet: all pages and assets remain network-fresh.
});
