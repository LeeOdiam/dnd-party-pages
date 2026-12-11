/* Damage to several targets at once, for the DM (💥 Damage several): a fireball, a breath weapon. Type the damage
   once (or dice like 8d6), pick its type, tick who's hit. Each target takes full, half or none (and double for a
   Pathfinder critical failure): tap to change it. In games whose monsters have saves (D&D, Pathfinder), type the
   DC and the app rolls each enemy's save from its stat block; the DM sets players' themselves.
   Enemies take it as if typed in their HP sheet (resistances, thresholds, concentration); players through the
   game's own damage (health.hurt). It's all one Undo step and one line in the log (hidden enemies left out). */
import { monsterOfKey } from "./bestiary.js";
import { hpCommand } from "./enemy-hp.js";
import { parseDice, rollDetail, rollDice } from "../core/dice.js";
import {
  closeSheet,
  h,
  hushToasts,
  openSheet,
  refreshSheet,
  toast,
} from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { R, S, dmView, inUids, prof } from "../core/state.js";
import { undoGroup } from "../core/undo.js";
import { rollDie } from "../core/util.js";
import { typedDamage } from "../systems/hp.js";
import { SYS } from "../systems/index.js";

// this fight's sheet: the damage typed, its type, the save, who's ticked, how each takes it, their save rolls
const st = {
  amt: "",
  rolled: "",
  type: "",
  kind: "",
  save: "",
  dc: "",
  pick: {},
  how: {},
  saved: {},
};
const HOW = {
  full: ["💥", "Full"],
  half: ["½", "Half"],
  none: ["🚫", "None"],
  double: ["✖2", "Double"],
};

export function openArea() {
  openSheet("💥 Damage several", areaSheet);
}

// everyone who can be hit: enemies (hidden ones too, marked) and the players
function targets() {
  const out = [],
    hidden = S.secrets || {},
    all = { ...((R().init || {}).enemies || {}), ...hidden };
  for (const [key, e] of Object.entries(all)) {
    if (!e || e.lair) continue;
    const v = dmView({ key, ...e });
    out.push({
      id: "e_" + key,
      key,
      enemy: true,
      name: v.name,
      shown: e.name, // what players see (the log uses it)
      emoji: v.emoji || "👹",
      hp: (S.hp || {})[key] || null,
      hidden: !!hidden[key],
      mon: monsterOfKey(key, v.name),
    });
  }
  const dm = S.meta && S.meta.dm;
  for (const uid of inUids())
    if (uid !== dm)
      out.push({
        id: "p_" + uid,
        uid,
        name: prof(uid).name,
        shown: prof(uid).name,
        emoji: (prof(uid).m || {}).emoji || "🧙",
      });
  return out;
}
const can = (t) => !t.enemy || !!t.hp; // an enemy needs HP to take damage
const howOf = (t) => st.how[t.id] || "full";
const amountFor = (t, n) => {
  const w = howOf(t);
  return w === "half"
    ? Math.floor(n / 2)
    : w === "double"
      ? n * 2
      : w === "none"
        ? 0
        : n;
};

// the damage typed: a number, or dice rolled once for everyone
function amount() {
  const t = String(st.amt).trim();
  if (/^\d+$/.test(t)) return +t;
  const spec = parseDice(t);
  if (!spec) return null;
  const r = rollDice(spec);
  st.amt = String(Math.max(0, r.total));
  st.rolled = r.text + ": " + rollDetail(r) + " = " + r.total;
  return Math.max(0, r.total);
}

// roll each ticked enemy's save from its stat block
function rollSaves() {
  const ms = SYS().monsterSaves,
    dc = Math.round(Number(st.dc));
  if (!ms || !st.save) return toast("Pick the save first.", true);
  if (!(dc >= 1 && dc <= 60)) return toast("Type the DC.", true);
  const label = (ms.list.find(([id]) => id === st.save) || [])[1];
  let n = 0;
  for (const t of targets()) {
    if (!t.enemy || !st.pick[t.id] || !can(t)) continue;
    if (!t.mon) {
      st.saved[t.id] = "not from the monster list: set it yourself";
      continue;
    }
    const b = ms.bonus(t.mon, st.save),
      d = rollDie(20),
      total = d + b,
      res = ms.result(total, d, dc);
    st.how[t.id] = res;
    st.saved[t.id] =
      label +
      " " +
      d +
      (b < 0 ? " − " + -b : " + " + b) +
      " = " +
      total +
      " · " +
      HOW[res][1];
    n++;
  }
  if (!n) toast("Tick enemies from the monster list first.", true);
  refreshSheet();
}

function apply() {
  const sys = SYS(),
    n = amount();
  if (n == null || !(n > 0))
    return toast("Type the damage, e.g. 28 or 8d6.", true);
  const list = targets().filter(
    (t) => st.pick[t.id] && can(t) && amountFor(t, n) > 0,
  );
  if (!list.length) return toast("Tick who's hit.", true);
  hushToasts(1200); // each target's own message would just flash past: one summary instead
  undoGroup("Damage to " + list.length, () => {
    for (const t of list) {
      const a = amountFor(t, n);
      if (t.enemy)
        hpCommand(
          t.key,
          t.name,
          sys.health.hurtEnemy
            ? sys.health.hurtEnemy(a, st.kind)
            : a + (st.type ? " " + st.type : ""),
        );
      else if (sys.health.hurt) sys.health.hurt(t.uid, a, st.kind);
    }
  });
  // the log: who players can see was hit (hidden enemies left out)
  const seen = list
    .filter((t) => !t.hidden)
    .map(
      (t) =>
        t.shown +
        (howOf(t) === "half"
          ? " (half)"
          : howOf(t) === "double"
            ? " (double)"
            : ""),
    );
  if (seen.length) {
    const what = st.type
      ? st.type[0].toUpperCase() + st.type.slice(1) + " damage"
      : "Damage";
    let line = "💥 " + what + " hits " + seen.join(", ");
    if (line.length > 160) line = line.slice(0, 157) + "…";
    logEvent(line);
  }
  toast(
    "💥 " +
      n +
      " damage to " +
      list.length +
      (list.length > 1 ? " targets" : " target") +
      ". Undo takes it all back.",
    true,
  );
  Object.assign(st, { amt: "", rolled: "", pick: {}, how: {}, saved: {} });
  closeSheet();
}

function areaSheet() {
  const sys = SYS(),
    ms = sys.monsterSaves,
    types = sys.health.damageTypes && sys.health.damageTypeList,
    kinds = sys.health.hurtKinds,
    all = targets(),
    wrap = h("div", { class: "area" });
  if (kinds && !st.kind) st.kind = kinds[0][0];
  // the damage, and its type
  const amt = h("input", {
    id: "areaAmt",
    autocomplete: "off",
    inputmode: "text",
    placeholder: "Damage, e.g. 28 or 8d6",
    value: st.amt,
    // no redraw while typing (a tap on another button would be lost): just the amounts beside each target
    oninput: (ev) => {
      st.amt = ev.target.value;
      st.rolled = "";
      showAmounts(wrap, all);
    },
  });
  const row = h("div", { class: "row" }, amt);
  row.append(
    h(
      "button",
      {
        type: "button",
        class: "iconbtn",
        title: "Roll the dice typed",
        onclick: () => {
          if (/^\d+$/.test(String(st.amt).trim()))
            return toast("Type dice like 8d6 to roll them.", true);
          if (amount() == null) return toast("Type dice like 8d6.", true);
          refreshSheet();
        },
      },
      "🎲",
    ),
  );
  if (types)
    row.append(
      h(
        "select",
        {
          id: "areaType",
          onchange: (ev) => {
            st.type = ev.target.value;
            refreshSheet();
          },
        },
        h("option", { value: "" }, "Any damage"),
        types.map((t) => h("option", { value: t, selected: st.type === t }, t)),
      ),
    );
  if (kinds)
    row.append(
      h(
        "select",
        {
          id: "areaKind",
          onchange: (ev) => {
            st.kind = ev.target.value;
          },
        },
        kinds.map(([v, l]) =>
          h("option", { value: v, selected: st.kind === v }, l),
        ),
      ),
    );
  wrap.append(row);
  if (st.rolled)
    wrap.append(h("div", { class: "muted area-rolled" }, "🎲 " + st.rolled));
  // the save, rolled for enemies from their stat blocks
  if (ms)
    wrap.append(
      h(
        "div",
        { class: "row area-save" },
        h(
          "select",
          {
            id: "areaSave",
            onchange: (ev) => (st.save = ev.target.value),
          },
          h("option", { value: "" }, "No save"),
          ms.list.map(([id, l]) =>
            h("option", { value: id, selected: st.save === id }, l + " save"),
          ),
        ),
        h("input", {
          id: "areaDC",
          type: "number",
          inputmode: "numeric",
          placeholder: "DC",
          value: st.dc,
          oninput: (ev) => (st.dc = ev.target.value),
        }),
        h(
          "button",
          {
            type: "button",
            class: "btn-small",
            id: "areaRollSaves",
            onclick: rollSaves,
          },
          "🎲 Roll saves",
        ),
      ),
    );
  // quick picks
  const pickAll = (fn) => {
    all.forEach((t) => {
      if (fn(t) && can(t)) st.pick[t.id] = true;
    });
    refreshSheet();
  };
  wrap.append(
    h(
      "div",
      { class: "row area-quick" },
      h(
        "button",
        {
          type: "button",
          class: "btn-small",
          onclick: () => pickAll((t) => t.enemy && !t.hidden),
        },
        "All enemies",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn-small",
          onclick: () => pickAll((t) => !t.enemy),
        },
        "All players",
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn-small btn-ghost",
          onclick: () => {
            st.pick = {};
            refreshSheet();
          },
        },
        "Clear",
      ),
    ),
  );
  // the targets
  const cycle = [
    "full",
    "half",
    "none",
    ...(ms && ms.double ? ["double"] : []),
  ];
  if (!all.length)
    wrap.append(h("div", { class: "empty" }, "No one to hit yet."));
  all.forEach((t) => {
    const on = !!st.pick[t.id],
      w = howOf(t);
    wrap.append(
      h(
        "div",
        {
          class: "item area-t" + (on ? " on" : "") + (can(t) ? "" : " off"),
          "data-t": t.id,
        },
        h(
          "label",
          { class: "check area-pick" },
          h("input", {
            type: "checkbox",
            checked: on,
            disabled: !can(t),
            onchange: (ev) => {
              st.pick[t.id] = ev.target.checked;
              refreshSheet();
            },
          }),
          h("span", { class: "lookup-emoji" }, t.emoji),
          h(
            "span",
            { class: "name" },
            h("b", {}, t.name + (t.hidden ? " 🫥" : "")),
            h(
              "span",
              { class: "life" },
              t.enemy
                ? t.hp
                  ? "❤️ " + t.hp.cur + " / " + t.hp.max
                  : "No HP set"
                : "Player",
              st.saved[t.id] ? " · " + st.saved[t.id] : "",
              h("span", { class: "area-amt", "data-amt": t.id }),
            ),
          ),
        ),
        h(
          "button",
          {
            type: "button",
            class: "btn-small area-how how-" + w,
            title: "Full, half or none",
            disabled: !can(t),
            onclick: () => {
              st.how[t.id] = cycle[(cycle.indexOf(w) + 1) % cycle.length];
              refreshSheet();
            },
          },
          HOW[w][0] + " " + HOW[w][1],
        ),
      ),
    );
  });
  const count = all.filter(
    (t) => st.pick[t.id] && can(t) && howOf(t) !== "none",
  ).length;
  wrap.append(
    h(
      "button",
      { class: "btn-red btn-big", id: "areaApply", onclick: apply },
      "💥 Apply" + (count ? " to " + count : ""),
    ),
  );
  wrap.append(h("div", { class: "muted area-rolled area-dicenote" }));
  showAmounts(wrap, all);
  return wrap;
}

// beside each ticked target: what it will take ("→ 14", or "→ 7 (14 before its resistance)")
function showAmounts(wrap, all) {
  const sys = SYS(),
    txt = String(st.amt).trim(),
    n = /^\d+$/.test(txt) ? +txt : null;
  for (const t of all) {
    const el = wrap.querySelector('[data-amt="' + t.id + '"]');
    if (!el) continue;
    let what = "";
    if (st.pick[t.id] && n > 0 && can(t)) {
      const a = amountFor(t, n);
      if (t.enemy && st.type && t.mon && sys.health.damageTypes && a > 0) {
        const r = typedDamage(t.mon.def, a, [st.type], sys.health.damageTypes);
        what =
          "→ " +
          r.n +
          (r.n !== a
            ? " (" +
              a +
              (r.n === 0
                ? ", immune"
                : r.n < a
                  ? " before its resistance"
                  : " before its weakness") +
              ")"
            : "");
      } else what = "→ " + a;
    }
    el.textContent = what ? " · " + what : "";
  }
  const note = wrap.querySelector(".area-dicenote");
  if (note)
    note.textContent =
      n == null && parseDice(txt)
        ? "The dice are rolled once, for everyone, when you apply."
        : "";
}
