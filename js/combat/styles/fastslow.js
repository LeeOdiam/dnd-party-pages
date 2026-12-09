/* Cosmere: every round, each player picks a fast turn (2 actions, before the enemies) or a slow turn (3 actions, after them).
   The round can only start once every player has answered. A boss gets both a fast and a slow turn. */
import { initList } from "../order.js";
import { choiceButtons, setSpeed, speedOf } from "./common.js";
import { turnBookkeeping } from "../turns.js";
import { W, quiet } from "../../core/db.js";
import { h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { R, prof } from "../../core/state.js";
import { SYS } from "../../systems/index.js";
import { lifeState } from "../../systems/life.js";

export const SPEEDS = {
  fast: { icon: "⚡", label: "Fast" },
  slow: { icon: "🐢", label: "Slow" },
};

// players who still have to choose this round (dead characters don't)
export function pickersMissing() {
  return initList()
    .filter(
      (e) =>
        e.kind === "player" && !speedOf(e.id) && lifeState(e.uid) !== "dead",
    )
    .map((e) => e.uid);
}

// while true, the round hasn't started: everyone is choosing
export const picking = () =>
  SYS().turn === "fastslow" && !!(R().init || {}).picking;

export function startPickedRound() {
  const I = R().init || {},
    L = initList();
  if (!L.length) return;
  const miss = pickersMissing();
  if (miss.length)
    return toast(
      "Still waiting for " +
        miss.map((u) => prof(u).name).join(", ") +
        " to choose fast or slow.",
    );
  const upd = {
      "init/picking": null,
      "init/currentId": L[0].id,
      "init/rollcall": false,
    },
    notes = [];
  turnBookkeeping(null, L[0].id, false, upd, notes);
  W(upd)
    .then(() => {
      logEvent("▶ Round " + (I.round || 1) + " begins");
      notes.forEach((n) => logEvent(n));
    })
    .catch(quiet);
}

export const fastslowStyle = {
  id: "fastslow",
  title: "Turn order",
  usesRolls: false,
  resetEachRound: true,
  order(entries) {
    const all = Object.values(entries),
      nm = (e) => (e.kind === "enemy" ? e.name : prof(e.uid).name) || "";
    const byName = (a, b) => nm(a).localeCompare(nm(b));
    const pc = all.filter((e) => e.kind === "player"),
      npc = all.filter((e) => e.kind === "enemy");
    const pSpeed = (e) => speedOf(e.id) || "fast"; // undecided players sit with the fast group
    return [
      ...pc.filter((e) => pSpeed(e) === "fast").sort(byName),
      ...npc.filter((e) => e.boss || speedOf(e.id) === "fast").sort(byName),
      ...pc.filter((e) => pSpeed(e) === "slow").sort(byName),
      ...npc.filter((e) => !e.boss && speedOf(e.id) !== "fast").sort(byName),
      ...npc
        .filter((e) => e.boss)
        .sort(byName)
        .map((e) => Object.assign({}, e, { id: e.id + "~s", bossSlow: true })),
    ];
  },
  rollRow: null,
  playerPicker(uid, I) {
    const note = (t) =>
        h(
          "div",
          { class: "muted", style: "font-size:13px;margin-top:10px" },
          t,
        ),
      sp = speedOf("p_" + uid);
    if (!I.active || picking())
      return [
        note(
          "This round, take a fast turn (2 actions, before the enemies) or a slow turn (3 actions, after them)?" +
            (picking() ? " The round starts once everyone has chosen." : ""),
        ),
        choiceButtons("p_" + uid, SPEEDS, (k) => setSpeed("p_" + uid, k)),
      ];
    return [
      note(
        sp
          ? "This round you\u2019re taking a " +
              SPEEDS[sp].label.toLowerCase() +
              " turn."
          : "",
      ),
    ];
  },
  row(e, { dm, mine, enemy, I }) {
    if (e.boss) return null;
    const cur = speedOf(e.id) || (enemy ? "slow" : null);
    return {
      control:
        dm || (mine && (!I.active || picking()))
          ? h(
              "button",
              {
                class: "roll",
                title: "Fast or slow",
                onclick: () => setSpeed(e.id, cur === "fast" ? "slow" : "fast"),
              },
              cur ? SPEEDS[cur].icon : "❔",
            )
          : h("div", { class: "roll" }, cur ? SPEEDS[cur].icon : "❔"),
    };
  },
  ask: ({ I, choice, state }) =>
    (picking() || !!I.rollcall) && !choice && state !== "dead",
  askText: (g) => "🎲 The " + g + " wants to know: fast or slow?",
  askLabel: null,
  waitingText: "fast/slow picks…",
  roundText: (I) =>
    picking()
      ? "Round " + (I.round || 1) + " · choosing"
      : I.active
        ? "Round " + (I.round || 1)
        : "",
  dmControls(I) {
    if (!picking()) return null;
    const miss = pickersMissing();
    return {
      next: miss.length
        ? "⏳ Waiting for picks (" + miss.length + ")"
        : "▶ Start round " + (I.round || 1),
      nextDisabled: !!miss.length,
      prevDisabled: true,
      round: "Round " + (I.round || 1) + " · fast or slow?",
      panel: h(
        "div",
        { class: "banner ask on", style: "margin:0 0 8px" },
        miss.length
          ? "⏳ Waiting for " +
              miss.map((u) => prof(u).name).join(", ") +
              " to choose fast or slow. Set enemies with ⚡/🐢 meanwhile. (For someone who isn\u2019t answering, tap the ❔ on their row.)"
          : "✅ Everyone has chosen. Set any enemies, then start the round.",
      ),
    };
  },
  // nobody acts until everyone has picked
  start(upd) {
    upd["init/currentId"] = null;
    upd["init/picking"] = true;
  },
  next() {
    if (!picking()) return false;
    startPickedRound();
    return true;
  },
  onWrap(I, round) {
    const upd = {
        "init/currentId": null,
        "init/round": round,
        "init/picking": true,
      },
      notes = [];
    turnBookkeeping(I.currentId, null, true, upd, notes);
    W(upd)
      .then(() => {
        logEvent("— Round " + round + ": fast or slow? —");
        notes.forEach((n) => logEvent(n));
        if (notes.length) toast(notes.join(" · "));
      })
      .catch(quiet);
    return true;
  },
  canPrev(I, L) {
    if (picking()) return false;
    if (L.findIndex((e) => e.id === I.currentId) === 0) {
      toast("That\u2019s the first turn of the round.");
      return false;
    }
    return true;
  },
  enemyForm: { boss: true, fixedZero: true },
  enemyHint: () =>
    "Each round, tap ⚡/🐢 on an enemy row to choose a fast or slow turn (enemies default to slow). A <b>boss</b> takes both a fast and a slow turn. Only you see HP.",
};
