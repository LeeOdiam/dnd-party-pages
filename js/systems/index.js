/* Game systems. Each game is one file in this folder that exports a profile:

   {
     id, name,                 'pf2e', 'Pathfinder 2e'
     gm,                       what the game calls the game master: 'GM', 'Keeper', 'Storyteller'…
     turn,                     turn style id (see js/combat/styles/): 'initiative', 'stat', 'fastslow', 'declare', 'spotlight'
     initDie,                  (optional) die for rolled initiative, default 20
     hpName,                   'HP' or 'Health'
     features: { … },          concentration, legendary, lair, reaction, rollBonus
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
     conds: [ … ],             condition catalogue, built with C() from stats.js.
                               { max } makes a condition valued (1..max); { deathAt } kills at that value;
                               { endTurnDrop } lowers it by 1 at the end of the creature's turn; { group } heads a section.
     health: {
       state(uid)              'ok' | 'stable' | 'dying' | 'dead'
       summary(uid, showHP)    short status for list rows (element or null)
       panel(uid)              the full status panel (HP, going down, trackers, conditions)
       phrase(prev, death)     combat-log text for a change in down/dying state (or null)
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
