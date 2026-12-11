/* Health state, summary and panel for every game except D&D (dispatches to the game files). */
import {
  canEditConds,
  condChips,
  toggleReaction,
} from "../combat/conditions.js";
import { defenseRow } from "../combat/defense.js";
import { passivesRow } from "../combat/passives.js";
import { confirmTap, h } from "../core/dom.js";
import { R, S, inUids, isDM, meUid, phpOf, prof } from "../core/state.js";
import { openCharacter } from "../rooms/character.js";
import { extra } from "../screens/minimal.js";
import { setLife } from "./hp.js";
import { SYS, feature } from "./index.js";
import { trackersRow } from "./trackers.js";
import { levelRow } from "./widgets.js";
import { xpRow } from "./xp.js";

/* ---------- shared: dead box for non-D&D systems ---------- */
export function deadBox(uid, wrap, permanent) {
  const self = uid === meUid();
  wrap.append(
    h(
      "div",
      { class: "deathbox dead" },
      h(
        "b",
        {},
        "💀 " +
          (self ? "Your character has died" : prof(uid).name + " has died"),
      ),
      h(
        "div",
        { class: "muted", style: "font-size:13px" },
        permanent
          ? "In this game that’s usually permanent."
          : "Only something extraordinary brings them back.",
      ),
    ),
  );
  if (isDM() || self)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-green",
            onclick: () =>
              setLife(uid, undefined, null, prof(uid).name + " is back."),
          },
          "✨ Bring back",
        ),
      ),
    );
  if (self)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-gold", onclick: () => openCharacter(true) },
          "🔄 Choose another character",
        ),
      ),
    );
}

/* ---------- the current game's health rules ---------- */
export const currentHealth = () => SYS().health;
export const lifeState = (uid) => currentHealth().state(uid);
export const lifeSummary = (uid, showHP) =>
  currentHealth().summary(uid, showHP);
export const statusPanel = (uid) => currentHealth().panel(uid);
export const lifePhrase = (prev, death) => currentHealth().phrase(prev, death);
export const turnBanner = (st) => currentHealth().turnBanner(st);

/* On the GM's phone, after every room change: a player who has just gone down to dying during combat
   (whoever recorded it) is passed to the game's health.knockedOut, if it has one (Pathfinder moves their
   initiative). Only changes seen while the GM is watching count: opening the room or reloading never does. */
let lastStates = null,
  lastRoom = null;
export function watchKnockouts() {
  const ko = currentHealth().knockedOut;
  if (!ko) {
    lastStates = null;
    return;
  }
  const now = {};
  for (const uid of inUids()) now[uid] = lifeState(uid);
  const before = lastRoom === S.code ? lastStates : null;
  // remembered first: the game's own write comes straight back here
  lastStates = now;
  lastRoom = S.code;
  if (!before || !(R().init || {}).active) return;
  for (const [uid, st] of Object.entries(now))
    if (st === "dying" && (before[uid] === "ok" || before[uid] === "stable"))
      ko(uid);
}

// HP bar for list rows (games that track plain HP)
export function hpSummary(uid, showHP) {
  const hp = phpOf(uid);
  if (!showHP || !hp) return null;
  const pct = Math.max(0, Math.min(1, hp.cur / hp.max)),
    bar = h("i", { class: pct <= 0.25 ? "low" : pct <= 0.5 ? "mid" : "" });
  bar.style.width = pct * 100 + "%";
  return h(
    "span",
    { class: "life" },
    "❤️ " + hp.cur + " / " + hp.max,
    h("span", { class: "hpbar" }, bar),
  );
}
export const lifeLabel = (t, bad) =>
  h("span", { class: "life" + (bad ? " bad" : "") }, t);

// the status panel every game except D&D uses: the game fills in the top, then conditions etc.
export function standardPanel(uid, fill) {
  const wrap = h("div", { class: "status-panel" });
  fill(uid, wrap);
  // AC / Evasion, and passives (the games that have them)
  // (level, AC, passives, XP and trackers wait behind More in minimal view: screens/minimal.js)
  const lv = extra(levelRow(uid)),
    ac = extra(defenseRow(uid)),
    pv = extra(passivesRow(uid));
  if (lv) wrap.append(lv);
  const xr = extra(xpRow(uid));
  if (xr) wrap.append(xr);
  if (ac) wrap.append(ac);
  if (pv) wrap.append(pv);
  const chips = condChips("p_" + uid, canEditConds("p_" + uid), prof(uid).name);
  if (chips) wrap.append(h("div", { style: "margin-top:8px" }, chips));
  if (isDM() && lifeState(uid) !== "dead")
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: (ev) =>
              confirmTap(ev.currentTarget, "Tap again: mark dead", () =>
                setLife(
                  uid,
                  undefined,
                  { dead: true },
                  prof(uid).name + " has died.",
                ),
              ),
          },
          "Mark as dead",
        ),
      ),
    );
  if (
    feature("reaction") &&
    lifeState(uid) !== "dead" &&
    canEditConds("p_" + uid)
  ) {
    const used = !!(R().react || {})["p_" + uid];
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small" + (used ? "" : " btn-ghost"),
            onclick: () => toggleReaction("p_" + uid),
          },
          used ? "⤾ Reaction used (tap to undo)" : "⤾ Use my reaction",
        ),
      ),
    );
  }
  // spell slots and counters (this player and the DM)
  const tk = extra(trackersRow(uid));
  if (tk) wrap.append(tk);
  return wrap;
}

/* ---------- log phrases, turn banners, pools ---------- */
export function genericPhrase(prev, death) {
  if (death === undefined) return null;
  if (death === null)
    return prev === "dead"
      ? "✨ was brought back"
      : prev === "ok"
        ? null
        : "💪 is back up";
  if (death.dead) return "💀 has died";
  if (death.torpor) return "⚰️ has fallen into torpor";
  if (typeof death.dying === "number")
    return (
      "💀 is dying " +
      death.dying +
      (death.last ? " (rolled " + death.last + ")" : "")
    );
  if (death.dying === true) return "💀 is dying";
  if (death.pen != null && death.last)
    return "🎲 made a death save (rolled " + death.last + ")";
  if (prev === "ok" && (death.down || death.pen != null)) return "💀 is down";
  return null;
}

// "it's your turn" banner: games pass their own text for dying / unconscious
export function downText(st, words = {}) {
  if (st === "dead") return "💀 Your character has died";
  if (st === "dying") return words.dying || "💀 You’re down";
  if (st === "stable") return words.stable || "💤 You’re unconscious";
  return "⚔️ It’s your turn!";
}
