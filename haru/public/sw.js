/**
 * Haru's service worker: what makes the installed app open fast and without a connection.
 * - The page: the kept copy at once (waiting on the server cost a third of a second on every open), fetched again
 *   behind it; a deploy is found by that same visit (the new worker installs and the "new version" card offers it),
 *   and with no copy yet, from the network.
 * - The build's own files (assets/, names change every build): kept at install, then from the cache.
 * - Data and everything else on this site: network first, the last copy when offline.
 * Other sites (Firebase, fonts) go straight to the network.
 * The build (vite.config.ts) writes its id and its file list in for BUILD and ASSETS; a new build makes a new
 * worker, which waits until the page asks it to take over (the "new version" card) or every Haru window closes,
 * so a page that is open keeps the files it was built with.
 */
const BUILD = 'dev';
const ASSETS = [];
const CACHE = `haru-${BUILD}`;
const DATA = 'haru-data';

self.addEventListener('install', (e) => {
  e.waitUntil(
    // the page past the browser's own HTTP cache (GitHub Pages lets it keep the page 10 minutes): a new worker must
    // not keep the page of the build before it
    caches.open(CACHE).then((c) => Promise.all([new Request('./', { cache: 'no-cache' }), ...ASSETS].map((url) => c.add(url).catch(() => {})))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('haru-') && k !== CACHE && k !== DATA).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'take-over') self.skipWaiting();
  // which build this worker is (the page compares it with its own)
  if (e.data === 'build') e.ports[0]?.postMessage(BUILD);
});

/** The network, but not longer than `ms` when there is a copy to fall back on. */
function fresh(req, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), ms);
    fetch(req).then((res) => {
      clearTimeout(timer);
      resolve(res);
    }, (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const scope = new URL(self.registration.scope);

  if (req.mode === 'navigate') {
    // asked of the server each time (a 304 when unchanged), not the browser's HTTP cache, which may hand back the
    // page of the last deploy for up to 10 minutes; kept for the next open
    const net = fresh(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }), 30000);
    // the copy is taken before anything reads the answer (this runs first), and the worker stays up until it is kept
    e.waitUntil(net.then((res) => {
      if (!res.ok) return undefined;
      const copy = res.clone();
      return caches.open(CACHE).then((c) => c.put('./', copy));
    }).catch(() => {}));
    e.respondWith((async () => {
      const kept = await caches.match('./', { cacheName: CACHE });
      return kept ?? net.catch(() => Response.error());
    })());
    return;
  }

  if (url.pathname.startsWith(new URL('assets/', scope).pathname)) {
    e.respondWith((async () => {
      // this build's own cache only (looking through every cache is slower, and the files are only ever in this one)
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })());
    return;
  }

  // data files carry ?v= or ?t= to get past caches: one copy per file, kept without the query
  const key = url.origin + url.pathname;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) {
        const copy = res.clone();
        caches.open(DATA).then((c) => c.put(key, copy));
      }
      return res;
    } catch (err) {
      const hit = await caches.match(key, { cacheName: DATA });
      if (hit) return hit;
      throw err;
    }
  })());
});
