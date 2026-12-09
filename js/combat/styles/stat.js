/* Call of Cthulhu: highest DEX acts first; a readied firearm adds 50. */
import { setSpeed, speedOf } from "./common.js";
import { h } from "../../core/dom.js";

export const statStyle = {
  id: "stat",
  title: "Turn order (DEX)",
  usesRolls: true,
  rollLabel: "DEX",
  rollBonus: (id) => (speedOf(id) === "gun" ? 50 : 0),
  rollRow: {
    placeholder: "Your DEX",
    bonus: false,
    min: 1,
    note: (n) => "Your DEX: " + n,
  },
  playerPicker(uid) {
    const sp = speedOf("p_" + uid);
    return [
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small" + (sp === "gun" ? " btn-gold" : ""),
            onclick: () => setSpeed("p_" + uid, sp === "gun" ? null : "gun"),
          },
          sp === "gun"
            ? "🔫 Firearm readied (+50) ✓"
            : "🔫 I have a firearm readied (+50)",
        ),
      ),
    ];
  },
  row(e, { dm }) {
    const id = e.id,
      sp = speedOf(id);
    if (dm)
      return {
        control: h(
          "button",
          {
            class: "iconbtn" + (sp === "gun" ? " btn-gold" : ""),
            title: "Firearm readied (+50)",
            onclick: () => setSpeed(id, sp === "gun" ? null : "gun"),
          },
          "🔫",
        ),
      };
    return sp === "gun" ? { name: [h("span", { class: "tag" }, "🔫")] } : null;
  },
  ask: ({ I, myRoll }) => !!I.rollcall && typeof myRoll !== "number",
  askText: (g) => "🎲 The " + g + " wants your DEX",
  askLabel: "📣 Ask for DEX",
  waitingText: "DEX…",
  enemyForm: { roll: "DEX", needRoll: "Type the enemy’s DEX." },
  enemyHint: () =>
    "Type each enemy’s <b>DEX</b>: higher DEX acts first. Tap 🔫 on a row when it has a firearm readied (+50). Only you see HP.",
};
