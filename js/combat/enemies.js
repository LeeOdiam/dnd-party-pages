/* Adding, revealing and naming enemies. Their HP (and how hurt they look to players): enemy-hp.js. */
import {
  pickedExtras,
  resetLookup,
  saveBonus,
  saveRef,
  setupLookup,
} from "./bestiary.js";
import { acForRecord, cleanAC, defBadge, defense, enemyAC } from "./defense.js";
import { addHP, enemyLookOn, lookTier } from "./enemy-hp.js";
import { style } from "./styles/index.js";
import { ENEMY_EMOJIS } from "../core/constants.js";
import { WR, quiet } from "../core/db.js";
import { $, avatar, h, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { clearEnemyData } from "../core/schema.js";
import { PUBLIC_UNKNOWN, R, S, app, dmView } from "../core/state.js";
import { U, UNDO } from "../core/undo.js";
import { cleanName, cleanRoll, randKey, rollDie, store } from "../core/util.js";
import { SYS, feature } from "../systems/index.js";

export function rollHP(str) {
  const t = String(str || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
  if (!t) return () => null;
  if (/^\d+$/.test(t)) {
    const n = Math.max(1, Math.min(99999, +t));
    return () => n;
  }
  const m = t.match(/^(\d*)d(\d+)([+-]\d+)?$/);
  if (!m || +m[2] < 1 || (+m[1] || 1) > 100) return null;
  const n = +m[1] || 1,
    sides = +m[2],
    mod = +(m[3] || 0);
  return () => {
    let s = mod;
    for (let i = 0; i < n; i++) s += rollDie(sides);
    return Math.max(1, Math.min(99999, s));
  };
}

export function hiddenList() {
  return Object.entries(S.secrets || {})
    .map(([key, e]) => ({ key, ...e }))
    .sort((a, b) => b.roll - a.roll);
}

export function renderHidden() {
  const box = $("#dHidden");
  box.replaceChildren();
  const list = hiddenList();
  if (!list.length) return;
  box.append(
    h(
      "div",
      { class: "card-head", style: "margin:16px 0 6px" },
      h("h2", {}, "🫥 Hidden (" + list.length + ")"),
      h(
        "button",
        { class: "btn-small btn-gold", onclick: () => reveal(list) },
        "Reveal all",
      ),
    ),
  );
  box.append(
    h(
      "div",
      { class: "muted", style: "font-size:12px;margin-bottom:6px" },
      "Players can\u2019t see these, and they don\u2019t take turns until you reveal them.",
    ),
  );
  const l = h("div", { class: "list" });
  list.forEach((e) => {
    const v = dmView(e);
    l.append(
      h(
        "div",
        { class: "item hiddenrow" },
        avatar({ type: "emoji", emoji: v.emoji }, 36, true),
        (() => {
          const n = h(
            "div",
            { class: "name" },
            v.name,
            v.shownAs ? unknownTag(v) : null,
          );
          addHP(h("div"), n, e.key, v.name);
          return n;
        })(),
        defBadge({ kind: "enemy", key: e.key }, true),
        h("div", { class: "roll" }, String(e.roll)),
        h(
          "button",
          { class: "btn-small btn-gold", onclick: () => reveal([e]) },
          "Reveal",
        ),
        h(
          "button",
          {
            class: "iconbtn",
            title: "Remove",
            onclick: () => removeHidden(e.key),
          },
          "✕",
        ),
      ),
    );
  });
  box.append(l);
}

// a hidden enemy, and everything stored about it (its HP, mask, monster, abilities…)
export function removeHidden(key) {
  WR(
    clearEnemyData(S.code, key, R(), S.secretRaw, {
      ["secrets/" + S.code + "/enemies/" + key]: null,
    }),
  ).catch(quiet);
}

/* The groups the DM has added in this room's current fight, for "Save the enemies you've added" (encounters.js).
   Kept on this device per room, so they survive leaving the room or reloading mid-fight; cleared when the
   fight ends or the room is deleted. */
const groupsKey = (code) => "pq.fightGroups." + code;
export const fightGroups = () => store.get(groupsKey(S.code), []);
export const clearFightGroups = (code = S.code) => store.del(groupsKey(code));
export const setFightGroups = (list) => store.set(groupsKey(S.code), list);
const rememberGroup = (g) => setFightGroups([...fightGroups(), g]);
const forgetGroup = (gid) =>
  setFightGroups(fightGroups().filter((x) => x.gid !== gid));

// a saved encounter can be added in a room playing another game: only use thresholds from this game's list
const thrGame = (g) => !g.ref || g.ref.startsWith(SYS().id + ":");

// build the writes for one enemy group; returns a summary
export function addGroup(g, upd, hidden) {
  if (g.lair) {
    upd["rooms/" + S.code + "/init/enemies/" + randKey() + "L"] = {
      name: "Lair action",
      emoji: "🏰",
      roll: 20,
      lair: true,
    };
    return { names: ["Lair action"], rolled: [20], hps: [] };
  }
  const count = Math.max(1, Math.min(20, g.count || 1)),
    die = SYS().initDie || 20;
  // different rolls for each enemy where the die allows it
  const d20s = [];
  while (d20s.length < count) {
    const a = [...Array(die)].map((_, i) => i + 1);
    for (let i = a.length - 1; i > 0; i--) {
      const j = rollDie(i + 1) - 1;
      [a[i], a[j]] = [a[j], a[i]];
    }
    d20s.push(...a);
  }
  const hpRoll = rollHP(g.hp || "") || (() => null);
  const names = enemyNames(g.name, count, upd);
  // Unknown to players: their records say "Unknown 1…", the real names go in the DM-only masks
  const shown = g.mask
    ? enemyNames(cleanName(g.alias) || PUBLIC_UNKNOWN.name, count, upd, true)
    : names;
  const isHidden = hidden != null ? hidden : !!g.hidden;
  const where = isHidden
    ? "secrets/" + S.code + "/enemies/"
    : "rooms/" + S.code + "/init/enemies/";
  // games whose turn order isn't rolled (Vampire's Dex + Wits tie-break…) add no die: the number is the bonus
  const noDie = !style().usesRolls;
  // AC only in games that have it, and not from a saved encounter's monster from another game's list
  const ac = defense() && thrGame(g) ? cleanAC(g.ac) : null;
  const rolled = [],
    hps = [];
  for (let i = 1; i <= count; i++) {
    const roll =
      g.fixed != null
        ? g.fixed
        : Math.max(
            -20,
            Math.min(99, (noDie ? 0 : d20s[i - 1]) + (g.bonus || 0)),
          );
    rolled.push(roll);
    const key = randKey() + i;
    upd[where + key] = {
      name: shown[i - 1],
      emoji: g.mask ? PUBLIC_UNKNOWN.emoji : g.emoji || "👹",
      roll,
    };
    // which monster from the list it is (for its stat block, resistances, abilities, XP)
    saveRef(key, g.ref);
    // its initiative bonus, DM-only: surprised under the 2024 rules, it rolls again (combat/surprise.js)
    if (feature("surprise") && g.fixed == null && !noDie)
      saveBonus(key, g.bonus);
    // legendary actions are public, so a hidden enemy keeps the number in its DM-only record until it's revealed
    if (g.legend && feature("legendary")) {
      if (isHidden) upd[where + key].legend = g.legend;
      else
        upd["rooms/" + S.code + "/legend/" + key] = {
          max: g.legend,
          left: g.legend,
        };
    }
    if (g.mask)
      upd["secrets/" + S.code + "/masks/" + key] = {
        name: names[i - 1],
        emoji: g.emoji || "👹",
      };
    if (g.boss) upd[where + key].boss = true;
    if (g.rel) upd[where + key].rel = g.rel;
    // AC (Daggerheart: Difficulty): DM-only, and on the record players see while the DM shows every enemy's
    if (ac != null) {
      upd["secrets/" + S.code + "/ac/" + key] = ac;
      if (!isHidden && acForRecord(ac) != null) upd[where + key].ac = ac;
    }
    const hp = hpRoll();
    if (hp !== null) {
      const o = { cur: hp, max: hp };
      // damage thresholds from the monster list (Daggerheart), for that game only
      const t = g.thr;
      if (t && t[0] >= 1 && t[1] >= t[0] && thrGame(g))
        Object.assign(o, {
          major: Math.min(999, t[0]),
          severe: Math.min(999, t[1]),
        });
      upd["secrets/" + S.code + "/hp/" + key] = o;
      // inside the record: an update can't write a record and one of its fields together
      if (!isHidden && enemyLookOn()) upd[where + key].look = lookTier(o);
      hps.push(hp);
    }
  }
  return { names: shown, rolled, hps, hidden: isHidden };
}

export function reveal(list) {
  if (!list.length) return;
  app.undoLabel = "Reveal";
  const upd = {};
  list.forEach((e) => {
    upd["rooms/" + S.code + "/init/enemies/" + e.key] = {
      name: e.name,
      emoji: e.emoji,
      roll: e.roll,
    };
    if (e.boss) upd["rooms/" + S.code + "/init/enemies/" + e.key].boss = true;
    if (e.rel) upd["rooms/" + S.code + "/init/enemies/" + e.key].rel = e.rel;
    const tier = lookTier((S.hp || {})[e.key]);
    if (enemyLookOn() && tier != null)
      upd["rooms/" + S.code + "/init/enemies/" + e.key].look = tier;
    const ac = acForRecord(enemyAC(e.key));
    if (ac != null) upd["rooms/" + S.code + "/init/enemies/" + e.key].ac = ac;
    if (e.legend && feature("legendary"))
      upd["rooms/" + S.code + "/legend/" + e.key] = {
        max: e.legend,
        left: e.legend,
      };
    upd["secrets/" + S.code + "/enemies/" + e.key] = null;
  });
  WR(upd).then(() => {
    toast(
      list.length === 1
        ? list[0].name + " joins at initiative " + list[0].roll
        : list.length + " enemies join the fight",
    );
    logEvent(
      "👀 " +
        (list.length === 1
          ? list[0].name + " joins the fight!"
          : list.map((e) => e.name).join(", ") + " join the fight!"),
    );
  });
  app.undoLabel = null;
}

// "Goblin" x2 when Goblin 1-2 already exist -> Goblin 3, Goblin 4.
// Counts the real names of Unknown enemies too (masks), or only what players see when `shown` is set.
export function enemyNames(name, count, pending, shown) {
  const isPending = (re) =>
    Object.entries(pending || {})
      .filter(([k, v]) => re.test(k) && v && v.name)
      .map(([, v]) => v);
  const all = [
    ...Object.values((R().init || {}).enemies || {}),
    ...Object.values(S.secrets || {}),
    ...isPending(/\/enemies\/[^/]+$/),
    ...(shown ? [] : Object.values(S.masks || {})),
    ...(shown ? [] : isPending(/\/masks\/[^/]+$/)),
  ].map((e) => e.name);
  const stem = name.slice(0, 13);
  let max = 0;
  for (const n of all) {
    if (n === name || n === stem) max = Math.max(max, 1);
    const m = n.match(/^(.*) (\d+)$/);
    if (m && m[1] === stem) max = Math.max(max, +m[2]);
  }
  if (count === 1 && max === 0) return [name];
  return [...Array(count)].map((_, i) => stem + " " + (max + i + 1));
}

// on the DM's rows: what players see instead of the real name
export const unknownTag = (v) =>
  h("span", { class: "shownas" }, "🎭 Players see “" + v.shownAs + "”");

// the lair action: one per fight, at initiative 20 (loses ties)
export const addLair = U("Add lair action", () => {
  if (Object.values((R().init || {}).enemies || {}).some((e) => e.lair))
    return toast("There\u2019s already a lair action in initiative.");
  const upd = {};
  addGroup({ lair: true }, upd);
  rememberGroup({ lair: true });
  WR(upd)
    .then(() => toast("🏰 Lair action added at initiative 20 (loses ties)"))
    .catch(quiet);
});

// the add-enemy form: emoji list, monster lookup, Unknown option, Add
export function wireAddEnemy() {
  ENEMY_EMOJIS.forEach((e) =>
    $("#eEmoji").append(h("option", { value: e }, e)),
  );

  setupLookup(); // monster suggestions while typing an enemy's name

  // Unknown enemies: what players see instead (optional)
  $("#eMask").onchange = () =>
    $("#eAlias").classList.toggle("hide", !$("#eMask").checked);

  $("#eAdd").onclick = U("Add enemies", () => {
    const g = {
      name: cleanName($("#eName").value) || "Enemy",
      emoji: $("#eEmoji").value,
      count: Math.max(
        1,
        Math.min(20, Math.round(Number($("#eCount").value)) || 1),
      ),
      bonus: cleanRoll($("#eBonus").value) || 0,
      fixed: cleanRoll($("#eRoll").value),
      hp: $("#eHP").value.trim(),
      hidden: $("#eHidden").checked,
      mask: $("#eMask").checked,
      alias: $("#eMask").checked ? cleanName($("#eAlias").value) : "",
      ...pickedExtras(), // picked from the monster list: its id, Daggerheart thresholds
    };
    const ef = style().enemyForm || {};
    if (ef.boss && $("#eBoss").checked) g.boss = true;
    const rel = Math.round(Number($("#eRel").value));
    if (ef.rel && rel >= 2) g.rel = Math.min(9, rel);
    if (ef.needRoll && g.fixed === null) {
      toast(ef.needRoll);
      return;
    }
    if (ef.fixedZero) g.fixed = 0;
    if (!rollHP(g.hp)) {
      toast("HP should be a number like 15 or dice like 2d6+3.");
      return;
    }
    const acIn = $("#eAC").value.trim();
    if (defense() && acIn) {
      g.ac = cleanAC(acIn);
      if (g.ac == null)
        return toast(
          defense().enemyLabel + " should be a number from 0 to 99.",
        );
    }
    const upd = {},
      r = addGroup(g, upd);
    g.gid = randKey(); // so undoing the add can find it again in the saved list
    rememberGroup(g);
    toast(
      (r.hidden ? "Hidden: " : "") +
        (g.fixed === null
          ? "rolled " + r.rolled.join(", ")
          : r.names.length + " added at " + g.fixed) +
        (r.hps.length ? " · HP " + r.hps.join(", ") : ""),
    );
    $("#eHP").value = "";
    $("#eAC").value = "";
    $("#eName").value = "";
    $("#eRoll").value = "";
    $("#eCount").value = 1;
    $("#eHidden").checked = false;
    $("#eMask").checked = false;
    $("#eAlias").value = "";
    $("#eAlias").classList.add("hide");
    $("#eBoss").checked = false;
    $("#eRel").value = "";
    resetLookup();
    const pr = WR(upd); // records the undo step
    const lastU = UNDO[UNDO.length - 1];
    if (lastU && lastU.label === "Add enemies" && !lastU.after)
      lastU.after = () => forgetGroup(g.gid);
    pr.then(() => {
      if (!r.hidden && (R().init || {}).active)
        logEvent(
          "⚠️ " +
            r.names.join(", ") +
            (r.names.length > 1 ? " join" : " joins") +
            " the fight",
        );
    }).catch(quiet);
  });
}
