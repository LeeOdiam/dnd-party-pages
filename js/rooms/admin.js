/* Owner/DM actions on the room and its members. */
import { clearFightGroups } from "../combat/enemies.js";
import { B } from "../core/backend.js";
import { W, WR, quiet } from "../core/db.js";
import { $$, confirmTap, errText, toast } from "../core/dom.js";
import {
  clearPlayerData,
  movePlayerData,
  privatePath,
  privateRoot,
} from "../core/schema.js";
import {
  R,
  S,
  inRoom,
  isDM,
  isOwner,
  meUid,
  members,
  normOrder,
} from "../core/state.js";
import { unlinkRoom } from "./library.js";
import { enterRoom, leaveRoom, stopWatching } from "./room.js";
import { moveHandouts } from "../screens/handouts.js";

// owner
export function setDM(uid) {
  W({ "meta/dm": uid || null });
}

export async function closeRoom() {
  const code = S.code,
    uid = meUid(),
    nm = (S.meta && S.meta.name) || "Room " + code;
  stopWatching(); // or this phone would see its own delete before the database has accepted it
  try {
    await B.update("", {
      ["rooms/" + code]: null,
      ["secrets/" + code]: null,
      [privateRoot(code)]: null,
      // handouts, their pictures and who has them (screens/handouts.js)
      ["handouts/" + code]: null,
      ["handoutImg/" + code]: null,
      ["hidx/" + code]: null,
      ["userRooms/" + uid + "/" + code]: null,
    });
  } catch (e) {
    // refused: the room is still there, so stay in it and say why
    toast(errText(e));
    enterRoom(code, null).catch(quiet);
    return;
  }
  clearFightGroups(code);
  unlinkRoom(code);
  leaveRoom(nm + " was deleted.");
}

export function renameRoom() {
  const v = prompt("Room or campaign name", (S.meta && S.meta.name) || "");
  if (v === null) return;
  const n = v.replace(/\s+/g, " ").trim().slice(0, 40);
  W({ "meta/name": n || null })
    .then(() => toast(n ? "Renamed to \u201c" + n + "\u201d" : "Name removed"))
    .catch(quiet);
}

// owner or DM
export function toggleLock() {
  W({ "meta/locked": !(S.meta && S.meta.locked) });
}

export function kick(uid) {
  const upd = clearPlayerData(uid, {
    ["members/" + uid]: null,
    ["photos/" + uid]: null,
  });
  // removing the DM: no one is DM until the owner picks someone
  // (the rules only give DM rights to a DM who is still in the room)
  if (isOwner() && S.meta && S.meta.dm === uid) upd["meta/dm"] = null;
  // with their private numbers (passives), which live outside the room
  WR({ ...inRoom(upd), [privatePath(S.code, uid)]: null });
}

export function approve(uid, replaceUid) {
  const upd = { ["members/" + uid + "/status"]: "in" },
    outside = {};
  if (replaceUid) {
    const old = members()[replaceUid],
      I = R().init || {};
    if (old) {
      upd["members/" + replaceUid] = null;
      upd["photos/" + replaceUid] = null;
      if (typeof old.joined === "number")
        upd["members/" + uid + "/joined"] = old.joined;
      movePlayerData(replaceUid, uid, R(), upd);
      if (isDM()) {
        if (I.currentId === "p_" + replaceUid)
          upd["init/currentId"] = "p_" + uid;
        const ord = normOrder(I.order);
        if (ord.some((o) => o.id === "p_" + replaceUid))
          upd["init/order"] = ord.map((o) =>
            o.id === "p_" + replaceUid ? { id: "p_" + uid, r: o.r } : o,
          );
      }
      if (isOwner() && S.meta.dm === replaceUid) upd["meta/dm"] = uid;
      // private numbers (passives) move too when this phone can read them (the DM's); else they're re-entered
      const priv = (S.priv || {})[replaceUid];
      if (isDM() && priv) outside[privatePath(S.code, uid)] = priv;
      outside[privatePath(S.code, replaceUid)] = null;
      // so do handouts that were for them alone (the DM's phone knows them)
      if (isDM()) moveHandouts(replaceUid, uid, outside);
    }
  }
  WR({ ...inRoom(upd), ...outside });
}

export function deny(uid) {
  W({ ["members/" + uid]: null, ["photos/" + uid]: null });
}

// the owner's buttons on any screen: rename, lock, delete the room
export function wireAdmin() {
  $$("[data-rename]").forEach((b) => (b.onclick = renameRoom));

  document.addEventListener("click", (e) => {
    if (
      e.target.closest("[data-lock]") &&
      !e.target.closest("[data-ownercard]")
    )
      toggleLock();
  });

  $$("[data-close]").forEach(
    (b) =>
      (b.onclick = (e) =>
        confirmTap(e.currentTarget, "Tap again: delete forever", closeRoom)),
  );
}
