/**
 * Haru's service worker: what makes the installed app open fast and without a connection.
 * - The page: from the network first (so a deploy shows on the next open), the kept copy when offline.
 * - The build's own files (assets/, names change every build): kept at install, then from the cache.
 * - Data and everything else on this site: network first, the last copy when offline.
 * Other sites (Firebase, fonts) go straight to the network.
 * The build (vite.config.ts) writes its id and its file list in for BUILD and ASSETS; a new build makes a new
 * worker, which waits until the page asks it to take over (the "new version" card) or every Haru window closes,
 * so a page that is open keeps the files it was built with.
 */
const BUILD = 'mx8mp64t';
const ASSETS = ["assets/account-CySid2ZJ.js","assets/activity-CmnmdRDx.js","assets/activity-DzPHsqul.js","assets/archive-0Px3Vlu6.js","assets/archive-L0acAPDj.js","assets/attendance-Ci286Ipl.js","assets/attendance-D8g3d3RI.js","assets/backup-BD_Tq0pA.js","assets/backup-Dm_G_sho.js","assets/board-DunusSSn.js","assets/brief-kIykQsKd.js","assets/calendar-CYUWtbCY.js","assets/changelog-B2_UZzyr.js","assets/changelog-BZCSUuDs.js","assets/cheers-dEf83AdM.js","assets/day-charts-D7Wf2gZr.js","assets/day-reset-CY1oUdXB.js","assets/db-C8A-eeSc.js","assets/dial-BDR7DsH6.js","assets/features-DGb55ZxO.js","assets/flow-Ii5658pJ.js","assets/history-DBiI2XcN.js","assets/i18n-hDd8zKnn.js","assets/i18n-ko-CsfMjDGg.js","assets/icons-DWnT2_gj.js","assets/images-DY04TUsW.js","assets/index-C8Zzdzbl.css","assets/index-DIItw6Xi.js","assets/index.esm-BqERl4ov.js","assets/index.esm-CSFFbSE9.js","assets/index.esm-DLczCD-c.js","assets/index.esm2017-Bhx3z6WW.js","assets/insights-CE6BUeOn.js","assets/journal-LxwzzqGj.js","assets/journal-store-BgorXaYG.js","assets/library-Da-AQ7uv.css","assets/library-yosHcIHW.js","assets/list-store-njc-1YeS.js","assets/markdown-6ZGZLO6p.js","assets/modal-OmBr3h-u.js","assets/motion-Qw-T0_zf.js","assets/news-Bf1-Lwx7.js","assets/news-D5IsuNBe.css","assets/notes-DcjgEK_t.js","assets/overview-DUIiezkc.js","assets/palette-DzwgqDyx.js","assets/peek-JjNW5h3m.js","assets/plan-form-DJxzJoRB.js","assets/popover-B1x0nycr.js","assets/preload-helper-BHPD1n51.js","assets/print-CSeZqhHb.js","assets/profile-card-oUact_Im.js","assets/pwa-B_a_YOHE.js","assets/review-BZGZYRhg.js","assets/review-WBli6hqm.js","assets/router-Cwxp5UOH.js","assets/saver-CFR2CXn7.js","assets/session-BhVA6UJo.js","assets/settings-DKSmv3HX.js","assets/state-BmP2rj4M.js","assets/streaks-BFJVQNmy.js","assets/svg-BP0Q3nq5.js","assets/templates-C1U5ePkO.js","assets/theme-BlLxCEko.js","assets/today-modes-CutqPJK8.js","assets/tour-Bk027K52.js","assets/tour-ByyTM11E.js","assets/viewing--KQzFCj-.js","assets/viewing-BZFEyVlm.js","assets/week-CT9XGmJ9.js","assets/winbar-DmGLRopC.js","assets/words-By5J6zVn.js","assets/words-NFMxDOLv.js"];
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
    e.respondWith((async () => {
      const kept = await caches.match('./');
      try {
        // asked of the server each time (a 304 when unchanged), not the browser's HTTP cache, which may hand back
        // the page of the last deploy for up to 10 minutes
        const res = await fresh(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }), kept ? 4000 : 30000);
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
        }
        return res;
      } catch {
        return kept ?? Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith(new URL('assets/', scope).pathname)) {
    e.respondWith((async () => {
      const hit = await caches.match(req);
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
