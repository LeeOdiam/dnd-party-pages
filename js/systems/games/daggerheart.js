/* Daggerheart: HP slots, thresholds, armor, stress, hope, death moves. */
import { diceOf, signed } from "../../core/dice.js";
import { confirmTap, h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { deathOf, prof } from "../../core/state.js";
import { rollDie } from "../../core/util.js";
import { setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, fearPool, setStats, stat } from "../stats.js";
import { addCond, amountRow, boxes, counter, removeCond } from "../widgets.js";

/* ---------- Daggerheart: HP slots, thresholds, armor, stress, hope, death moves ---------- */
export function dhSeverity(uid, amt) {
  const maj = stat(uid, "major", 0),
    sev = stat(uid, "severe", 0);
  return amt >= sev && sev ? 3 : amt >= maj && maj ? 2 : 1;
}

export function dhDamage(uid, amt, useArmor) {
  const d = deathOf(uid) || {};
  if (d.dead) return toast("Dead.");
  const slots = stat(uid, "hpSlots", 0);
  if (!slots) return toast("Set your HP slots and thresholds first.");
  let marks = dhSeverity(uid, amt),
    o = {},
    note = [
      "Damage " +
        amt +
        ": " +
        ["", "Minor", "Major", "Severe"][marks] +
        " (" +
        marks +
        " HP)",
    ];
  if (useArmor) {
    const a = stat(uid, "armorMarked", 0),
      as = stat(uid, "armorSlots", 0);
    if (a >= as) return toast("No armor slots left.");
    o.armorMarked = a + 1;
    marks--;
    note.push("armor slot marked: " + marks + " HP");
  }
  const marked = Math.min(slots, stat(uid, "hpMarked", 0) + marks);
  o.hpMarked = marked;
  setStats(
    uid,
    o,
    note.join(", ") +
      (marked >= slots ? ". Last HP marked: choose a death move!" : "."),
  );
  if (marked >= slots && !d.down)
    logEvent("💀 " + prof(uid).name + " marked their last Hit Point");
}

export function dhStress(uid, n) {
  const s = stat(uid, "stressMarked", 0),
    max = stat(uid, "stressSlots", 6);
  if (n > 0 && s >= max) {
    // no stress left: mark a Hit Point instead
    setStats(
      uid,
      {
        hpMarked: Math.min(
          stat(uid, "hpSlots", 0),
          stat(uid, "hpMarked", 0) + 1,
        ),
      },
      "Stress is full, so you mark 1 HP instead.",
    );
    return;
  }
  const v = Math.max(0, Math.min(max, s + n));
  setStats(uid, { stressMarked: v });
  if (v >= max && s < max) {
    addCond(uid, "vulnerable");
    toast("Last Stress marked: you’re Vulnerable.");
  }
  if (v < max && s >= max) removeCond(uid, "vulnerable");
}

export function dhClearHP(uid, n) {
  const m = Math.max(0, stat(uid, "hpMarked", 0) - n),
    d = deathOf(uid) || {};
  setStats(uid, { hpMarked: m });
  if (d.down && m < stat(uid, "hpSlots", 0)) {
    setLife(uid, undefined, null, "Back on your feet.");
    removeCond(uid, "unconscious");
  }
}

export function dhDeathMove(uid, move) {
  const name = prof(uid).name;
  if (move === "blaze") {
    setLife(uid, undefined, { dead: true }, null);
    logEvent("🔥 " + name + " goes out in a Blaze of Glory");
    return toast(
      "Blaze of Glory: take one final action. It critically succeeds (with GM approval). Then they die.",
    );
  }
  if (move === "avoid") {
    const die = rollDie(12),
      lvl = stat(uid, "level", 1),
      hm = stat(uid, "hopeMax", 6);
    addCond(uid, "unconscious");
    if (die <= lvl) {
      const nm = hm - 1;
      if (nm <= 0) {
        setStats(uid, { hopeMax: 0, hope: 0 });
        setLife(uid, undefined, { dead: true }, null);
        logEvent("🕯️ " + name + "’s journey ends");
        return toast(
          "Hope die " +
            die +
            " ≤ level " +
            lvl +
            ": a scar crosses out your last Hope slot. Your journey ends.",
        );
      }
      setStats(uid, { hopeMax: nm, hope: Math.min(stat(uid, "hope", 0), nm) });
      setLife(uid, undefined, { down: true }, null);
      logEvent("🩹 " + name + " avoids death but gains a scar");
      return toast(
        "Avoid Death: unconscious. Hope die " +
          die +
          " ≤ level " +
          lvl +
          ": you gain a scar (one Hope slot crossed out).",
      );
    }
    setLife(uid, undefined, { down: true }, null);
    logEvent("💤 " + name + " avoids death");
    return toast(
      "Avoid Death: unconscious until an ally clears a Hit Point or the party long rests. Hope die " +
        die +
        " > level " +
        lvl +
        ": no scar.",
    );
  }
  // Risk It All
  const hope = rollDie(12),
    fear = rollDie(12);
  if (fear > hope) {
    setLife(uid, undefined, { dead: true }, null);
    logEvent("🎲 " + name + " risked it all and fell");
    return toast(
      "Risk It All: Hope " +
        hope +
        ", Fear " +
        fear +
        ". Fear is higher: they die.",
    );
  }
  if (hope === fear) {
    logEvent("🎲 " + name + " risked it all: still standing");
    return toast(
      "Risk It All: both " + hope + ". They stay up but clear nothing.",
    );
  }
  let left = hope;
  const hm = stat(uid, "hpMarked", 0),
    sm = stat(uid, "stressMarked", 0);
  const clearHP = Math.min(hm, left);
  left -= clearHP;
  const clearS = Math.min(sm, left);
  setStats(uid, { hpMarked: hm - clearHP, stressMarked: sm - clearS });
  logEvent("🎲 " + name + " risked it all and stays up");
  toast(
    "Risk It All: Hope " +
      hope +
      " beats Fear " +
      fear +
      ". Cleared " +
      clearHP +
      " HP" +
      (clearS ? " and " + clearS + " Stress" : "") +
      ".",
  );
}

export function dhPanel(uid, wrap) {
  const d = deathOf(uid) || {},
    slots = stat(uid, "hpSlots", 0),
    hm = stat(uid, "hpMarked", 0);
  const ss = stat(uid, "stressSlots", 6),
    sm = stat(uid, "stressMarked", 0);
  const as = stat(uid, "armorSlots", 0),
    am = stat(uid, "armorMarked", 0);
  if (d.dead) return deadBox(uid, wrap);
  wrap.append(
    h(
      "div",
      { class: "cond" },
      h(
        "div",
        { class: "row" },
        h("b", { style: "flex:1" }, "❤️ HP"),
        boxes(slots, Array(hm).fill("m")),
      ),
      h(
        "div",
        { class: "row" },
        h("b", { style: "flex:1" }, "😓 Stress"),
        boxes(ss, Array(sm).fill("m")),
      ),
      h(
        "div",
        { class: "row" },
        h("b", { style: "flex:1" }, "🛡️ Armor"),
        boxes(as, Array(am).fill("m")),
      ),
      h(
        "div",
        { class: "muted", style: "font-size:12px" },
        "Thresholds: Major " +
          (stat(uid, "major", 0) || "?") +
          " · Severe " +
          (stat(uid, "severe", 0) || "?"),
      ),
    ),
  );
  if (slots && hm >= slots && !d.down)
    wrap.append(
      h(
        "div",
        { class: "deathbox" },
        h("b", {}, "💀 Last Hit Point marked: choose a death move"),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-red btn-small",
              onclick: (ev) =>
                confirmTap(ev.currentTarget, "Sure? They die", () =>
                  dhDeathMove(uid, "blaze"),
                ),
            },
            "🔥 Blaze of Glory",
          ),
          h(
            "button",
            { class: "btn-small", onclick: () => dhDeathMove(uid, "avoid") },
            "🩹 Avoid Death",
          ),
          h(
            "button",
            {
              class: "btn-gold btn-small",
              onclick: () => dhDeathMove(uid, "risk"),
            },
            "🎲 Risk It All",
          ),
        ),
      ),
    );
  if (d.down)
    wrap.append(
      h(
        "div",
        { class: "deathbox stable" },
        h("b", {}, "💤 Unconscious (Avoid Death)"),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Wakes when an ally clears at least 1 HP, or after a long rest.",
        ),
      ),
    );
  wrap.append(
    amountRow(uid, [
      ["Damage", "btn-red", (v) => dhDamage(uid, v, false)],
      ["Damage + armor", "", (v) => dhDamage(uid, v, true)],
      ["Clear HP", "btn-green", (v) => dhClearHP(uid, v)],
    ]),
  );
  wrap.append(
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "btn-small", onclick: () => dhStress(uid, 1) },
        "+1 Stress",
      ),
      h(
        "button",
        { class: "btn-small", onclick: () => dhStress(uid, -1) },
        "−1 Stress",
      ),
      h(
        "button",
        {
          class: "btn-small",
          onclick: () => setStats(uid, { armorMarked: Math.max(0, am - 1) }),
        },
        "Repair 1 armor",
      ),
    ),
  );
  wrap.append(
    counter(uid, "hope", "✨ Hope", { maxKey: "hopeMax", maxDef: 6 }),
  );
  const setup = h(
    "details",
    { style: "margin-top:8px" },
    h(
      "summary",
      { class: "muted", style: "font-size:13px" },
      "Character setup (slots, thresholds, level)",
    ),
    counter(uid, "hpSlots", "HP slots", { max: 12, hideMax: true }),
    counter(uid, "stressSlots", "Stress slots", {
      max: 12,
      def: 6,
      hideMax: true,
    }),
    counter(uid, "armorSlots", "Armor slots", { max: 12, hideMax: true }),
    counter(uid, "major", "Major threshold", { max: 99, hideMax: true }),
    counter(uid, "severe", "Severe threshold", { max: 99, hideMax: true }),
    counter(uid, "level", "Level", { max: 10, def: 1, hideMax: true }),
    counter(uid, "hopeMax", "Hope slots", { max: 6, def: 6, hideMax: true }),
  );
  if (!slots) setup.open = true;
  wrap.append(setup);
}

/* ---------- Battle Points (the SRD's "Building Balanced Encounters") ---------- */
const BP = {
  minion: 0,
  social: 1,
  support: 1,
  horde: 2,
  ranged: 2,
  skulk: 2,
  standard: 2,
  leader: 3,
  bruiser: 4,
  solo: 5,
};
// an adversary's role: "Horde (2/HP)" is a horde
const dhRole = (e) =>
  String((e.stats && e.stats.type) || "standard")
    .toLowerCase()
    .split(/[\s(]/)[0];
// the budget for this party and these adversaries: 2 or more Solos −2, no Bruisers, Hordes, Leaders or Solos +1
function dhBudget(foes, p) {
  const roles = foes.map(dhRole);
  let budget = 3 * p.size + 2;
  if (roles.filter((r) => r === "solo").length >= 2) budget -= 2;
  if (!roles.some((r) => ["bruiser", "horde", "leader", "solo"].includes(r)))
    budget += 1;
  return budget;
}
// what they cost: minions are 1 point per group as big as the party
function dhSpent(foes, p) {
  const roles = foes.map(dhRole),
    minions = roles.filter((r) => r === "minion").length;
  return (
    roles.reduce((a, r) => a + (BP[r] != null ? BP[r] : 2), 0) +
    Math.ceil(minions / Math.max(1, p.size))
  );
}
function rateDh(foes, p) {
  const budget = dhBudget(foes, p),
    spent = dhSpent(foes, p);
  const [label, tone] =
    spent <= budget - 2
      ? ["Under budget", "easy"]
      : spent <= budget
        ? ["On budget", "ok"]
        : spent <= budget + 2
          ? ["A little over budget", "hard"]
          : ["Over budget", "deadly"];
  return {
    label,
    tone,
    detail:
      spent +
      " of " +
      budget +
      " Battle Points for " +
      p.size +
      " PC" +
      (p.size > 1 ? "s" : ""),
  };
}

/* ---------- the encounter generator (combat/generator.js) ---------- */
// character tiers: level 1, 2–4, 5–7, 8–10
export const dhTier = (level) =>
  level <= 1 ? 1 : level <= 4 ? 2 : level <= 7 ? 3 : 4;
// the adversary list has no creature types, so these are by name
const DH_KINDS = {
  beast:
    "bear, dire wolf, dire bat, electric eels, giant eagle, giant mosquitoes, giant rat, giant scorpion, glass snake, shark, swarm of rats",
  monstrosity:
    "acid burrower, flickerfly, gorgon, hydra, kraken, stonewraith, siren",
  undead:
    "zombie, skeleton, spectral, vampire, chaos skull, failed experiment, mortal hunter, arch-necromancer, fallen shock troop",
  humanoid:
    "assassin, archer guard, archer squadron, bladed guard, head guard, conscript, courtesan, courtier, cult, elite soldier, harrier, jagged knife, knight of the realm, masked thief, merchant, minotaur wrecker, monarch, petty noble, pirate, royal advisor, secret-keeper, sellsword, spellblade, spy, war wizard, weaponmaster, fallen sorcerer",
  giant: "cave ogre, giant beastmaster, giant brawler, giant recruit",
  construct: "battle box, construct, vault guardian",
  elemental: "elemental",
  fiend: "demon, fallen warlord",
  ooze: "ooze",
  plant: "deeproot defender, treant, tangle bramble",
  fey: "dryad, sylvan soldier, stag knight",
  dragon: "dragon",
  celestial: "hallowed, high seraph, oracle of doom",
  aberration: "outer realms",
};
const phrase = (list) =>
  new RegExp("\\b(" + list.split(", ").join("|") + ")", "i");
const DH_KIND_RE = Object.entries(DH_KINDS).map(([k, l]) => [k, phrase(l)]);
const genDh = {
  tierOf: dhTier,
  note: (p) =>
    "Tier " +
    dhTier(p.level) +
    " adversaries · " +
    (3 * p.size + 2) +
    " Battle Points before adjustments",
  // the SRD's adjustments: an easier or shorter fight −1, a harder or longer one +2
  choices: () => [
    { id: "easier", label: "Easier", lo: -2, hi: -1 },
    { id: "standard", label: "Standard", lo: -1, hi: 0, mid: true },
    { id: "harder", label: "Harder", lo: 1, hi: 2 },
  ],
  value: (foes, p) => dhSpent(foes, p) - dhBudget(foes, p),
  cost: (e) => {
    const r = dhRole(e);
    return r === "minion" ? 0.5 : BP[r] != null ? BP[r] : 2;
  },
  // minions come in groups as big as the party
  counts: (e, p) =>
    dhRole(e) === "minion"
      ? [1, 2, 3].map((k) => k * Math.max(1, p.size))
      : null,
  // the party's tier only (a lower-tier adversary changes the budget); Social adversaries are for talking
  fits: (e, p) =>
    ((e.stats && e.stats.tier) || 1) === dhTier(p.level) &&
    dhRole(e) !== "social",
  // sea creatures only turn up at sea
  onlyAt: (e) => (/\b(shark|eels|kraken|siren)\b/i.test(e.name) ? "sea" : null),
  kinds: (e) => DH_KIND_RE.filter(([, re]) => re.test(e.name)).map(([k]) => k),
  places: [
    {
      id: "crypt",
      kinds: ["undead"],
      words: "rat, rats, bat, cult, necromancer, ooze",
    },
    {
      id: "forest",
      kinds: ["plant", "fey"],
      words: "bear, dire wolf, giant eagle, mosquitoes, glass snake, harrier",
    },
    {
      id: "swamp",
      words:
        "ooze, mosquitoes, snake, eels, hydra, zombie, tangle bramble, siren",
    },
    {
      id: "caves",
      kinds: ["ooze"],
      words:
        "acid burrower, cave ogre, giant scorpion, giant rat, dire bat, stonewraith, earth elemental, flickerfly",
    },
    {
      id: "city",
      words:
        "guard, assassin, thief, spy, merchant, courtier, courtesan, noble, advisor, monarch, cult, rats, vampire, sellsword, spellblade, war wizard, weaponmaster, knight, jagged knife, elite soldier, conscript",
    },
    {
      id: "road",
      words:
        "jagged knife, sellsword, harrier, dire wolf, bear, cave ogre, archer squadron, giant beastmaster, giant brawler, giant recruit",
    },
    {
      id: "cult",
      kinds: ["fiend"],
      words:
        "cult, secret-keeper, necromancer, chaos, fallen, skeleton, failed experiment",
    },
    {
      id: "sea",
      words: "pirate, shark, eels, siren, kraken, water elemental",
    },
    {
      id: "mountains",
      kinds: ["giant"],
      words:
        "giant eagle, stonewraith, earth elemental, ice dragon, volcanic dragon, minotaur, gorgon, cave ogre",
    },
  ],
};

/* ---------- the dice roller's game roll (screens/dice.js): Duality dice ---------- */
// a Hope d12 and a Fear d12 plus the modifier; advantage adds a d6, disadvantage takes one away; doubles: a critical
const sgn = (n) => (n < 0 ? " − " : " + ") + Math.abs(n);
const DH_DICE = [
  {
    id: "duality",
    label: "Duality dice",
    fields: [
      { id: "mod", label: "Modifier", min: -20, max: 20, def: 0 },
      { id: "adv", label: "Advantage", kind: "adv" },
    ],
    roll(v) {
      const hope = rollDie(12),
        fear = rollDie(12),
        d6 = v.adv ? rollDie(6) * (v.adv === "dis" ? -1 : 1) : 0,
        total = hope + fear + d6 + (v.mod || 0);
      const note =
        hope === fear
          ? "Critical success!"
          : hope > fear
            ? "with Hope"
            : "with Fear";
      const detail =
        "Hope " +
        hope +
        " · Fear " +
        fear +
        (d6 ? " ·" + sgn(d6) + " (d6)" : "") +
        (v.mod ? " ·" + sgn(v.mod) : "");
      return {
        total,
        note,
        detail,
        line: "Duality dice: " + detail + " = " + total + " " + note,
      };
    },
  },
];

/* ---------- the adversary's stat block (combat/statblock.js) ---------- */
function statBlockDh(m) {
  const s = m.stats || {},
    feats = s.features || [],
    atk = Number(String(s.attack || "").replace(/[^-\d]/g, "")) || 0;
  const feat = (f) => ({ name: f.name, tag: f.type, text: f.text });
  return {
    sub: "Tier " + s.tier + " " + s.type,
    chips: [
      ["Difficulty", s.difficulty],
      [
        "Thresholds",
        s.thresholds
          ? s.thresholds.major + " / " + s.thresholds.severe
          : "None",
      ],
      ["HP", s.hp],
      ["Stress", s.stress],
      ["Attack", s.attack],
    ],
    lines: [
      ["Motives", s.motives],
      ["Experience", (s.experience || []).join(", ")],
    ],
    sections: [
      {
        title: "Attack",
        card: true,
        items: s.weapon
          ? [
              {
                name: s.weapon.name,
                tag: s.weapon.range,
                text: s.weapon.damage,
                rolls: [
                  {
                    label: signed(atk) + " to hit",
                    expr: "1d20" + signed(atk),
                  },
                  ...(diceOf(s.weapon.damage)
                    ? [
                        {
                          label: s.weapon.damage,
                          expr: diceOf(s.weapon.damage),
                        },
                      ]
                    : []),
                ],
              },
            ]
          : [],
      },
      {
        title: "Actions and reactions",
        card: true,
        items: feats.filter((f) => f.type !== "Passive").map(feat),
      },
      {
        title: "Passives",
        card: "names",
        items: feats.filter((f) => f.type === "Passive").map(feat),
      },
    ],
    text: s.description,
  };
}

/* ---------- rests (combat/rest.js): each player picks two downtime moves (the same one twice is fine);
   the GM gains 1d4 Fear after a short rest, 1d4 + the number of PCs after a long one (the SRD's Downtime) ---------- */
const DH_MOVES = {
  short: [
    ["tend", "Tend to Wounds: clear 1d4 + tier HP"],
    ["stress", "Clear Stress: clear 1d4 + tier Stress"],
    ["armor", "Repair Armor: clear 1d4 + tier Armor Slots"],
    ["prep", "Prepare: gain a Hope"],
    ["prep2", "Prepare with others: gain 2 Hope"],
  ],
  long: [
    ["tend", "Tend to All Wounds: clear all HP"],
    ["stress", "Clear All Stress"],
    ["armor", "Repair All Armor"],
    ["prep", "Prepare: gain a Hope"],
    ["prep2", "Prepare with others: gain 2 Hope"],
    ["project", "Work on a Project (with the GM)"],
  ],
};
const restDh = {
  kinds: { short: "Short rest", long: "Long rest" },
  icons: { short: "☕", long: "🌙" },
  what: {
    short:
      "About an hour. Each player picks two downtime moves (Tend to Wounds, Clear Stress, Repair Armor, Prepare: 1d4 + tier each). You gain 1d4 Fear.",
    long: "Several hours. Each player picks two downtime moves (clear all HP, all Stress or all armor, Prepare, a project). You gain 1d4 + the number of PCs in Fear.",
  },
  ask: { short: true, long: true },
  apply: (kind, uid, upd, notes) =>
    (deathOf(uid) || {}).dead
      ? (notes.push(prof(uid).name + " is dead"), false)
      : true,
  gm(kind, upd, notes, n) {
    const d = rollDie(4),
      gain = d + (kind === "long" ? n : 0),
      now = Math.min(12, fearPool() + gain);
    upd["pools/fear"] = now || null;
    notes.push("😈 The GM gains " + gain + " Fear (" + now + " now)");
  },
  prompt: (kind) => ({
    text: "Pick two downtime moves (the same one twice is fine).",
    fields: [1, 2].map((i) => ({
      id: "m" + i,
      label: "Move " + i,
      kind: "select",
      options: DH_MOVES[kind],
      def: DH_MOVES[kind][0][0],
    })),
  }),
  finish(kind, uid, v) {
    const tier = dhTier(stat(uid, "level", 1)),
      s = {
        hpMarked: stat(uid, "hpMarked", 0),
        stressMarked: stat(uid, "stressMarked", 0),
        armorMarked: stat(uid, "armorMarked", 0),
        hope: stat(uid, "hope", 0),
      },
      did = [];
    const clear = (k, what) => {
      const n = kind === "long" ? s[k] : Math.min(s[k], rollDie(4) + tier);
      s[k] -= n;
      did.push(what + " (" + n + ")");
    };
    for (const m of [v.m1, v.m2]) {
      if (m === "tend") clear("hpMarked", "HP cleared");
      else if (m === "stress") clear("stressMarked", "Stress cleared");
      else if (m === "armor") clear("armorMarked", "Armor Slots cleared");
      else if (m === "prep" || m === "prep2") {
        const g = m === "prep2" ? 2 : 1;
        s.hope = Math.min(stat(uid, "hopeMax", 6), s.hope + g);
        did.push("+" + g + " Hope");
      } else if (m === "project") did.push("worked on a project");
    }
    const upd = {};
    for (const [k, n] of Object.entries(s))
      if (n !== stat(uid, k, 0)) upd["stats/" + uid + "/" + k] = n;
    return {
      upd,
      trk: {},
      log:
        (kind === "long" ? "🌙 " : "☕ ") +
        prof(uid).name +
        ": " +
        did.join(", "),
    };
  },
};

export const daggerheart = {
  id: "daggerheart",
  rest: restDh,
  statBlock: statBlockDh,
  name: "Daggerheart",
  // Battle Points: no party level needed, and no XP in Daggerheart
  encounter: { level: false, rate: rateDh, gen: genDh },
  dice: DH_DICE,
  gm: "GM",
  turn: "spotlight",
  hpName: "HP",
  initLabel: "Spotlight",
  // players' Evasion; an adversary's Difficulty
  defense: {
    key: "evasion",
    label: "Evasion",
    enemyLabel: "Difficulty",
    fromMonster: (m) => m.stats && m.stats.difficulty,
  },
  level: { max: 10, inPanel: true }, // the panel has its own Level counter
  sheet: [
    {
      id: "hpSlots",
      label: "HP slots",
      kind: "stat",
      key: "hpSlots",
      min: 1,
      max: 99,
    },
    {
      id: "stressSlots",
      label: "Stress slots",
      kind: "stat",
      key: "stressSlots",
      min: 1,
      max: 99,
    },
    {
      id: "armorSlots",
      label: "Armor slots",
      kind: "stat",
      key: "armorSlots",
      min: 0,
      max: 99,
    },
    {
      id: "major",
      label: "Major threshold",
      kind: "stat",
      key: "major",
      min: 1,
      max: 999,
    },
    {
      id: "severe",
      label: "Severe threshold",
      kind: "stat",
      key: "severe",
      min: 1,
      max: 999,
    },
  ],
  features: {},
  conds: [
    C(
      "hidden",
      "🫥",
      "Hidden",
      "Out of sight; rolls against it have disadvantage. Ends when seen or it attacks.",
    ),
    C(
      "restrained",
      "🪢",
      "Restrained",
      "Can’t move, but can act from where it is.",
    ),
    C(
      "vulnerable",
      "🎯",
      "Vulnerable",
      "All rolls targeting it have advantage.",
    ),
    C("unconscious", "💤", "Unconscious", "Out of action after Avoid Death."),
  ],
  health: {
    hurt: (uid, n) => dhDamage(uid, n, false), // damage to several targets (combat/area.js)
    state: (uid) => {
      const d = deathOf(uid) || {};
      if (d.dead) return "dead";
      if (d.down) return "stable";
      const sl = stat(uid, "hpSlots", 0);
      return sl && stat(uid, "hpMarked", 0) >= sl ? "dying" : "ok";
    },
    summary: (uid, showHP) => {
      const st = daggerheart.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "dying") return lifeLabel("💀 Death move!", true);
      if (st === "stable") return lifeLabel("💤 Unconscious");
      if (showHP && stat(uid, "hpSlots", 0))
        return lifeLabel(
          "HP " +
            stat(uid, "hpMarked", 0) +
            "/" +
            stat(uid, "hpSlots", 0) +
            " marked · Stress " +
            stat(uid, "stressMarked", 0) +
            " · Hope " +
            stat(uid, "hope", 0),
        );
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, dhPanel),
    phrase: genericPhrase,
    turnBanner: (st) => downText(st, { dying: "💀 Choose a death move" }),
    enemyHP: {
      // in the DM's HP sheet: the adversary's damage thresholds
      panel(hp, run) {
        if (!hp) return null;
        // filled with the current ones, so changing one is a single edit
        const a = h("input", {
            type: "number",
            inputmode: "numeric",
            placeholder: "Major",
            value: hp.major || "",
            "data-keep": "thr-major",
          }),
          b = h("input", {
            type: "number",
            inputmode: "numeric",
            placeholder: "Severe",
            value: hp.severe || "",
            "data-keep": "thr-severe",
          });
        return h(
          "div",
          { class: "row", style: "margin-top:8px" },
          h(
            "span",
            { class: "muted", style: "flex:0 0 auto;font-size:13px" },
            "Thresholds",
          ),
          a,
          b,
          h(
            "button",
            {
              class: "btn-small",
              style: "flex:0 0 auto",
              onclick: () => {
                if (!(+a.value > 0 && +b.value > 0))
                  return toast("Type both thresholds.");
                run("thr " + a.value + " " + b.value);
              },
            },
            "Set",
          ),
        );
      },
      help: (hp) =>
        "\nThresholds: thr 7 14" +
        (hp && hp.major
          ? " (now " + hp.major + " / " + (hp.severe || "?") + ")"
          : ""),
      parse(t, hp) {
        let m =
          t.match(/^thr=?(\d+)[,/]?(\d+)$/) || t.match(/^thr(\d+),(\d+)$/);
        if (m) {
          if (!hp)
            return { error: "Set HP first (e.g. =6), then the thresholds." };
          const o = {
            cur: hp.cur,
            max: hp.max,
            major: Math.min(999, +m[1]),
            severe: Math.min(999, +m[2]),
          };
          if (hp.temp) o.temp = hp.temp;
          return {
            save: o,
            msg:
              "Thresholds: Major " +
              m[1] +
              ", Severe " +
              m[2] +
              ". Damage now marks 1, 2 or 3 HP.",
          };
        }
        if (hp && hp.major && (m = t.match(/^-?(\d+)$/))) {
          const n = +m[1],
            marks = hp.severe && n >= hp.severe ? 3 : n >= hp.major ? 2 : 1;
          return {
            cur: hp.cur - marks,
            dmg: n,
            note: n + " damage: marks " + marks + " HP.",
          };
        }
        return null;
      },
    },
  },
};
