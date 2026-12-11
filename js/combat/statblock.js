/* A monster's stat block, for the DM: from the game's monster list, laid out by the game's profile (statBlock,
   see js/systems/index.js). First a combat card (defences, HP, speed, attacks, the names of its traits), then
   "Show all" for the rest. Attack and damage buttons roll right there, for the DM only (nothing is logged).
   Shown in the enemy's HP sheet, from the monster lookup (ⓘ) and under a line of the encounter generator. */
import { natNote, rollDetail, rollExpr } from "../core/dice.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { SYS } from "../systems/index.js";

const full = new Set(); // monsters shown in full (by id), this visit
const results = new Map(); // a roll button's last result: "id|section|item|roll" → text

export const hasStatBlock = (m) => !!(m && m.stats && SYS().statBlock);

// one roll: { label, expr } (dice) or { label, game, vals } (the game's own roll from its dice)
function doRoll(r) {
  if (r.expr) {
    const x = rollExpr(r.expr);
    if (!x) return null;
    const nat = natNote(x);
    return x.total + " (" + rollDetail(x) + ")" + (nat ? " · " + nat : "");
  }
  const g = (SYS().dice || []).find((d) => d.id === r.game);
  if (!g) return null;
  const x = g.roll(r.vals || {});
  return (
    x.total + (x.unit ? " " + x.unit : "") + (x.note ? " · " + x.note : "")
  );
}

function item(m, si, ii, it) {
  const rolls = (it.rolls || []).map((r, ri) => {
    const key = m.id + "|" + si + "|" + ii + "|" + ri;
    return h(
      "span",
      { class: "sb-roll" },
      h(
        "button",
        {
          type: "button",
          class: "btn-small",
          title: "Roll " + r.label,
          onclick: () => {
            const res = doRoll(r);
            if (res == null) return toast("Couldn't roll that.");
            results.set(key, res);
            refreshSheet();
          },
        },
        "🎲 " + r.label,
      ),
      results.has(key)
        ? h("b", { class: "sb-res" }, "→ " + results.get(key))
        : null,
    );
  });
  return h(
    "div",
    { class: "sb-item" },
    h("b", {}, it.name),
    it.tag ? h("span", { class: "sb-tag" }, " · " + it.tag) : null,
    it.text ? h("div", { class: "sb-text" }, it.text) : null,
    rolls.length ? h("div", { class: "sb-rolls" }, rolls) : null,
  );
}

// the stat block for a monster from the list (null if the game has no layout or it has no stats)
export function statBlockView(m) {
  if (!hasStatBlock(m)) return null;
  const sb = SYS().statBlock(m),
    all = full.has(m.id),
    el = h("div", { class: "statblock", "data-mon": m.id });
  if (sb.sub) el.append(h("div", { class: "sb-sub" }, sb.sub));
  el.append(
    h(
      "div",
      { class: "sb-chips" },
      (sb.chips || [])
        .filter(([, v]) => v !== "" && v != null)
        .map(([k, v]) =>
          h("span", { class: "sb-chip" }, h("small", {}, k), String(v)),
        ),
    ),
  );
  if (all && sb.grid)
    el.append(
      h(
        "div",
        { class: "sb-grid" },
        sb.grid.map(([k, v]) => h("span", {}, h("small", {}, k), String(v))),
      ),
    );
  if (all)
    (sb.lines || [])
      .filter(([, v]) => v !== "" && v != null)
      .forEach(([k, v]) =>
        el.append(
          h("div", { class: "sb-line" }, h("b", {}, k + " "), String(v)),
        ),
      );
  (sb.sections || []).forEach((sec, si) => {
    if (!sec.items || !sec.items.length || (!all && !sec.card)) return;
    el.append(h("h3", { class: "sb-head" }, sec.title));
    if (!all && sec.card === "names")
      el.append(
        h(
          "div",
          { class: "sb-names" },
          sec.items.map((it) => it.name).join(" · "),
        ),
      );
    else sec.items.forEach((it, ii) => el.append(item(m, si, ii, it)));
  });
  if (all && sb.text) el.append(h("p", { class: "sb-desc" }, sb.text));
  el.append(
    h(
      "button",
      {
        type: "button",
        class: "btn-small btn-ghost sb-more",
        onclick: () => {
          if (all) full.delete(m.id);
          else full.add(m.id);
          refreshSheet();
        },
      },
      all ? "Show less" : "Show all",
    ),
  );
  return el;
}

// a sheet with just the stat block (from the monster lookup); use: pick it for the add-enemy form
export function openStatBlock(m, use) {
  openSheet("📖 " + m.name, () => {
    const wrap = h("div");
    wrap.append(
      statBlockView(m) ||
        h("div", { class: "empty" }, "No stat block for this one."),
    );
    if (use)
      wrap.append(
        h(
          "button",
          {
            class: "btn-gold btn-big",
            id: "sbUse",
            onclick: () => {
              closeSheet();
              use();
            },
          },
          "✔ Use this monster",
        ),
      );
    return wrap;
  });
}
