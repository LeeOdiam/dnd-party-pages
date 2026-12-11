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
