/* Surprise (D&D, the profile's features.surprise). Before combat the DM ticks who's surprised (😮 Surprise).
   What it does follows the room's rules (meta/edition; a room with both: the DM picks in the sheet):
   - 2014: a surprised creature can't move or act on its first turn, and has no reaction until that turn ends.
     Starting combat marks their reaction used; in round 1 Next skips them (and gives the reaction back).
   - 2024: a surprised creature rolls initiative with disadvantage. Players' Roll for me rolls twice and keeps the
     lower (and the roll request says so); a player who had rolled already rolls again. Enemies are rolled again
     when combat starts and keep the lower (from their bonus: secrets/<code>/ibonus, else the monster list's).
   Kept in init/surprised/<p_uid|e_key> and init/surprise (the rule). Starting combat (turns.js) uses them. */
import { monsterOfKey } from "./bestiary.js";
import { W, quiet } from "../core/db.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import {
  R,
  S,
  dmView,
  entityName,
  inUids,
  meUid,
  prof,
  sec,
} from "../core/state.js";
import { U } from "../core/undo.js";
import { rollDie, store } from "../core/util.js";
import { feature, roomEdition } from "../systems/index.js";

export const surprisedMap = () => (R().init || {}).surprised || {};
export const surprised = (id) => !!surprisedMap()[id];

// the rule in play: the room's rules, else what the DM picked, else the monster list's switch
export function surpriseRule() {
  return (
    roomEdition() ||
    (R().init || {}).surprise ||
    store.get("pq.bestiaryEd.dnd5e", "2024")
  );
}

export const RULE_TEXT = {
  2014: "A surprised creature can't move or act on its first turn, and has no reaction until that turn ends. Next skips their turn in round 1.",
  2024: "A surprised creature rolls initiative with disadvantage: Roll for me rolls twice and keeps the lower, and enemies are rolled again when combat starts.",
};

// for players: what being surprised means for them right now (null if they aren't)
export function surpriseNote(uid) {
  if (!feature("surprise") || !surprised("p_" + uid)) return null;
  const I = R().init || {};
  if (surpriseRule() === "2024")
    return I.active
      ? null
      : "😮 You're surprised: roll initiative with disadvantage (Roll for me rolls twice and keeps the lower).";
  return I.active
    ? "😮 You're surprised: no move or action on your first turn, and no reaction until it's over."
    : "😮 You're surprised: you'll lose your first turn when combat starts.";
}

// the tag on a turn-list row
export function surpriseTag(id) {
  if (!feature("surprise") || !surprised(id)) return null;
  const I = R().init || {};
  return h(
    "span",
    { class: "tag surprised" },
    surpriseRule() === "2014" && I.active
      ? "😮 loses first turn"
      : "😮 surprised",
  );
}

// a player's initiative die when surprised under the 2024 rules: two, the lower kept
export function surprisedRoll(sides) {
  const I = R().init || {};
  if (
    I.active ||
    !feature("surprise") ||
    surpriseRule() !== "2024" ||
    !surprised("p_" + meUid())
  )
    return null;
  const a = rollDie(sides),
    b = rollDie(sides);
  return {
    d: Math.min(a, b),
    note: a + " and " + b + ", surprised: the lower",
  };
}

// an enemy's initiative bonus: the one it was added with, else its monster's from the list
function initBonus(key, name) {
  const b = sec("ibonus")[key];
  if (typeof b === "number") return b;
  const m = monsterOfKey(key, name);
  return m && m.fill && typeof m.fill.bonus === "number" ? m.fill.bonus : null;
}

/* Starting combat (turns.js dmStartInner). Adds to `upd` (room paths) and `notes`, and returns the enemies'
   new rolls ({ e_key: roll }) for the order. 2024: surprised enemies rolled again, the lower kept. */
export function surpriseRolls(upd, notes) {
  const map = surprisedMap(),
    adj = {};
  if (!feature("surprise") || !Object.keys(map).length) return adj;
  if (surpriseRule() !== "2024") return adj;
  for (const [k, e] of Object.entries((R().init || {}).enemies || {})) {
    if (!map["e_" + k] || e.lair || typeof e.roll !== "number") continue;
    const b = initBonus(k, dmView({ key: k, ...e }).name);
    if (b == null) {
      notes.push(
        "😮 " + e.name + ": its bonus isn't known, so set its roll yourself",
      );
      continue;
    }
    const again = Math.max(-20, Math.min(99, rollDie(20) + b));
    if (again < e.roll) {
      adj["e_" + k] = again;
      upd["init/enemies/" + k + "/roll"] = again;
    }
  }
  return adj;
}

/* 2014: who loses their first turn. In round 1, from index i of the order L, skips the surprised (their flag goes
   and their reaction comes back) and returns the index of who acts; L.length if everyone left is surprised. */
export function skipSurprised(L, i, upd, notes) {
  if (!feature("surprise") || surpriseRule() !== "2014") return i;
  const map = surprisedMap();
  while (i < L.length && map[L[i].id]) {
    upd["init/surprised/" + L[i].id] = null;
    upd["react/" + L[i].id] = null;
    if (!L[i].lair)
      notes.push(
        "😮 " + entityName(L[i].id) + " is surprised and loses their turn",
      );
    i++;
  }
  return i;
}

/* ---------- the DM's sheet ---------- */
let pick = null; // the ticks while the sheet is open: { id: true }, and the rule picked (both rule sets)

export function openSurprise() {
  pick = { ids: { ...surprisedMap() }, rule: surpriseRule() };
  openSheet("😮 Surprise", surpriseSheet);
}

function who() {
  const dm = S.meta && S.meta.dm,
    out = [];
  for (const uid of inUids())
    if (uid !== dm) out.push({ id: "p_" + uid, name: prof(uid).name, uid });
  for (const [k, e] of Object.entries((R().init || {}).enemies || {}))
    if (!e.lair)
      out.push({
        id: "e_" + k,
        name: dmView({ key: k, ...e }).name,
        enemy: true,
      });
  return out;
}

const save = U("Surprise", () => {
  const ids = Object.keys(pick.ids).filter((k) => pick.ids[k]),
    rule = roomEdition() || pick.rule,
    before = surprisedMap(),
    rolls = R().rolls || {},
    upd = {
      "init/surprised": ids.length
        ? Object.fromEntries(ids.map((k) => [k, true]))
        : null,
    };
  if (!roomEdition()) upd["init/surprise"] = rule;
  // 2024: a player newly surprised who rolled already rolls again, with disadvantage
  const again = [];
  if (rule === "2024")
    for (const id of ids)
      if (
        id.startsWith("p_") &&
        !before[id] &&
        typeof rolls[id.slice(2)] === "number"
      ) {
        upd["rolls/" + id.slice(2)] = null;
        again.push(prof(id.slice(2)).name);
      }
  if (again.length) upd["init/rollcall"] = true;
  W(upd)
    .then(() => {
      closeSheet();
      toast(
        ids.length
          ? "😮 " +
              ids.length +
              " surprised" +
              (again.length
                ? ". " +
                  again.join(", ") +
                  " will roll again with disadvantage."
                : "")
          : "No one is surprised",
      );
      if (ids.length)
        logEvent(
          "😮 Surprised: " +
            ids
              .filter(
                (id) =>
                  id.startsWith("p_") ||
                  ((R().init || {}).enemies || {})[id.slice(2)],
              )
              .map((id) => entityName(id))
              .join(", "),
        );
    })
    .catch(quiet);
});

function surpriseSheet() {
  const wrap = h("div"),
    fixed = roomEdition(),
    list = who();
  if (fixed)
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        h("b", {}, fixed + " rules: "),
        RULE_TEXT[fixed],
      ),
    );
  else
    wrap.append(
      h(
        "div",
        { class: "seg", id: "surpriseRule" },
        ["2024", "2014"].map((r) =>
          h(
            "button",
            {
              type: "button",
              class: "btn-small" + (pick.rule === r ? " on" : ""),
              "aria-pressed": pick.rule === r ? "true" : "false",
              onclick: () => {
                pick.rule = r;
                refreshSheet();
              },
            },
            r + " rules",
          ),
        ),
      ),
      h("p", { class: "muted", style: "font-size:13px" }, RULE_TEXT[pick.rule]),
    );
  if (!list.length)
    wrap.append(h("div", { class: "empty" }, "No one here yet."));
  list.forEach((t) =>
    wrap.append(
      h(
        "label",
        { class: "check surprise-pick", "data-t": t.id },
        h("input", {
          type: "checkbox",
          checked: !!pick.ids[t.id],
          onchange: (ev) => (pick.ids[t.id] = ev.target.checked),
        }),
        " " + (t.enemy ? "👹 " : "🧙 ") + t.name,
      ),
    ),
  );
  wrap.append(
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          class: "btn-small btn-ghost",
          onclick: () => {
            pick.ids = {};
            refreshSheet();
          },
        },
        "Nobody",
      ),
      h(
        "button",
        { class: "btn-gold", id: "surpriseSave", onclick: save },
        "Save",
      ),
    ),
  );
  return wrap;
}
