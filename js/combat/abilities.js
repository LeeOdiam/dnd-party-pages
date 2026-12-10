/* A monster's limited abilities, on the DM's enemy rows: "⚡ Fire Breath" (Recharge 5–6) and
   "🛡️ Legendary Resistance 3/3" (3/Day). Tap one to use it. At the start of the monster's turn the app
   rolls the d6 for anything that recharges and says what came back.
   The abilities come from the monster list; uses spent are DM-only: secrets/<code>/abil/<key>/<i>. */
import { monsterOfKey } from "./bestiary.js";
import { entOf } from "./styles/common.js";
import { WR, quiet } from "../core/db.js";
import { h, toast } from "../core/dom.js";
import { R, S, dmView, sec } from "../core/state.js";
import { U } from "../core/undo.js";
import { rollDie } from "../core/util.js";

const spent = (key, i) => (sec("abil")[key] || {})[i] || 0;
const path = (key, i) => "secrets/" + S.code + "/abil/" + key + "/" + i;
const range = (r) => (r < 6 ? r + "–6" : "6");

// v: the enemy as the DM sees it ({ key, name })
export function abilityChips(v) {
  const m = monsterOfKey(v.key, v.name);
  if (!m || !m.abil) return null;
  return h(
    "div",
    { class: "chips" },
    m.abil.map((a, i) => {
      const n = spent(v.key, i),
        out = a.r ? n > 0 : n >= a.u;
      return h(
        "button",
        {
          class: "chip abil" + (out ? " spent" : ""),
          title: a.r
            ? "Recharge " +
              range(a.r) +
              (n ? ": used. Tap if it’s back." : ": tap when it’s used.")
            : a.u + " a day: tap when one is used.",
          onclick: () => useAbility(v, i),
        },
        a.r
          ? (n ? "⏳ " : "⚡ ") + a.n + (n ? " (" + range(a.r) + ")" : "")
          : "🛡️ " + a.n + " " + Math.max(0, a.u - n) + "/" + a.u,
      );
    }),
  );
}

export const useAbility = U(
  (v, i) =>
    "Use " +
    ((((monsterOfKey(v.key, v.name) || {}).abil || [])[i] || {}).n ||
      "ability"),
  (v, i) => {
    const m = monsterOfKey(v.key, v.name),
      a = m && m.abil && m.abil[i];
    if (!a) return;
    const n = spent(v.key, i);
    let next, msg;
    if (a.r) {
      next = n ? 0 : 1;
      msg = n
        ? a.n + " is ready again"
        : a.n +
          " used: rolls to recharge (" +
          range(a.r) +
          ") at the start of its turn";
    } else if (n >= a.u) {
      next = 0;
      msg = a.n + " back to " + a.u + "/" + a.u;
    } else {
      next = n + 1;
      msg = a.n + ": " + (a.u - next) + " left";
    }
    WR({ [path(v.key, i)]: next || null })
      .then(() => toast(msg))
      .catch(quiet);
  },
);

// the d6 for each used Recharge ability, at the start of that monster's turn
export function rechargeAtTurnStart(id) {
  const t = id && entOf(id);
  if (!t || !t.startsWith("e_")) return;
  const key = t.slice(2),
    e = ((R().init || {}).enemies || {})[key];
  if (!e) return;
  const v = dmView({ key, ...e }),
    m = monsterOfKey(key, v.name);
  if (!m || !m.abil) return;
  const upd = {},
    msgs = [];
  m.abil.forEach((a, i) => {
    if (!a.r || !spent(key, i)) return;
    const d = rollDie(6);
    if (d >= a.r) {
      upd[path(key, i)] = null;
      msgs.push("⚡ " + a.n + " recharged (rolled " + d + ")");
    } else
      msgs.push(
        "⏳ " + a.n + " not back (rolled " + d + ", needs " + a.r + "+)",
      );
  });
  if (!msgs.length) return;
  if (Object.keys(upd).length) WR(upd).catch(quiet);
  setTimeout(() => toast(v.name + ": " + msgs.join(" · ")), 300); // after the turn's own message
}

// from renderDM: once each time the turn moves on (not when the page loads or the DM opens another room)
let lastTurn, lastRoom;
export function watchTurns() {
  const I = R().init || {};
  const now = I.active ? I.currentId + "|" + (I.round || 1) : null;
  if (lastRoom === S.code && now && now !== lastTurn)
    rechargeAtTurnStart(I.currentId);
  lastRoom = S.code;
  lastTurn = now;
}
