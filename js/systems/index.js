/* Game systems. Each game is one file in this folder that exports a profile:

   {
     id, name,                 'pf2e', 'Pathfinder 2e'
     gm,                       what the game calls the game master: 'GM', 'Keeper', 'Storyteller'…
     turn,                     turn style id (see js/combat/styles/): 'initiative', 'stat', 'fastslow', 'declare', 'spotlight'
     initDie,                  (optional) die for rolled initiative, default 20
     hpName,                   'HP' or 'Health'
     features: { … },          concentration, legendary, lair, reaction, rollBonus, surprise (D&D: 😮 Surprise
                               before combat, combat/surprise.js); a getter can depend on the room's rules
     defense: {                (optional) the number attacks have to beat, shown beside initiative (combat/defense.js)
       key, label              the player's stat (stats/<uid>/<key>) and its name: 'ac', 'AC' / 'evasion', 'Evasion'
       enemyLabel              an enemy's: 'AC' / 'Difficulty'
       fromMonster(m)          its value for a monster from the list
     }
     passives: [ … ]           (optional) passive scores players enter and the DM checks quietly (combat/passives.js):
                               { id: 'perception', name: 'Perception', icon, hint }
     level: { max, inPanel }   (optional) the game has character levels (stats/<uid>/level); inPanel: the game's
                               own panel shows it, so My character doesn't add a Level counter
     sheet: [ … ]              (optional) the numbers a player copies from their character sheet into a saved
                               character (rooms/library.js; defense, passives and level are added for you):
                               { id, label, kind: 'php' (max HP) | 'stat' (stats/<uid>/<key>) | 'bonus'
                               (initiative bonus), key, min, max, hint (where to find it, e.g. on D&D Beyond) }
     encounter: {              (optional) how hard a fight is, for the DM, from monsters in the list
       level                   whether it needs the party's level (the DM sets it)
       rate(foes, party)       { label, tone: easy|ok|hard|deadly, detail }; foes: monster list entries,
                               party: { size, level }
       xp(e, party)            (optional) XP for one foe: the end-of-combat XP sheet
       award(total, size)      XP for each player
       gen: {                  (optional) the encounter generator at the top of Encounters (combat/generator.js);
                               p is { size, level }
         choices(p)            the difficulties: [{ id, label, lo, hi, mid }]: a fight is that difficulty when
                               value() is from lo to hi (the same lines as rate()); mid: the one chosen at first
         value(foes, p)        the number the difficulties are measured in (D&D: XP, Pathfinder: XP,
                               Daggerheart: Battle Points over budget, Cosmere: threat per player)
         cost(e, p)            one foe's share, to tell a leader from its followers
         fits(e, p)            whether a monster suits this party (level, tier) at all
         counts(e, p)          (optional) how many of one monster can go in: Daggerheart's minions come in
                               groups as big as the party
         onlyAt(e)             (optional) a place id for monsters that only turn up there: 'sea' for sharks
         kinds(e)              its creature types (lowercase), for the themes
         places: [ … ]         the places offered as themes: { id, kinds, words, not, label, emoji }: id from
                               PLACES in combat/generator.js (or its own with a label and emoji), kinds: creature
                               types that belong, words: "wolf, giant eagle" in the name or tags, not: words
                               that keep a monster out
         tierOf(level)         (optional) the party's tier, shown beside the level
         note(p)               (optional) a line under the party: the rules it uses
       }
     }
     dice: [ … ]               (optional) the game's own rolls in the dice roller (screens/dice.js):
                               { id, label, fields: [{ id, label, min, max, def (or def(uid)), optional,
                               kind: 'adv' | 'select' (options: [[value, label]]) }],
                               roll(values) → { total, unit, note, detail, line (for the log) } }
     statBlock(m)              (optional) a monster from the list as a stat block (combat/statblock.js):
                               { sub, chips: [[label, value]], grid: [[label, value]], lines: [[label, value]],
                               sections: [{ title, card: true | 'names' | false, items: [{ name, tag, text,
                               rolls: [{ label, expr: '2d6+5' } | { label, game: <dice id>, vals }] }] }], text }
                               card: shown on the combat card (names: just the names); the rest under Show all
                               offTurn: true on a section used on other turns (reactions): on the monster's
                               own turn the DM's turn list names it but doesn't spell it out
     monsterSaves: {           (optional) a monster's saves, for damage to several targets (combat/area.js)
       list                    [[id, label]]: [['dex', 'DEX']…]
       bonus(m, id)            its bonus
       result(total, nat, dc)  'full' | 'half' | 'none' | 'double'
       double                  offer Double in the sheet (Pathfinder's critical failure)
     }
     xp: {                     (optional) XP that adds up (systems/xp.js): stats/<uid>/xp
       next(level)             the XP for the next level (null at the top)
       from(level)             where this level's bar starts (D&D: its threshold)
       spend                   Level up takes the XP off (Pathfinder: 1,000 a level)
       levelUp(uid, lv, upd, out)  (optional) more to change at a new level (room-relative upd, root out)
     }
     trackers: [ … ]           (optional) ready-made trackers in ＋ Add (systems/trackers.js), or a function
                               returning them (D&D's names follow the room's rules): { id, label, max (or
                               max(uid)), r: 'long' | 'short' | 'short1' | 'hd' | 'none' }, or spell slots:
                               { id: 'slots', label, slots: 9, unit: 'Level', r: 'long' }. Any game can have
                               trackers the player names; without this there are no ready-made ones
     rest: {                   (optional) the DM's 🌙 Rest (combat/rest.js); without it, no rests and trackers
                               only refill by hand
       kinds, icons, what      { short, long }: names ('Short rest' / "Night's rest"), icons, what each does
       apply(kind, uid, upd, notes)  the DM's part for one player (room-relative writes into upd); false when
                               they can't rest (push why onto notes)
       ask: { short?, long? }  which rests ask each player something on their phone (rest/<uid>)
       prompt(kind, uid)       { text, fields: [{ id, label, min, max, def } | { id, label, kind: 'select',
                               options: [[value, label]], def }] }
       finish(kind, uid, values)  { upd (room-relative), trk: { trackerId: left }, log }: the player's answer
       gm(kind, upd, notes, n) (optional) the GM's part (Daggerheart's Fear); n: how many rested
       halfHD(), hdLabel       (optional) Hit Dice: half back after a long rest; the refill's name in the form
     }
     editions: [ … ]           (optional) the game's rule sets, each a Game list entry: { id, label }, id null for
                               "both" (D&D: 2014 + 2024, 2024, 2014). The room's is meta/edition (roomEdition()).
     conds: [ … ],             condition catalogue, built with C() from stats.js.
                               { max } makes a condition valued (1..max); { deathAt } kills at that value;
                               { endTurnDrop } lowers it by 1 at the end of the creature's turn; { group } heads a section.
     health: {
       state(uid)              'ok' | 'stable' | 'dying' | 'dead'
       summary(uid, showHP)    short status for list rows (element or null)
       panel(uid)              the full status panel (HP, going down, trackers, conditions)
       phrase(prev, death)     combat-log text for a change in down/dying state (or null)
       hurt(uid, n, kind)      (optional) damage to a player from the DM's 💥 Damage several (combat/area.js)
       hurtKinds               (optional) [[kind, label]] the sheet asks for (Vampire: superficial, aggravated)
       hurtEnemy(n, kind)      (optional) the HP command for an enemy of that kind ("s6": superficial)
       turnBanner(state)       the "it's your turn" banner text for that state
       zeroDeath()             (optional) what 0 HP from the "track HP" prompt means, e.g. D&D's death saves
       knockedOut(uid)         (optional) runs on the GM's phone when a player goes down to 'dying' during combat,
                               whoever recorded it (Pathfinder: their initiative moves before the attacker)
       damageTypes             (optional) how "12 fire" works against a monster from the list: "multiply" (D&D:
                               immune, resistant half, vulnerable double) or "flat" (Pathfinder: weakness +, resistance −)
       damageTypeList          (optional) the damage types offered in the DM's HP sheet
       enemyHP: {              (optional) extra commands in the DM's enemy HP sheet
         help(hp)              text under the sheet's command box
         parse(t, hp)          null to fall through, or { cur, note, dmg } / { save, msg }
         panel(hp, run, amount) (optional) the game's own controls in the DM's HP sheet: run(command)
                               applies a command, amount() is the number typed in the sheet
       }
     }
   }

   To add a game: write its file in games/, add it to the list below and to SYSTEM_ORDER,
   and add its id to meta/system in database.rules.json. */
import { S } from "../core/state.js";
import { coc7 } from "./games/coc7.js";
import { cosmere } from "./games/cosmere.js";
import { cpred } from "./games/cpred.js";
import { daggerheart } from "./games/daggerheart.js";
import { dnd5e } from "./games/dnd5e.js";
import { pf2e } from "./games/pf2e.js";
import { vtm5 } from "./games/vtm5.js";

// built on first use, so the game files can import from this one without a loading-order problem
let ALL = null;
export const systems = () =>
  ALL ||
  (ALL = Object.fromEntries(
    [dnd5e, pf2e, daggerheart, cosmere, coc7, vtm5, cpred].map((p) => [
      p.id,
      p,
    ]),
  ));

export const SYSTEM_ORDER = [
  "dnd5e",
  "pf2e",
  "daggerheart",
  "cosmere",
  "coc7",
  "vtm5",
  "cpred",
];

export function SYS() {
  const all = systems();
  return all[(S.meta && S.meta.system) || "dnd5e"] || all.dnd5e;
}

export const gm = () => SYS().gm;

export const sysConds = () => SYS().conds;

export const feature = (f) => !!SYS().features[f];

/* ---------- rule sets: a game in more than one version (D&D 5e: 2014, 2024, or both) ----------
   The profile's `editions` list them; the room keeps its choice in meta/edition (none: both). The Game list shows
   each as an entry of its own ("D&D 5e (2024)"), with the value "dnd5e:2024". */
export const roomEdition = () => (S.meta && S.meta.edition) || null;

export function gameChoices() {
  const out = [];
  for (const id of SYSTEM_ORDER) {
    const p = systems()[id];
    if (p.editions)
      for (const ed of p.editions)
        out.push({
          value: id + (ed.id ? ":" + ed.id : ""),
          system: id,
          edition: ed.id || null,
          label: p.name + " (" + ed.label + ")",
        });
    else out.push({ value: id, system: id, edition: null, label: p.name });
  }
  return out;
}

// "dnd5e:2014" → { system: "dnd5e", edition: "2014" }; a game that isn't known is D&D
export function parseGameChoice(v) {
  const [system, edition] = String(v || "").split(":");
  const p = systems()[system];
  if (!p) return { system: "dnd5e", edition: null };
  const ok = p.editions && p.editions.some((e) => e.id && e.id === edition);
  return { system, edition: ok ? edition : null };
}
export const choiceValue = (meta) => {
  const m = meta || {};
  return (m.system || "dnd5e") + (m.edition ? ":" + m.edition : "");
};

// the room's game as people read it: "D&D 5e (2014)"
export function gameLabel(meta) {
  const v = choiceValue(meta || S.meta),
    c = gameChoices().find((x) => x.value === v);
  return c ? c.label : SYS().name;
}
