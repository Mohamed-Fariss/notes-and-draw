// The app moved to https://notes-and-draw.github.io/. This replaces the old
// service worker, which would keep serving the cached app, and removes itself.
// Saved notes (IndexedDB) are left alone.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.endsWith(self.registration.scope))
          .map((name) => caches.delete(name))
      );
      await self.registration.unregister();
      const pages = await self.clients.matchAll({ type: 'window' });
      await Promise.all(pages.map((page) => page.navigate(page.url).catch(() => {})));
    })()
  );
});
