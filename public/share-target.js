// Loaded into the service worker (see vite.config.ts → workbox.importScripts).
// Receives photos / links shared to Wardrove from other apps (Android share
// sheet, installed app only), stashes them, and opens the "Add from the web" page.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;

  event.respondWith(
    (async () => {
      const scope = self.registration.scope;
      try {
        const form = await event.request.formData();
        const files = form.getAll('image').filter((f) => typeof f === 'object' && f.size > 0);
        const text = ['title', 'text', 'url']
          .map((k) => form.get(k))
          .filter((v) => typeof v === 'string' && v)
          .join(' ');
        await caches.delete('wardrove-share');
        const cache = await caches.open('wardrove-share');
        for (let i = 0; i < files.length; i++) {
          await cache.put(
            `file-${i}`,
            new Response(files[i], { headers: { 'content-type': files[i].type || 'image/jpeg' } }),
          );
        }
        await cache.put('meta', new Response(JSON.stringify({ count: files.length, text })));
        return Response.redirect(`${scope}#/add/shared`, 303);
      } catch {
        return Response.redirect(`${scope}#/add`, 303);
      }
    })(),
  );
});
