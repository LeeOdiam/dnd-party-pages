/* The room's rule set, for games that come in more than one (D&D 5e: 2014, 2024, or both): 📘 Rules on the DM's
   screen. The room creator picks it with the game; the DM can change it later (meta/edition, none: both).
   It decides the monster list, difficulty and the encounter generator, surprise, the lair action button and the
   Exhaustion text. Characters stay as they are. */
import { W, quiet } from "../core/db.js";
import { closeSheet, h, openSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { S } from "../core/state.js";
import { U } from "../core/undo.js";
import { SYS, gameLabel, roomEdition } from "../systems/index.js";

// "2024", "2014" or "2014 + 2024", for the button
export function rulesShort() {
  const eds = SYS().editions || [],
    ed = eds.find((e) => (e.id || null) === roomEdition());
  return ed ? ed.label : "";
}

const WHAT = {
  2024: "2024 monsters only, 2024 difficulty budgets, surprise gives disadvantage on initiative, no lair actions at initiative 20.",
  2014: "2014 monsters only, 2014 difficulty with the monster-count multiplier, the surprised lose their first turn, lair actions.",
  both: "Monsters from both books (the switch in the monster list picks, and difficulty follows it); you pick the surprise rule each time.",
};

const setRules = U("Rules", (id) => {
  W({ "meta/edition": id || null })
    .then(() => {
      closeSheet();
      const label = gameLabel({ ...(S.meta || {}), edition: id || null });
      toast("📘 Rules: " + label);
      logEvent("📘 Rules: " + label);
    })
    .catch(quiet);
});

export function openRules() {
  openSheet("📘 Rules", () => {
    const wrap = h("div"),
      now = roomEdition();
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        "Which rules this room plays by. Characters stay as they are.",
      ),
    );
    for (const ed of SYS().editions || [])
      wrap.append(
        h(
          "button",
          {
            class: "rulepick" + ((ed.id || null) === now ? " on" : ""),
            "data-ed": ed.id || "both",
            onclick: () =>
              (ed.id || null) === now ? closeSheet() : setRules(ed.id),
          },
          h("b", {}, SYS().name + " (" + ed.label + ")"),
          h("small", {}, WHAT[ed.id || "both"]),
        ),
      );
    return wrap;
  });
}
