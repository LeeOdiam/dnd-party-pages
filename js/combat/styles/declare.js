/* Vampire: The Masquerade: each round everyone declares what they're doing. Close combat goes first,
   then ranged, then starting a fight, then everything else. Ties go to higher Dex + Wits. */
import { choiceButtons, setSpeed, speedOf } from "./common.js";
import { h } from "../../core/dom.js";
import { prof } from "../../core/state.js";

export const INTENTS = {
  close: { icon: "🗡️", label: "Close combat", n: 0 },
  ranged: { icon: "🔫", label: "Ranged", n: 1 },
  start: { icon: "🏃", label: "Starting a fight", n: 2 },
  other: { icon: "💬", label: "Something else", n: 3 },
};

export const declareStyle = {
  id: "declare",
  title: "Turn order",
  usesRolls: false,
  resetEachRound: true,
  order(entries) {
    const nm = (e) => (e.kind === "enemy" ? e.name : prof(e.uid).name) || "";
    const n = (e) => (INTENTS[speedOf(e.id)] || INTENTS.other).n;
    return Object.values(entries).sort(
      (a, b) =>
        n(a) - n(b) ||
        (b.roll || 0) - (a.roll || 0) ||
        nm(a).localeCompare(nm(b)),
    );
  },
  rollRow: {
    placeholder: "Dex + Wits (for ties)",
    bonus: false,
    note: (n) => "Tiebreak: " + n,
  },
  playerPicker: (uid) => [
    h(
      "div",
      { class: "muted", style: "font-size:13px;margin-top:10px" },
      "What will you do this turn? Close combat goes first, then ranged, then starting a fight, then everything else.",
    ),
    choiceButtons("p_" + uid, INTENTS, (k) => setSpeed("p_" + uid, k)),
  ],
  row(e, { dm, mine }) {
    const keys = Object.keys(INTENTS),
      sp = speedOf(e.id),
      cur = INTENTS[sp] ? sp : null;
    return {
      control:
        dm || mine
          ? h(
              "button",
              {
                class: "roll",
                title:
                  (cur ? INTENTS[cur].label : "Not chosen") +
                  ". Tap to change.",
                onclick: () =>
                  setSpeed(e.id, keys[(keys.indexOf(cur) + 1) % keys.length]),
              },
              cur ? INTENTS[cur].icon : "❔",
            )
          : h(
              "div",
              { class: "roll", title: cur ? INTENTS[cur].label : "" },
              cur ? INTENTS[cur].icon : "❔",
            ),
    };
  },
  ask: ({ I, choice }) => !!I.rollcall && !choice,
  askText: (g) => "🎲 The " + g + " wants to know what you’ll do",
  askLabel: "📣 Ask what they’ll do",
  waitingText: "actions…",
  enemyForm: { bonus: "Dex+Wits" },
  enemyHint: () =>
    "Each round, tap the icon on a row to set what it’s doing: 🗡️ close combat, 🔫 ranged, 🏃 starting a fight, 💬 something else. Ties go to higher Dex+Wits. For HP, type <b>s6</b> for superficial damage (halved). Only you see HP.",
};
