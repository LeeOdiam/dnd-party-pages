/* Cosmere RPG: health, focus, injuries. */
import { condsOf } from "../../combat/conditions.js";
import { W, quiet } from "../../core/db.js";
import { diceOf } from "../../core/dice.js";
import { h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { deathOf, phpOf, prof } from "../../core/state.js";
import { randKey, rollDie } from "../../core/util.js";
import { hpObj, restHeal, setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, stat } from "../stats.js";
import { addCond, amountRow, counter, hpLine, removeCond } from "../widgets.js";

/* ---------- Cosmere: health, focus, injuries ---------- */
export const INJURY = (r) =>
  r <= -6
    ? ["Death", null]
    : r <= 0
      ? ["Permanent injury", "x_inj_perm"]
      : r <= 5
        ? ["Vicious injury", "x_inj_vic"]
        : r <= 15
          ? ["Shallow injury", "x_inj_sha"]
          : ["Flesh wound", "x_inj_fle"];

export function cosInjuryCount(uid) {
  return Object.keys(condsOf("p_" + uid)).filter((k) => k.startsWith("x_inj"))
    .length;
}

export function cosDamage(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Dead.");
  if (!hp) return toast("Track health first.");
  const cur = Math.max(0, hp.cur - amt);
  if (cur === 0) {
    addCond(uid, "unconscious");
    return setLife(
      uid,
      hpObj(0, hp.max, 0),
      { down: true },
      "At 0 health: Unconscious. Roll for an injury.",
    );
  }
  setLife(uid, hpObj(cur, hp.max, 0), undefined, null);
}

export function cosInjury(uid) {
  const n = cosInjuryCount(uid),
    def = stat(uid, "deflect", 0),
    d20 = rollDie(20),
    r = d20 + def - 5 * n;
  const [label, id] = INJURY(r);
  const msg =
    "🎲 Injury roll " +
    d20 +
    (def ? " + " + def + " deflect" : "") +
    (n ? " − " + 5 * n : "") +
    " = " +
    r +
    ": " +
    label +
    ".";
  if (!id) return setLife(uid, undefined, { dead: true }, msg);
  W({ ["conds/p_" + uid + "/" + id + "_" + randKey().slice(-4)]: label })
    .then(() => {
      toast(msg);
      logEvent("🩹 " + prof(uid).name + ": " + label);
    })
    .catch(quiet);
}

export function cosPanel(uid, wrap) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  wrap.append(hpLine(uid));
  if (d.dead) return deadBox(uid, wrap);
  if (hp && hp.cur <= 0)
    wrap.append(
      h(
        "div",
        { class: "deathbox stable" },
        h("b", {}, "💤 Unconscious at 0 health"),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Each time you’re reduced to or damaged at 0 health, roll for an injury: d20 + deflect, −5 per injury you already have.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            { class: "btn-gold", onclick: () => cosInjury(uid) },
            "🎲 Injury roll",
          ),
        ),
      ),
    );
  if (hp)
    wrap.append(
      amountRow(uid, [
        [
          "Damage",
          "btn-red",
          (v) => {
            cosDamage(uid, v);
          },
        ],
        [
          "Heal",
          "btn-green",
          (v) => {
            const c = Math.min(hp.max, hp.cur + v);
            if (hp.cur <= 0 && c > 0) removeCond(uid, "unconscious");
            setLife(uid, hpObj(c, hp.max, 0), c > 0 ? null : undefined, null);
          },
        ],
      ]),
    );
  wrap.append(
    counter(uid, "focus", "🎯 Focus", { maxKey: "focusMax" }),
    counter(uid, "focusMax", "Max focus", { max: 99, hideMax: true }),
    counter(uid, "invest", "✨ Investiture", { maxKey: "investMax" }),
    counter(uid, "investMax", "Max Investiture", { max: 99, hideMax: true }),
    counter(uid, "deflect", "🛡️ Deflect", { max: 20, hideMax: true }),
  );
}

/* ---------- how hard a fight is: threat (Stormlight Handbook ch. 10, "Scaling Threat", p. 348) ----------
   Each adversary counts as a share of the party: a minion ½, a rival 1, a boss 4, doubled for each tier it's
   above the party and halved for each tier below. Divided by the number of players: under 0.75 is Easy, under
   1.25 Average, under 1.75 Hard. (These numbers are as a fan-made encounter tool lists them; check them
   against the book.) */
const COS_ROLE = { minion: 0.5, rival: 1, boss: 4 };
// character tiers: levels 1–5, 6–10, 11–15, 16–20, 21 and up
export const cosTier = (level) =>
  Math.max(1, Math.min(5, Math.ceil((level || 1) / 5)));
const cosShare = (e, p) =>
  (COS_ROLE[e.stats && e.stats.role] || 1) *
  Math.pow(2, ((e.stats && e.stats.tier) || 1) - cosTier(p.level));
const cosThreat = (foes, p) =>
  foes.reduce((a, e) => a + cosShare(e, p), 0) / Math.max(1, p.size);
const COS_BANDS = [
  ["Easy", 0.75, "easy"],
  ["Average", 1.25, "ok"],
  ["Hard", 1.75, "hard"],
  ["Above Hard", Infinity, "deadly"],
];
function rateCos(foes, p) {
  const v = cosThreat(foes, p),
    [label, , tone] = COS_BANDS.find(([, b]) => v < b);
  return {
    label,
    tone,
    detail:
      (Math.round(v * 100) / 100).toLocaleString("en-US") +
      " threat per player · Easy under 0.75 · Average under 1.25 · Hard under 1.75 · " +
      p.size +
      " × tier " +
      cosTier(p.level) +
      " (level " +
      p.level +
      ")",
  };
}
const genCos = {
  tierOf: cosTier,
  note: () =>
    "Threat: minion ½, rival 1, boss 4, ×2 for each tier above the party",
  choices: () => [
    { id: "easy", label: "Easy", lo: 0.4, hi: 0.7499 },
    { id: "average", label: "Average", lo: 0.75, hi: 1.2499, mid: true },
    { id: "hard", label: "Hard", lo: 1.25, hi: 1.7499 },
    { id: "abovehard", label: "Above Hard", lo: 1.75, hi: 2.5 },
  ],
  value: cosThreat,
  cost: cosShare,
  // the party's tier, or one either side
  fits: (e, p) =>
    Math.abs(((e.stats && e.stats.tier) || 1) - cosTier(p.level)) <= 1,
  kinds: (e) => [String((e.stats && e.stats.type) || "").toLowerCase()],
  // Roshar's own places
  places: [
    {
      id: "warcamp",
      emoji: "⚔️",
      label: "Army & warcamp",
      words:
        "soldier, archer, sergeant, officer, shardbearer, duelist, axehound",
    },
    {
      id: "plains",
      emoji: "🏜️",
      label: "Shattered Plains",
      words:
        "chasmfiend, listener, stormform, fused, soldier, archer, shardbearer, thunderclast",
    },
    {
      id: "city",
      words:
        "town watch, smuggler, assassin, cultist, bandit, duelist, officer",
    },
    {
      id: "road",
      words: "bandit, smuggler, archer, axehound, whitespine",
    },
    {
      id: "wilds",
      emoji: "🌿",
      label: "Wilds",
      kinds: ["animal"],
    },
    { id: "cult", words: "cultist, assassin" },
    {
      id: "singers",
      emoji: "⚡",
      label: "Singers & Fused",
      words: "listener, stormform, fused, thunderclast",
    },
  ],
};

/* ---------- the adversary's stat block (combat/statblock.js) ---------- */
const capC = (w) => String(w || "").replace(/^./, (c) => c.toUpperCase());
// "+7 to hit, reach 5 ft., 1d8+3 keen." → a to-hit roll and a damage roll
function cosRolls(text) {
  const hit = String(text || "").match(/([+-]\d+) to hit/),
    dmg = diceOf(String(text || "").replace(/^[^,]*to hit,?/, ""));
  return [
    ...(hit ? [{ label: hit[1] + " to hit", expr: "1d20" + hit[1] }] : []),
    ...(dmg ? [{ label: dmg, expr: dmg }] : []),
  ];
}
function statBlockCos(m) {
  const s = m.stats || {},
    d = s.defenses || {},
    at = s.attributes || {};
  return {
    sub:
      "Tier " +
      s.tier +
      " " +
      capC(s.role) +
      " · " +
      [s.size, s.type].filter(Boolean).join(" "),
    chips: [
      ["Physical", d.physical],
      ["Cognitive", d.cognitive],
      ["Spiritual", d.spiritual],
      ["Health", s.health],
      ["Focus", s.focus],
      ["Investiture", s.investiture],
      ["Deflect", s.deflect],
      ["Move", s.movement],
    ],
    grid: Object.entries(at).map(([k, v]) => [k.slice(0, 3).toUpperCase(), v]),
    lines: [
      [
        "Skills",
        Object.entries(s.skills || {})
          .map(([k, v]) => k + " +" + v)
          .join(", "),
      ],
      ["Notes", s.notes],
    ],
    sections: [
      {
        title: "Actions",
        card: true,
        items: (s.actions || []).map((a) => ({
          name: a.name,
          text: a.text,
          rolls: cosRolls(a.text),
        })),
      },
      {
        title: "Features",
        card: "names",
        items: (s.features || []).map((f) => ({ name: f.name, text: f.text })),
      },
    ],
  };
}

/* ---------- rests (combat/rest.js): a short rest's recovery die goes to health and/or focus (the player's
   choice); a long rest brings back all health and focus, takes 1 off Exhausted and heals flesh wounds ---------- */
const restCos = {
  kinds: { short: "Short rest", long: "Long rest" },
  icons: { short: "☕", long: "🌙" },
  what: {
    short:
      "An hour or more. Each player rolls their recovery die and adds it to health, focus, or both.",
    long: "Eight hours with sleep: all health and focus back, Exhausted −1, flesh wounds heal. Trackers refill.",
  },
  ask: { short: true },
  apply(kind, uid, upd, notes) {
    if ((deathOf(uid) || {}).dead)
      return (notes.push(prof(uid).name + " is dead"), false);
    if (kind !== "long") return true;
    const hp = phpOf(uid),
      fm = stat(uid, "focusMax", null),
      c = condsOf("p_" + uid);
    if (hp) restHeal(uid, hp.max, upd);
    if (hp && hp.cur <= 0 && c.unconscious)
      upd["conds/p_" + uid + "/unconscious"] = null;
    if (typeof fm === "number" && stat(uid, "focus", 0) < fm)
      upd["stats/" + uid + "/focus"] = fm;
    if (c.exhausted)
      upd["conds/p_" + uid + "/exhausted"] =
        c.exhausted > 1 ? c.exhausted - 1 : null;
    for (const k of Object.keys(c))
      if (k.startsWith("x_inj_fle")) upd["conds/p_" + uid + "/" + k] = null;
    return true;
  },
  prompt: () => ({
    text: "Roll your recovery die and split it between health and focus.",
    fields: [
      { id: "hp", label: "Health back", min: 0, max: 99, def: "" },
      { id: "focus", label: "Focus back", min: 0, max: 99, def: 0 },
    ],
  }),
  finish(kind, uid, v) {
    const hp = phpOf(uid),
      fm = stat(uid, "focusMax", null),
      upd = {};
    if (hp && v.hp > 0) {
      restHeal(uid, Math.max(0, hp.cur) + v.hp, upd);
      if (hp.cur <= 0 && condsOf("p_" + uid).unconscious)
        upd["conds/p_" + uid + "/unconscious"] = null;
    }
    if (v.focus > 0) {
      const f = stat(uid, "focus", 0) + v.focus;
      upd["stats/" + uid + "/focus"] =
        typeof fm === "number" ? Math.min(fm, f) : f;
    }
    return {
      upd,
      trk: {},
      log:
        "☕ " +
        prof(uid).name +
        ": +" +
        (v.hp || 0) +
        " health, +" +
        (v.focus || 0) +
        " focus",
    };
  },
};

export const cosmere = {
  id: "cosmere",
  rest: restCos,
  statBlock: statBlockCos,
  name: "Cosmere RPG",
  gm: "GM",
  turn: "fastslow",
  hpName: "Health",
  level: { max: 30 },
  // how hard a fight is (threat, from the party's tier); no XP sheet
  encounter: { level: true, rate: rateCos, gen: genCos },
  sheet: [
    { id: "hp", label: "Max health", kind: "php", min: 1, max: 999 },
    {
      id: "deflect",
      label: "Deflect",
      kind: "stat",
      key: "deflect",
      min: 0,
      max: 99,
    },
    {
      id: "focusMax",
      label: "Max focus",
      kind: "stat",
      key: "focusMax",
      min: 0,
      max: 99,
    },
    {
      id: "investMax",
      label: "Max Investiture",
      kind: "stat",
      key: "investMax",
      min: 0,
      max: 99,
    },
  ],
  initLabel: "Turn",
  features: { reaction: true },
  conds: [
    C(
      "afflicted",
      "🧪",
      "Afflicted",
      "Takes damage at the end of each of its turns. Several can stack.",
    ),
    C(
      "determined",
      "🔥",
      "Determined",
      "On a failed test, can add an Opportunity (then this ends).",
    ),
    C(
      "disoriented",
      "😵‍💫",
      "Disoriented",
      "No reactions; senses obscured; disadvantage on Perception.",
    ),
    C(
      "empowered",
      "✨",
      "Empowered",
      "Advantage on tests; Investiture refills each turn. Ends with the scene.",
    ),
    C("enhanced", "⬆️", "Enhanced", "An attribute gets a bonus."),
    C(
      "exhausted",
      "🥱",
      "Exhausted",
      "Penalty to test results. Drops by 1 after each long rest.",
      { max: 5 },
    ),
    C("focused", "🎯", "Focused", "Abilities that cost focus cost 1 less."),
    C("immobilized", "⛓️", "Immobilized", "Movement 0 and can’t be moved."),
    C(
      "prone",
      "🛌",
      "Prone",
      "Slowed; melee attacks against you have advantage.",
    ),
    C(
      "restrained",
      "🪢",
      "Restrained",
      "Movement 0; disadvantage on tests except escaping.",
    ),
    C("slowed", "🐢", "Slowed", "Movement halved."),
    C("stunned", "💫", "Stunned", "No reactions and two fewer actions."),
    C(
      "surprised",
      "❗",
      "Surprised",
      "No reactions, no fast turn, one fewer action. Ends after your next turn.",
    ),
    C("unconscious", "💤", "Unconscious", "Can’t move or communicate; Prone."),
  ],
  health: {
    hurt: (uid, n) => cosDamage(uid, n), // damage to several targets (combat/area.js)
    state: (uid) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid);
      return d.dead ? "dead" : hp && hp.cur <= 0 ? "stable" : "ok";
    },
    summary: (uid, showHP) => {
      const st = cosmere.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "stable") return lifeLabel("💤 Unconscious (0 health)");
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, cosPanel),
    phrase: genericPhrase,
    turnBanner: (st) => downText(st),
  },
};
