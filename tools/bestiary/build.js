// Builds the monster lists the DM's "Add enemies" lookup searches (bestiary/*.json).
//   node tools/bestiary/build.js SRC      (or: make bestiary, which downloads SRC first)
// SRC holds clones of the open game data:
//   SRC/5e-database      github.com/5e-bits/5e-database       D&D 5e SRD 5.1 and 5.2
//   SRC/pf2e             github.com/foundryvtt/pf2e           Pathfinder 2e (Monster Core 1-2, NPC Core)
//   SRC/daggerheart-srd  github.com/seansbox/daggerheart-srd  Daggerheart SRD 1.0
// The other games have no open monster data, so their foes are written by hand in this folder
// (coc7.js, cpred.js, vtm5.js, cosmere.js).
//
// Each game gets one file, bestiary/<game>.json, one monster per line:
//   name, short (the name cut to fit the 16-character box), meta (the description line), tags (search words),
//   fill (the values that go into the add-enemy form), forms and formHP (other forms or the next phase, and
//   whether HP carries over) and stats (every stat we have; not used by the app yet)
const fs = require("fs");
const path = require("path");

const SRC = process.argv[2];
if (!SRC || !fs.existsSync(SRC)) {
  console.error("Usage: node tools/bestiary/build.js SRC   (see the top of this file)");
  process.exit(1);
}
const ROOT = path.join(__dirname, "..", "..");
const OUT = path.join(ROOT, "bestiary");
const readJSON = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

/* ---------------------------------------------------------------- shared helpers */

// the name box holds 16 characters: shorten long names in a readable way
const ABBR = [
  [/^Swarm of /, "Swarm: "],
  [/\bAncient\b/, "Anc."],
  [/\bElemental\b/, "Elem."],
  [/\bSkeleton\b/, "Skel."],
  [/\bSkeletal\b/, "Skel."],
  [/\bGreater\b/, "Gr."],
  [/\bLesser\b/, "Ls."],
  [/\bGiant\b/, "Gt."],
  [/\bWyrmling\b/, "Wyrm."],
  [/\bDragon\b/, "Drg."],
  [/\bCaptain\b/, "Capt."],
  [/\bWarrior\b/, "Warr."],
  [/\bCommander\b/, "Cmdr."],
  [/\bCorporate\b/, "Corp"],
  [/\bSecurity\b/, "Sec."],
];
// "Adamantine Dragon (Young, Spellcaster)" and "Werewolf, Hybrid Form": the extra words become a tail,
// kept whole if possible ("Werewolf Hybrid"), else abbreviated ("Adam. Drg. Yg Sp")
const QUAL = { young: "Yg", adult: "Ad", ancient: "Anc", spellcaster: "Sp", elite: "El", weak: "Wk" };
function qualShort(q) {
  if (QUAL[q.toLowerCase()]) return QUAL[q.toLowerCase()];
  const last = q.split(" ").pop(); // "Plane of Fire" -> "Fire"
  return cap(last.length <= 6 ? last : last.slice(0, 3));
}
function shortName(name) {
  let base = name.replace(/\s+/g, " ").trim();
  if (base.length <= 16) return base;
  const colon = base.match(/^.*?:\s*(.{4,})$/); // "Fallen Warlord: Realm-Breaker" -> "Realm-Breaker"
  if (colon) base = colon[1];
  let quals = [];
  const extra = base.match(/^(.*?)\s*\(([^)]*)\)\s*$/) || base.match(/^([^,]+),\s*(.+?)(?: Form)?$/);
  if (extra) {
    base = extra[1];
    // "Vampire, Vampire Form" -> "Vampire", but "Werewolf, Wolf Form" -> "Werewolf Wolf"
    const own = base.toLowerCase().split(" ");
    quals = extra[2].split(/,\s*/).filter((q) => !own.includes(q.toLowerCase()));
  }
  let best = base;
  const tails = [quals.join(" "), quals.map(qualShort).join(" "), ""];
  for (const tail of [...new Set(tails)]) {
    let s = base;
    const out = () => (s + (tail ? " " + tail : "")).trim();
    for (const [re, to] of ABBR) {
      if (out().length <= 16) break;
      s = s.replace(re, to).replace(/\s+/g, " ").trim();
    }
    // shorten the leading words, gently first ("Acolyte of Iomedae" -> "Acol. of Iomedae")
    const src = s.split(" "),
      cur = [...src];
    for (const len of [4, 3, 1]) {
      // one word at a time, left to right, so later words stay whole if they can
      for (let i = 0; i < src.length - 1 && out().length > 16; i++) {
        if (src[i].length > len + 1 && !src[i].endsWith(".") && !/^(of|the|and)$/i.test(src[i])) {
          cur[i] = src[i].slice(0, len) + ".";
          s = cur.join(" ");
        }
      }
    }
    if (out().length <= 16) return out();
    if (out().length < best.length) best = out();
  }
  return best.length <= 16 ? best : best.slice(0, 15).trim() + ".";
}

// the add-enemy form's picture choices (js/core/constants.js ENEMY_EMOJIS)
const EMOJI_RULES = [
  [/skelet|bone|lich|demilich|skull|dracolich/, "💀"],
  [/zombie|ghoul|ghast|mummy|mohrg|draugr|corpse|flesh golem|revenant|wight|husk/, "🧟"],
  [/vampir|nosferatu|strigoi|neonate|ancilla|elder vampire|kindred/, "🧛"],
  [/ghost|specter|spectre|wraith|banshee|poltergeist|phantom|shadow|spirit|haunt|will-o|apparition/, "👻"],
  [/dragon|wyrm|drake|wyvern|dragonne|faerie dragon|pseudodragon|chasmfiend|thunderclast/, "🐉"],
  [/spider|ettercap|drider|phase spider|scorpion|beetle|centipede|insect|ankheg|flickerfly|burrower|chull/, "🕷️"],
  [/snake|serpent|naga|cobra|viper|python|rattlesnake|couatl|basilisk|crocodile|alligator|lizard|salamander|hydra|lamia|medusa|yuan-ti/, "🐍"],
  [/\bbat|vampire bat|mi-go|byakhee|nightgaunt|stirge|harpy|gargoyle|bird|hawk|eagle|owl|raven|vulture|roc|pteranodon/, "🦇"],
  [/wolf|dog|hound|jackal|werewolf|worg|warg|hyena|coyote|garou|axehound|fox|cerberus/, "🐺"],
  [/boar|pig|\bbears?\b|werebear|owlbear|whitespine|ape|gorilla|bull|minotaur|elk|mammoth|rhino|horse|lion|tiger|panther|cat|shark|rat\b|rats|giant rat|badger|weasel|elephant|deer|goat|ox/, "🐗"],
  [/eye|beholder|gauth|spectator|aboleth|mind flayer|cloaker|gibbering|shoggoth|elder thing|polyp|tindalos|star vampire|dark young|gug|shambler|deep one|otyugh/, "👁️"],
  [/devil|imp\b|demon|fiend|balor|pit fiend|succubus|incubus|rakshasa|hag|fused|daemon|erinyes|vrock|hezrou|glabrezu|marilith|nalfeshnee|quasit|barbazu/, "👺"],
  [/mage|wizard|sorcer|warlock|witch|necromancer|priest|acolyte|cult|druid|shaman|archmage|conjurer|evoker|illusionist|cleric|oracle|netrunner|scientist|radiant|stormform/, "🧙"],
  [/knight|duelist|gladiator|champion|fencer|swashbuckler|shardbearer|blademaster|warlord|captain|veteran|officer|sergeant|commander/, "🤺"],
  [/bandit|thug|assassin|guard|soldier|scout|spy|noble|thief|pirate|mercenary|ruffian|cutpurse|brigand|raider|hunter|gangster|cop|police|security|gang|sailor|bodyguard|bruiser|operative|warrior|archer|smuggler|tough|watch/, "🗡️"],
];
const TYPE_EMOJI = {
  aberration: "👁️",
  beast: "🐗",
  animal: "🐗",
  celestial: "🧙",
  construct: "🤺",
  dragon: "🐉",
  elemental: "👹",
  fey: "🧙",
  fiend: "👺",
  giant: "👹",
  humanoid: "🗡️",
  human: "🗡️",
  monstrosity: "👹",
  ooze: "👹",
  plant: "👹",
  undead: "💀",
  mythos: "👁️",
  vampire: "🧛",
  ghoul: "🧟",
  mortal: "🗡️",
};
// traits that say more than the name does ("Beetle Carapace" is a skeleton)
const TRAIT_EMOJI = { skeleton: "💀", zombie: "🧟", vampire: "🧛", ghost: "👻", incorporeal: "👻", dragon: "🐉" };
function emojiFor(name, types = []) {
  const n = name.toLowerCase();
  for (const t of types) if (TRAIT_EMOJI[t] && !(t === "dragon" && /kobold|dragonblood/.test(n))) return TRAIT_EMOJI[t];
  for (const [re, e] of EMOJI_RULES) if (re.test(n)) return e;
  for (const t of types) if (TYPE_EMOJI[t]) return TYPE_EMOJI[t];
  return "👹";
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const dice = (s) => String(s || "").replace(/\s+/g, "").replace(/−/g, "-");
const signed = (n) => (n >= 0 ? "+" + n : "−" + Math.abs(n));
const mod = (score) => Math.floor((score - 10) / 2);
const words = (...xs) =>
  [
    ...new Set(
      xs
        .flat()
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .replace(/[^a-z0-9' -]+/g, " ")
        .split(/[\s-]+/)
        .filter((w) => w.length > 1),
    ),
  ].join(" ");
const clean = (o) => {
  // drop empty values so the files stay small
  if (Array.isArray(o)) return o.map(clean);
  if (o && typeof o === "object") {
    const r = {};
    for (const [k, v] of Object.entries(o)) {
      const c = clean(v);
      if (c === "" || c == null) continue;
      if (Array.isArray(c) && !c.length) continue;
      if (c && typeof c === "object" && !Array.isArray(c) && !Object.keys(c).length) continue;
      r[k] = c;
    }
    return r;
  }
  return o;
};
function entry(game, o) {
  // one row of the lookup index
  const e = { id: o.id, name: o.name };
  const short = shortName(o.name);
  if (short !== o.name) e.short = short;
  if (o.ed) e.ed = o.ed;
  e.meta = o.meta;
  e.tags = words(o.tags || []);
  e.fill = clean(o.fill);
  // for the DM's fight tools: resistances (HP prompt), limited abilities, legendary actions per round
  if (o.def && Object.keys(o.def).length) e.def = o.def;
  if (o.abil && o.abil.length) e.abil = o.abil;
  if (o.legend) e.legend = o.legend;
  return e;
}
// other forms of the same monster, by id: what the DM's "Change form" offers first.
// keepHP: shapechangers keep their HP (a werewolf turning into a wolf); otherwise the new form
// gets its own (a Daggerheart boss's next phase).
function linkForms(list, formNames, keepHP) {
  for (const e of list) {
    const ids = (formNames(e) || [])
      .map((n) => (list.find((x) => x.name === n && x.ed === e.ed) || list.find((x) => x.name.endsWith(": " + n)) || {}).id)
      .filter(Boolean);
    if (ids.length) {
      e.forms = ids;
      e.formHP = keepHP ? "keep" : "new";
    }
  }
}
function write(game, info, list, full) {
  list.sort((a, b) => a.name.localeCompare(b.name) || (b.ed || "").localeCompare(a.ed || ""));
  const ids = new Set();
  for (const e of list) {
    if (ids.has(e.id)) throw new Error(game + ": duplicate id " + e.id);
    ids.add(e.id);
    if (!full[e.id]) throw new Error(game + ": no stats for " + e.id);
    const { name, ...stats } = full[e.id];
    e.stats = clean(stats);
  }
  const head = { game, label: info.label, credit: info.credit, license: info.license };
  if (info.editions) head.editions = info.editions;
  // one monster per line, so diffs stay readable
  const out =
    "{" +
    Object.entries(head)
      .map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v))
      .join(",\n") +
    ',\n"list":[\n' +
    list.map((e) => JSON.stringify(e)).join(",\n") +
    "\n]}\n";
  fs.writeFileSync(path.join(OUT, game + ".json"), out);
  const kb = Math.round(fs.statSync(path.join(OUT, game + ".json")).size / 1024);
  console.log(game.padEnd(12) + String(list.length).padStart(5) + " foes  " + String(kb).padStart(5) + " KB");
}

/* ---------------------------------------------------------------- D&D 5e (SRD 5.1 and 5.2) */
// resistances etc. in a form the HP prompt can use: [{ t: type, x: [words that cancel it] }] plus notes
// for the ones it can't apply by itself. "from nonmagical weapons that aren't silvered" -> x: magic, silver
const TYPES5 = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];
function def5e(m) {
  const def = { imm: [], res: [], vul: [], notes: [] };
  const read = (list, key, label) => {
    for (const raw of list || []) {
      const s = String(raw.name || raw).toLowerCase();
      const types = TYPES5.filter((t) => new RegExp("\\b" + t + "\\b").test(s));
      if (types.length === 1 && s.trim() === types[0]) def[key].push({ t: types[0] });
      else if (types.length && /nonmagical/.test(s)) {
        const x = ["magic", "magical"];
        if (/silver/.test(s)) x.push("silver", "silvered");
        if (/adamantine/.test(s)) x.push("adamantine");
        types.forEach((t) => def[key].push({ t, x }));
        def.notes.push(label + " " + s);
      } else def.notes.push(label + " " + s);
    }
  };
  read(m.damage_immunities, "imm", "immune to");
  read(m.damage_resistances, "res", "resists");
  read(m.damage_vulnerabilities, "vul", "vulnerable to");
  return clean(def);
}
// limited abilities: "Fire Breath (Recharge 5–6)", "Legendary Resistance (3/Day)"
function abil5e(m) {
  const out = [];
  for (const k of ["special_abilities", "actions", "bonus_actions", "reactions"])
    for (const a of m[k] || []) {
      const u = a.usage;
      if (!u) continue;
      if (u.type === "recharge on roll" && u.min_value) out.push({ n: a.name, r: u.min_value });
      else if (u.type === "per day" && u.times) out.push({ n: a.name, u: u.times });
      else if (u.type === "recharge after rest") out.push({ n: a.name, u: 1 });
    }
  return out;
}

const CR = (cr) => ({ 0.125: "⅛", 0.25: "¼", 0.5: "½" })[cr] || String(cr);
function dnd5e() {
  const list = [],
    full = {};
  for (const ed of ["2024", "2014"]) {
    const src = readJSON(path.join(SRC, "5e-database/src", ed, "en/5e-SRD-Monsters.json"));
    for (const m of src) {
      const id = ed + "/" + m.index;
      const ab = { str: m.strength, dex: m.dexterity, con: m.constitution, int: m.intelligence, wis: m.wisdom, cha: m.charisma };
      const saves = {},
        skills = {};
      for (const p of m.proficiencies || []) {
        const n = p.proficiency.name;
        if (n.startsWith("Saving Throw: ")) saves[n.slice(14).toLowerCase()] = p.value;
        else if (n.startsWith("Skill: ")) skills[n.slice(7).toLowerCase()] = p.value;
      }
      const act = (a) =>
        (a || []).map((x) => ({
          name: x.name,
          desc: x.desc,
          attack: x.attack_bonus,
          damage: (x.damage || [])
            .filter((d) => d.damage_dice)
            .map((d) => dice(d.damage_dice) + (d.damage_type ? " " + d.damage_type.name.toLowerCase() : "")),
          dc: x.dc ? x.dc.dc_value + " " + x.dc.dc_type.name + (x.dc.success_type && x.dc.success_type !== "none" ? " (" + x.dc.success_type + " on save)" : "") : null,
          usage: x.usage ? [x.usage.type, x.usage.times, x.usage.dice, x.usage.min_value].filter((v) => v != null).join(" ") : null,
        }));
      const ac = m.armor_class || [];
      const hpRoll = dice(m.hit_points_roll || m.hit_dice);
      full[id] = {
        name: m.name,
        edition: ed === "2024" ? "SRD 5.2 (2024)" : "SRD 5.1 (2014)",
        size: m.size,
        type: m.type,
        subtype: m.subtype,
        alignment: m.alignment,
        ac: ac.length ? ac[0].value : null,
        acType: ac.length ? [ac[0].type, ac[0].desc].filter(Boolean).join(": ") : null,
        hp: m.hit_points,
        hpDice: hpRoll,
        speed: m.speed,
        abilities: ab,
        initiative: mod(m.dexterity),
        saves,
        skills,
        vulnerable: m.damage_vulnerabilities,
        resist: m.damage_resistances,
        immune: m.damage_immunities,
        conditionImmune: (m.condition_immunities || []).map((c) => c.name || c),
        senses: m.senses,
        languages: m.languages,
        cr: m.challenge_rating,
        xp: m.xp,
        xpInLair: m.xp_in_lair,
        proficiencyBonus: m.proficiency_bonus,
        gear: m.gear,
        desc: m.desc,
        traits: act(m.special_abilities),
        actions: act(m.actions),
        bonusActions: act(m.bonus_actions),
        reactions: act(m.reactions),
        legendary: act(m.legendary_actions),
        forms: (m.forms || []).map((f) => f.name),
      };
      list.push(
        entry("dnd5e", {
          id,
          ed,
          name: m.name,
          meta: "CR " + CR(m.challenge_rating) + " · " + cap(m.size) + " " + m.type + (m.subtype ? " (" + m.subtype + ")" : ""),
          tags: [m.type, m.subtype, m.size, ed],
          fill: { hp: hpRoll || m.hit_points, bonus: mod(m.dexterity), emoji: emojiFor(m.name, [m.type]) },
          def: def5e(m),
          abil: abil5e(m),
          legend: (m.legendary_actions || []).length ? 3 : null,
        }),
      );
    }
  }
  linkForms(list, (e) => full[e.id].forms, true);
  write(
    "dnd5e",
    {
      label: "SRD 5.1 / 5.2 · CC-BY-4.0",
      credit:
        "This work includes material from the System Reference Document 5.1 and 5.2 (“SRD 5.1”, “SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. Data via the 5e-bits/5e-database project.",
      license: "CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/legalcode)",
      editions: ["2024", "2014"],
    },
    list,
    full,
  );
}

/* ---------------------------------------------------------------- Pathfinder 2e */
const SIZES = { tiny: "Tiny", sm: "Small", med: "Medium", lg: "Large", huge: "Huge", grg: "Gargantuan" };
function pfText(html) {
  return String(html || "")
    .replace(/@UUID\[[^\]]*?([^.\]]+)\]\{([^}]*)\}/g, "$2")
    .replace(/@UUID\[[^\]]*?(?:Item|Actor|JournalEntry|JournalEntryPage)\.([^\]]+)\]/g, (_, n) => n.replace(/^Effect: /, ""))
    .replace(/@Check\[([^\]]*)\](?:\{([^}]*)\})?/g, (_, a, label) => {
      if (label) return label;
      const p = a.split("|"),
        type = p[0].replace(/^type:/, ""),
        dc = (p.find((x) => x.startsWith("dc:")) || "").slice(3),
        basic = p.includes("basic");
      return (dc ? "DC " + dc + " " : "") + (basic ? "basic " : "") + cap(type) + (/^(fortitude|reflex|will)$/.test(type) ? " save" : "");
    })
    .replace(/@Damage\[((?:[^\[\]]|\[[^\]]*\])*)\](?:\{([^}]*)\})?/g, (_, a, label) => {
      if (label) return label;
      return a
        .split("|")[0]
        .split(",")
        .map((part) =>
          part.replace(/^\(?(.*?)\)?\[([^\]]*)\]$/, (__, d, t) => d.replace(/^\((.*)\)$/, "$1") + " " + t.replace(/,/g, " ")),
        )
        .join(" plus ");
    })
    .replace(/@Template\[([^\]]*)\](?:\{([^}]*)\})?/g, (_, a, label) => {
      if (label) return label;
      const p = Object.fromEntries(a.split("|").map((x) => (x.includes(":") ? x.split(":") : ["type", x])));
      return (p.distance ? p.distance + "-foot " : "") + (p.type || "");
    })
    .replace(/@Localize\[[^\]]*\.([^.\]]+)\]/g, (_, k) => k.replace(/([a-z])([A-Z])/g, "$1 $2"))
    .replace(/\[\[\/\w+ ([^\]#]*?)(?: #[^\]]*)?\]\](?:\{([^}]*)\})?/g, (_, r, label) => label || r.trim())
    .replace(/<\/(p|li|h\d|tr)>/g, "\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<hr\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
const ACTIONS = { 1: "1 action", 2: "2 actions", 3: "3 actions" };
function pf2e() {
  const list = [],
    full = {};
  const packs = ["pathfinder-monster-core", "pathfinder-monster-core-2", "pathfinder-npc-core"];
  // NPC Core keeps its creatures in folders (criminal, military…): the folder becomes a search word
  const walk = (dir, folder) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((x, y) => x.name.localeCompare(y.name))
      .flatMap((e) =>
        e.isDirectory()
          ? walk(path.join(dir, e.name), (folder ? folder + " " : "") + e.name)
          : e.name.endsWith(".json") && !e.name.startsWith("_")
            ? [[path.join(dir, e.name), folder]]
            : [],
      );
  for (const pack of packs) {
    for (const [file, folder] of walk(path.join(SRC, "pf2e/packs/pf2e", pack), null)) {
      const d = readJSON(file);
      if (d.type !== "npc") continue;
      const s = d.system,
        a = s.attributes,
        det = s.details;
      const id = path.basename(file, ".json");
      if (full[id]) continue; // reprinted in a later book (e.g. Tripkee Scout): keep the first
      const items = d.items || [];
      const entries = Object.fromEntries(items.filter((i) => i.type === "spellcastingEntry").map((i) => [i._id, i]));
      const spells = {};
      for (const sp of items.filter((i) => i.type === "spell")) {
        const loc = sp.system.location && sp.system.location.value;
        if (!entries[loc]) continue;
        const rank = sp.system.traits.value.includes("cantrip") ? "cantrips" : String((sp.system.location.heightenedLevel || sp.system.level.value) | 0);
        ((spells[loc] = spells[loc] || {})[rank] = spells[loc][rank] || []).push(sp.name);
      }
      const lvl = det.level.value;
      const traits = s.traits.value || [];
      full[id] = {
        name: d.name,
        source: det.publication.title,
        level: lvl,
        rarity: s.traits.rarity,
        size: SIZES[s.traits.size.value] || s.traits.size.value,
        traits,
        ac: a.ac.value,
        acDetails: a.ac.details,
        hp: a.hp.max,
        hpDetails: a.hp.details,
        perception: s.perception.mod,
        initiative: s.perception.mod,
        senses: (s.perception.senses || []).map((x) => [x.type, x.acuity, x.range].filter(Boolean).join(" ")),
        perceptionDetails: s.perception.details,
        languages: [...(det.languages.value || []), det.languages.details].filter(Boolean),
        abilities: Object.fromEntries(Object.entries(s.abilities).map(([k, v]) => [k, v.mod])),
        saves: { fort: s.saves.fortitude.value, ref: s.saves.reflex.value, will: s.saves.will.value, detail: a.allSaves && a.allSaves.value },
        skills: {
          ...Object.fromEntries(Object.entries(s.skills || {}).map(([k, v]) => [k, v.base])),
          ...Object.fromEntries(items.filter((i) => i.type === "lore").map((i) => [i.name, i.system.mod.value])),
        },
        speed: {
          land: a.speed.value,
          ...Object.fromEntries((a.speed.otherSpeeds || []).map((x) => [x.type, x.value])),
          details: a.speed.details,
        },
        immunities: (a.immunities || []).map((x) => x.type + (x.exceptions && x.exceptions.length ? " (except " + x.exceptions.join(", ") + ")" : "")),
        weaknesses: (a.weaknesses || []).map((x) => x.type + " " + x.value),
        resistances: (a.resistances || []).map(
          (x) => x.type + " " + x.value + (x.exceptions && x.exceptions.length ? " (except " + x.exceptions.map((e) => e.label || e).join(", ") + ")" : ""),
        ),
        strikes: items
          .filter((i) => i.type === "melee")
          .map((i) => ({
            name: i.name,
            ranged: !!(i.system.range && i.system.range.increment) || i.system.traits.value.some((t) => /^range/.test(t)),
            attack: i.system.bonus.value,
            damage: Object.values(i.system.damageRolls || {})
              .map((r) => dice(r.damage) + " " + r.damageType + (r.category ? " (" + r.category + ")" : ""))
              .join(" plus "),
            effects: i.system.attackEffects && i.system.attackEffects.value,
            traits: i.system.traits.value,
          })),
        abilities_: items
          .filter((i) => i.type === "action")
          .map((i) => ({
            name: i.name,
            category: i.system.category,
            actions:
              i.system.actionType.value === "action"
                ? ACTIONS[i.system.actions.value] || "action"
                : i.system.actionType.value,
            traits: i.system.traits.value,
            text: pfText(i.system.description.value),
          })),
        spellcasting: Object.entries(entries).map(([eid, e]) => ({
          name: e.name,
          tradition: e.system.tradition && e.system.tradition.value,
          type: e.system.prepared && e.system.prepared.value,
          dc: e.system.spelldc && e.system.spelldc.dc,
          attack: e.system.spelldc && e.system.spelldc.value,
          spells: spells[eid] || {},
        })),
        gear: items.filter((i) => ["weapon", "armor", "equipment", "consumable", "shield", "treasure", "backpack", "ammo"].includes(i.type)).map((i) => i.name),
        description: pfText(det.publicNotes),
        blurb: det.blurb,
      };
      // "abilities" is taken by the attribute modifiers
      full[id].specialAbilities = full[id].abilities_;
      delete full[id].abilities_;
      list.push(
        entry("pf2e", {
          id,
          name: d.name,
          meta:
            "Level " +
            String(lvl).replace("-", "−") +
            " · " +
            traits
              .filter((t) => !/^(good|evil|lawful|chaotic|neutral|holy|unholy)$/.test(t))
              .slice(0, 3)
              .map(cap)
              .join(", "),
          tags: [traits, SIZES[s.traits.size.value], s.traits.rarity !== "common" ? s.traits.rarity : "", folder ? folder.replace(/-/g, " ") : ""],
          fill: { hp: a.hp.max, bonus: s.perception.mod, emoji: emojiFor(d.name, traits) },
          def: clean({
            imm: (a.immunities || []).map((x) => ({ t: x.type, x: (x.exceptions || []).map((y) => y.label || y) })),
            res: (a.resistances || []).map((x) => ({ t: x.type, v: x.value, x: (x.exceptions || []).map((y) => y.label || y) })),
            weak: (a.weaknesses || []).map((x) => ({ t: x.type, v: x.value, x: (x.exceptions || []).map((y) => y.label || y) })),
          }),
        }),
      );
    }
  }
  write(
    "pf2e",
    {
      label: "Monster Core · NPC Core · ORC",
      credit:
        "Pathfinder Monster Core, Monster Core 2 and NPC Core © Paizo Inc., used under the ORC License. Data via the Pathfinder 2e system for Foundry VTT (github.com/foundryvtt/pf2e). Not published, endorsed or approved by Paizo.",
      license: "ORC License (https://paizo.com/orclicense)",
    },
    list,
    full,
  );
}

/* ---------------------------------------------------------------- Daggerheart */
function daggerheart() {
  const list = [],
    full = {};
  const dir = path.join(SRC, "daggerheart-srd/adversaries");
  for (const f of fs.readdirSync(dir).sort()) {
    if (!f.endsWith(".md")) continue;
    const md = fs.readFileSync(path.join(dir, f), "utf8").replace(/\r/g, "");
    const name = (md.match(/^# (.+)$/m) || [])[1].trim();
    const head = md.match(/\*\*_Tier (\d+) ([^.]+)\._\*\*\s*(?:_(.*?)_)?\s*$/m) || [];
    const field = (label) => {
      const m = md.match(new RegExp("\\*\\*" + label + ":\\*\\*\\s*([^|\\n]*)"));
      return m ? m[1].trim() : null;
    };
    const atkLine = (md.match(/^- \*\*ATK:\*\*.*$/m) || [""])[0];
    const weapon = atkLine.match(/\|\s*\*\*([^:*]+):\*\*\s*([^|]+)\|\s*(.+)$/);
    const thr = field("Thresholds");
    const thrM = thr && thr.match(/(\d+)\s*\/\s*(\d+)/);
    const features = [];
    const featRe = /\*\*_(.+?) - (Passive|Action|Reaction|Fear)(?::)?_\*\*:?\s*([\s\S]*?)(?=\n\*\*_|\n#|$)/g;
    let m;
    while ((m = featRe.exec(md))) features.push({ name: m[1].replace(/:$/, ""), type: m[2], text: m[3].replace(/\*\*|_/g, "").trim() });
    const rel = features.map((x) => (x.name.match(/^Relentless \((\d+)\)/) || [])[1]).find(Boolean);
    const minion = features.map((x) => (x.name.match(/^Minion \((\d+)\)/) || [])[1]).find(Boolean);
    const horde = features.map((x) => (x.name.match(/^Horde \(([^)]+)\)/) || [])[1]).find(Boolean);
    if (!head[1]) {
      console.log("  daggerheart: skipped " + f + " (not in the SRD's stat block format)");
      continue;
    }
    const hp = +field("HP") || 1;
    const id = f.replace(/\.md$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const tier = +head[1],
      role = (head[2] || "").trim();
    const experience = field("Experience");
    full[id] = {
      name,
      tier,
      type: role,
      description: head[3],
      motives: field("Motives & Tactics"),
      difficulty: +field("Difficulty") || null,
      thresholds: thrM ? { major: +thrM[1], severe: +thrM[2] } : null,
      hp,
      stress: +field("Stress") || null,
      attack: field("ATK"),
      weapon: weapon ? { name: weapon[1].trim(), range: weapon[2].trim(), damage: weapon[3].trim() } : null,
      experience: experience ? experience.split(/,\s*/) : [],
      minion: minion ? +minion : null,
      horde: horde || null,
      relentless: rel ? +rel : null,
      features,
    };
    list.push(
      entry("daggerheart", {
        id,
        name,
        meta: "Tier " + tier + " " + role + " · Difficulty " + (field("Difficulty") || "?") + (thrM ? " · " + thrM[1] + "/" + thrM[2] : ""),
        tags: [role, minion ? "minion" : "", horde ? "horde" : ""],
        fill: {
          hp,
          thr: thrM ? [+thrM[1], +thrM[2]] : null,
          rel: rel && +rel >= 2 ? Math.min(9, +rel) : null,
          emoji: emojiFor(name, []),
        },
      }),
    );
  }
  // "When the Realm-Breaker marks their last HP, replace them with the Undefeated Champion…"
  const phases = (e) =>
    full[e.id].features
      .filter((x) => /Phase Change/.test(x.name))
      .map((x) => (x.text.match(/replace them with the (.+?) and/) || [])[1]);
  linkForms(list, phases, false);
  write(
    "daggerheart",
    {
      label: "Daggerheart SRD · DPCGL",
      credit:
        "This product includes materials from the Daggerheart System Reference Document 1.0, © Critical Role, LLC. under the terms of the Darrington Press Community Gaming (DPCGL) License. More information can be found at https://www.daggerheart.com. Data via seansbox/daggerheart-srd. There are minor modifications to format and structure. Daggerheart and all related marks are trademarks of Critical Role, LLC and used with permission. This product is not affiliated with, endorsed, or sponsored by Critical Role or Darrington Press.",
      license: "Darrington Press Community Gaming License (https://www.darringtonpress.com/license)",
    },
    list,
    full,
  );
}

/* ---------------------------------------------------------------- hand-written games */
const slug = (n) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
function handWritten(game, build) {
  const src = require("./" + game + ".js");
  const list = [],
    full = {};
  for (const m of src.list) {
    const id = slug(m.name);
    const { record, meta, tags, fill } = build(m);
    full[id] = { name: m.name, ...record };
    list.push(entry(game, { id, name: m.name, meta, tags, fill: { ...fill, emoji: m.emoji || emojiFor(m.name, [m.kind, m.type].filter(Boolean)) } }));
  }
  write(game, { label: "Generic foes, not official stats", credit: src.credit, license: src.license }, list, full);
}

// Call of Cthulhu: HP, MP, damage bonus and build from the characteristics
function cocDB(strSiz) {
  if (strSiz <= 64) return ["-2", -2];
  if (strSiz <= 84) return ["-1", -1];
  if (strSiz <= 124) return ["0", 0];
  if (strSiz <= 164) return ["+1D4", 1];
  if (strSiz <= 204) return ["+1D6", 2];
  const n = 2 + Math.floor((strSiz - 205) / 80);
  return ["+" + n + "D6", n + 1];
}
function coc7(m) {
  const hp = m.hp || Math.floor((m.con + m.siz) / 10);
  const [db, build] = cocDB(m.str + m.siz);
  const record = {
    kind: m.kind,
    characteristics: { STR: m.str, CON: m.con, SIZ: m.siz, DEX: m.dex, INT: m.int, POW: m.pow, APP: m.app, EDU: m.edu },
    hp,
    mp: Math.floor(m.pow / 5),
    damageBonus: db,
    build,
    move: m.move,
    armor: m.armor,
    attacksPerRound: m.apr || 1,
    attacks: (m.attacks || []).map(([name, pct, damage, note]) => ({ name, skill: pct, damage, note })),
    dodge: m.dodge != null ? m.dodge : Math.floor(m.dex / 2),
    skills: m.skills,
    spells: m.spells,
    sanityLoss: m.san,
    notes: m.notes,
  };
  return {
    record,
    meta: cap(m.kind) + " · DEX " + m.dex + " · HP " + hp + (m.san ? " · SAN " + m.san : ""),
    tags: [m.kind, m.tags],
    fill: { hp, roll: Math.min(99, m.dex) },
  };
}

// Cyberpunk RED: HP = 10 + 5 × (BODY + WILL) / 2, rounded up
function cpred(m) {
  const s = m.stats;
  const hp = m.hp || 10 + 5 * Math.ceil((s.body + s.will) / 2);
  const record = {
    tier: m.tier,
    stats: { INT: s.int, REF: s.ref, DEX: s.dex, TECH: s.tech, COOL: s.cool, WILL: s.will, LUCK: s.luck, MOVE: s.move, BODY: s.body, EMP: s.emp },
    hp,
    seriouslyWounded: Math.ceil(hp / 2),
    deathSave: s.body,
    armor: m.sp ? { head: m.sp[0], body: m.sp[1] } : null,
    initiative: s.ref,
    weapons: (m.weapons || []).map(([name, skill, damage, rof, note]) => ({ name, skill, damage, rof, note })),
    skills: m.skills,
    cyberware: m.cyberware,
    gear: m.gear,
    notes: m.notes,
  };
  return {
    record,
    meta: m.tier + " · REF " + s.ref + " · HP " + hp + (m.sp ? " · SP " + m.sp[1] : ""),
    tags: [m.tier, m.tags],
    fill: { hp, bonus: s.ref },
  };
}

// Vampire 5e: Storyteller-style NPCs; the app's turn order uses Dexterity + Wits
function vtm5(m) {
  const record = {
    kind: m.kind,
    health: m.health,
    willpower: m.wp,
    dexterity: m.dex,
    wits: m.wits,
    standardPools: m.pools ? { physical: m.pools[0], social: m.pools[1], mental: m.pools[2] } : null,
    exceptionalPools: m.exceptional,
    disciplines: m.disciplines,
    bloodPotency: m.bp,
    humanity: m.humanity,
    armor: m.armor,
    attacks: (m.attacks || []).map(([name, pool, damage]) => ({ name, pool, damage })),
    notes: m.notes,
  };
  return {
    record,
    meta: cap(m.kind) + " · Health " + m.health + " · Willpower " + m.wp,
    tags: [m.kind, m.tags],
    fill: { hp: m.health, bonus: m.dex + m.wits },
  };
}

// Cosmere RPG: defenses from the attributes
function cosmere(m) {
  const a = m.attrs;
  const record = {
    tier: m.tier,
    role: m.role,
    size: m.size,
    type: m.type,
    attributes: { strength: a[0], speed: a[1], intellect: a[2], willpower: a[3], awareness: a[4], presence: a[5] },
    defenses: { physical: 10 + a[0] + a[1], cognitive: 10 + a[2] + a[3], spiritual: 10 + a[4] + a[5] },
    health: m.health,
    focus: m.focus != null ? m.focus : 2 + a[3],
    investiture: m.investiture,
    deflect: m.deflect || 0,
    movement: m.move || "25 ft.",
    senses: m.senses,
    skills: m.skills,
    features: (m.features || []).map(([name, text]) => ({ name, text })),
    actions: (m.actions || []).map(([name, text]) => ({ name, text })),
    notes: m.notes,
  };
  return {
    record,
    meta: "Tier " + m.tier + " " + cap(m.role) + " · Health " + m.health + (m.deflect ? " · Deflect " + m.deflect : ""),
    tags: [m.role, m.type, m.tags],
    fill: { hp: m.health, boss: m.role === "boss" },
  };
}

dnd5e();
pf2e();
daggerheart();
handWritten("coc7", coc7);
handWritten("cpred", cpred);
handWritten("vtm5", vtm5);
handWritten("cosmere", cosmere);
