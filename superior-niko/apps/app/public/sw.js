// Minimal service worker: makes Niko installable. It never caches API responses or user data.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
// Alerts while Niko is closed. The words arrive encrypted for this browser; a tap opens Niko, and nothing is done from here.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown plainly below: browsers want every push shown */ }
  e.waitUntil(self.registration.showNotification(String(m.title || 'Superior Niko'), { body: String(m.body || 'Open Niko for what’s next.'), tag: String(m.tag || 'niko'), renotify: true, icon: '/app/icon-192.png', badge: '/app/badge-96.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (all) => {
    const c = all.find((x) => new URL(x.url).pathname.startsWith('/admin') === false);
    if (!c) return self.clients.openWindow('/');
    c.postMessage({ niko: 'home' });
    return c.focus();
  }));
});
