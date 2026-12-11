/* Creating, entering, watching and leaving a room. */
import { B, ensureAuth } from "../core/backend.js";
import { quiet } from "../core/db.js";
import { $, $$, closeSheet, confirmTap, joinLink, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { clearPlayerData, privatePath, privateRoot } from "../core/schema.js";
import {
  S,
  app,
  base,
  inRoom,
  isDM,
  isOwner,
  meUid,
  prof,
} from "../core/state.js";
import { safeColor, store } from "../core/util.js";
import { getRole } from "./accounts.js";
import { unlinkRoom, watchCharacter } from "./library.js";
import {
  maybeWatchHandouts,
  stopWatchingHandouts,
} from "../screens/handouts.js";
import { showHome } from "../screens/home.js";
import { afterRoomChange, renderConn, route } from "../screens/router.js";
import { parseGameChoice } from "../systems/index.js";

/* ---------- entering / leaving a room ---------- */
// Enter a room. If you're already a member, your saved character is kept and `profile` is ignored.
// Resolves to { isNew } (true: you just joined, with `profile`).
export async function enterRoom(code, profile) {
  stopWatching();
  Object.assign(S, {
    code,
    profile,
    meta: undefined,
    member: undefined,
    room: null,
    seenMeta: false,
    seenMember: false,
    lastStatus: null,
  });
  await ensureAuth();
  const uid = meUid(),
    b = base();
  const meta = await B.get(b + "/meta").catch(() => null);
  if (!meta) {
    S.code = null;
    store.del("pq2.session");
    B.remove("userRooms/" + uid + "/" + code).catch(quiet);
    throw new Error("noroom");
  }
  let existing = null;
  try {
    existing = await B.get(b + "/members/" + uid);
  } catch {}
  if (!existing) {
    if (!profile) {
      S.code = null;
      const e = new Error("needprofile");
      e.needProfile = true;
      throw e;
    }
    const owner = meta.owner === uid;
    const status = owner || !meta.locked ? "in" : "pending";
    const m = {
      name: profile.name,
      emoji: profile.emoji || "🙂",
      color: safeColor(profile.color),
      photo: !!profile.photo,
      status,
      joined: B.TS,
    };
    const upd = {
      ["members/" + uid]: m,
      ["photos/" + uid]: profile.photo || null,
    };
    try {
      await B.update(b, upd);
    } catch (e) {
      if (status === "in") {
        m.status = "pending";
        await B.update(b, upd);
      } // room got locked meanwhile
      else throw e;
    }
  } else if (profile && existing.status === "in") {
    setTimeout(() => toast("Welcome back, " + existing.name + "!"), 300);
  }
  store.set("pq2.session", { code });
  B.set("userRooms/" + uid + "/" + code, { at: B.TS }).catch(quiet);
  startWatching();
  return { isNew: !existing, meta };
}

// Leave the room screen but keep your place and character
export function exitRoom() {
  if (!S.code) return showHome();
  const uid = meUid(),
    b = base();
  stopWatching();
  B.remove(b + "/presence/" + uid).catch(quiet);
  closeSheet();
  store.del("pq2.session");
  Object.assign(S, {
    code: null,
    meta: undefined,
    member: undefined,
    room: null,
  });
  showHome();
}

export function startWatching() {
  const b = base(),
    uid = meUid();
  S.unsubs.push(
    B.watch(
      b + "/meta",
      (v) => {
        S.meta = v;
        if (v) S.seenMeta = true;
        maybeWatchRoom();
        maybeWatchSecrets();
        maybeWatchPrivate();
        maybeWatchHandouts();
        route();
      },
      (e) => console.warn("meta", e),
    ),
  );
  S.unsubs.push(
    B.watch(
      b + "/members/" + uid,
      (v) => {
        if (v) {
          S.seenMember = true;
          S.lastStatus = v.status;
        }
        S.member = v;
        maybeWatchRoom();
        maybeWatchPrivate();
        maybeWatchHandouts();
        route();
      },
      (e) => console.warn("member", e),
    ),
  );
  S.unsubs.push(
    B.onConnected((on) => {
      S.connected = on;
      if (on && S.code) {
        const p = base() + "/presence/" + uid;
        B.onDisconnectRemove(p)
          .then(() => B.set(p, true))
          .catch(quiet);
      }
      renderConn();
    }),
  );
}

export function maybeWatchRoom() {
  const can = (S.member && S.member.status === "in") || isOwner();
  if (can && !S.roomUnsub) {
    S.roomUnsub = B.watch(
      base(),
      (v) => {
        S.room = v;
        afterRoomChange();
      },
      () => {
        S.roomUnsub = null;
        S.room = null;
        route();
      },
    );
  } else if (!can && S.roomUnsub) {
    S.roomUnsub();
    S.roomUnsub = null;
    S.room = null;
  }
}

export function maybeWatchSecrets() {
  const can = isDM() && S.code;
  if (can && !S.secretUnsub) {
    S.secretUnsub = B.watch(
      "secrets/" + S.code,
      (v) => {
        S.secretRaw = v || {};
        S.secrets = (v && v.enemies) || {};
        S.hp = (v && v.hp) || {};
        S.masks = (v && v.masks) || {};
        if (isDM()) route();
      },
      () => {
        S.secretUnsub = null;
        S.secrets = null;
        S.hp = null;
        S.masks = null;
      },
    );
  } else if (!can && S.secretUnsub) {
    try {
      S.secretUnsub();
    } catch {}
    S.secretUnsub = null;
    S.secrets = null;
    S.hp = null;
    S.masks = null;
  }
}

/* Private numbers (passives, trackers: private/<code>): the DM watches everyone's, a player in the room only their
   own. Every game (trackers are in all of them). Re-checked whenever the room, your place in it or the DM changes. */
export function maybeWatchPrivate() {
  const uid = meUid(),
    dm = isDM(),
    want =
      !S.code || !S.meta
        ? null
        : dm
          ? privateRoot(S.code)
          : S.member && S.member.status === "in"
            ? privatePath(S.code, uid)
            : null;
  if (want === S.privPath) return;
  stopWatchingPrivate();
  if (!want) return;
  S.privPath = want;
  S.privUnsub = B.watch(
    want,
    (v) => {
      S.priv = dm ? v || {} : { [uid]: v || {} };
      watchCharacter(); // a saved character's passives (rooms/library.js)
      route();
    },
    () => {
      // no longer allowed (e.g. no longer the DM): look again at the next change
      S.privUnsub = null;
      S.privPath = null;
      S.priv = null;
    },
  );
}

function stopWatchingPrivate() {
  if (S.privUnsub) {
    try {
      S.privUnsub();
    } catch {}
  }
  S.privUnsub = null;
  S.privPath = null;
  S.priv = null;
}

export function stopWatching() {
  S.unsubs.forEach((u) => {
    try {
      u();
    } catch {}
  });
  S.unsubs = [];
  stopWatchingPrivate();
  stopWatchingHandouts();
  if (S.secretUnsub) {
    try {
      S.secretUnsub();
    } catch {}
    S.secretUnsub = null;
    S.secrets = null;
    S.masks = null;
  }
  S.knownEnemies = null;
  if (S.roomUnsub) {
    try {
      S.roomUnsub();
    } catch {}
    S.roomUnsub = null;
  }
}

export function leaveRoom(msg) {
  const gone = S.code;
  stopWatching();
  closeSheet();
  store.del("pq2.session");
  if (gone && app.user)
    B.remove("userRooms/" + app.user.uid + "/" + gone).catch(quiet);
  Object.assign(S, {
    code: null,
    meta: undefined,
    member: undefined,
    room: null,
  });
  showHome(msg);
}

export async function leaveVoluntarily() {
  const uid = meUid(),
    status = S.member && S.member.status;
  const wasOwner = isOwner(),
    wasDM = isDM(),
    code = S.code,
    roomName = (S.meta && S.meta.name) || "room " + code;
  if (wasOwner)
    return toast(
      "You created this room. Use Delete room to close it for everyone.",
    );
  if (status === "in") logEvent("👋 " + prof(uid).name + " left the campaign");
  stopWatching();
  const upd = {
    ["members/" + uid]: null,
    ["photos/" + uid]: null,
    ["presence/" + uid]: null,
  };
  if (status === "in") clearPlayerData(uid, upd);
  try {
    // with your private numbers (passives), which live outside the room
    await B.update("", { ...inRoom(upd), [privatePath(code, uid)]: null });
  } catch {}
  unlinkRoom(code); // your saved character there is free to join another game
  leaveRoom(
    "You left " +
      roomName +
      ". Your character there has been removed." +
      (wasDM ? " The room creator can pick a new DM." : ""),
  );
}

export async function createRoom(profile) {
  await ensureAuth();
  const uid = meUid();
  if (!(await getRole())) {
    const e = new Error("notadmin");
    e.notAdmin = true;
    throw e;
  }
  let code = null;
  for (let i = 0; i < 10; i++) {
    const c = String(Math.floor(100000 + Math.random() * 900000));
    if (!(await B.get("rooms/" + c + "/meta"))) {
      code = c;
      break;
    }
  }
  if (!code) throw new Error("Could not find a free room code, try again.");
  const meta = { owner: uid, phase: "lobby", locked: false, created: B.TS };
  const sysPick = $("#roomSystem").value,
    pick = parseGameChoice(sysPick);
  if (pick.system !== "dnd5e") meta.system = pick.system;
  if (pick.edition) meta.edition = pick.edition; // the rule set (D&D 2014 or 2024); none: both
  store.set("pq.lastSystem", sysPick);
  const rn = ($("#roomName").value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
  if (rn) meta.name = rn;
  try {
    await B.set("rooms/" + code + "/meta", meta);
  } catch (e) {
    // database rules from before rule sets: make the room with both, and say what to do
    if (!meta.edition) throw e;
    delete meta.edition;
    await B.set("rooms/" + code + "/meta", meta);
    setTimeout(
      () =>
        toast(
          "Made as D&D 5e (2014 + 2024): publish the new database rules (SETUP.md) to pick 2014 or 2024.",
          true,
        ),
      800,
    );
  }
  $("#roomName").value = "";
  return enterRoom(code, profile);
}

// buttons on any screen inside a room: leave, share
export function wireRoom() {
  $("#waitCancel").onclick = () => exitRoom();

  $$("[data-leave]").forEach((b) => (b.onclick = () => exitRoom()));

  $$("[data-leavecampaign]").forEach(
    (b) =>
      (b.onclick = (e) =>
        confirmTap(
          e.currentTarget,
          "Tap again: remove my character",
          leaveVoluntarily,
        )),
  );

  $$("[data-share]").forEach(
    (b) =>
      (b.onclick = async () => {
        const code = S.code,
          link = joinLink(code),
          text = "Join my game on Party Queue. Room code: " + code;
        try {
          if (navigator.share) {
            await navigator.share({ title: "Party Queue", text, url: link });
            return;
          }
        } catch {
          return;
        }
        try {
          await navigator.clipboard.writeText(text + "\n" + link);
          toast("Link copied");
        } catch {
          toast(link);
        }
      }),
  );
}
