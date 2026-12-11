/* Saved encounters (kept on the DM’s device). */
import { addGroup, fightGroups } from "./enemies.js";
import { genCard } from "./generator.js";
import { WR, quiet } from "../core/db.js";
import { closeSheet, confirmTap, h, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { R } from "../core/state.js";
import { U } from "../core/undo.js";
import { cleanName, store } from "../core/util.js";

/* ---------- saved encounters (kept on the DM's device) ---------- */
export const encStore = {
  all: () => store.get("pq.encounters", []),
  save: (l) => store.set("pq.encounters", l),
};

// a made-up encounter (combat/generator.js) kept with the saved ones
function saveMade(enc) {
  encStore.save([...encStore.all(), enc]);
  toast("Saved “" + enc.name + "” with your encounters");
  refreshSheet();
}

export function encounterSheet() {
  const wrap = h("div"),
    list = encStore.all();
  const groups = fightGroups(); // added in this room's current fight
  // the encounter generator first, in games that have one
  const gen = genCard({ add: addEncounter, save: saveMade });
  if (gen) wrap.append(gen);
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Saved encounters live on this device. Adding one rolls fresh initiative and HP for every enemy.",
    ),
  );
  if (!list.length)
    wrap.append(h("div", { class: "empty" }, "No saved encounters yet."));
  list.forEach((enc, i) => {
    const n = enc.groups.reduce((a, g) => a + (g.lair ? 1 : g.count || 1), 0),
      hid = enc.groups
        .filter((g) => g.hidden)
        .reduce((a, g) => a + (g.count || 1), 0);
    wrap.append(
      h(
        "div",
        { class: "item", style: "margin-bottom:6px" },
        h(
          "div",
          { class: "name" },
          h("b", {}, enc.name),
          h(
            "span",
            { class: "life" },
            enc.groups
              .map((g) =>
                g.lair
                  ? "🏰 Lair"
                  : (g.count || 1) +
                    "× " +
                    g.name +
                    (g.hidden ? " 🫥" : "") +
                    (g.mask ? " 🎭" : ""),
              )
              .join(", "),
          ),
        ),
        h(
          "button",
          { class: "btn-small btn-gold", onclick: () => addEncounter(enc) },
          "Add",
        ),
        h(
          "button",
          {
            class: "iconbtn",
            title: "Delete",
            onclick: (ev) =>
              confirmTap(ev.currentTarget, "Delete?", () => {
                const l = encStore.all();
                l.splice(i, 1);
                encStore.save(l);
                refreshSheet();
              }),
          },
          "✕",
        ),
      ),
    );
  });
  const nameIn = h("input", {
    maxlength: "30",
    placeholder: "Name (e.g. Goblin ambush)",
    "data-keep": "enc-name",
  });
  wrap.append(
    h(
      "div",
      { class: "card", style: "margin-top:12px" },
      h("h2", { style: "margin-bottom:6px" }, "Save the enemies you’ve added"),
      groups.length
        ? h(
            "div",
            { class: "muted", style: "font-size:13px;margin-bottom:6px" },
            groups
              .map((g) =>
                g.lair
                  ? "🏰 Lair"
                  : (g.count || 1) +
                    "× " +
                    g.name +
                    (g.hidden ? " 🫥" : "") +
                    (g.mask ? " 🎭" : ""),
              )
              .join(", "),
          )
        : h(
            "div",
            { class: "muted", style: "font-size:13px;margin-bottom:6px" },
            "Add enemies with the form first (you can do this before the session), then save them here.",
          ),
      h(
        "div",
        { class: "row" },
        nameIn,
        h(
          "button",
          {
            class: "btn-gold",
            style: "flex:0 0 auto",
            disabled: !groups.length,
            onclick: () => {
              const name = cleanName(nameIn.value).slice(0, 30) || "Encounter";
              const l = encStore.all();
              l.push({ name, groups: groups.map(({ gid, ...g }) => g) });
              encStore.save(l);
              nameIn.value = "";
              toast("Saved “" + name + "”");
              refreshSheet();
            },
          },
          "Save",
        ),
      ),
    ),
  );
  return wrap;
}

export const addEncounter = U(
  (enc) => "Add " + enc.name,
  (enc) => {
    const upd = {};
    let vis = 0,
      hid = 0;
    const hasLair = Object.values((R().init || {}).enemies || {}).some(
      (e) => e.lair,
    );
    for (const g of enc.groups) {
      if (g.lair && hasLair) continue;
      const r = addGroup(g, upd);
      if (r.hidden) hid += r.names.length;
      else vis += r.names.length;
    }
    WR(upd)
      .then(() => {
        closeSheet();
        toast(
          "Added “" +
            enc.name +
            "”: " +
            vis +
            " in the fight" +
            (hid ? ", " + hid + " hidden" : ""),
        );
        if ((R().init || {}).active && vis)
          logEvent(
            "⚠️ " +
              enc.name +
              ": " +
              vis +
              " enem" +
              (vis > 1 ? "ies join" : "y joins") +
              " the fight",
          );
      })
      .catch(quiet);
  },
);
