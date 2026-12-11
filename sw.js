/* Party Queue service worker
   - Saves the app on the phone so it opens fast and works on a patchy connection.
   - index.html, config.js and the app code (js/, css/) are fetched fresh when online,
     so changes arrive straight away. The cached copies are used when offline.
     "Fresh" means asking the server every time (cache: "no-cache": a quick "not changed" when it
     hasn't). A plain fetch() would take the browser's own cached copy, which GitHub Pages lets it
     keep for 10 minutes and `make serve` for hours, so a reload kept running the old code.
   - If you change any other file (icons/, firebase.js), bump VERSION so phones fetch the new copy.
   - If you add a new file under js/, add it to APP_FILES too (so it works offline).
   - The monster lists (bestiary/) are big and only the DM needs them: they're saved the first time
     they're used, not at install, and refreshed like the app code. */
const VERSION = "pq-fb-v13";
const APP_FILES = [
  "./js/combat/abilities.js",
  "./js/combat/area.js",
  "./js/combat/bestiary.js",
  "./js/combat/conditions.js",
  "./js/combat/defense.js",
  "./js/combat/difficulty.js",
  "./js/combat/encounters.js",
  "./js/combat/enemies.js",
  "./js/combat/enemy-hp.js",
  "./js/combat/forms.js",
  "./js/combat/generator.js",
  "./js/combat/order.js",
  "./js/combat/passives.js",
  "./js/combat/reminders.js",
  "./js/combat/rest.js",
  "./js/combat/statblock.js",
  "./js/combat/styles/common.js",
  "./js/combat/styles/declare.js",
  "./js/combat/styles/fastslow.js",
  "./js/combat/styles/index.js",
  "./js/combat/styles/initiative.js",
  "./js/combat/styles/spotlight.js",
  "./js/combat/styles/stat.js",
  "./js/combat/surprise.js",
  "./js/combat/timer.js",
  "./js/combat/turns.js",
  "./js/core/backend.js",
  "./js/core/constants.js",
  "./js/core/db.js",
  "./js/core/dice.js",
  "./js/core/dom.js",
  "./js/core/fuzzy.js",
  "./js/core/log.js",
  "./js/core/schema.js",
  "./js/core/state.js",
  "./js/core/undo.js",
  "./js/core/util.js",
  "./js/main.js",
  "./js/rooms/accounts.js",
  "./js/rooms/admin.js",
  "./js/rooms/character.js",
  "./js/rooms/library.js",
  "./js/rooms/room.js",
  "./js/screens/backup.js",
  "./js/screens/characters.js",
  "./js/screens/dice.js",
  "./js/screens/dm.js",
  "./js/screens/handouts.js",
  "./js/screens/home.js",
  "./js/screens/lobby.js",
  "./js/screens/minimal.js",
  "./js/screens/now-bar.js",
  "./js/screens/owner.js",
  "./js/screens/player.js",
  "./js/screens/profile.js",
  "./js/screens/queue.js",
  "./js/screens/router.js",
  "./js/screens/rules.js",
  "./js/screens/turn-list.js",
  "./js/screens/turn-view.js",
  "./js/systems/games/coc7.js",
  "./js/systems/games/cosmere.js",
  "./js/systems/games/cpred.js",
  "./js/systems/games/daggerheart.js",
  "./js/systems/games/dnd5e.js",
  "./js/systems/games/pf2e.js",
  "./js/systems/games/vtm5.js",
  "./js/systems/hp.js",
  "./js/systems/index.js",
  "./js/systems/life.js",
  "./js/systems/stats.js",
  "./js/systems/trackers.js",
  "./js/systems/widgets.js",
  "./js/systems/xp.js",
  "./js/test-hook.js",
  "./css/app.css",
];
const FILES = [
  "./",
  "./index.html",
  "./config.js",
  "./firebase.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon.png",
  ...APP_FILES,
];
const FRESH = ["index.html", "config.js"];
const FRESH_DIRS = ["/js/", "/css/", "/bestiary/"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      // "reload": straight from the server, not an old copy the browser kept
      .then((c) =>
        c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return; // Firebase traffic is left alone
  const fresh =
    req.mode === "navigate" ||
    FRESH.some((f) => url.pathname.endsWith("/" + f)) ||
    FRESH_DIRS.some((d) => url.pathname.includes(d));
  if (fresh) {
    const key = req.mode === "navigate" ? "./index.html" : req;
    e.respondWith(
      fetch(req, { cache: "no-cache" })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(key, copy));
          }
          return res;
        })
        .catch(() => caches.match(key, { ignoreSearch: true })),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
