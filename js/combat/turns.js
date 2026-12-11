/* Moving through turns, starting and ending combat. */
import { condInfo, condsOf } from "./conditions.js";
import { captureFightXP, clearFallen, noteFallen } from "./difficulty.js";
import { clearFightGroups, fightGroups, setFightGroups } from "./enemies.js";
import { initList } from "./order.js";
import { entOf } from "./styles/common.js";
import { rollMode, style } from "./styles/index.js";
import {
  skipSurprised,
  surpriseRolls,
  surpriseRule,
  surprisedMap,
} from "./surprise.js";
import { W, WR, quiet } from "../core/db.js";
import { toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { clearEnemyData } from "../core/schema.js";
import { R, S, app, entityName, normOrder, prof } from "../core/state.js";
import { U, UNDO } from "../core/undo.js";
import { cleanRoll } from "../core/util.js";
import { feature, sysConds } from "../systems/index.js";

/* ---------- turn changes: timers, reactions, legendary actions ---------- */
// adds the bookkeeping for moving the turn from `fromId` to `toId` into `upd` (paths relative to the room)
export function turnBookkeeping(fromId, toId, wrapped, upd, notes) {
  const rawFrom = fromId;
  fromId = fromId && entOf(fromId);
  toId = toId && entOf(toId);
  const ids = new Set(initList().map((e) => entOf(e.id)));
  for (const [t, cs] of Object.entries(R().ctimers || {}))
    for (const [c, tm] of Object.entries(cs || {})) {
      let hit =
        (tm.at === "end" && tm.anchor === fromId) ||
        (tm.at === "start" && tm.anchor === toId);
      if (!ids.has(tm.anchor) && wrapped) hit = true; // anchor creature is gone: tick once a round
      if (!hit) continue;
      if (tm.left - 1 <= 0) {
        upd["ctimers/" + t + "/" + c] = null;
        upd["conds/" + t + "/" + c] = null;
        const info = condInfo(c, ((R().conds || {})[t] || {})[c]);
        if (info)
          notes.push("⏱ " + entityName(t) + " is no longer " + info.name);
      } else upd["ctimers/" + t + "/" + c + "/left"] = tm.left - 1;
    }
  if ((R().react || {})[toId]) upd["react/" + toId] = null; // reaction comes back at the start of your turn
  // valued conditions that drop at the end of your turn (Pathfinder's frightened)
  if ((fromId && rawFrom === fromId) || (rawFrom && rawFrom.endsWith("~s")))
    for (const x of sysConds().filter((x) => x.endTurnDrop)) {
      const v = condsOf(fromId)[x.id];
      if (typeof v === "number" && !("conds/" + fromId + "/" + x.id in upd)) {
        upd["conds/" + fromId + "/" + x.id] = v > 1 ? v - 1 : null;
        if (v === 1)
          notes.push(
            x.icon + " " + entityName(fromId) + " is no longer " + x.name,
          );
      }
    }
  if (wrapped && style().resetEachRound && R().speed) {
    for (const [id, v] of Object.entries(R().speed))
      if (v !== "gun") upd["speed/" + id] = null; // choose again each round
  }
  if (toId && toId.startsWith("e_")) {
    const lg = (R().legend || {})[toId.slice(2)];
    if (lg && lg.left < lg.max)
      upd["legend/" + toId.slice(2) + "/left"] = lg.max;
  }
}

// DM
export function syncOrder() {
  if (!rollMode()) return;
  const want = initList().map((e) => ({ id: e.id, r: e.roll }));
  const have = normOrder((R().init || {}).order).map((o) => ({
    id: o.id,
    r: o.r,
  }));
  if (JSON.stringify(want) === JSON.stringify(have) || S.orderWriting) return;
  S.orderWriting = true;
  W({ "init/order": want.length ? want : null })
    .catch(quiet)
    .finally(() => {
      S.orderWriting = false;
    });
}

// Cosmere: players who still have to choose fast or slow this round (dead characters don't)

export const dmNext = U("Next turn", () => {
  const I = R().init || {},
    L = initList();
  const st = style();
  if (st.next && st.next()) return; // the turn style may handle it (Daggerheart spotlight, Cosmere picks)
  if (!L.length) return;
  if (!I.active) {
    app.undoLabel = "Start combat";
    return dmStartInner();
  }
  let i = L.findIndex((e) => e.id === I.currentId) + 1,
    round = I.round || 1,
    wrapped = false;
  const upd = {},
    notes = [];
  // surprise, 2014 rules: in round 1 the surprised lose their turn
  if (round === 1) i = skipSurprised(L, i, upd, notes);
  if (i >= L.length) {
    i = 0;
    round++;
    wrapped = true;
    for (const id of Object.keys(surprisedMap()))
      upd["init/surprised/" + id] = null; // surprise only lasts the first round
  }
  if (wrapped && st.onWrap && st.onWrap(I, round)) return;
  Object.assign(upd, { "init/currentId": L[i].id, "init/round": round });
  turnBookkeeping(I.currentId, L[i].id, wrapped, upd, notes);
  W(upd)
    .then(() => {
      if (wrapped) logEvent("— Round " + round + " —");
      notes.forEach((n) => logEvent(n));
      if (notes.length) toast(notes.join(" · "));
    })
    .catch(quiet);
});

export const dmPrev = U("Back a turn", () => dmPrevInner());

export function dmPrevInner() {
  const I = R().init || {},
    L = initList();
  if (!I.active || !L.length) return;
  const st = style();
  if (st.canPrev && !st.canPrev(I, L)) return;
  let i = L.findIndex((e) => e.id === I.currentId) - 1,
    round = I.round || 1;
  if (i < 0) {
    if (round > 1) {
      round--;
      i = L.length - 1;
    } else i = 0;
  }
  W({ "init/currentId": L[i].id, "init/round": round });
}

export const dmStart = U("Start combat", () => dmStartInner());

export function dmStartInner() {
  const notes = [],
    upd = {};
  // surprise (D&D): 2024, surprised enemies rolled again with disadvantage before the order is set
  const adj = surpriseRolls(upd, notes);
  const L = initList(adj);
  if (!L.length) {
    toast("Add some rolls first.");
    return;
  }
  clearFallen(); // XP for this fight starts from nothing
  app.lastXP = null;
  // 2014: the surprised lose their first turn (no reaction until then); everyone surprised: round 2 begins
  const sur = surprisedMap(),
    react = {};
  let first = 0,
    round = 1;
  if (feature("surprise") && surpriseRule() === "2014") {
    first = skipSurprised(L, 0, upd, notes);
    for (const k of Object.keys(upd)) if (k.startsWith("react/")) delete upd[k]; // the react node is written whole, below
    for (const e of L.slice(first)) if (sur[e.id]) react[e.id] = true;
    if (first >= L.length) {
      first = 0;
      round = 2;
      for (const id of Object.keys(sur)) upd["init/surprised/" + id] = null;
    }
  } else if (Object.keys(sur).length) upd["init/surprised"] = null; // 2024: done with once rolled
  Object.assign(upd, {
    "init/active": true,
    "init/round": round,
    "init/currentId": L[first].id,
    "init/rollcall": false,
  });
  const st = style();
  if (st.start) st.start(upd, L);
  if (R().react || Object.keys(react).length)
    upd.react = Object.keys(react).length ? react : null;
  for (const [k, lg] of Object.entries(R().legend || {}))
    if (lg.left < lg.max) upd["legend/" + k + "/left"] = lg.max;
  W(upd)
    .then(() => {
      logEvent(
        "⚔️ Combat started: " +
          L.filter((e) => !e.lair).length +
          " in the fight",
      );
      notes.forEach((n) => logEvent(n));
      if (round === 2) logEvent("— Round 2 —");
      if (notes.length) toast(notes.join(" · "));
    })
    .catch(quiet);
}

export const dmEnd = U("End combat", () => {
  app.lastXP = captureFightXP(); // before the enemies go: the DM's screen offers to share it
  const rel = { init: { active: false, round: 0, rollcall: false } };
  Object.keys(R().rolls || {}).forEach((u) => {
    rel["rolls/" + u] = null;
  });
  Object.keys(R().conds || {})
    .filter((t) => t.startsWith("e_"))
    .forEach((t) => {
      rel["conds/" + t] = null;
    });
  // conditions with a timer were combat-length: they end with the fight
  for (const [t, cs] of Object.entries(R().ctimers || {}))
    if (t.startsWith("p_"))
      for (const c of Object.keys(cs || {})) rel["conds/" + t + "/" + c] = null;
  if (R().ctimers) rel.ctimers = null;
  if (R().react) rel.react = null;
  if (R().legend) rel.legend = null;
  if (R().speed) rel.speed = null;
  if (R().tokens) rel.tokens = null;
  const upd = { ["secrets/" + S.code]: null };
  for (const [k, v] of Object.entries(rel))
    upd["rooms/" + S.code + "/" + k] = v;
  const code = S.code,
    groups = fightGroups(); // the enemies added for this fight (encounters.js), back if it's undone
  WR(upd)
    .then(() => {
      logEvent("🏁 Combat ended");
      clearFallen();
      clearFightGroups(code);
    })
    .catch(quiet);
  const lastU = UNDO[UNDO.length - 1];
  if (lastU && lastU.label === "End combat" && !lastU.after)
    lastU.after = () => setFightGroups(groups);
});

export const dmRemoveEntry = U(
  (e) => "Remove " + (e.kind === "enemy" ? e.name : prof(e.uid).name),
  (e) => dmRemoveEntryInner(e),
);

export function dmRemoveEntryInner(e) {
  const I = R().init || {},
    L = initList(),
    upd = {};
  if (I.active && I.currentId === e.id) {
    const i = L.findIndex((x) => x.id === e.id);
    if (L.length === 1) upd["init/currentId"] = null;
    else if (i + 1 < L.length) upd["init/currentId"] = L[i + 1].id;
    else {
      upd["init/currentId"] = L[0].id;
      upd["init/round"] = (I.round || 1) + 1;
    }
  }
  if (e.kind === "enemy") {
    noteFallen(e.key); // removed while down: still counts for XP
    upd["init/enemies/" + e.key] = null;
  } else upd["rolls/" + e.uid] = null;
  const full = {};
  for (const [k, v] of Object.entries(upd))
    full["rooms/" + S.code + "/" + k] = v;
  if (e.kind === "enemy") clearEnemyData(S.code, e.key, R(), S.secretRaw, full);
  else if ((R().react || {})[e.id])
    full["rooms/" + S.code + "/react/" + e.id] = null;
  WR(full)
    .then(() => {
      if (e.kind === "enemy")
        logEvent("✕ " + e.name + " removed from the fight");
    })
    .catch(quiet);
}

export const dmMove = U("Reorder", (id, dir) => dmMoveInner(id, dir));

export function dmMoveInner(id, dir) {
  const L = initList().map((e) => ({ id: e.id, r: e.roll }));
  const i = L.findIndex((x) => x.id === id),
    j = i + dir;
  if (i < 0 || j < 0 || j >= L.length) return;
  [L[i], L[j]] = [L[j], L[i]];
  W({ "init/order": L });
}

export const dmEditRoll = U("Change a roll", (e) => dmEditRollInner(e));

export function dmEditRollInner(e) {
  const name = e.kind === "enemy" ? e.name : prof(e.uid).name;
  const v = prompt(
    style().rollLabel + " for " + name,
    e.base != null ? e.base : e.roll,
  );
  if (v === null) return;
  const roll = cleanRoll(v);
  if (roll === null) return;
  if (!rollMode()) return;
  W(
    e.kind === "enemy"
      ? { ["init/enemies/" + e.key + "/roll"]: roll }
      : { ["rolls/" + e.uid]: roll },
  );
}
