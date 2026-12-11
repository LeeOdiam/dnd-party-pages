/* Call of Cthulhu 7e: major wounds, dying, Sanity. */
import { diceOf } from "../../core/dice.js";
import { h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { deathOf, phpOf, prof } from "../../core/state.js";
import { rollDie } from "../../core/util.js";
import { hpObj, setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, setStats, stat } from "../stats.js";
import { addCond, amountRow, counter, hpLine, removeCond } from "../widgets.js";

/* ---------- Call of Cthulhu 7e: major wounds, dying, Sanity ---------- */
export function cocDamage(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Already dead.");
  if (!hp) return toast("Track HP first.");
  if (amt >= hp.max)
    return setLife(
      uid,
      hpObj(0, hp.max, 0),
      { dead: true },
      "A single wound of " + amt + " (max HP " + hp.max + "): killed outright.",
    );
  const major = d.major || amt >= Math.ceil(hp.max / 2);
  const cur = Math.max(0, hp.cur - amt);
  const death = {};
  if (major) death.major = true;
  if (cur === 0 && major) death.dying = true;
  let msg =
    !d.major && major
      ? "Major wound! Make a CON roll or fall unconscious."
      : null;
  if (cur === 0 && major)
    msg =
      "At 0 HP with a major wound: dying. CON roll at the end of each round.";
  else if (cur === 0) {
    msg = "At 0 HP: unconscious (no major wound, so not dying).";
    addCond(uid, "unconscious");
  }
  setLife(uid, hpObj(cur, hp.max, 0), death.major ? death : undefined, msg);
}

export function cocHeal(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Dead.");
  const cur = Math.min(hp.max, hp.cur + amt);
  const major = d.major && cur < Math.ceil(hp.max / 2);
  if (hp.cur === 0 && cur > 0) removeCond(uid, "unconscious");
  setLife(
    uid,
    hpObj(cur, hp.max, 0),
    major ? { major: true } : null,
    d.major && !major ? "Major wound healed." : null,
  );
}

export function cocLoseSan(uid, amt) {
  const san = stat(uid, "san", 0),
    left = Math.max(0, san - amt);
  setStats(uid, { san: left });
  const tips = [];
  if (amt >= 5)
    tips.push(
      "5+ Sanity lost at once: make an INT roll. If it succeeds, temporary insanity (and a bout of madness).",
    );
  if (left === 0) tips.push("Sanity 0: permanently insane.");
  logEvent("🌀 " + prof(uid).name + " lost " + amt + " Sanity");
  toast(tips.join(" ") || "Lost " + amt + " Sanity.");
}

export function cocPanel(uid, wrap) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  wrap.append(
    hpLine(
      uid,
      d.major ? h("span", { class: "life bad" }, " 🩸 Major wound") : null,
    ),
  );
  if (d.dead) return deadBox(uid, wrap, true);
  if (d.dying)
    wrap.append(
      h(
        "div",
        { class: "deathbox" },
        h("b", {}, "💀 Dying"),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Make a CON roll at the end of each round. One failure and the investigator dies. First Aid can stabilise them.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small btn-green",
              onclick: () =>
                logEvent("🎲 " + prof(uid).name + " passed a CON roll"),
            },
            "✔ Passed CON roll",
          ),
          h(
            "button",
            {
              class: "btn-small btn-red",
              onclick: () =>
                setLife(
                  uid,
                  undefined,
                  { dead: true, major: true },
                  "Failed CON roll: dead.",
                ),
            },
            "✖ Failed CON roll",
          ),
          h(
            "button",
            {
              class: "btn-small",
              onclick: () =>
                setLife(
                  uid,
                  hpObj(1, hp.max, 0),
                  { major: true },
                  "First Aid: stabilised at 1 HP.",
                ),
            },
            "First Aid worked",
          ),
        ),
      ),
    );
  else if (d.major && hp && hp.cur > 0)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: () => addCond(uid, "unconscious"),
          },
          "Failed CON roll: unconscious",
        ),
      ),
    );
  if (hp)
    wrap.append(
      amountRow(uid, [
        ["Damage", "btn-red", (v) => cocDamage(uid, v)],
        ["Heal", "btn-green", (v) => cocHeal(uid, v)],
      ]),
    );
  wrap.append(
    counter(uid, "san", "🌀 Sanity", { max: 99, hideMax: true }),
    amountRow(uid + "s", [["Lose Sanity", "", (v) => cocLoseSan(uid, v)]]),
    counter(uid, "luck", "🍀 Luck", { max: 99, hideMax: true }),
    counter(uid, "mp", "✨ Magic points", { max: 99, hideMax: true }),
  );
}

/* ---------- the dice roller's game roll (screens/dice.js): a d100 skill roll ----------
   Bonus dice: roll extra tens dice and keep the lowest; penalty dice keep the highest. 01 is a critical; 100 is a
   fumble (and 96–100 when the skill is under 50); half the skill is a Hard success, a fifth an Extreme one. */
export function cocRoll(skill, bp) {
  const units = rollDie(10) - 1,
    tens = Array.from({ length: 1 + Math.abs(bp || 0) }, () => rollDie(10) - 1),
    vals = tens.map((t) => t * 10 + units || 100),
    total = bp > 0 ? Math.min(...vals) : bp < 0 ? Math.max(...vals) : vals[0];
  let note = "";
  if (skill)
    note =
      total === 1
        ? "Critical success"
        : total === 100 || (skill < 50 && total >= 96)
          ? "Fumble"
          : total <= Math.floor(skill / 5)
            ? "Extreme success"
            : total <= Math.floor(skill / 2)
              ? "Hard success"
              : total <= skill
                ? "Regular success"
                : "Failure";
  const detail =
    (tens.length > 1
      ? "tens " + tens.map((t) => t * 10).join(" / ") + ", units " + units
      : "") +
    (skill ? (tens.length > 1 ? " · " : "") + "vs " + skill + "%" : "");
  return {
    total,
    note,
    detail,
    line:
      "d100" +
      (bp ? " (" + Math.abs(bp) + (bp > 0 ? " bonus" : " penalty") + ")" : "") +
      " = " +
      total +
      (skill ? " vs " + skill + "%: " + note : ""),
  };
}
const COC_DICE = [
  {
    id: "d100",
    label: "Skill roll (d100)",
    fields: [
      { id: "skill", label: "Skill %", min: 1, max: 99, optional: true },
      {
        id: "bp",
        label: "Bonus / penalty dice",
        kind: "select",
        options: [
          [-2, "2 penalty dice"],
          [-1, "1 penalty die"],
          [0, "None"],
          [1, "1 bonus die"],
          [2, "2 bonus dice"],
        ],
        def: 0,
      },
    ],
    roll: (v) => cocRoll(v.skill, v.bp),
  },
];

/* ---------- the monster's stat block (combat/statblock.js) ---------- */
const capK = (w) => String(w || "").replace(/^./, (c) => c.toUpperCase());
const pct = (skill) => ({
  label: skill + "%",
  game: "d100",
  vals: { skill, bp: 0 },
});
function statBlockCoc(m) {
  const s = m.stats || {};
  return {
    sub: capK(s.kind),
    chips: [
      ["HP", s.hp],
      ["MP", s.mp],
      ["Move", s.move],
      ["Build", s.build],
      ["Damage bonus", s.damageBonus],
      ["Armor", s.armor],
      ["Sanity loss", s.sanityLoss],
    ],
    grid: Object.entries(s.characteristics || {}),
    lines: [
      ["Attacks per round", s.attacksPerRound],
      [
        "Skills",
        Object.entries(s.skills || {})
          .map(([k, v]) => k + " " + v + "%")
          .join(", "),
      ],
      ["Spells", Array.isArray(s.spells) ? s.spells.join(", ") : s.spells],
      ["Notes", s.notes],
    ],
    sections: [
      {
        title: "Attacks",
        card: true,
        items: [
          ...(s.attacks || []).map((a) => ({
            name: a.name,
            tag: a.skill + "%",
            text: [a.damage, a.note].filter(Boolean).join(" · "),
            rolls: [
              pct(a.skill),
              ...(diceOf(a.damage)
                ? [{ label: a.damage, expr: diceOf(a.damage) }]
                : []),
            ],
          })),
          ...(s.dodge
            ? [{ name: "Dodge", tag: s.dodge + "%", rolls: [pct(s.dodge)] }]
            : []),
        ],
      },
    ],
  };
}

export const coc7 = {
  id: "coc7",
  statBlock: statBlockCoc,
  dice: COC_DICE,
  name: "Call of Cthulhu 7e",
  gm: "Keeper",
  turn: "stat",
  hpName: "HP",
  sheet: [
    { id: "hp", label: "Max HP", kind: "php", min: 1, max: 999 },
    { id: "san", label: "Sanity", kind: "stat", key: "san", min: 0, max: 99 },
    { id: "luck", label: "Luck", kind: "stat", key: "luck", min: 0, max: 99 },
    {
      id: "mp",
      label: "Magic points",
      kind: "stat",
      key: "mp",
      min: 0,
      max: 99,
    },
  ],
  initLabel: "DEX",
  features: {},
  conds: [
    C("unconscious", "💤", "Unconscious", "Out of action."),
    C("prone", "🛌", "Prone", "On the ground."),
    C(
      "bout",
      "🌀",
      "Bout of madness",
      "Lasts a few rounds; the Keeper takes control of the reaction.",
    ),
    C(
      "temp_insane",
      "😵",
      "Temporary insanity",
      "Lasts hours; prone to more bouts and delusions.",
    ),
    C(
      "indef_insane",
      "🏚️",
      "Indefinite insanity",
      "Lasts months; needs treatment.",
    ),
    C(
      "phobia",
      "😨",
      "Phobia",
      "An irrational fear picked up from an encounter.",
    ),
    C("mania", "🤪", "Mania", "A compulsion picked up from an encounter."),
  ],
  health: {
    hurt: (uid, n) => cocDamage(uid, n), // damage to several targets (combat/area.js)
    state: (uid) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid);
      return d.dead
        ? "dead"
        : d.dying
          ? "dying"
          : hp && hp.cur <= 0
            ? "stable"
            : "ok";
    },
    summary: (uid, showHP) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid),
        st = coc7.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "dying")
        return lifeLabel("💀 Dying (CON roll each round)", true);
      if (st === "stable") return lifeLabel("💤 Unconscious");
      if (d.major)
        return lifeLabel(
          "🩸 Major wound" +
            (showHP && hp ? " · " + hp.cur + "/" + hp.max : ""),
          true,
        );
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, cocPanel),
    phrase: genericPhrase,
    turnBanner: (st) =>
      downText(st, {
        dying: "💀 You\u2019re dying: CON roll at the end of the round",
      }),
  },
};
