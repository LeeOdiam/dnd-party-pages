/* Undo for the DM. */
import { B } from "./backend.js";
import { $, errText, toast } from "./dom.js";
import { S, app, isDM } from "./state.js";

/* ---------- DM undo ---------- */
export const UNDO = [];

export function valAt(abs) {
  const parts = abs.split("/").filter(Boolean);
  let o;
  if (parts[0] === "rooms" && parts[1] === S.code) o = S.room;
  else if (parts[0] === "secrets" && parts[1] === S.code) o = S.secretRaw;
  // the DM watches every player's private numbers (rooms/room.js), so those can be undone too
  else if (parts[0] === "private" && parts[1] === S.code && S.priv) o = S.priv;
  else return undefined;
  for (const p of parts.slice(2)) {
    if (o == null || typeof o !== "object") return null;
    o = o[p];
  }
  return o === undefined ? null : JSON.parse(JSON.stringify(o));
}

export function recordUndo(absUpd) {
  // inside undoGroup: every write joins the one step (the value before the first change of each path)
  const g = app.undoGroup;
  if (g && isDM()) {
    for (const k of Object.keys(absUpd))
      if (!(k in g.inv)) {
        const v = valAt(k);
        if (v !== undefined) g.inv[k] = v;
      }
    app.undoLabel = null;
    return;
  }
  if (!app.undoLabel || !isDM()) return;
  const inv = {};
  for (const k of Object.keys(absUpd)) {
    const v = valAt(k);
    if (v === undefined) {
      app.undoLabel = null;
      return;
    }
    inv[k] = v;
  }
  UNDO.push({ label: app.undoLabel, inv, code: S.code });
  if (UNDO.length > 25) UNDO.shift();
  app.undoLabel = null;
  renderUndo();
}

// wrap a DM action so the first write it makes can be undone
export const U =
  (label, fn) =>
  (...a) => {
    app.undoLabel = typeof label === "function" ? label(...a) : label;
    try {
      return fn(...a);
    } finally {
      app.undoLabel = null;
    }
  };

// several changes as one undo step (damage to several targets): every write made while fn runs joins it
export function undoGroup(label, fn) {
  const g = { label, inv: {}, code: S.code };
  app.undoGroup = g;
  try {
    return fn();
  } finally {
    app.undoGroup = null;
    app.undoLabel = null;
    if (Object.keys(g.inv).length) {
      UNDO.push(g);
      if (UNDO.length > 25) UNDO.shift();
      renderUndo();
    }
  }
}

export function renderUndo() {
  const btn = $("#dUndoBtn");
  if (!btn) return;
  const last = UNDO.filter((u) => u.code === S.code).pop();
  $("#dUndo").classList.toggle("hide", !last);
  if (last) btn.textContent = "↶ Undo: " + last.label;
}

export function doUndo() {
  let i = UNDO.length - 1;
  while (i >= 0 && UNDO[i].code !== S.code) i--;
  if (i < 0) return;
  const u = UNDO.splice(i, 1)[0];
  B.update("", u.inv)
    .then(() => {
      toast("Undone: " + u.label);
      if (u.after) u.after();
    })
    .catch((e) => toast(errText(e)));
  renderUndo();
}
