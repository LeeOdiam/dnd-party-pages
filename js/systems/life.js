/* Health state, summary and panel for every game except D&D (dispatches to the game files). */
import {
  canEditConds,
  condChips,
  toggleReaction,
} from "../conditions/conditions.js";
import { confirmTap, h } from "../core/dom.js";
import { R, isDM, meUid, phpOf, prof } from "../core/state.js";
import { openCharacter } from "../rooms/character.js";
import { setLife } from "./hp.js";
import { SYS, feature } from "./index.js";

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
          "🆕 Create a new character",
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
