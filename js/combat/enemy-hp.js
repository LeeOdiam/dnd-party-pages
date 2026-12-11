/* An enemy's HP, for the DM: the HP button on its row, the HP sheet (Damage / Heal / Set / Max / Temp,
   damage types, the game's own controls), the typed commands behind it ("7", "+5", "=20", "12 fire"),
   and how hurt it looks to players when the DM shares that. */
import { monsterOfKey } from "./bestiary.js";
import { concentrationAfterDamage } from "./conditions.js";
import { enemyACPanel } from "./defense.js";
import { statBlockView } from "./statblock.js";
import { WR, quiet } from "../core/db.js";
import { $, closeSheet, h, openSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { R, S, app, entityName, isHiddenEnemy } from "../core/state.js";
import { U } from "../core/undo.js";
import { defExceptions, defSummary, soak, typedDamage } from "../systems/hp.js";
import { SYS } from "../systems/index.js";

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
let sbOpen = false; // the stat block in the HP sheet is unfolded (this visit)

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
  // its AC (Daggerheart: Difficulty), and whether players see it
  const acp = enemyACPanel(key);
  if (acp) wrap.append(acp);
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
  // its stat block, from the monster list (folded until the DM opens it)
  const sb = statBlockView(mon || monsterOfKey(key, name));
  if (sb) {
    const det = h(
      "details",
      { class: "sbwrap" },
      h("summary", {}, "📖 Stat block"),
      sb,
    );
    det.open = sbOpen;
    det.addEventListener("toggle", () => (sbOpen = det.open));
    wrap.append(det);
  }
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
  // HP stops at 0 (as players' does), so healing a downed enemy starts from 0
  cur = Math.max(0, Math.min(99999, cur));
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
