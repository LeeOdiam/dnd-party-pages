/* Pathfinder 2e: dying, wounded, recovery checks. */
import { condsOf } from "../../combat/conditions.js";
import { initList } from "../../combat/order.js";
import { W, quiet } from "../../core/db.js";
import { diceOf, signed } from "../../core/dice.js";
import { h, toast } from "../../core/dom.js";
import { R, S, deathOf, meUid, phpOf, prof } from "../../core/state.js";
import { rollDie } from "../../core/util.js";
import {
  hpObj,
  lifeTemp,
  refreshLife,
  restHeal,
  setLife,
  soak,
} from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, setStats, stat } from "../stats.js";
import { amountRow, counter, hpLine, removeCond } from "../widgets.js";

/* ---------- Pathfinder 2e: dying, wounded, recovery checks ---------- */
export function pf2DeathAt(uid) {
  return 4 - (condsOf("p_" + uid).doomed || 0);
}

export function pf2KnockOut(uid, crit) {
  const d = deathOf(uid) || {},
    wounded = d.wounded || 0;
  const dying = (crit ? 2 : 1) + wounded;
  // the initiative move happens on the GM's phone (pf2MoveBeforeAttacker), whoever records the knock-out
  return dying >= pf2DeathAt(uid)
    ? { dead: true, wounded }
    : { dying, wounded };
}

// knocked out during combat: your initiative moves to just before the creature whose turn it is (the attacker).
// The profile's health.knockedOut: runs on the GM's phone, which can change the turn order.
export function pf2MoveBeforeAttacker(uid) {
  const I = R().init || {};
  if (!I.active || !I.currentId || I.currentId === "p_" + uid) return;
  const L = initList().map((e) => ({ id: e.id, r: e.roll })),
    me = L.findIndex((e) => e.id === "p_" + uid);
  if (me < 0) return;
  const [m] = L.splice(me, 1);
  const ci = L.findIndex((e) => e.id === I.currentId);
  L.splice(Math.max(0, ci), 0, m);
  W({ "init/order": L }).catch(quiet);
}

export function pf2Damage(uid, amt, crit) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Already dead.");
  if (!hp) return toast("Track HP first.");
  const sk = soak(hp, amt);
  if (hp.cur > 0) {
    const cur = Math.max(0, hp.cur - sk.rest);
    if (cur > 0)
      return setLife(uid, hpObj(cur, hp.max, sk.temp), undefined, null);
    const death = pf2KnockOut(uid, crit);
    return setLife(
      uid,
      hpObj(0, hp.max, sk.temp),
      death,
      death.dead
        ? "Knocked out at dying " +
            ((crit ? 2 : 1) + (d.wounded || 0)) +
            ": dead."
        : "Down! Dying " +
            death.dying +
            ". Your initiative moves to just before the attacker.",
    );
  }
  if (!sk.rest)
    return setLife(
      uid,
      hpObj(0, hp.max, sk.temp),
      undefined,
      "Temp HP absorbed it.",
    );
  const dying = (d.dying || 0) + (crit ? 2 : 1);
  if (!d.dying) {
    const death = pf2KnockOut(uid, crit);
    return setLife(
      uid,
      hpObj(0, hp.max, sk.temp),
      death,
      "Dying " + (death.dying || 4) + ".",
    );
  }
  if (dying >= pf2DeathAt(uid))
    return setLife(
      uid,
      undefined,
      { dead: true, wounded: d.wounded || 0 },
      "Dying " + dying + ": dead.",
    );
  setLife(
    uid,
    hpObj(0, hp.max, sk.temp),
    { dying, wounded: d.wounded || 0 },
    "Dying " + dying + ".",
  );
}

export function pf2Heal(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Dead characters need revival magic.");
  if (!hp) return toast("Track HP first.");
  const cur = Math.min(hp.max, hp.cur + amt);
  if (d.dying)
    return setLife(
      uid,
      hpObj(cur, hp.max, hp.temp),
      { wounded: (d.wounded || 0) + 1 },
      "Back up with " + cur + " HP. Wounded " + ((d.wounded || 0) + 1) + ".",
    );
  if (hp.cur <= 0 && cur > 0) removeCond(uid, "unconscious");
  setLife(uid, hpObj(cur, hp.max, hp.temp), undefined, null);
}

export function pf2Recovery(uid, roll) {
  const d = deathOf(uid) || {};
  if (!d.dying) return;
  if (S.saving) return;
  S.saving = true;
  refreshLife();
  const dc = 10 + d.dying;
  // degrees of success, with natural 20/1 moving it one step
  let deg = roll >= dc + 10 ? 3 : roll >= dc ? 2 : roll <= dc - 10 ? 0 : 1;
  if (roll === 20) deg = Math.min(3, deg + 1);
  if (roll === 1) deg = Math.max(0, deg - 1);
  const change = [2, 1, -1, -2][deg],
    label = ["critical failure", "failure", "success", "critical success"][deg];
  const dying = d.dying + change;
  let p;
  if (dying >= pf2DeathAt(uid))
    p = setLife(
      uid,
      undefined,
      { dead: true, wounded: d.wounded || 0, last: roll },
      "🎲 " +
        roll +
        " vs DC " +
        dc +
        ": " +
        label +
        ". Dying " +
        dying +
        ": dead.",
    );
  else if (dying <= 0)
    p = setLife(
      uid,
      undefined,
      { wounded: (d.wounded || 0) + 1, last: roll },
      "🎲 " +
        roll +
        " vs DC " +
        dc +
        ": " +
        label +
        ". No longer dying (still unconscious at 0 HP). Wounded " +
        ((d.wounded || 0) + 1) +
        ".",
    );
  else
    p = setLife(
      uid,
      undefined,
      { dying, wounded: d.wounded || 0, last: roll },
      "🎲 " + roll + " vs DC " + dc + ": " + label + ". Dying " + dying + ".",
    );
  Promise.resolve(p).finally(() =>
    setTimeout(() => {
      S.saving = false;
      refreshLife();
    }, 300),
  );
}

export function pf2Panel(uid, wrap) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {},
    self = uid === meUid();
  wrap.append(
    hpLine(
      uid,
      d.wounded
        ? h("span", { class: "life bad" }, " 🩸 Wounded " + d.wounded)
        : null,
    ),
  );
  if (d.dead) return deadBox(uid, wrap);
  if (d.dying) {
    const dc = 10 + d.dying;
    const box = h(
      "div",
      { class: "deathbox" },
      h("b", {}, "💀 Dying " + d.dying + " (dead at " + pf2DeathAt(uid) + ")"),
      d.last
        ? h("div", { class: "lastroll" }, "Last recovery check 🎲 " + d.last)
        : null,
      h(
        "div",
        { class: "muted", style: "font-size:12px" },
        "At the start of your turn: flat check DC " +
          dc +
          ". Success −1, critical success −2, failure +1, critical failure +2.",
      ),
      h(
        "div",
        { class: "row", style: "margin-top:8px" },
        h(
          "button",
          {
            class: "btn-gold",
            disabled: !!S.saving,
            onclick: () => pf2Recovery(uid, rollDie(20)),
          },
          S.saving ? "Rolling…" : "🎲 Recovery check",
        ),
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-small", onclick: () => pf2Damage(uid, 1, false) },
          "Took damage (+1)",
        ),
        h(
          "button",
          { class: "btn-small", onclick: () => pf2Damage(uid, 1, true) },
          "Critical hit (+2)",
        ),
        stat(uid, "hero", 0) > 0
          ? h(
              "button",
              {
                class: "btn-small btn-green",
                onclick: () => {
                  setStats(uid, { hero: 0 });
                  setLife(
                    uid,
                    undefined,
                    { wounded: d.wounded || 0 },
                    "Heroic Recovery: all Hero Points spent. Stable at 0 HP.",
                  );
                },
              },
              "⭐ Heroic Recovery",
            )
          : null,
      ),
    );
    wrap.append(box);
  }
  if (!hp && !d.dying)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: () => {
              const death = pf2KnockOut(uid, false);
              setLife(
                uid,
                undefined,
                death,
                death.dead ? "Dead." : "Down: dying " + death.dying + ".",
              );
            },
          },
          self ? "💀 I\u2019m down" : "💀 Down",
        ),
      ),
    );
  if (!hp && d.dying)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-green",
            onclick: () =>
              setLife(
                uid,
                undefined,
                { wounded: (d.wounded || 0) + 1 },
                "Back up. Wounded " + ((d.wounded || 0) + 1) + ".",
              ),
          },
          "Healed: back up",
        ),
      ),
    );
  if (d.wounded && !d.dying)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: () => setLife(uid, undefined, null, "Wounded cleared."),
          },
          "Clear wounded (rest or Treat Wounds)",
        ),
      ),
    );
  if (hp)
    wrap.append(
      amountRow(uid, [
        ["Damage", "btn-red", (v) => pf2Damage(uid, v, false)],
        ["Crit", "", (v) => pf2Damage(uid, v, true)],
        ["Heal", "btn-green", (v) => pf2Heal(uid, v)],
        ["🛡️ Temp", "", (v) => lifeTemp(uid, v)],
      ]),
    );
  wrap.append(counter(uid, "hero", "⭐ Hero Points", { max: 3, def: 1 }));
}

/* ---------- encounter threat and XP (GM Core: creature XP by level against the party's) ---------- */
const PF_XP = {
  "-4": 10,
  "-3": 15,
  "-2": 20,
  "-1": 30,
  0: 40,
  1: 60,
  2: 80,
  3: 120,
  4: 160,
};
const PF_THREAT = [
  ["Trivial", 40, 10, "easy"],
  ["Low", 60, 20, "easy"],
  ["Moderate", 80, 20, "ok"],
  ["Severe", 120, 30, "hard"],
  ["Extreme", 160, 40, "deadly"],
];
function pfXP(e, p) {
  const d = ((e.stats && e.stats.level) || 0) - p.level;
  if (d < -4) return 0;
  if (d > 4) return Math.round(160 * Math.pow(2, (d - 4) / 2)); // off the table: doubles every two levels
  return PF_XP[d];
}
// the threat budgets for this party (GM Core: +/- per character over or under 4)
const pfBudgets = (p) =>
  PF_THREAT.map(([n, b, adj, tone]) => [n, b + adj * (p.size - 4), tone]);
function ratePf(foes, p) {
  const xp = foes.reduce((a, e) => a + pfXP(e, p), 0),
    budget = pfBudgets(p);
  const hit = budget.find(([, b]) => xp <= b) || [
    "Beyond Extreme",
    Infinity,
    "deadly",
  ];
  return {
    label: hit[0] + " threat",
    tone: hit[2],
    detail:
      xp +
      " XP · " +
      budget.map(([n, b]) => n + " " + b).join(" · ") +
      " · " +
      p.size +
      " × level " +
      p.level,
  };
}

/* ---------- the encounter generator (combat/generator.js) ---------- */
// the creature-type traits (GM Core), for themes
const PF_TYPES = new Set(
  "aberration animal astral beast celestial construct dragon elemental ethereal fey fiend fungus giant humanoid monitor ooze plant spirit undead".split(
    " ",
  ),
);
// NPC Core people who aren't fighters (a mix with a tax collector in it isn't much of a fight)
const PF_TOWNSFOLK =
  /^(abbot|acrobat|advisor|apothecary|apprentice|astronomer|avuncular|barrister|beggar|chronicler|commoner|construction|court|dancer|departmental|dockhand|driver|drover|drunkard|dwarf smith|envoy|farmer|fisher|forlorn|gambling|globetrotting|gnome philomath|goblin chef|halfling head chef|halfling yarnspinner|harbormaster|harrow reader|innkeeper|judge|juggler|librarian|local herbalist|maestro|mayor|mechanic|merchant|messenger|mime|miner|natural scientist|navigator|noble|obsessive|orc agriculturist|physician|political|prime minister|prisoner|propagandist|sage|servant|smith|street musician|surgeon|tax collector|teacher|therapeutic|toady|tonic|torchbearer|toymaker|traveling actor|troubadour|urchin|vermin)/i;
const genPf = {
  // each threat is the XP between the one before it and its own budget, as the rating counts it
  choices(p) {
    let below = 0;
    return pfBudgets(p)
      .map(([n, b], i) => {
        const c = {
          id: n.toLowerCase(),
          label: n,
          lo: i ? below + 1 : Math.ceil(b / 2),
          hi: b,
          mid: n === "Moderate",
        };
        below = Math.max(below, b);
        return c;
      })
      .filter((c) => c.hi >= c.lo && c.hi > 0);
  },
  value: (foes, p) => foes.reduce((a, e) => a + pfXP(e, p), 0),
  cost: pfXP,
  // within 4 levels of the party (the XP table's range); no named, one-of-a-kind characters, no townsfolk
  fits(e, p) {
    const d = ((e.stats && e.stats.level) || 0) - p.level;
    return (
      d >= -4 &&
      d <= 4 &&
      e.stats.rarity !== "unique" &&
      !PF_TOWNSFOLK.test(e.name)
    );
  },
  // water creatures only turn up at sea
  onlyAt: (e) =>
    ((e.stats && e.stats.traits) || []).includes("aquatic") ? "sea" : null,
  kinds: (e) =>
    ((e.stats && e.stats.traits) || []).filter((t) => PF_TYPES.has(t)),
  // words match the name and the traits (aquatic…), kinds the creature type
  places: [
    {
      id: "crypt",
      kinds: ["undead"],
      words:
        "rat, bat, ghoul, cultist, necromancer, grave robber, gravedigger, bone scavenger",
    },
    {
      id: "forest",
      kinds: ["fey", "plant"],
      words:
        "wolf, wolves, bear, boar, elk, deer, owlbear, spider, tiger, panther, leopard, eagle, hawk, centaur, unicorn, dryad, satyr, nymph, leshy, sprite, pixie, forager, gamekeeper, hunter, poacher",
      not: "sea, polar, winter, aquatic",
    },
    {
      id: "swamp",
      words:
        "bog, swamp, marsh, mire, boggard, iruxi, lizardfolk, crocodile, alligator, frog, toad, hag, will-o, hydra, leech, mosquito, snake, troll, crawfish, ooze, slime, mud",
      not: "sea",
    },
    {
      id: "caves",
      kinds: ["aberration", "ooze", "fungus"],
      words:
        "cave, cavern, deep, tunnel, worm, spider, bat, kobold, goblin, orc, duergar, morlock, xulgath, troglodyte, mimic, roper, cloaker, basilisk, minotaur, otyugh, miner, earth diver",
      not: "sea, aquatic",
    },
    {
      id: "city",
      words:
        "guard, watch, thief, burglar, spy, assassin, cultist, mage for hire, thug, ruffian, gang, smuggler, legbreaker, bounty hunter, executioner, kingpin, constable, gendarme, squadron, inquisitor, jailer, interrogator, wererat, doppelganger, imp, rat, golem, animated, gargoyle",
    },
    {
      id: "road",
      words:
        "bandit, highwayman, brigand, ruffian, mercenary, sellsword, bounty hunter, archer sentry, wolf, wolves, warg, hyena, kholo, gnoll, orc, goblin, hobgoblin, ogre, bugbear",
    },
    {
      id: "cult",
      kinds: ["fiend"],
      words:
        "cult, cultist, fiend caller, demonologist, necromancer, false priest, blasphemer, coven, curse monger, skeleton, zombie, ghoul",
    },
    {
      id: "sea",
      words:
        "aquatic, pirate, sahuagin, merfolk, shark, octopus, squid, crab, eel, whale, kraken, sea, siren, bosun, ship captain, diver, ocean nomad, subaquatic, tidewater",
    },
    {
      id: "mountains",
      kinds: ["giant"],
      words:
        "eagle, goat, griffon, hippogriff, harpy, manticore, wyvern, roc, ogre, troll, dwarf, mountain, mountaineer, yeti, gargoyle, chimera, earth elemental, stone",
      not: "sea",
    },
  ],
};

/* ---------- degrees of success (GM Core): 10 over the DC is a critical success, 10 under a critical failure;
   a natural 20 makes it one better, a natural 1 one worse ---------- */
export const PF_DEGREES = [
  "Critical failure",
  "Failure",
  "Success",
  "Critical success",
];
export function pfDegree(total, nat, dc) {
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (nat === 20) d++;
  if (nat === 1) d--;
  return Math.max(0, Math.min(3, d));
}
const PF_DICE = [
  {
    id: "check",
    label: "Check vs DC",
    fields: [
      { id: "mod", label: "Modifier", min: -10, max: 60, def: 0 },
      { id: "dc", label: "DC", min: 1, max: 70, optional: true },
    ],
    roll(v) {
      const d = rollDie(20),
        total = d + (v.mod || 0),
        known = v.dc != null && v.dc !== "";
      const note = known
        ? PF_DEGREES[pfDegree(total, d, v.dc)] + " vs DC " + v.dc
        : "";
      const detail =
        "d20 " +
        d +
        (v.mod ? (v.mod > 0 ? " + " : " − ") + Math.abs(v.mod) : "");
      return {
        total,
        note: [d === 20 ? "natural 20" : d === 1 ? "natural 1" : "", note]
          .filter(Boolean)
          .join(" · "),
        detail,
        line: "check: " + detail + " = " + total + (note ? " · " + note : ""),
      };
    },
  },
];

/* ---------- the monster's stat block (combat/statblock.js), and its basic saves (combat/area.js) ---------- */
const capPf = (w) => String(w || "").replace(/^./, (c) => c.toUpperCase());
const listPf = (x) => (Array.isArray(x) ? x.join(", ") : x || "");
function statBlockPf(m) {
  const s = m.stats || {},
    sv = s.saves || {};
  const bonuses = (o) =>
    Object.entries(o || {})
      .filter(([, v]) => typeof v === "number")
      .map(([k, v]) => capPf(k) + " " + signed(v))
      .join(", ");
  const speed = Object.entries(s.speed || {})
    .map(([k, v]) => (k === "land" ? v + " ft." : k + " " + v + " ft."))
    .join(", ");
  return {
    sub:
      "Level " +
      s.level +
      " · " +
      [
        s.rarity && s.rarity !== "common" ? capPf(s.rarity) : "",
        s.size,
        ...(s.traits || []).map(capPf),
      ]
        .filter(Boolean)
        .join(", "),
    chips: [
      ["AC", s.ac + (s.acDetails ? " " + s.acDetails : "")],
      ["HP", s.hp + (s.hpDetails ? " " + s.hpDetails : "")],
      ["Speed", speed],
      ["Perception", signed(s.perception || 0)],
      [
        "Saves",
        "Fort " +
          signed(sv.fort || 0) +
          ", Ref " +
          signed(sv.ref || 0) +
          ", Will " +
          signed(sv.will || 0),
      ],
    ],
    grid: ["str", "dex", "con", "int", "wis", "cha"].map((a) => [
      a.toUpperCase(),
      signed((s.abilities || {})[a] || 0),
    ]),
    lines: [
      ["Saves", sv.detail],
      ["Skills", bonuses(s.skills)],
      ["Senses", listPf(s.senses)],
      ["Languages", listPf(s.languages)],
      ["Immunities", listPf(s.immunities)],
      ["Resistances", listPf(s.resistances)],
      ["Weaknesses", listPf(s.weaknesses)],
      ["Gear", listPf(s.gear)],
    ],
    sections: [
      {
        title: "Strikes",
        card: true,
        items: (s.strikes || []).map((k) => ({
          name: (k.ranged ? "Ranged: " : "Melee: ") + k.name,
          tag: listPf(k.traits),
          text: k.effects
            ? "Plus " + k.effects.map((x) => x.replace(/-/g, " ")).join(", ")
            : "",
          rolls: [
            {
              label: signed(k.attack) + " to hit",
              expr: "1d20" + signed(k.attack),
            },
            ...(diceOf(k.damage)
              ? [{ label: k.damage, expr: diceOf(k.damage) }]
              : []),
          ],
        })),
      },
      {
        title: "Spells",
        card: true,
        items: (s.spellcasting || []).map((sp) => ({
          name: sp.name,
          tag:
            "DC " + sp.dc + (sp.attack ? ", attack " + signed(sp.attack) : ""),
          text: Object.entries(sp.spells || {})
            .sort((a, b) => (Number(b[0]) || 0) - (Number(a[0]) || 0))
            .map(
              ([r, l]) =>
                (r === "0" ? "Cantrips" : "Rank " + r) + ": " + listPf(l),
            )
            .join("; "),
          rolls: sp.attack
            ? [
                {
                  label: signed(sp.attack) + " spell attack",
                  expr: "1d20" + signed(sp.attack),
                },
              ]
            : [],
        })),
      },
      {
        title: "Abilities",
        card: "names",
        items: (s.specialAbilities || []).map((a) => ({
          name: a.name,
          tag: [
            a.actions && a.actions !== "passive" ? a.actions : "",
            listPf(a.traits),
          ]
            .filter(Boolean)
            .join(" · "),
          text: a.text && a.text !== a.name ? a.text : "",
        })),
      },
    ],
    text: s.description,
  };
}
// basic saves: critical success none, success half, failure full, critical failure double
const savesPf = {
  double: true, // the damage sheet offers Double too
  list: [
    ["fort", "Fortitude"],
    ["ref", "Reflex"],
    ["will", "Will"],
  ],
  bonus: (m, id) => ((m.stats || {}).saves || {})[id] || 0,
  result: (total, nat, dc) =>
    ["double", "full", "half", "none"][pfDegree(total, nat, dc)],
};

/* ---------- trackers (systems/trackers.js) and rests (combat/rest.js) ---------- */
const trackersPf = [
  { id: "slots", label: "Spell slots", slots: 10, unit: "Rank", r: "long" },
  { id: "focus", label: "Focus Points", max: 1, r: "short1" },
];
const pfDown = (uid, id, upd) => {
  const v = condsOf("p_" + uid)[id];
  if (typeof v === "number")
    upd["conds/p_" + uid + "/" + id] = v > 1 ? v - 1 : null;
};
const restPf = {
  kinds: { short: "10-minute rest", long: "Night's rest" },
  icons: { short: "☕", long: "🌙" },
  what: {
    short:
      "Refocus: Focus Points and trackers that come back after a 10-minute rest. (Treat Wounds is a check: use the dice.)",
    long: "8 hours: each player gets back their CON modifier (at least 1) × level in HP; fatigued ends; drained and doomed drop by 1; daily preparations refill trackers.",
  },
  ask: { long: true },
  apply(kind, uid, upd, notes) {
    if ((deathOf(uid) || {}).dead)
      return (notes.push(prof(uid).name + " is dead"), false);
    if (kind !== "long") return true;
    if (condsOf("p_" + uid).fatigued)
      upd["conds/p_" + uid + "/fatigued"] = null;
    pfDown(uid, "drained", upd);
    pfDown(uid, "doomed", upd);
    return true;
  },
  prompt(kind, uid) {
    const lv = stat(uid, "level", null);
    return {
      text:
        "You get back your Constitution modifier (at least 1) × your level" +
        (lv ? " (" + lv + ")" : "") +
        " in HP.",
      fields: [{ id: "hp", label: "HP back", min: 0, max: 999, def: lv || "" }],
    };
  },
  finish(kind, uid, v) {
    const hp = phpOf(uid),
      upd = {},
      n = v.hp || 0;
    if (hp && n > 0) restHeal(uid, Math.max(0, hp.cur) + n, upd);
    return { upd, trk: {}, log: "🌙 " + prof(uid).name + ": +" + n + " HP" };
  },
};

// XP that adds up (systems/xp.js): 1,000 a level, spent when you level up
const xpPf = {
  next: (lv) => (lv >= 1 && lv < 20 ? 1000 : null),
  from: () => 0,
  spend: true,
};

export const pf2e = {
  id: "pf2e",
  trackers: trackersPf,
  rest: restPf,
  statBlock: statBlockPf,
  monsterSaves: savesPf,
  dice: PF_DICE,
  name: "Pathfinder 2e",
  // encounter threat, and XP when it ends: each character gets the encounter's XP (scaled for party size)
  encounter: {
    level: true,
    xp: pfXP,
    rate: ratePf,
    award: (total, size) => Math.round((total * 4) / size),
    gen: genPf,
  },
  gm: "GM",
  turn: "initiative",
  hpName: "HP",
  initLabel: "Initiative",
  defense: {
    key: "ac",
    label: "AC",
    enemyLabel: "AC",
    fromMonster: (m) => m.stats && m.stats.ac,
  },
  level: { max: 20 },
  xp: xpPf,
  sheet: [
    { id: "hp", label: "Max HP", kind: "php", min: 1, max: 999 },
    {
      id: "bonus",
      label: "Initiative bonus",
      kind: "bonus",
      min: -20,
      max: 99,
      hint: "usually your Perception modifier",
    },
  ],
  features: { reaction: true, rollBonus: true },
  conds: [
    C(
      "blinded",
      "🙈",
      "Blinded",
      "Can’t see. All terrain is difficult terrain for you.",
    ),
    C(
      "clumsy",
      "🫨",
      "Clumsy",
      "Penalty equal to the value on Dex-based checks, AC and Reflex.",
      { max: 4 },
    ),
    C(
      "concealed",
      "🌫️",
      "Concealed",
      "Hard to target: attackers need a DC 5 flat check.",
    ),
    C(
      "confused",
      "😵‍💫",
      "Confused",
      "Acts erratically and may attack the nearest creature.",
    ),
    C("controlled", "🎭", "Controlled", "Someone else decides your actions."),
    C("dazzled", "✨", "Dazzled", "Everything counts as concealed to you."),
    C(
      "deafened",
      "🙉",
      "Deafened",
      "Can’t hear. Penalty to initiative when it relies on hearing.",
    ),
    C(
      "doomed",
      "☠️",
      "Doomed",
      "You die at a lower dying value (4 minus doomed).",
      { max: 3 },
    ),
    C(
      "drained",
      "🩸",
      "Drained",
      "Penalty to Con checks; lose max HP per level.",
      { max: 4 },
    ),
    C(
      "enfeebled",
      "💪",
      "Enfeebled",
      "Penalty to Strength-based rolls and damage.",
      { max: 4 },
    ),
    C(
      "fascinated",
      "😍",
      "Fascinated",
      "Penalty to Perception and skills; focused on one thing.",
    ),
    C(
      "fatigued",
      "🥱",
      "Fatigued",
      "−1 to AC and saves; no exploration activities.",
    ),
    C(
      "fleeing",
      "🏃",
      "Fleeing",
      "Must spend actions moving away from the source.",
    ),
    C(
      "frightened",
      "😱",
      "Frightened",
      "Penalty to all checks and DCs. Drops by 1 at the end of each of your turns.",
      { max: 4, endTurnDrop: true },
    ),
    C(
      "grabbed",
      "🤼",
      "Grabbed",
      "Off-guard and can’t move away from the grabber.",
    ),
    C(
      "hidden",
      "🫥",
      "Hidden",
      "Foes know your square but must pass a DC 11 flat check to target you.",
    ),
    C("immobilized", "⛓️", "Immobilized", "Can’t use actions that move you."),
    C("invisible", "👻", "Invisible", "Can’t be seen."),
    C("off_guard", "🎯", "Off-guard", "−2 circumstance penalty to AC."),
    C("paralyzed", "⚡", "Paralyzed", "Off-guard and can’t act."),
    C(
      "petrified",
      "🗿",
      "Petrified",
      "Turned to stone: can’t act or sense anything.",
    ),
    C(
      "prone",
      "🛌",
      "Prone",
      "Off-guard and −2 to attacks. Standing up takes an action.",
    ),
    C(
      "quickened",
      "⏩",
      "Quickened",
      "One extra action each turn (with limits).",
    ),
    C(
      "restrained",
      "🪢",
      "Restrained",
      "Off-guard and immobilized; can only try to escape.",
    ),
    C(
      "sickened",
      "🤢",
      "Sickened",
      "Penalty to all checks and DCs; can’t eat or drink.",
      { max: 4 },
    ),
    C("slowed", "🐢", "Slowed", "Lose that many actions each turn.", {
      max: 3,
    }),
    C("stunned", "💫", "Stunned", "Lose that many actions, then it ends.", {
      max: 4,
    }),
    C(
      "stupefied",
      "🧠",
      "Stupefied",
      "Penalty to Int/Wis/Cha rolls; spells may fail.",
      { max: 4 },
    ),
    C(
      "unconscious",
      "💤",
      "Unconscious",
      "Can’t act. Off-guard and blinded; big penalty to AC, Perception, Reflex.",
    ),
    C("undetected", "❔", "Undetected", "Foes don’t know where you are."),
  ],
  health: {
    hurt: (uid, n) => pf2Damage(uid, n, false), // damage to several targets (combat/area.js)
    damageTypes: "flat", // "12 fire" against a monster: immunity 0, + weakness, − resistance
    damageTypeList: [
      "acid",
      "bleed",
      "bludgeoning",
      "cold",
      "electricity",
      "fire",
      "force",
      "mental",
      "piercing",
      "poison",
      "precision",
      "slashing",
      "sonic",
      "spirit",
      "vitality",
      "void",
    ],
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
        st = pf2e.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "dying")
        return lifeLabel(
          "💀 Dying " + d.dying + (d.wounded ? " · wounded " + d.wounded : ""),
          true,
        );
      if (st === "stable") return lifeLabel("💤 Unconscious (0 HP)");
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, pf2Panel),
    phrase: genericPhrase,
    turnBanner: (st) =>
      downText(st, { dying: "💀 Your turn: make a recovery check" }),
    knockedOut: pf2MoveBeforeAttacker,
  },
};
