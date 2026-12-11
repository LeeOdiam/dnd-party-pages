/* The Firebase adapter (or the test stand-in) and sign-in state. */
import { currentScreen } from "./dom.js";
import { app } from "./state.js";
import { renderOwnerLine } from "../rooms/accounts.js";
import { renderMyRooms } from "../screens/home.js";

/* =========================================================
   BACKEND (Firebase adapter)
   ========================================================= */
export function firebaseBackend(cfg) {
  const F = window.FB;
  const app = F.initializeApp(cfg);
  const auth = F.getAuth(app);
  const db = F.getDatabase(app);
  const map = (u) =>
    u ? { uid: u.uid, email: u.email || null, anon: u.isAnonymous } : null;
  const r = (p) => (p ? F.ref(db, p) : F.ref(db));
  return {
    TS: F.serverTimestamp(),
    onAuth: (cb) => F.onAuthStateChanged(auth, (u) => cb(map(u))),
    current: () => map(auth.currentUser),
    signInAnon: () => F.signInAnonymously(auth),
    signInEmail: (e, p) => F.signInWithEmailAndPassword(auth, e, p),
    signUpEmail: (e, p) => F.createUserWithEmailAndPassword(auth, e, p),
    resetPassword: (e) => F.sendPasswordResetEmail(auth, e),
    signOut: () => F.signOut(auth),
    watch: (p, cb, err) =>
      F.onValue(
        r(p),
        (s) => cb(s.val()),
        (e) => err && err(e),
      ),
    get: (p) => F.get(r(p)).then((s) => s.val()),
    set: (p, v) => F.set(r(p), v),
    update: (p, o) => F.update(r(p), o),
    remove: (p) => F.remove(r(p)),
    onDisconnectRemove: (p) => F.onDisconnect(r(p)).remove(),
    onConnected: (cb) => F.onValue(r(".info/connected"), (s) => cb(!!s.val())),
    // how far this phone's clock is from the server's (the turn timer counts from server time)
    onOffset: (cb) =>
      F.onValue(r(".info/serverTimeOffset"), (s) => cb(s.val() || 0)),
  };
}

export const CFG = window.PQ_FIREBASE_CONFIG;

export const configured = !!(
  CFG &&
  CFG.apiKey &&
  !/PASTE/i.test(CFG.apiKey) &&
  CFG.databaseURL
);

export let B = null;

try {
  B = window.PQ_BACKEND_FACTORY
    ? window.PQ_BACKEND_FACTORY()
    : configured && window.FB
      ? firebaseBackend(CFG)
      : null;
} catch (e) {
  console.error(e);
  B = null;
}

if (B && !B.current) B.current = () => app.user;

export const authReady = new Promise((r) => (app.authResolve = r));

if (B)
  B.onAuth((u) => {
    app.user = u;
    app.authResolve();
    renderOwnerLine();
    if (currentScreen === "home") renderMyRooms();
  });

export async function ensureAuth() {
  await authReady;
  if (!app.user) {
    await B.signInAnon();
    app.user = B.current() || app.user;
  }
  for (let i = 0; i < 50 && !app.user; i++) {
    await new Promise((r) => setTimeout(r, 100));
    app.user = B.current() || app.user;
  }
  if (!app.user) throw new Error("Could not sign in");
  return app.user;
}
