/* Cyberpunk RED: wound states and death saves. */
import { diceOf } from "../../core/dice.js";
import { h, toast } from "../../core/dom.js";
import { S, deathOf, phpOf } from "../../core/state.js";
import { rollDie } from "../../core/util.js";
import { hpObj, refreshLife, setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, stat } from "../stats.js";
import { amountRow, counter, hpLine } from "../widgets.js";

/* ---------- Cyberpunk RED: wound states + death saves ---------- */
export function cpState(uid) {
  const hp = phpOf(uid);
  if (!hp) return null;
  if (hp.cur <= 0) return "mortal";
  if (hp.cur < Math.ceil(hp.max / 2)) return "serious";
  return hp.cur < hp.max ? "light" : "full";
}

export function cpDamage(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Flatlined.");
  if (!hp) return toast("Track HP first.");
  const cur = hp.cur - amt,
    base = stat(uid, "base", 0);
  if (hp.cur > 0 && cur <= 0)
    return setLife(
      uid,
      hpObj(Math.max(0, cur), hp.max, 0),
      { pen: base, down: true },
      "Mortally wounded! Death save at the start of each turn.",
    );
  if (hp.cur <= 0)
    return setLife(
      uid,
      undefined,
      { pen: (d.pen || base) + 1, down: true },
      "Hit while mortally wounded: Critical Injury, and the death save penalty goes up by 1.",
    );
  setLife(
    uid,
    hpObj(cur, hp.max, 0),
    undefined,
    cur < Math.ceil(hp.max / 2) && hp.cur >= Math.ceil(hp.max / 2)
      ? "Seriously wounded: −2 to all actions."
      : null,
  );
}

export function cpDeathSave(uid) {
  const d = deathOf(uid) || {},
    body = stat(uid, "body", 0);
  if (!body) return toast("Set your BODY first.");
  if (S.saving) return;
  S.saving = true;
  refreshLife();
  const roll = rollDie(10),
    pen = d.pen || 0,
    total = roll + pen;
  const p =
    roll === 10 || total >= body
      ? setLife(
          uid,
          undefined,
          { dead: true, pen, last: roll },
          "🎲 " +
            roll +
            (pen ? " + " + pen : "") +
            " vs BODY " +
            body +
            (roll === 10 ? ": a 10 always fails." : ": failed.") +
            " Flatlined.",
        )
      : setLife(
          uid,
          undefined,
          { pen: pen + 1, down: true, last: roll },
          "🎲 " +
            roll +
            (pen ? " + " + pen : "") +
            " = " +
            total +
            ", under BODY " +
            body +
            ": you hang on. Penalty is now +" +
            (pen + 1) +
            ".",
        );
  Promise.resolve(p).finally(() =>
    setTimeout(() => {
      S.saving = false;
      refreshLife();
    }, 300),
  );
}

export function cpPanel(uid, wrap) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {},
    st = cpState(uid);
  wrap.append(
    hpLine(
      uid,
      st === "serious"
        ? h("span", { class: "life bad" }, " 🩸 Seriously wounded (−2)")
        : null,
    ),
  );
  if (d.dead) return deadBox(uid, wrap, true);
  if (st === "mortal") {
    wrap.append(
      h(
        "div",
        { class: "deathbox" },
        h("b", {}, "💀 Mortally wounded"),
        d.last
          ? h("div", { class: "lastroll" }, "Last death save 🎲 " + d.last)
          : null,
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "−4 to all actions, −6 MOVE. Death save at the start of each turn: roll under BODY (" +
            (stat(uid, "body", 0) || "?") +
            ") with a penalty of +" +
            (d.pen || 0) +
            ". A 10 always fails.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-gold",
              disabled: !!S.saving,
              onclick: () => cpDeathSave(uid),
            },
            S.saving ? "Rolling…" : "🎲 Death save",
          ),
          h(
            "button",
            {
              class: "btn-small btn-green",
              onclick: () =>
                setLife(uid, hpObj(1, hp.max, 0), null, "Stabilized at 1 HP."),
            },
            "Stabilized",
          ),
        ),
      ),
    );
  }
  if (hp)
    wrap.append(
      amountRow(uid, [
        ["Damage", "btn-red", (v) => cpDamage(uid, v)],
        [
          "Heal",
          "btn-green",
          (v) => {
            const c = Math.min(hp.max, Math.max(0, hp.cur) + v);
            setLife(uid, hpObj(c, hp.max, 0), c > 0 ? null : undefined, null);
          },
        ],
      ]),
    );
  wrap.append(
    counter(uid, "body", "💪 BODY", { max: 10, hideMax: true }),
    counter(uid, "base", "☠️ Base death save penalty", {
      max: 10,
      hideMax: true,
    }),
  );
}

/* ---------- the dice roller's game roll (screens/dice.js): a d10 check ----------
   A 10 is a critical success (roll another d10 and add it); a 1 a critical failure (roll another and take it away).
   The total has to beat the DV: a tie goes to the defender. */
export function cpCheck(mod, dv) {
  const d = rollDie(10),
    extra = d === 10 ? rollDie(10) : d === 1 ? -rollDie(10) : 0,
    total = d + extra + (mod || 0),
    known = dv != null && dv !== "";
  const crit =
    d === 10
      ? "Critical success (+" + extra + ")"
      : d === 1
        ? "Critical failure (−" + -extra + ")"
        : "";
  const vs = known
    ? total > dv
      ? "beats DV " + dv
      : "doesn't beat DV " + dv
    : "";
  const note = [crit, vs].filter(Boolean).join(" · ");
  const detail =
    "d10 " +
    d +
    (extra ? (extra > 0 ? " + " : " − ") + Math.abs(extra) : "") +
    (mod ? (mod > 0 ? " + " : " − ") + Math.abs(mod) : "");
  return {
    total,
    note,
    detail,
    line: "check: " + detail + " = " + total + (note ? " · " + note : ""),
  };
}
const CP_DICE = [
  {
    id: "check",
    label: "Skill check (d10)",
    fields: [
      { id: "mod", label: "STAT + skill", min: -10, max: 40, def: 10 },
      { id: "dv", label: "DV", min: 1, max: 40, optional: true },
    ],
    roll: (v) => cpCheck(v.mod, v.dv),
  },
];

/* ---------- the NPC's stat block (combat/statblock.js) ---------- */
function statBlockCp(m) {
  const s = m.stats || {},
    ar = s.armor || {};
  return {
    sub: s.tier,
    chips: [
      ["HP", s.hp],
      ["Seriously wounded", s.seriouslyWounded],
      ["Death save", s.deathSave],
      ["Armor", "head " + (ar.head || 0) + " · body " + (ar.body || 0)],
      ["Init", s.initiative],
    ],
    grid: Object.entries(s.stats || {}),
    lines: [
      [
        "Skills",
        Object.entries(s.skills || {})
          .map(([k, v]) => k + " " + v)
          .join(", "),
      ],
      [
        "Cyberware",
        Array.isArray(s.cyberware) ? s.cyberware.join(", ") : s.cyberware,
      ],
      ["Gear", Array.isArray(s.gear) ? s.gear.join(", ") : s.gear],
      ["Notes", s.notes],
    ],
    sections: [
      {
        title: "Weapons",
        card: true,
        items: (s.weapons || []).map((w) => ({
          name: w.name,
          tag: "skill " + w.skill + (w.rof ? " · ROF " + w.rof : ""),
          text: "Damage " + w.damage,
          rolls: [
            {
              label: "skill " + w.skill,
              game: "check",
              vals: { mod: w.skill, dv: null },
            },
            ...(diceOf(w.damage)
              ? [{ label: w.damage, expr: diceOf(w.damage) }]
              : []),
          ],
        })),
      },
    ],
  };
}

export const cpred = {
  id: "cpred",
  statBlock: statBlockCp,
  dice: CP_DICE,
  name: "Cyberpunk RED",
  gm: "GM",
  turn: "initiative",
  initDie: 10,
  hpName: "HP",
  sheet: [
    { id: "hp", label: "Max HP", kind: "php", min: 1, max: 999 },
    {
      id: "bonus",
      label: "Initiative bonus (REF)",
      kind: "bonus",
      min: -20,
      max: 99,
    },
    { id: "body", label: "BODY", kind: "stat", key: "body", min: 0, max: 20 },
  ],
  initLabel: "Initiative",
  features: { rollBonus: true },
  conds: [
    C("prone", "🛌", "Prone", "On the ground."),
    C("grappled", "🤼", "Grappled", "Held by someone."),
    C(
      "on_fire",
      "🔥",
      "On fire",
      "Burning: takes damage each turn until put out.",
    ),
    C("unconscious", "💤", "Unconscious", "Out of action."),
    C("blinded", "🙈", "Blinded", "Can’t see."),
    C("deafened", "🙉", "Deafened", "Can’t hear."),
    ...[
      "Dismembered Arm",
      "Dismembered Hand",
      "Collapsed Lung",
      "Broken Ribs",
      "Broken Arm",
      "Foreign Object",
      "Broken Leg",
      "Torn Muscle",
      "Spinal Injury",
      "Crushed Fingers",
      "Dismembered Leg",
    ].map((n) =>
      C(
        "ci_" + n.toLowerCase().replace(/ /g, "_"),
        "🩸",
        n,
        "Critical injury (body). Check the table for its effect.",
        { group: "Critical injuries: body" },
      ),
    ),
    ...[
      "Lost Eye",
      "Brain Injury",
      "Damaged Eye",
      "Concussion",
      "Broken Jaw",
      "Head Foreign Object",
      "Whiplash",
      "Cracked Skull",
      "Damaged Ear",
      "Crushed Windpipe",
      "Lost Ear",
    ].map((n) =>
      C(
        "ch_" + n.toLowerCase().replace(/ /g, "_"),
        "🧠",
        n.replace("Head ", ""),
        "Critical injury (head). Check the table for its effect.",
        { group: "Critical injuries: head" },
      ),
    ),
  ],
  health: {
    hurt: (uid, n) => cpDamage(uid, n), // damage to several targets (combat/area.js)
    state: (uid) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid);
      return d.dead ? "dead" : hp && hp.cur <= 0 ? "dying" : "ok";
    },
    summary: (uid, showHP) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid),
        st = cpred.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "dying")
        return lifeLabel(
          "💀 Mortally wounded · death save +" + (d.pen || 0),
          true,
        );
      if (cpState(uid) === "serious")
        return lifeLabel(
          "🩸 Seriously wounded" +
            (showHP ? " · " + hp.cur + "/" + hp.max : ""),
          true,
        );
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, cpPanel),
    phrase: genericPhrase,
    turnBanner: (st) =>
      downText(st, { dying: "💀 Your turn: make a death save" }),
  },
};
