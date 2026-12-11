/* D&D 5e: conditions, HP, temp HP, death saves and revival. */
import {
  canEditConds,
  concBox,
  concentrationAfterDamage,
  condChips,
  condsOf,
  toggleReaction,
} from "../../combat/conditions.js";
import { defenseRow } from "../../combat/defense.js";
import { passivesRow } from "../../combat/passives.js";
import { W, quiet } from "../../core/db.js";
import { diceOf, signed } from "../../core/dice.js";
import { closeSheet, confirmTap, h, openSheet, toast } from "../../core/dom.js";
import { privatePath } from "../../core/schema.js";
import { R, S, deathOf, isDM, meUid, phpOf, prof } from "../../core/state.js";
import { rollDie, store } from "../../core/util.js";
import { openCharacter } from "../../rooms/character.js";
import { extra } from "../../screens/minimal.js";
import {
  hpObj,
  lifeSetHP,
  lifeTemp,
  refreshLife,
  restHeal,
  setLife,
  soak,
  who,
} from "../hp.js";
import { roomEdition } from "../index.js";
import { stat } from "../stats.js";
import { trackersOf, trackersRow } from "../trackers.js";
import { levelRow } from "../widgets.js";
import { xpRow } from "../xp.js";

/* =========================================================
   CONDITIONS, PLAYER HP AND DEATH SAVES
   Rules (5e, the same in 2014 and 2024 except Exhaustion's per-level effects):
   - 0 HP: unconscious and making death saves (unless massive damage: leftover damage >= max HP = dead)
   - death save at the start of each turn at 0 HP: d20, 10+ success, 9- failure,
     natural 1 = two failures, natural 20 = back up with 1 HP
   - 3 successes = stable, 3 failures = dead; counts reset when stable or healed
   - damage while at 0 HP = 1 failure (2 if a critical hit); damage >= max HP = dead
   - Exhaustion level 6 = dead
   Enemies don't make death saves: they're down at 0 HP.
   ========================================================= */
export const CONDITIONS = [
  {
    id: "blinded",
    icon: "🙈",
    name: "Blinded",
    desc: "Can’t see. Its attacks have disadvantage; attacks against it have advantage.",
  },
  {
    id: "charmed",
    icon: "💘",
    name: "Charmed",
    desc: "Can’t attack the charmer. The charmer has advantage on social checks against it.",
  },
  { id: "deafened", icon: "🙉", name: "Deafened", desc: "Can’t hear." },
  {
    id: "frightened",
    icon: "😱",
    name: "Frightened",
    desc: "Disadvantage on checks and attacks while it can see the source of its fear; can’t move closer to it.",
  },
  {
    id: "grappled",
    icon: "🤼",
    name: "Grappled",
    desc: "Speed 0. Ends if the grappler is incapacitated or it’s moved out of reach.",
  },
  {
    id: "incapacitated",
    icon: "😵",
    name: "Incapacitated",
    desc: "Can’t take actions or reactions.",
  },
  {
    id: "invisible",
    icon: "👻",
    name: "Invisible",
    desc: "Can’t be seen. Its attacks have advantage; attacks against it have disadvantage.",
  },
  {
    id: "paralyzed",
    icon: "⚡",
    name: "Paralyzed",
    desc: "Incapacitated, can’t move or speak. Attacks have advantage; hits from within 5 ft. are critical.",
  },
  {
    id: "petrified",
    icon: "🗿",
    name: "Petrified",
    desc: "Turned to stone: incapacitated and resistant to all damage.",
  },
  {
    id: "poisoned",
    icon: "🤢",
    name: "Poisoned",
    desc: "Disadvantage on attack rolls and ability checks.",
  },
  {
    id: "prone",
    icon: "🛌",
    name: "Prone",
    desc: "On the ground. Nearby attackers have advantage; ranged attackers have disadvantage.",
  },
  {
    id: "restrained",
    icon: "⛓️",
    name: "Restrained",
    desc: "Speed 0. Attacks against it have advantage; its attacks and Dex saves have disadvantage.",
  },
  {
    id: "stunned",
    icon: "💫",
    name: "Stunned",
    desc: "Incapacitated. Fails Str and Dex saves; attacks against it have advantage.",
  },
  {
    id: "unconscious",
    icon: "💤",
    name: "Unconscious",
    desc: "Incapacitated and prone, drops what it holds. Hits from within 5 ft. are critical.",
  },
];

// a copy keeps desc live (a spread would read it once, while the app is still loading)
const withDesc = (o) =>
  Object.defineProperty(o, "desc", {
    get: () => EXHAUSTION.desc,
    enumerable: true,
  });
export const EXHAUSTION_TEXT = {
  2014: "Levels 1–6: 1 disadvantage on ability checks · 2 speed halved · 3 disadvantage on attacks and saves · 4 HP maximum halved · 5 speed 0 · 6 death. The effects add up.",
  2024: "Levels 1–6: −2 per level to d20 tests and −5 ft. of speed per level. Level 6 is death. A long rest takes 1 level off.",
  both: "Levels 1–6. Penalties grow with each level (2024 rules: −2 per level to d20 tests and −5 ft. speed per level). Level 6 is death.",
};
export const EXHAUSTION = {
  id: "exhaustion",
  icon: "🥱",
  name: "Exhaustion",
  // the room's rules (meta/edition) say which
  get desc() {
    return EXHAUSTION_TEXT[roomEdition() || "both"];
  },
};

export function dndState(uid) {
  const d = deathOf(uid),
    hp = phpOf(uid);
  if (d && d.dead) return "dead";
  if (d && d.stable) return "stable";
  if (d || (hp && hp.cur <= 0)) return "dying";
  return "ok";
}

/* ---------- HP + death saves (players only) ---------- */
export function dndPhrase(prev, death) {
  if (death === undefined) return null;
  if (death === null)
    return prev === "dead"
      ? "✨ was brought back to life"
      : prev === "ok"
        ? null
        : "💪 is back up";
  if (death.dead) return "💀 has died";
  if (death.stable) return "🛌 is stable";
  if (prev === "ok") return "💀 is down and making death saves";
  return (
    "🎲 death saves ✔" +
    (death.s || 0) +
    " ✖" +
    (death.f || 0) +
    (death.last ? " (rolled " + death.last + ")" : "")
  );
}

export function addFailures(uid, n, why, last) {
  const d = deathOf(uid) || { s: 0, f: 0 };
  const f = Math.min(3, (d.f || 0) + n);
  const L = last ? { last } : {};
  if (f >= 3)
    return setLife(
      uid,
      undefined,
      { dead: true, ...L },
      why +
        ": third failure. " +
        who(uid) +
        (uid === meUid() ? " die." : " dies."),
    );
  return setLife(
    uid,
    undefined,
    { s: d.s || 0, f, stable: false, ...L },
    why + ": " + n + " failure" + (n > 1 ? "s" : "") + ".",
  );
}

export function lifeDamage(uid, amt, crit) {
  const hp = phpOf(uid),
    st = dndState(uid);
  if (hp && st === "ok" && amt > 0) {
    const rest = amt - Math.min(hp.temp || 0, amt);
    concentrationAfterDamage("p_" + uid, amt, rest >= hp.cur);
  }
  return lifeDamageCore(uid, amt, crit);
}

export function lifeDamageCore(uid, amt, crit) {
  const hp = phpOf(uid),
    st = dndState(uid);
  if (st === "dead") return toast("Already dead.");
  if (!(amt > 0)) return toast("Enter how much damage.");
  if (!hp) {
    if (st === "ok")
      return toast(
        "HP isn’t tracked here. Use “I’m down” if you dropped to 0.",
      );
    return addFailures(
      uid,
      crit ? 2 : 1,
      crit ? "Critical hit while down" : "Damage while down",
    );
  }
  const max = hp.max,
    sk = soak(hp, amt);
  const tempNote = sk.used ? "Temp HP took " + sk.used + ". " : "";
  if (!sk.rest)
    return setLife(
      uid,
      hpObj(hp.cur, max, sk.temp),
      undefined,
      "Temp HP absorbed all " + amt + " damage.",
    );
  amt = sk.rest;
  if (hp.cur > 0) {
    const left = amt - hp.cur,
      cur = Math.max(0, hp.cur - amt);
    if (cur > 0)
      return setLife(
        uid,
        hpObj(cur, max, sk.temp),
        undefined,
        tempNote ? tempNote + amt + " to HP." : null,
      );
    if (left >= max)
      return setLife(
        uid,
        hpObj(0, max, 0),
        { dead: true },
        tempNote +
          "Massive damage: " +
          who(uid) +
          (uid === meUid() ? " die" : " dies") +
          " instantly.",
      );
    return setLife(
      uid,
      hpObj(0, max, sk.temp),
      { s: 0, f: 0 },
      tempNote +
        who(uid) +
        " dropped to 0 HP: unconscious and making death saves.",
    );
  }
  if (amt >= max)
    return setLife(
      uid,
      hpObj(0, max, 0),
      { dead: true },
      "Massive damage while down: instant death.",
    );
  if (sk.used) setLife(uid, hpObj(0, max, sk.temp), undefined, null);
  addFailures(
    uid,
    crit ? 2 : 1,
    tempNote + (crit ? "Critical hit while down" : "Damage while down"),
  );
}

export function lifeHeal(uid, amt) {
  const hp = phpOf(uid),
    st = dndState(uid);
  if (st === "dead")
    return toast(
      "Dead characters need revival magic. The DM can bring them back.",
    );
  if (!hp)
    return setLife(
      uid,
      undefined,
      null,
      who(uid) + (uid === meUid() ? " are" : " is") + " back up.",
    );
  if (!(amt > 0)) return toast("Enter how much healing.");
  const cur = Math.min(hp.max, hp.cur + amt);
  setLife(
    uid,
    hpObj(cur, hp.max, hp.temp),
    cur > 0 ? null : undefined,
    hp.cur <= 0
      ? who(uid) +
          (uid === meUid() ? " are" : " is") +
          " back up with " +
          cur +
          " HP."
      : null,
  );
}

export function lifeDown(uid) {
  if (condsOf("p_" + uid).concentrating)
    concentrationAfterDamage("p_" + uid, 0, true);
  const hp = phpOf(uid);
  setLife(
    uid,
    hp ? hpObj(0, hp.max, hp.temp) : undefined,
    { s: 0, f: 0 },
    "Down: unconscious and making death saves.",
  );
}

export function lifeSave(uid, roll) {
  roll = Math.round(Number(roll));
  if (!(roll >= 1 && roll <= 30)) return toast("Enter the d20 result.");
  if (S.saving) return; // ignore a second tap until the first roll is saved
  S.saving = true;
  refreshLife();
  const done = () =>
    setTimeout(() => {
      S.saving = false;
      refreshLife();
    }, 300);
  const d = deathOf(uid) || { s: 0, f: 0 },
    hp = phpOf(uid);
  let p;
  if (roll === 20)
    p = setLife(
      uid,
      hp ? hpObj(1, hp.max, hp.temp) : undefined,
      null,
      "🎲 Natural 20! Back up with 1 HP.",
    );
  else if (roll === 1) p = addFailures(uid, 2, "🎲 Rolled a 1", 1);
  else if (roll >= 10) {
    const s = (d.s || 0) + 1;
    p =
      s >= 3
        ? setLife(
            uid,
            undefined,
            { s: 0, f: 0, stable: true, last: roll },
            "🎲 Rolled " + roll + ": third success. Stable!",
          )
        : setLife(
            uid,
            undefined,
            { s, f: d.f || 0, stable: false, last: roll },
            "🎲 Rolled " + roll + ": success.",
          );
  } else p = addFailures(uid, 1, "🎲 Rolled " + roll, roll);
  Promise.resolve(p).finally(done);
}

export function lastRollText(n) {
  if (!n) return null;
  return n === 1
    ? "1: two failures"
    : n >= 10
      ? n + ": success"
      : n + ": failure";
}

export function lifeStabilize(uid) {
  setLife(
    uid,
    undefined,
    { s: 0, f: 0, stable: true },
    who(uid) + (uid === meUid() ? " are" : " is") + " stable.",
  );
}

export const REVIVALS = [
  {
    name: "Revivify",
    hp: "one",
    desc: "Died within the last minute. Comes back with 1 HP.",
  },
  {
    name: "Raise Dead",
    hp: "one",
    desc: "Dead no longer than 10 days. Comes back with 1 HP and a \u22124 penalty to d20 tests that drops by 1 each Long Rest.",
  },
  {
    name: "Resurrection",
    hp: "full",
    desc: "Dead no more than 100 years. Comes back with all HP (also a \u22124 penalty that wears off with Long Rests).",
  },
  {
    name: "True Resurrection",
    hp: "full",
    desc: "Dead no longer than 200 years, even without a body. Comes back with all HP.",
  },
];

export function lifeRevive(uid, how, label) {
  const hp = phpOf(uid);
  let cur = null;
  if (hp)
    cur =
      how === "full"
        ? hp.max
        : how === "one"
          ? 1
          : Math.max(1, Math.min(hp.max, Math.round(Number(how)) || 1));
  const upd = { ["death/" + uid]: null };
  if (hp) upd["php/" + uid] = hpObj(cur, hp.max, 0); // temp HP doesn't survive death
  const ex = condsOf("p_" + uid).exhaustion;
  if (ex >= 6) upd["conds/p_" + uid + "/exhaustion"] = 5; // otherwise they'd die again straight away
  W(upd)
    .then(() => {
      closeSheet();
      toast(
        "✨ " +
          (label ? label + ": " : "") +
          prof(uid).name +
          " is alive" +
          (hp ? " with " + cur + " HP" : "") +
          "!" +
          (ex >= 6 ? " Exhaustion lowered to 5." : ""),
      );
    })
    .catch(quiet);
}

export function reviveSheet(uid) {
  const hp = phpOf(uid),
    wrap = h("div");
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Pick the spell or effect that brings " +
        (uid === meUid() ? "you" : prof(uid).name) +
        " back.",
    ),
  );
  REVIVALS.forEach((r) =>
    wrap.append(
      h(
        "button",
        {
          class: "cond",
          style: "width:100%;margin-bottom:6px",
          onclick: () => lifeRevive(uid, r.hp, r.name),
        },
        h(
          "b",
          {},
          "✨ " +
            r.name +
            (hp
              ? r.hp === "full"
                ? "  (" + hp.max + " HP)"
                : "  (1 HP)"
              : ""),
        ),
        h("small", {}, r.desc),
      ),
    ),
  );
  const other = h("input", {
    type: "number",
    inputmode: "numeric",
    placeholder: hp ? "HP" : "",
    "data-keep": "rev-" + uid,
  });
  wrap.append(
    h(
      "div",
      { class: "cond", style: "margin-bottom:6px" },
      h("b", {}, "✨ Something else (Wish, Reincarnate, a DM ruling…)"),
      hp
        ? h(
            "div",
            { class: "row", style: "margin-top:6px" },
            other,
            h(
              "button",
              {
                class: "btn-gold",
                style: "flex:0 0 auto",
                onclick: () => lifeRevive(uid, other.value || 1, "Revived"),
              },
              "Revive",
            ),
          )
        : h(
            "div",
            { class: "row", style: "margin-top:6px" },
            h(
              "button",
              {
                class: "btn-gold",
                onclick: () => lifeRevive(uid, "one", "Revived"),
              },
              "Revive",
            ),
          ),
    ),
  );
  return wrap;
}

// HP object with optional temp HP (temp is dropped when it reaches 0)

// temp HP soaks damage first; returns what's left over for real HP

export function pips(n, ch) {
  return ch.repeat(n) + "○".repeat(Math.max(0, 3 - n));
}

export function dndSummary(uid, showHP) {
  const st = dndState(uid),
    d = deathOf(uid) || {},
    hp = phpOf(uid);
  if (st === "dead") return h("span", { class: "life bad" }, "💀 Dead");
  const tmp =
    hp && hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null;
  if (st === "stable")
    return h("span", { class: "life" }, "🛌 Stable (0 HP)", tmp);
  if (st === "dying" && d.last)
    return h(
      "span",
      { class: "life bad" },
      "💀 Dying  ✔" +
        pips(d.s || 0, "●") +
        "  ✖" +
        pips(d.f || 0, "●") +
        "  (last 🎲" +
        d.last +
        ")",
      tmp,
    );
  if (st === "dying")
    return h(
      "span",
      { class: "life bad" },
      "💀 Dying  ✔" + pips(d.s || 0, "●") + "  ✖" + pips(d.f || 0, "●"),
      tmp,
    );
  if (showHP && hp) {
    const pct = Math.max(0, Math.min(1, hp.cur / hp.max));
    const bar = h("i", {
      class: pct <= 0.25 ? "low" : pct <= 0.5 ? "mid" : "",
    });
    bar.style.width = pct * 100 + "%";
    return h(
      "span",
      { class: "life" },
      "❤️ " + hp.cur + " / " + hp.max,
      hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null,
      h("span", { class: "hpbar" }, bar),
    );
  }
  return null;
}

export function dndPanel(uid) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {},
    st = dndState(uid),
    self = uid === meUid();
  const wrap = h("div", { class: "status-panel" });
  const amtId = "amt-" + uid;
  const amt = () =>
    Math.round(
      Number((wrap.querySelector('[data-keep="' + amtId + '"]') || {}).value),
    );
  const clearAmt = () => {
    const i = wrap.querySelector('[data-keep="' + amtId + '"]');
    if (i) i.value = "";
  };
  // HP line
  const hpLine = h(
    "div",
    { class: "row", style: "justify-content:space-between;gap:8px" },
    h(
      "div",
      { style: "flex:1" },
      hp
        ? st === "ok"
          ? dndSummary(uid, true)
          : h(
              "span",
              { class: "life" },
              (st === "dead" ? "💀 " : "❤️ ") + hp.cur + " / " + hp.max,
              hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null,
            )
        : h(
            "span",
            { class: "muted", style: "font-size:13px" },
            "HP not tracked in the app",
          ),
    ),
    h(
      "button",
      {
        class: "btn-small btn-ghost",
        style: "flex:0 0 auto",
        onclick: () => lifeSetHP(uid),
      },
      hp ? "Edit HP" : "Track HP",
    ),
  );
  wrap.append(hpLine);
  // AC, and the passives only this player and the DM see
  // (level, AC, passives, XP and trackers wait behind More in minimal view: screens/minimal.js)
  const lv = extra(levelRow(uid)),
    ac = extra(defenseRow(uid)),
    pv = extra(passivesRow(uid));
  if (lv) wrap.append(lv);
  const xr = extra(xpRow(uid));
  if (xr) wrap.append(xr);
  if (ac) wrap.append(ac);
  if (pv) wrap.append(pv);

  if (st === "dead") {
    wrap.append(
      h(
        "div",
        { class: "deathbox dead" },
        h(
          "b",
          {},
          "💀 " +
            (self ? "Your character has died" : prof(uid).name + " has died"),
        ),
        h(
          "div",
          { class: "muted", style: "font-size:13px" },
          "Only revival magic can bring them back. When someone casts it, tap Revive.",
        ),
      ),
    );
    if (isDM() || self)
      wrap.append(
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-green",
              onclick: () =>
                openSheet(
                  "Bring " + (self ? "yourself" : prof(uid).name) + " back",
                  () => reviveSheet(uid),
                ),
            },
            "✨ Revive (Revivify, Raise Dead…)",
          ),
        ),
      );
    if (self)
      wrap.append(
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            { class: "btn-gold", onclick: () => openCharacter(true) },
            "🔄 Choose another character",
          ),
        ),
      );
  } else if (st === "dying" || st === "stable") {
    const box = h("div", {
      class: "deathbox" + (st === "stable" ? " stable" : ""),
    });
    box.append(
      h(
        "b",
        {},
        st === "stable"
          ? "🛌 Stable: unconscious at 0 HP, but not dying"
          : "💀 Death saving throws",
      ),
    );
    if (st === "dying") {
      box.append(
        h(
          "div",
          { class: "pips" },
          h("span", { class: "ok" }, "Successes " + pips(d.s || 0, "●")),
          h("span", { class: "bad" }, "Failures " + pips(d.f || 0, "●")),
        ),
      );
      if (d.last)
        box.append(
          h(
            "div",
            { class: "lastroll" + (d.last >= 10 ? " ok" : " bad") },
            "Last roll 🎲 " + lastRollText(d.last),
          ),
        );
      box.append(
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Roll at the start of each turn: 10+ success, 9 or less failure. 1 = two failures, 20 = back up with 1 HP.",
        ),
      );
      const rollIn = h("input", {
        type: "number",
        inputmode: "numeric",
        min: "1",
        max: "20",
        placeholder: "d20",
        "data-keep": "save-" + uid,
      });
      box.append(
        h(
          "div",
          { class: "row", style: "margin-top:8px" },
          h(
            "button",
            {
              class: "btn-gold",
              disabled: !!S.saving,
              onclick: () => lifeSave(uid, rollDie(20)),
            },
            S.saving ? "Rolling…" : "🎲 Roll for me",
          ),
          rollIn,
          h(
            "button",
            {
              style: "flex:0 0 auto",
              onclick: () => {
                lifeSave(uid, rollIn.value);
                rollIn.value = "";
              },
            },
            "Enter",
          ),
        ),
      );
    }
    box.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small",
            onclick: () => addFailures(uid, 1, "Damage while down"),
          },
          "Took damage (+1 ✖)",
        ),
        h(
          "button",
          {
            class: "btn-small",
            onclick: () => addFailures(uid, 2, "Critical hit while down"),
          },
          "Critical hit (+2 ✖)",
        ),
      ),
    );
    box.append(
      h(
        "div",
        { class: "actions" },
        st === "dying"
          ? h(
              "button",
              { class: "btn-small", onclick: () => lifeStabilize(uid) },
              "Stabilized",
            )
          : null,
        hp
          ? null
          : h(
              "button",
              { class: "btn-small btn-green", onclick: () => lifeHeal(uid, 1) },
              "Healed: back up",
            ),
      ),
    );
    wrap.append(box);
    if (hp)
      wrap.append(
        h(
          "div",
          { class: "row", style: "margin-top:8px" },
          h("input", {
            type: "number",
            inputmode: "numeric",
            placeholder: "Amount",
            "data-keep": amtId,
          }),
          h(
            "button",
            {
              class: "btn-green",
              style: "flex:0 0 auto",
              onclick: () => {
                lifeHeal(uid, amt());
                clearAmt();
              },
            },
            "Heal",
          ),
          h(
            "button",
            {
              style: "flex:0 0 auto",
              onclick: () => {
                lifeTemp(uid, amt());
                clearAmt();
              },
            },
            "🛡️ Temp",
          ),
        ),
      );
    if (isDM())
      wrap.append(
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small btn-ghost",
              onclick: (ev) =>
                confirmTap(ev.currentTarget, "Tap again: mark dead", () =>
                  setLife(
                    uid,
                    undefined,
                    { dead: true },
                    prof(uid).name + " has died.",
                  ),
                ),
            },
            "Mark as dead",
          ),
        ),
      );
  } else {
    if (hp)
      wrap.append(
        h(
          "div",
          { class: "row", style: "margin-top:8px" },
          h("input", {
            type: "number",
            inputmode: "numeric",
            placeholder: "Amount",
            "data-keep": amtId,
          }),
          h(
            "button",
            {
              class: "btn-red",
              style: "flex:0 0 auto",
              onclick: () => {
                lifeDamage(uid, amt(), false);
                clearAmt();
              },
            },
            "Damage",
          ),
          h(
            "button",
            {
              class: "btn-green",
              style: "flex:0 0 auto",
              onclick: () => {
                lifeHeal(uid, amt());
                clearAmt();
              },
            },
            "Heal",
          ),
        ),
      );
    if (hp)
      wrap.append(
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small",
              onclick: () => {
                lifeTemp(uid, amt());
                clearAmt();
              },
            },
            "🛡️ Set temp HP",
          ),
          hp.temp
            ? h(
                "button",
                {
                  class: "btn-small btn-ghost",
                  onclick: () => lifeTemp(uid, 0),
                },
                "Remove temp HP",
              )
            : null,
        ),
      );
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-small btn-ghost", onclick: () => lifeDown(uid) },
          self ? "💀 I’m down (0 HP)" : "💀 Down (0 HP)",
        ),
      ),
    );
  }
  const cb = concBox("p_" + uid);
  if (cb) wrap.append(cb);
  const chips = condChips("p_" + uid, canEditConds("p_" + uid), prof(uid).name);
  if (chips) wrap.append(h("div", { style: "margin-top:8px" }, chips));
  if (st !== "dead" && canEditConds("p_" + uid)) {
    const used = !!(R().react || {})["p_" + uid];
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small" + (used ? "" : " btn-ghost"),
            onclick: () => toggleReaction("p_" + uid),
          },
          used ? "⤾ Reaction used (tap to undo)" : "⤾ Use my reaction",
        ),
      ),
    );
  }
  // spell slots and counters (this player and the DM)
  const tk = extra(trackersRow(uid));
  if (tk) wrap.append(tk);
  return wrap;
}

/* ---------- encounter difficulty and XP (the DM's rule set from the monster list: 2024 or 2014) ---------- */
// 2024 DMG: XP budget per character, by level: Low, Moderate, High
const BUDGET_2024 = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];
// 2014 DMG: XP thresholds per character, by level: Easy, Medium, Hard, Deadly
const THRESH_2014 = [
  [25, 50, 75, 100],
  [50, 100, 150, 200],
  [75, 150, 225, 400],
  [125, 250, 375, 500],
  [250, 500, 750, 1100],
  [300, 600, 900, 1400],
  [350, 750, 1100, 1700],
  [450, 900, 1400, 2100],
  [550, 1100, 1600, 2400],
  [600, 1200, 1900, 2800],
  [800, 1600, 2400, 3600],
  [1000, 2000, 3000, 4500],
  [1100, 2200, 3400, 5100],
  [1250, 2500, 3800, 5700],
  [1400, 2800, 4300, 6400],
  [1600, 3200, 4800, 7200],
  [2000, 3900, 5900, 8800],
  [2100, 4200, 6300, 9500],
  [2400, 4900, 7300, 10900],
  [2800, 5700, 8500, 12700],
];
// 2014: more monsters count for more (1, 2, 3–6, 7–10, 11–14, 15+); small or big parties shift a step
const MULT_2014 = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
const comma = (n) => Math.round(n).toLocaleString("en-US");
// the DM's rule set, from the monster list's switch
// the room's rules (2014 or 2024), or for a room with both, the switch in the monster list
const rules2014 = () => {
  const ed = roomEdition();
  return ed
    ? ed === "2014"
    : store.get("pq.bestiaryEd.dnd5e", "2024") === "2014";
};
const lvl5e = (p) => Math.max(1, Math.min(20, p.level || 1));
const xpOf = (e) => (e.stats && e.stats.xp) || 0;
const totalXP = (foes) => foes.reduce((a, e) => a + xpOf(e), 0);
function mult2014(n, size) {
  const step =
    n === 1 ? 1 : n === 2 ? 2 : n <= 6 ? 3 : n <= 10 ? 4 : n <= 14 ? 5 : 6;
  return MULT_2014[
    Math.max(0, Math.min(7, step + (size < 3 ? 1 : size >= 6 ? -1 : 0)))
  ];
}
function rate5e(foes, p) {
  const lvl = lvl5e(p),
    xp = totalXP(foes),
    who = p.size + " × level " + lvl;
  if (rules2014()) {
    const m = mult2014(foes.length, p.size);
    const adj = xp * m,
      [easy, medium, hard, deadly] = THRESH_2014[lvl - 1].map(
        (t) => t * p.size,
      );
    const [label, tone] =
      adj >= deadly
        ? ["Deadly", "deadly"]
        : adj >= hard
          ? ["Hard", "hard"]
          : adj >= medium
            ? ["Medium", "ok"]
            : adj >= easy
              ? ["Easy", "easy"]
              : ["Trivial", "easy"];
    return {
      label,
      tone,
      detail:
        comma(xp) +
        " XP ×" +
        m +
        " = " +
        comma(adj) +
        " · Easy " +
        comma(easy) +
        " · Medium " +
        comma(medium) +
        " · Hard " +
        comma(hard) +
        " · Deadly " +
        comma(deadly) +
        " · " +
        who +
        " (2014 rules)",
    };
  }
  const [low, mod, high] = BUDGET_2024[lvl - 1].map((t) => t * p.size);
  const [label, tone] =
    xp <= low
      ? ["Low", "easy"]
      : xp <= mod
        ? ["Moderate", "ok"]
        : xp <= high
          ? ["High", "hard"]
          : ["Above High", "deadly"];
  return {
    label,
    tone,
    detail:
      comma(xp) +
      " XP · Low ≤" +
      comma(low) +
      " · Moderate ≤" +
      comma(mod) +
      " · High ≤" +
      comma(high) +
      " · " +
      who,
  };
}

/* ---------- the encounter generator (combat/generator.js): what each difficulty means, and which monsters fit ---------- */
// "swarm of tiny beasts" is a beast, "swarm of tiny undead" undead
function kind5e(e) {
  const t = String((e.stats && e.stats.type) || "").toLowerCase(),
    m = t.match(/^swarm of \w+ (\w+?)s?$/);
  return m ? m[1] : t;
}
const gen5e = {
  note: () =>
    (rules2014() ? "2014" : "2024") +
    (roomEdition()
      ? " rules and monsters (the room's rules)"
      : " rules and monsters (switch them in the monster list)"),
  // the same lines as the ⚖️ rating; 2024 has no Deadly, so here it's up to half again over High
  choices(p) {
    const lvl = lvl5e(p),
      n = Math.max(1, p.size);
    if (rules2014()) {
      const [e, m, h, d] = THRESH_2014[lvl - 1].map((t) => t * n);
      return [
        { id: "easy", label: "Easy", lo: e, hi: m - 0.5 },
        { id: "medium", label: "Medium", lo: m, hi: h - 0.5, mid: true },
        { id: "hard", label: "Hard", lo: h, hi: d - 0.5 },
        { id: "deadly", label: "Deadly", lo: d, hi: d * 1.5 },
      ];
    }
    const [l, m, h] = BUDGET_2024[lvl - 1].map((t) => t * n);
    return [
      { id: "low", label: "Low", lo: l / 2, hi: l },
      { id: "moderate", label: "Moderate", lo: l + 1, hi: m, mid: true },
      { id: "high", label: "High", lo: m + 1, hi: h },
      { id: "deadly", label: "Deadly (above High)", lo: h + 1, hi: h * 1.5 },
    ];
  },
  value: (foes, p) =>
    rules2014() ? totalXP(foes) * mult2014(foes.length, p.size) : totalXP(foes),
  cost: xpOf,
  // not too strong for the party (CR up to level + 3), nor too weak to matter (the floor rises with level);
  // no Troll Limb, no commoners or nobles
  fits(e, p) {
    const cr = e.stats && e.stats.cr,
      lvl = lvl5e(p);
    return (
      xpOf(e) > 0 &&
      typeof cr === "number" &&
      cr <= lvl + 3 &&
      cr >= Math.max(0, Math.floor(lvl / 2) - 2) &&
      !/\b(limb|commoner|noble)\b/i.test(e.name)
    );
  },
  // swimmers that barely walk only turn up at sea
  onlyAt(e) {
    const sp = (e.stats && e.stats.speed) || {};
    return sp.swim && !(parseInt(sp.walk, 10) > 10) ? "sea" : null;
  },
  kinds: (e) => [kind5e(e)],
  // words match the monster's name (and plural), kinds its creature type; not: words that rule a monster out
  places: [
    {
      id: "crypt",
      kinds: ["undead"],
      words: "rat, bat, crawling claws, cultist, ochre jelly",
    },
    {
      id: "forest",
      kinds: ["fey", "plant"],
      words:
        "wolf, wolves, bear, boar, elk, deer, panther, tiger, owl, owlbear, spider, hawk, eagle, badger, ape, worg, weasel, centaur, unicorn, ettercap, giant wasp, green dragon, pixie, blink dog",
      not: "sea, polar, winter",
    },
    {
      id: "swamp",
      words:
        "lizardfolk, crocodile, frog, toad, hag, black dragon, hydra, shambling mound, will-o, snake, stirge, insects, troll, otyugh, giant lizard, hippopotamus, ghoul",
      not: "sea, flying, night",
    },
    {
      id: "caves",
      kinds: ["aberration", "ooze"],
      words:
        "drow, duergar, deep gnome, grimlock, kobold, goblin, bugbear, hobgoblin, troll, drider, spider, purple worm, rust monster, xorn, roper, darkmantle, grick, cloaker, shrieker, violet fungus, bat, centipede, fire beetle, bulette, basilisk, mimic, minotaur, ankheg",
      not: "sea",
    },
    {
      id: "city",
      words:
        "thug, tough, guard, spy, assassin, cultist, cult fanatic, priest, acolyte, mage, veteran, gladiator, knight, warrior infantry, wererat, doppelganger, imp, quasit, rat, mastiff, animated armor, flying sword, homunculus, vampire spawn, succubus, incubus, gargoyle, shield guardian",
      not: "diseased",
    },
    {
      id: "road",
      words:
        "bandit, thug, tough, scout, berserker, veteran, tribal warrior, gnoll, orc, hobgoblin, goblin, bugbear, ogre, wolf, wolves, worg, hyena, mastiff, blood hawk, kobold",
      not: "winter wolf",
    },
    {
      id: "cult",
      kinds: ["fiend"],
      words:
        "cultist, cult fanatic, priest, acolyte, mage, skeleton, zombie, shadow, ghoul, gargoyle",
    },
    {
      id: "sea",
      words:
        "pirate, sahuagin, merfolk, merrow, sea hag, crab, octopus, shark, whale, plesiosaurus, kraken, dragon turtle, water elemental, chuul, bronze dragon, storm giant, sea horse, seahorse, archelon, quipper",
    },
    {
      id: "mountains",
      kinds: ["giant"],
      words:
        "eagle, goat, griffon, hippogriff, harpy, manticore, wyvern, roc, red dragon, ogre, orc, troll, earth elemental, gargoyle, chimera, axe beak, blood hawk, dwarf",
      not: "storm giant, sea",
    },
  ],
};

/* ---------- the monster's stat block (combat/statblock.js), and its saving throws (combat/area.js) ---------- */
const ABIL = ["str", "dex", "con", "int", "wis", "cha"];
const abMod = (score) => Math.floor(((score || 10) - 10) / 2);
const cap = (w) => String(w || "").replace(/^./, (c) => c.toUpperCase());
const crText = (cr) =>
  cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr);
const listOf = (x) => (Array.isArray(x) ? x.join(", ") : x || "");
// "per day 3" → 3/Day; "recharge on roll 1d6 5" → Recharge 5–6
function usage5e(u) {
  let m;
  if (!u) return "";
  if ((m = u.match(/^per day (\d+)/))) return m[1] + "/Day";
  if ((m = u.match(/^recharge on roll \S+ (\d)/)))
    return "Recharge " + (m[1] === "6" ? "6" : m[1] + "–6");
  if (u === "recharge after rest") return "Recharges after a rest";
  return u;
}
const items5e = (list) =>
  (list || []).map((i) => ({
    name: i.name,
    tag: [usage5e(i.usage), i.dc ? "DC " + i.dc : ""]
      .filter(Boolean)
      .join(" · "),
    text: i.desc,
    rolls: [
      ...(typeof i.attack === "number"
        ? [
            {
              label: signed(i.attack) + " to hit",
              expr: "1d20" + signed(i.attack).replace("−", "-"),
            },
          ]
        : []),
      ...(i.damage || [])
        .map((d) => (diceOf(d) ? { label: d, expr: diceOf(d) } : null))
        .filter(Boolean),
    ],
  }));
function statBlock5e(m) {
  const s = m.stats || {},
    ab = s.abilities || {};
  const speed = Object.entries(s.speed || {})
    .map(([k, v]) =>
      k === "walk" ? v : k === "hover" ? (v ? "hover" : "") : k + " " + v,
    )
    .filter(Boolean)
    .join(", ");
  const senses = Object.entries(s.senses || {})
    .map(([k, v]) =>
      k === "passive_perception" ? "passive Perception " + v : k + " " + v,
    )
    .join(", ");
  const bonuses = (o) =>
    Object.entries(o || {})
      .map(([k, v]) => cap(k) + " " + signed(v))
      .join(", ");
  return {
    sub:
      [s.size, (s.type || "") + (s.subtype ? " (" + s.subtype + ")" : "")]
        .filter(Boolean)
        .join(" ") +
      (s.alignment ? ", " + s.alignment : "") +
      (m.ed ? " · " + m.ed + " rules" : ""),
    chips: [
      ["AC", s.ac + (s.acType ? " (" + s.acType + ")" : "")],
      ["HP", s.hp + (s.hpDice ? " (" + s.hpDice + ")" : "")],
      ["Speed", speed],
      [
        "Init",
        signed(typeof s.initiative === "number" ? s.initiative : abMod(ab.dex)),
      ],
      [
        "CR",
        crText(s.cr) +
          (s.xp ? " · " + s.xp.toLocaleString("en-US") + " XP" : ""),
      ],
    ],
    grid: ABIL.map((a) => [
      a.toUpperCase(),
      ab[a] != null ? ab[a] + " (" + signed(abMod(ab[a])) + ")" : "—",
    ]),
    lines: [
      ["Saves", bonuses(s.saves)],
      ["Skills", bonuses(s.skills)],
      ["Vulnerable", listOf(s.vulnerable)],
      ["Resists", listOf(s.resist)],
      [
        "Immune",
        [listOf(s.immune), listOf(s.conditionImmune)]
          .filter(Boolean)
          .join("; "),
      ],
      ["Senses", senses],
      ["Languages", s.languages],
      ["Gear", listOf(s.gear)],
    ],
    sections: [
      { title: "Traits", card: "names", items: items5e(s.traits) },
      { title: "Actions", card: true, items: items5e(s.actions) },
      { title: "Bonus actions", card: true, items: items5e(s.bonusActions) },
      // (offTurn: used on other turns, so only named on the monster's own turn: combat/statblock.js)
      {
        title: "Reactions",
        card: true,
        offTurn: true,
        items: items5e(s.reactions),
      },
      {
        title: "Legendary actions" + (m.legend ? " (" + m.legend + ")" : ""),
        card: true,
        offTurn: true,
        items: items5e(s.legendary),
      },
    ],
    text: s.desc,
  };
}
// saving throws for damage to several targets: its save bonus (or the ability modifier); a save takes half
const saves5e = {
  list: ABIL.map((a) => [a, a.toUpperCase()]),
  bonus: (m, id) => {
    const s = m.stats || {};
    return s.saves && typeof s.saves[id] === "number"
      ? s.saves[id]
      : abMod((s.abilities || {})[id]);
  },
  result: (total, nat, dc) => (total >= dc ? "half" : "full"),
};

/* ---------- trackers (systems/trackers.js) and rests (combat/rest.js) ---------- */
// ready-made trackers; their names and refills follow the room's rules (both: the 2024 ones)
const trackers5e = () => {
  const y24 = roomEdition() !== "2014";
  return [
    { id: "slots", label: "Spell slots", slots: 9, unit: "Level", r: "long" },
    {
      id: "insp",
      label: y24 ? "Heroic Inspiration" : "Inspiration",
      max: 1,
      r: "none",
    },
    {
      id: "hd",
      label: "Hit Dice",
      max: (uid) => stat(uid, "level", null),
      r: "hd",
    },
    { id: "rage", label: "Rage", r: y24 ? "short1" : "long" },
    { id: "ki", label: y24 ? "Focus Points" : "Ki", r: "short" },
    { id: "cd", label: "Channel Divinity", r: y24 ? "short1" : "short" },
    { id: "bard", label: "Bardic Inspiration", r: "long" },
    { id: "wild", label: "Wild Shape", r: y24 ? "short1" : "short" },
  ];
};
const rest5e = {
  kinds: { short: "Short rest", long: "Long rest" },
  icons: { short: "☕", long: "🌙" },
  what: {
    short:
      "An hour. Each player spends Hit Dice and types the HP they get back. Trackers that come back after any rest refill. Not for anyone at 0 HP.",
    long: "Full HP, temp HP gone, death saves reset, Exhaustion −1, trackers refill (Hit Dice: half back with the 2014 rules). Not for anyone at 0 HP.",
  },
  hdLabel: "Hit Dice: back after a long rest (2014: half)",
  halfHD: () => roomEdition() === "2014",
  ask: { short: true },
  // the DM's side for one player: false when they get nothing from it
  apply(kind, uid, upd, notes) {
    const st = dndState(uid),
      hp = phpOf(uid);
    if (st === "dead") return (notes.push(prof(uid).name + " is dead"), false);
    if (st !== "ok" || (hp && hp.cur <= 0))
      return (notes.push(prof(uid).name + " is at 0 HP: no rest"), false);
    if (kind !== "long") return true;
    restHeal(uid, hp ? hp.max : 0, upd, 0);
    if (deathOf(uid)) upd["death/" + uid] = null;
    const ex = condsOf("p_" + uid).exhaustion;
    if (ex) upd["conds/p_" + uid + "/exhaustion"] = ex > 1 ? ex - 1 : null;
    return true;
  },
  // the player's part of a short rest: the HP their Hit Dice gave back
  prompt(kind, uid) {
    const hd = (((S.priv || {})[uid] || {}).trk || {}).hd;
    return {
      text: "Roll the Hit Dice you spend (each + your CON modifier) and type the HP you get back.",
      fields: [
        { id: "hp", label: "HP back", min: 0, max: 999, def: "" },
        ...(hd
          ? [
              {
                id: "hd",
                label: "Hit Dice spent (" + hd.left + " left)",
                min: 0,
                max: hd.left,
                def: 0,
              },
            ]
          : []),
      ],
    };
  },
  finish(kind, uid, v) {
    const hp = phpOf(uid),
      upd = {},
      trk = {},
      n = v.hp || 0;
    if (hp && n > 0) restHeal(uid, Math.max(0, hp.cur) + n, upd);
    const hd = (((S.priv || {})[uid] || {}).trk || {}).hd;
    if (hd && v.hd) trk.hd = Math.max(0, hd.left - v.hd);
    return {
      upd,
      trk,
      log:
        "☕ " +
        prof(uid).name +
        ": +" +
        n +
        " HP" +
        (v.hd ? " (" + v.hd + " Hit Dice)" : ""),
    };
  },
};

/* ---------- XP that adds up (systems/xp.js): the XP each level needs, the same in 2014 and 2024 ---------- */
const XP5E = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000,
  120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];
const xp5e = {
  next: (lv) => (lv >= 1 && lv < 20 ? XP5E[lv] : null),
  from: (lv) => XP5E[Math.max(0, Math.min(19, lv - 1))],
  // a Hit Dice tracker sized to the level gets one more
  levelUp(uid, lv, upd, out) {
    const hd = trackersOf(uid).hd;
    if (hd && hd.max === lv - 1)
      out[privatePath(S.code, uid) + "/trk/hd"] = {
        ...hd,
        max: lv,
        left: Math.min(lv, hd.left + 1),
      };
  },
};

export const dnd5e = {
  id: "dnd5e",
  trackers: trackers5e,
  rest: rest5e,
  statBlock: statBlock5e,
  monsterSaves: saves5e,
  name: "D&D 5e",
  // how hard a fight is, and XP when it ends (monsters from the list)
  encounter: {
    level: true,
    xp: (e) => (e.stats && e.stats.xp) || 0,
    rate: rate5e,
    award: (total, size) => Math.floor(total / size),
    gen: gen5e,
  },
  gm: "DM",
  turn: "initiative",
  hpName: "HP",
  initLabel: "Initiative",
  defense: {
    key: "ac",
    label: "AC",
    enemyLabel: "AC",
    fromMonster: (m) => m.stats && m.stats.ac,
    hint: "D&D Beyond: Armor Class",
  },
  passives: [
    {
      id: "perception",
      name: "Perception",
      icon: "👁",
      hint: "D&D Beyond: Senses",
    },
    { id: "insight", name: "Insight", icon: "💭", hint: "D&D Beyond: Senses" },
    {
      id: "investigation",
      name: "Investigation",
      icon: "🔎",
      hint: "D&D Beyond: Senses",
    },
  ],
  level: { max: 20 },
  xp: xp5e,
  sheet: [
    {
      id: "hp",
      label: "Max HP",
      kind: "php",
      min: 1,
      max: 999,
      hint: "D&D Beyond: Hit Points (Max)",
    },
    {
      id: "bonus",
      label: "Initiative bonus",
      kind: "bonus",
      min: -20,
      max: 99,
      hint: "D&D Beyond: Initiative",
    },
  ],
  // the rule sets, each an entry in the Game list (systems/index.js gameChoices)
  editions: [
    { id: null, label: "2014 + 2024" },
    { id: "2024", label: "2024" },
    { id: "2014", label: "2014" },
  ],
  features: {
    concentration: true,
    legendary: true,
    // lair actions at initiative 20 are a 2014 monster rule
    get lair() {
      return roomEdition() !== "2024";
    },
    surprise: true, // 😮 Surprise before combat (combat/surprise.js)
    reaction: true,
    rollBonus: true,
  },
  // the D&D list defined with the death-save rules; Exhaustion's text follows the room's rules
  conds: [
    ...CONDITIONS,
    withDesc({
      id: EXHAUSTION.id,
      icon: EXHAUSTION.icon,
      name: EXHAUSTION.name,
      max: 6,
      deathAt: 6,
    }),
  ],
  health: {
    hurt: (uid, n) => lifeDamage(uid, n, false), // damage to several targets (combat/area.js)
    damageTypes: "multiply", // "12 fire" against a monster: immune 0, resistant half, vulnerable double
    damageTypeList: [
      "acid",
      "bludgeoning",
      "cold",
      "fire",
      "force",
      "lightning",
      "necrotic",
      "piercing",
      "poison",
      "psychic",
      "radiant",
      "slashing",
      "thunder",
    ],
    state: dndState,
    summary: dndSummary,
    panel: dndPanel,
    phrase: dndPhrase,
    turnBanner: (st) =>
      st === "dying"
        ? "💀 Your turn: roll a death saving throw"
        : st === "dead"
          ? "💀 Your character has died"
          : st === "stable"
            ? "🛌 Your turn: you\u2019re stable but unconscious"
            : "⚔️ It\u2019s your turn!",
    zeroDeath: () => ({ s: 0, f: 0 }),
  },
};
