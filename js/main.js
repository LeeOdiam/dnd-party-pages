/* Starts the app: connects every screen's buttons, offline support, then opens the right screen. */
import { wireAddEnemy } from "./combat/enemies.js";
import { B } from "./core/backend.js";
import { quiet } from "./core/db.js";
import { errText, keepAwake, show, wireSheet } from "./core/dom.js";
import { S } from "./core/state.js";
import { store } from "./core/util.js";
import { wireAccounts } from "./rooms/accounts.js";
import { wireAdmin } from "./rooms/admin.js";
import { enterRoom, stopWatching, wireRoom } from "./rooms/room.js";
import { wireCharacters } from "./screens/characters.js";
import { wireDice } from "./screens/dice.js";
import { wireDM } from "./screens/dm.js";
import { showHome, wireHome } from "./screens/home.js";
import { wireLobby } from "./screens/lobby.js";
import { wireMinimal } from "./screens/minimal.js";
import { wirePlayer } from "./screens/player.js";
import { openProfile, wireProfile } from "./screens/profile.js";
import { showWait } from "./screens/router.js";
import { wireListOrder } from "./screens/turn-view.js";
import { exposeForTests } from "./test-hook.js";

wireHome();
wireAccounts();
wireProfile();
wireRoom();
wireAdmin();
wireLobby();
wirePlayer();
wireDM();
wireAddEnemy();
wireSheet();
wireListOrder();
wireCharacters();
wireDice();
wireMinimal(); // 🧘 minimal view (per phone)

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") keepAwake();
});

/* ---------- install as an app + offline support ---------- */
if (
  "serviceWorker" in navigator &&
  location.protocol !== "file:" &&
  !window.PQ_BACKEND_FACTORY
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(quiet);
  });
}

// a refused write has already shown its toast; don't also report it as an unhandled error
window.addEventListener("unhandledrejection", (ev) => {
  if (ev.reason && ev.reason.reported) ev.preventDefault();
});

/* ---------- startup ---------- */
(async function boot() {
  if (!B) {
    show("setup");
    return;
  }
  const saved = store.get("pq2.session");
  const urlCode = new URLSearchParams(location.search).get("code");
  if (saved && saved.code && (!urlCode || urlCode === saved.code)) {
    showWait("Rejoining room " + saved.code + "…");
    try {
      await enterRoom(saved.code, saved.profile || null);
    } catch (e) {
      stopWatching();
      S.code = null;
      store.del("pq2.session");
      if (e && e.needProfile) openProfile("join", saved.code);
      else
        showHome(
          e && e.message === "noroom"
            ? "That room was deleted by its creator."
            : errText(e),
        );
    }
  } else if (urlCode && /^\d{6}$/.test(urlCode)) openProfile("join", urlCode);
  else showHome();
})();

exposeForTests();
