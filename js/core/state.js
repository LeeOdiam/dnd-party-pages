/* Room state everyone shares: S (what this phone knows), app (mutable app-wide values), and read helpers. */
import { COLORS, EMOJIS } from "./constants.js";
import { store } from "./util.js";

// Values that several modules change. (An imported variable can’t be reassigned, so they live here.)
export const app = {
  user: null,
  authResolve: null,
  reordering: false,
  undoLabel: null,
  undoGroup: null, // several writes as one undo step (core/undo.js undoGroup)
  lastXP: null, // the fight that just ended, for the DM's "XP to share" banner
  draftAvatar: store.get("pq.avatar") || {
    type: "emoji",
    emoji: EMOJIS[0],
    color: COLORS[0],
  },
};

/* =========================================================
   ROOM STATE
   ========================================================= */
export const S = {
  code: null,
  profile: null,
  meta: undefined,
  member: undefined,
  room: null,
  seenMeta: false,
  seenMember: false,
  lastStatus: null,
  unsubs: [],
  roomUnsub: null,
  connected: false,
  orderWriting: false,
  secrets: null,
  hp: null,
  masks: null,
  sheet: null,
  saving: false,
  secretUnsub: null,
  priv: null, // private/<code>: everyone's for the DM, else { <my uid>: mine } (D&D passives)
  privPath: null,
  privUnsub: null,
  knownEnemies: null,
  newTimer: null,
  wasMyTurn: false,
  wasTop: false,
  askShown: false,
};

export const base = () => "rooms/" + S.code;

// room paths ("members/x") as paths from the root, for one WR() that also writes outside the room
export const inRoom = (upd) =>
  Object.fromEntries(
    Object.entries(upd).map(([k, v]) => [base() + "/" + k, v]),
  );

export const R = () => S.room || {};

export const members = () => R().members || {};

export const meUid = () => app.user && app.user.uid;

export const isOwner = () =>
  !!(S.meta && app.user && S.meta.owner === app.user.uid);

export const isDM = () => !!(S.meta && app.user && S.meta.dm === app.user.uid);

export function prof(uid) {
  const m = members()[uid];
  const ph = (R().photos || {})[uid];
  return {
    name: m ? m.name : "Player",
    av: ph
      ? { type: "photo", data: ph }
      : { type: "emoji", emoji: m && m.emoji, color: m && m.color },
    online: !!(R().presence || {})[uid],
    m,
  };
}

export const inUids = () =>
  Object.entries(members())
    .filter(([, m]) => m.status === "in")
    .sort((a, b) => (a[1].joined || 0) - (b[1].joined || 0))
    .map(([u]) => u);

export const pendingUids = () =>
  Object.entries(members())
    .filter(([, m]) => m.status === "pending")
    .map(([u]) => u);

export function queue() {
  const ms = members();
  return Object.entries(R().hands || {})
    .filter(([u]) => ms[u] && ms[u].status === "in")
    .sort((a, b) => a[1] - b[1])
    .map(([u]) => u);
}

export function normOrder(o) {
  if (!o) return [];
  return (
    Array.isArray(o)
      ? o
      : Object.keys(o)
          .sort((a, b) => a - b)
          .map((k) => o[k])
  ).filter((x) => x && x.id);
}

export const phpOf = (uid) => (R().php || {})[uid] || null;

export const deathOf = (uid) => (R().death || {})[uid] || null;

/* =========================================================
   EXTRAS: undo, combat log, condition timers, concentration,
   reactions, legendary + lair actions, question types,
   saved encounters, saved character, room activity
   ========================================================= */

/* ---------- names for log messages ---------- */
export function entityName(t) {
  if (t.startsWith("p_")) return prof(t.slice(2)).name;
  const k = t.slice(2),
    e = ((R().init || {}).enemies || {})[k] || (S.secrets || {})[k];
  return e ? e.name : "Someone";
}

/* An enemy can be "Unknown" to players: its record (which players read, and the log uses) says
   "Unknown 1" with a ❓, and its real name and picture are in the DM-only secrets/<code>/masks.
   dmView(e) is what the DM sees. */
export const PUBLIC_UNKNOWN = { name: "Unknown", emoji: "❓" };
// one node of the DM-only secrets/<code> (refs, abil, notes…), or {} when there's none or this isn't the DM
export const sec = (node) => (S.secretRaw || {})[node] || {};
export const maskOf = (key) => (S.masks || {})[key] || null;
export function dmView(e) {
  const m = e && maskOf(e.key);
  return m ? { ...e, name: m.name, emoji: m.emoji, shownAs: e.name } : e;
}

export const isHiddenEnemy = (t) =>
  t.startsWith("e_") && !!(S.secrets || {})[t.slice(2)];
