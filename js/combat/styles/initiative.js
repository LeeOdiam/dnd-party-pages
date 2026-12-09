/* Rolled initiative: d20 + bonus (D&D, Pathfinder) or d10 + REF (Cyberpunk RED). Highest goes first. */
import { SYS } from "../../systems/index.js";

export const initiativeStyle = {
  id: "initiative",
  title: "Initiative",
  usesRolls: true,
  rollLabel: "Initiative",
  rollRow: {
    placeholder: "Your roll",
    bonus: true,
    note: (n) => "Your roll: " + n,
  },
  ask: ({ I, myRoll }) => !!I.rollcall && typeof myRoll !== "number",
  askText: (g) => "🎲 The " + g + " wants your initiative roll",
  askLabel: "📣 Ask for rolls",
  waitingText: "rolls…",
  enemyForm: { bonus: "Bonus", roll: "Init 🎲" },
  enemyHint: () =>
    (SYS().initDie || 20) === 20
      ? null
      : "Leave <b>Init</b> blank and the app rolls d" +
        SYS().initDie +
        " + bonus (REF) for each enemy. HP can be a number or dice like <b>2d6+3</b>. Only you see HP. You can add enemies at any time.",
};
