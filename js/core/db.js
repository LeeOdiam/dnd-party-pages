/* Writing to the database. Every write goes through W (paths inside the current room) or
   WR (paths from the root, e.g. rooms/… and secrets/… together). Several paths in one call are saved
   together or not at all. Both record an undo step when the DM's action set app.undoLabel.

   If a write is refused (security rules, offline too long…) the error is shown as a toast once,
   then passed on so callers can stop. Callers that don't need to react end with .catch(quiet). */
import { B } from "./backend.js";
import { errText, toast } from "./dom.js";
import { ROOM_NODES } from "./schema.js";
import { S, app, base } from "./state.js";
import { recordUndo } from "./undo.js";

const reportOnce = (e) => {
  if (e && typeof e === "object" && !e.reported) {
    toast(errText(e), true);
    try {
      e.reported = true;
    } catch {}
  }
  throw e;
};
// end of a promise chain whose failure needs no handling (the toast has already been shown)
export const quiet = (e) => {
  if (!(e && e.reported)) console.warn("Party Queue:", (e && e.message) || e);
};

// In tests, catch typos in database paths straight away.
const checkPaths = (paths, prefix) => {
  if (!window.PQ_BACKEND_FACTORY) return;
  for (const p of paths) {
    const parts = (prefix + p).split("/").filter(Boolean);
    if (parts[0] === "rooms" && parts[2] && !ROOM_NODES.includes(parts[2]))
      throw new Error(
        "Unknown database path: " + prefix + p + " (see js/core/schema.js)",
      );
  }
};

export const W = (upd) => {
  checkPaths(Object.keys(upd), "rooms/x/");
  if (app.undoLabel || app.undoGroup) {
    const abs = {};
    for (const [k, v] of Object.entries(upd))
      abs["rooms/" + S.code + "/" + k] = v;
    recordUndo(abs);
  }
  return B.update(base(), upd).catch(reportOnce);
};

export const WR = (upd) => {
  checkPaths(Object.keys(upd), "");
  if (app.undoLabel || app.undoGroup) recordUndo(upd);
  return B.update("", upd).catch(reportOnce);
};
