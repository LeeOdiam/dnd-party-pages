/* The DM's round reminders: "Round 3: reinforcements arrive". Set them before or during a fight; when
   that round starts they show at the top of the DM's turn list until ticked off. DM-only
   (secrets/<code>/notes/<id>), and they go when combat ends, with the rest of the fight's secrets.
   Only for turn styles with rounds (not Daggerheart's spotlight). */
import { style } from "./styles/index.js";
import { WR, quiet } from "../core/db.js";
import { buzz, h, refreshSheet, toast } from "../core/dom.js";
import { R, S, sec } from "../core/state.js";
import { randKey } from "../core/util.js";

const path = (id) => "secrets/" + S.code + "/notes/" + id;
const list = () =>
  Object.entries(sec("notes"))
    .map(([id, n]) => ({ id, ...n }))
    .sort((a, b) => a.round - b.round || a.text.localeCompare(b.text));

export const remindersOn = () => style().rounds !== false;

export function remindersSheet() {
  const wrap = h("div"),
    I = R().init || {},
    round = h("input", {
      type: "number",
      inputmode: "numeric",
      min: "1",
      max: "999",
      placeholder: "Round",
      style: "flex:0 0 90px",
      "data-keep": "note-round",
    }),
    text = h("input", {
      maxlength: "120",
      placeholder: "e.g. Reinforcements arrive",
      "data-keep": "note-text",
    });
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Shown at the top of your turn list when that round starts. Only you see them; they’re cleared when combat ends." +
        (I.active ? " It’s round " + (I.round || 1) + " now." : ""),
    ),
    h(
      "div",
      { class: "row" },
      round,
      text,
      h(
        "button",
        {
          class: "btn-gold",
          style: "flex:0 0 auto",
          onclick: () => {
            const r = Math.round(Number(round.value)),
              t = text.value.trim().slice(0, 120);
            if (!(r >= 1 && r <= 999)) return toast("Which round? (1 or more)");
            if (!t) return toast("What should it remind you of?");
            WR({ [path(randKey())]: { round: r, text: t } })
              .then(() => {
                round.value = "";
                text.value = "";
                refreshSheet();
              })
              .catch(quiet);
          },
        },
        "Add",
      ),
    ),
  );
  const l = list();
  if (!l.length)
    wrap.append(
      h(
        "div",
        { class: "empty", style: "margin-top:8px" },
        "No reminders yet.",
      ),
    );
  l.forEach((n) =>
    wrap.append(
      h(
        "div",
        {
          class: "item",
          style: "margin-top:6px" + (n.done ? ";opacity:.55" : ""),
        },
        h("div", { class: "roll" }, "R" + n.round),
        h("div", { class: "name" }, n.text + (n.done ? " ✓" : "")),
        h(
          "button",
          {
            class: "iconbtn",
            title: "Delete",
            onclick: () => WR({ [path(n.id)]: null }).catch(quiet),
          },
          "✕",
        ),
      ),
    ),
  );
  return wrap;
}

// at the top of the DM's turn list: this round's reminders, until ticked off
const seen = new Set();
export function renderReminders(el) {
  const I = R().init || {};
  const due =
    I.active && remindersOn()
      ? list().filter((n) => n.round === (I.round || 1) && !n.done)
      : [];
  el.replaceChildren(
    ...due.map((n) => {
      if (!seen.has(n.id)) {
        seen.add(n.id);
        buzz([60, 40, 60]);
      }
      return h(
        "div",
        { class: "banner remind" },
        h("span", { style: "flex:1" }, "⏰ Round " + n.round + ": " + n.text),
        h(
          "button",
          {
            class: "btn-small",
            onclick: () => WR({ [path(n.id) + "/done"]: true }).catch(quiet),
          },
          "Done",
        ),
      );
    }),
  );
}
