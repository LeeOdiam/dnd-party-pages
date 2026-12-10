/* Owner/DM actions on the room and its members. */
import { B } from "../core/backend.js";
import { W, quiet } from "../core/db.js";
import { $$, confirmTap, errText, toast } from "../core/dom.js";
import { clearPlayerData, movePlayerData } from "../core/schema.js";
import {
  R,
  S,
  isDM,
  isOwner,
  meUid,
  members,
  normOrder,
} from "../core/state.js";
import { leaveRoom, stopWatching } from "./room.js";

// owner
export function setDM(uid) {
  W({ "meta/dm": uid || null });
}

export async function closeRoom() {
  const code = S.code,
    uid = meUid(),
    nm = (S.meta && S.meta.name) || "Room " + code;
  stopWatching();
  try {
    await B.update("", {
      ["rooms/" + code]: null,
      ["secrets/" + code]: null,
      ["ownerRooms/" + uid + "/" + code]: null,
      ["userRooms/" + uid + "/" + code]: null,
    });
  } catch (e) {
    toast(errText(e));
  }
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
  W(
    clearPlayerData(uid, { ["members/" + uid]: null, ["photos/" + uid]: null }),
  );
}

export function approve(uid, replaceUid) {
  const upd = { ["members/" + uid + "/status"]: "in" };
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
    }
  }
  W(upd);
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
