/* Player stats that games track beyond HP (stored at stats/<uid>/<name>), and the Fear pool. */
import { W, quiet } from "../core/db.js";
import { toast } from "../core/dom.js";
import { R, app, isDM, meUid, prof } from "../core/state.js";
import { SYS } from "./index.js";

export const C = (id, icon, name, desc, extra) =>
  Object.assign({ id, icon, name, desc }, extra || {});

export const statsOf = (uid) => (R().stats || {})[uid] || {};

export const stat = (uid, k, d) => {
  const v = statsOf(uid)[k];
  return typeof v === "number" ? v : d;
};

export const setStats = (uid, obj, msg) => {
  const upd = {};
  for (const [k, v] of Object.entries(obj)) upd["stats/" + uid + "/" + k] = v;
  if (isDM() && uid !== meUid() && !app.undoLabel)
    app.undoLabel = prof(uid).name + ": " + SYS().hpName;
  return W(upd)
    .then(() => {
      if (msg) toast(msg);
    })
    .catch(quiet);
};

export const fearPool = () => (R().pools || {}).fear || 0;
