/* Who is in the turn order, and in what order. */
import { style } from "./styles/index.js";
import { R, S, members, normOrder } from "../core/state.js";

export function initList() {
  const I = R().init || {},
    ms = members(),
    rolls = R().rolls || {};
  const entries = {};
  const st = style();
  if (!st.usesRolls) {
    const dm = S.meta && S.meta.dm;
    for (const [uid, m] of Object.entries(ms))
      if (m && m.status === "in" && uid !== dm)
        entries["p_" + uid] = {
          id: "p_" + uid,
          kind: "player",
          uid,
          roll: typeof rolls[uid] === "number" ? rolls[uid] : 0,
        };
    for (const [k, e] of Object.entries(I.enemies || {}))
      if (!e.lair)
        entries["e_" + k] = {
          id: "e_" + k,
          kind: "enemy",
          key: k,
          name: e.name,
          emoji: e.emoji,
          roll: e.roll,
          boss: !!e.boss,
          rel: e.rel || 0,
          look: e.look,
          ac: e.ac, // shown to players (combat/defense.js)
        };
    return st.order(entries);
  }
  const gun = (id) => (st.rollBonus ? st.rollBonus(id) : 0); // e.g. Call of Cthulhu: readied firearm = DEX + 50
  for (const [uid, roll] of Object.entries(rolls))
    if (ms[uid] && ms[uid].status === "in" && typeof roll === "number")
      entries["p_" + uid] = {
        id: "p_" + uid,
        kind: "player",
        uid,
        roll: roll + gun("p_" + uid),
        base: roll,
      };
  for (const [k, e] of Object.entries(I.enemies || {}))
    entries["e_" + k] = {
      id: "e_" + k,
      kind: "enemy",
      key: k,
      name: e.name,
      emoji: e.emoji,
      roll: e.roll + gun("e_" + k),
      base: e.roll,
      lair: !!e.lair,
      look: e.look,
      ac: e.ac, // shown to players (combat/defense.js)
    };
  const list = [],
    placed = new Set();
  for (const o of normOrder(I.order)) {
    const e = entries[o.id];
    if (e && e.roll === o.r && !placed.has(o.id)) {
      list.push(e);
      placed.add(o.id);
    }
  }
  const er = (e) => (e.lair ? e.roll - 0.5 : e.roll); // lair actions lose initiative ties
  const missing = Object.values(entries)
    .filter((e) => !placed.has(e.id))
    .sort((a, b) => er(b) - er(a));
  for (const e of missing) {
    let i = list.findIndex((x) => er(x) < er(e));
    if (i < 0) i = list.length;
    list.splice(i, 0, e);
  }
  return list;
}
