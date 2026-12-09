/* Shared pieces of the turn styles: per-creature choices (stored at speed/<id>) and buttons for them. */
import { W, quiet } from "../../core/db.js";
import { h } from "../../core/dom.js";
import { R } from "../../core/state.js";

export const speedOf = (id) => (R().speed || {})[id] || null;

export const entOf = (id) => id.replace(/~s$/, "");

export function choiceButtons(id, map, onPick) {
  const cur = speedOf(id);
  return h(
    "div",
    { class: "actions" },
    ...Object.entries(map).map(([k, v]) =>
      h(
        "button",
        {
          class: "btn-small" + (cur === k ? " btn-gold" : ""),
          onclick: () => onPick(k),
        },
        v.icon + " " + v.label,
      ),
    ),
  );
}

export const setSpeed = (id, v) => W({ ["speed/" + id]: v }).catch(quiet);
