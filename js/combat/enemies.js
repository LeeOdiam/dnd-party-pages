/* Adding, revealing and tracking enemies (HP is DM-only). */
import { monsterOfKey, saveRef } from "./bestiary.js";
import { concentrationAfterDamage } from "../conditions/conditions.js";
import { WR, quiet } from "../core/db.js";
import { $, avatar, closeSheet, h, openSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import {
  PUBLIC_UNKNOWN,
  R,
  S,
  app,
  dmView,
  entityName,
  isHiddenEnemy,
} from "../core/state.js";
import { U } from "../core/undo.js";
import { cleanName, randKey, rollDie } from "../core/util.js";
import { defExceptions, defSummary, soak, typedDamage } from "../systems/hp.js";
import { SYS, feature } from "../systems/index.js";

export function addHP(row, nameEl, key, name) {
  const hp = (S.hp || {})[key];
  if (!hp) {
    nameEl.append(
      h("button", { class: "hp", onclick: () => editHP(key, name) }, "＋ HP"),
    );
    return;
  }
  const pct = Math.max(0, Math.min(1, hp.cur / hp.max));
  const bar = h("i", { class: pct <= 0.25 ? "low" : pct <= 0.5 ? "mid" : "" });
  bar.style.width = pct * 100 + "%";
  nameEl.append(
    h(
      "button",
      { class: "hp", title: "Change HP", onclick: () => editHP(key, name) },
      (hp.cur <= 0 ? "💀 " : "❤️ ") + hp.cur + " / " + hp.max,
      hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null,
      h("span", { class: "hpbar" }, bar),
    ),
  );
  if (hp.cur <= 0) row.classList.add("down");
}

let hpForm = null; // the HP sheet's damage type and weapon ticks, kept while it redraws

// the DM's HP sheet for an enemy: amount, Damage / Heal / Set / Max / Temp, damage types, the game's extras
export function editHP(key, name) {
  if (!hpForm || hpForm.key !== key) hpForm = { key, type: "", x: [] };
  openSheet("❤️ " + name, () => hpSheet(key, name));
  setTimeout(() => {
    const i = $("#sheetBody .hpamt");
    if (i) i.focus();
  }, 60);
}

export function hpSheet(key, name) {
  const hp = (S.hp || {})[key],
    sys = SYS(),
    ext = sys.health.enemyHP,
    types = sys.health.damageTypes,
    mon = types ? monsterOfKey(key, name) : null,
    def = mon && mon.def,
    wrap = h("div");
  if (!((R().init || {}).enemies || {})[key] && !(S.secrets || {})[key]) {
    setTimeout(closeSheet); // removed meanwhile
    return wrap;
  }
  const run = (cmd) => {
    if (runHP(key, name, cmd)) closeSheet();
  };
  // where it stands
  const pct = hp ? Math.max(0, Math.min(1, hp.cur / hp.max)) : 0,
    bar = h("i", { class: pct <= 0.25 ? "low" : pct <= 0.5 ? "mid" : "" });
  bar.style.width = pct * 100 + "%";
  wrap.append(
    h(
      "div",
      { class: "hpnow" },
      hp
        ? h(
            "b",
            {},
            (hp.cur <= 0 ? "💀 " : "❤️ ") +
              hp.cur +
              " / " +
              hp.max +
              " " +
              sys.hpName,
            hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null,
          )
        : h("b", {}, "No " + sys.hpName + " set yet"),
      hp && hp.major
        ? h("small", {}, "Thresholds " + hp.major + " / " + (hp.severe || "?"))
        : null,
      hp ? h("span", { class: "hpbar" }, bar) : null,
    ),
  );
  if (def && defSummary(def))
    wrap.append(
      h(
        "div",
        { class: "muted", style: "font-size:13px;margin-top:6px" },
        defSummary(def),
      ),
    );
  // the amount, and the damage type when the game uses them
  const amt = h("input", {
    type: "number",
    inputmode: "numeric",
    class: "hpamt",
    placeholder: hp ? "Amount" : sys.hpName + " (e.g. 15)",
    "data-keep": "hp-amt",
  });
  const n = () => Math.round(Number(amt.value));
  const need = (fn) => () => {
    if (!(n() >= 0) || amt.value === "") return toast("Enter an amount.");
    fn(n());
  };
  // with damage types the line keeps its space, so the buttons don't jump while typing
  const preview = h("div", {
    class: "muted hppreview" + (types ? " keep" : ""),
  });
  const words = () => (hpForm.type ? [hpForm.type, ...hpForm.x] : []);
  const showPreview = () => {
    const w = words();
    if (!hp || !(n() > 0)) return (preview.textContent = "");
    if (w.length)
      return (preview.textContent =
        typedDamage(def, n(), w, types).note ||
        n() + " " + w[0] + ": no resistance");
    // the game's own rule for plain damage (Daggerheart: "9 damage: marks 2 HP")
    const own = ext && ext.parse ? ext.parse(String(n()), hp) : null;
    preview.textContent = own && own.note ? own.note : "";
  };
  amt.addEventListener("input", showPreview);
  amt.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (hp)
        need((v) => run(v + (words().length ? " " + words().join(" ") : "")))();
      else need((v) => run(String(v)))();
    }
  });
  const row1 = h("div", { class: "row", style: "margin-top:10px" }, amt);
  if (types && hp && (sys.health.damageTypeList || []).length) {
    const mark = (t) => {
      const has = (l) =>
        (l || []).some((d) => d.t === t && !(d.x || []).length);
      return !def
        ? ""
        : has(def.imm)
          ? " (immune)"
          : has(def.res)
            ? " (resists)"
            : has(def.vul) || has(def.weak)
              ? " (weak)"
              : "";
    };
    const sel = h(
      "select",
      {
        style: "flex:0 0 46%",
        onchange: (ev) => {
          hpForm.type = ev.target.value;
          showPreview();
        },
      },
      h("option", { value: "" }, "Any damage"),
      sys.health.damageTypeList.map((t) =>
        h("option", { value: t, selected: hpForm.type === t }, t + mark(t)),
      ),
    );
    row1.append(sel);
  }
  wrap.append(row1);
  // weapons that get past a defense ("nonmagical", "except silver")
  const ex = hp ? defExceptions(def) : [];
  if (ex.length)
    wrap.append(
      h(
        "div",
        { class: "row", style: "flex-wrap:wrap;gap:4px 14px;margin-top:6px" },
        ex.map((x) =>
          h(
            "label",
            { class: "check", style: "flex:0 0 auto;margin:0" },
            h("input", {
              type: "checkbox",
              checked: hpForm.x.includes(x),
              onchange: (ev) => {
                hpForm.x = ev.target.checked
                  ? [...hpForm.x, x]
                  : hpForm.x.filter((y) => y !== x);
                showPreview();
              },
            }),
            " " + (x === "magic" ? "magic weapon" : x),
          ),
        ),
      ),
    );
  if (types || (ext && ext.parse)) wrap.append(preview);
  // the buttons
  if (hp) {
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-red",
            onclick: need((v) =>
              run(v + (words().length ? " " + words().join(" ") : "")),
            ),
          },
          "💥 Damage",
        ),
        h(
          "button",
          { class: "btn-green", onclick: need((v) => run("+" + v)) },
          "💚 Heal",
        ),
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-small", onclick: need((v) => run("=" + v)) },
          "= Set to",
        ),
        h(
          "button",
          { class: "btn-small", onclick: need((v) => run("max " + v)) },
          "Max " + sys.hpName,
        ),
        h(
          "button",
          { class: "btn-small", onclick: need((v) => run("temp " + v)) },
          "🛡️ Temp",
        ),
      ),
    );
    // the game's own controls (Daggerheart thresholds, Vampire superficial damage)
    const own = ext && ext.panel && ext.panel(hp, run, n);
    if (own) wrap.append(own);
  } else
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-gold",
            onclick: need((v) => run("=" + Math.max(1, v))),
          },
          "Set " + sys.hpName,
        ),
      ),
    );
  // or type it, the old way: also the game's own commands
  const cmd = h("input", {
    class: "hpcmd",
    autocomplete: "off",
    placeholder:
      "Or type: 7, +5, =20, max 30, temp 8" + (types ? ", 12 fire" : ""),
    "data-keep": "hp-cmd",
  });
  cmd.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      run(cmd.value);
    }
  });
  wrap.append(h("div", { style: "margin-top:12px" }, cmd));
  if (ext && ext.help)
    wrap.append(
      h(
        "div",
        { class: "muted", style: "font-size:12px;margin-top:4px" },
        ext.help(hp).trim(),
      ),
    );
  return wrap;
}

// one HP change, typed the way the DM would say it: "7", "+5", "=20", "max 30", "temp 8", "12 fire", or the
// game's own ("thr 7 14", "s6"). True if it was saved (the sheet closes), false if it needs fixing.
export function runHP(key, name, cmd) {
  app.undoLabel = name + " HP";
  try {
    return hpCommand(key, name, cmd);
  } finally {
    app.undoLabel = null;
  }
}

export function hpCommand(key, name, v) {
  const hp = (S.hp || {})[key];
  const ext = SYS().health.enemyHP,
    types = SYS().health.damageTypes,
    mon = types ? monsterOfKey(key, name) : null,
    def = mon && mon.def;
  if (v == null || !String(v).trim()) return false;
  v = String(v);
  // spaces go, except between two numbers: "thr 7 14" is 7 and 14, not 71 and 4
  let t = v
      .trim()
      .toLowerCase()
      .replace(/(\d)\s+(?=\d)/g, "$1,")
      .replace(/\s+/g, ""),
    typedNote = null;
  // "12 fire": the monster's immunities, resistances and weaknesses, then on as plain damage
  const typed = v
    .trim()
    .toLowerCase()
    .match(/^-?(\d+)\s+([a-z][a-z\s-]*)$/);
  if (typed) {
    const r = typedDamage(def, +typed[1], typed[2].trim().split(/\s+/), types);
    t = String(r.n);
    typedNote = r.note;
  }
  let cur = hp ? hp.cur : null,
    max = hp ? hp.max : null,
    temp = hp ? hp.temp || 0 : 0,
    m,
    note = null,
    dmgTaken = 0;
  const wasUp = hp ? hp.cur > 0 : true;
  // the game's own commands first (e.g. Daggerheart thresholds, Vampire superficial damage)
  const own = ext && ext.parse(t, hp);
  if (own && own.error) return toast(own.error);
  if (own && own.save)
    return WR(
      lookUpd(key, own.save, {
        ["secrets/" + S.code + "/hp/" + key]: own.save,
      }),
    ).then(() => toast(own.msg));
  if (own) {
    cur = own.cur;
    dmgTaken = own.dmg || 0;
    note = own.note || null;
  } else if ((m = t.match(/^(?:temp|t)=?(\d+)$/))) {
    if (cur === null)
      return toast("Set HP first (e.g. =20), then add temp HP.");
    note = +m[1]
      ? temp
        ? "Temp HP replaced: " + temp + " \u2192 " + m[1] + "."
        : m[1] + " temp HP added."
      : "Temp HP removed.";
    temp = +m[1];
  } else if ((m = t.match(/^max=?(\d+)$/))) {
    max = Math.max(1, +m[1]);
    if (cur === null || cur > max) cur = max;
  } else if ((m = t.match(/^=(-?\d+)$/))) {
    cur = +m[1];
    if (max === null || cur > max) max = Math.max(1, cur);
  } else if ((m = t.match(/^\+(\d+)$/))) {
    if (cur === null) return toast("Set HP first (e.g. =20).");
    cur = Math.min(max, cur + +m[1]);
  } else if ((m = t.match(/^-?(\d+)$/))) {
    if (cur === null) {
      cur = max = Math.max(1, +m[1]);
    } // no HP yet: a plain number sets it
    else {
      const sk = soak({ temp }, +m[1]);
      temp = sk.temp;
      cur = cur - sk.rest;
      dmgTaken = +m[1];
      if (sk.used)
        note =
          "Temp HP took " +
          sk.used +
          (sk.rest ? ", " + sk.rest + " to HP." : " (no HP lost).");
    }
  } else
    return toast(
      "Didn\u2019t understand that. Try 7, +5, =20, max 30 or temp 8.",
    );
  cur = Math.max(-9999, Math.min(99999, cur));
  const o = { cur, max };
  if (temp > 0) o.temp = Math.min(99999, temp);
  if (hp && hp.major) {
    o.major = hp.major;
    if (hp.severe) o.severe = hp.severe;
  }
  if (typedNote) note = typedNote + (note ? " " + note : "");
  WR(lookUpd(key, o, { ["secrets/" + S.code + "/hp/" + key]: o })).then(() => {
    if (cur <= 0)
      toast(
        (note ? note + " " : "") + name + " is down. Tap ✕ to remove them.",
      );
    else if (note) toast(note);
    if (dmgTaken > 0 && wasUp)
      concentrationAfterDamage("e_" + key, dmgTaken, cur <= 0);
    if (cur <= 0 && wasUp && !isHiddenEnemy("e_" + key))
      logEvent("💀 " + entityName("e_" + key) + " is down");
  });
  return true;
}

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
            onclick: () =>
              WR({
                ["secrets/" + S.code + "/enemies/" + e.key]: null,
                ["secrets/" + S.code + "/hp/" + e.key]: null,
                ["secrets/" + S.code + "/masks/" + e.key]: null,
              }),
          },
          "✕",
        ),
      ),
    );
  });
  box.append(l);
}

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
  const rolled = [],
    hps = [];
  for (let i = 1; i <= count; i++) {
    const roll =
      g.fixed != null
        ? g.fixed
        : Math.max(-20, Math.min(99, d20s[i - 1] + (g.bonus || 0)));
    rolled.push(roll);
    const key = randKey() + i;
    upd[where + key] = {
      name: shown[i - 1],
      emoji: g.mask ? PUBLIC_UNKNOWN.emoji : g.emoji || "👹",
      roll,
    };
    // which monster from the list it is (for its stat block, resistances, abilities, XP)
    saveRef(key, g.ref);
    if (g.legend && feature("legendary"))
      upd["rooms/" + S.code + "/legend/" + key] = {
        max: g.legend,
        left: g.legend,
      };
    if (g.mask)
      upd["secrets/" + S.code + "/masks/" + key] = {
        name: names[i - 1],
        emoji: g.emoji || "👹",
      };
    if (g.boss) upd[where + key].boss = true;
    if (g.rel) upd[where + key].rel = g.rel;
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

/* ---------- how hurt an enemy looks, for players (when the DM turns it on) ----------
   The HP itself is DM-only, so the DM's app writes a rough tier on the enemy's public record. */
export const LOOKS = [
  "Unhurt",
  "🩹 Hurt",
  "🩸 Bloodied",
  "🩸 Near death",
  "💀 Down",
];
export const enemyLookOn = () => !!(R().settings || {}).enemyLook;
export function lookTier(hp) {
  if (!hp || !hp.max) return null;
  if (hp.cur <= 0) return 4;
  const f = hp.cur / hp.max;
  return f <= 0.25 ? 3 : f <= 0.5 ? 2 : f < 1 ? 1 : 0;
}
// adds the look for this HP to `upd` (root paths), if the setting's on and players can see the enemy
export function lookUpd(key, hp, upd) {
  if (enemyLookOn() && ((R().init || {}).enemies || {})[key])
    upd["rooms/" + S.code + "/init/enemies/" + key + "/look"] = lookTier(hp);
  return upd;
}
export const toggleEnemyLook = U("Enemy health for players", () => {
  const on = !enemyLookOn(),
    upd = { ["rooms/" + S.code + "/settings/enemyLook"]: on || null };
  for (const k of Object.keys((R().init || {}).enemies || {}))
    upd["rooms/" + S.code + "/init/enemies/" + k + "/look"] = on
      ? lookTier((S.hp || {})[k])
      : null;
  WR(upd)
    .then(() =>
      toast(
        on
          ? "Players now see how hurt enemies look (Unhurt, Bloodied…), never their HP"
          : "Players no longer see how hurt enemies are",
      ),
    )
    .catch(quiet);
});
