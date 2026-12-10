/* Turn styles. A game's profile names one (js/systems/<game>.js → turn). Each style is an object:

   {
     id, title                       'initiative', 'Initiative' (the card heading)
     rounds                          false if the style has no rounds (no rotation, round lines or "next")
     usesRolls                       creatures have a number (roll or DEX); the DM can edit it and reorder ties
     rollLabel                       what that number is called in prompts: 'Initiative', 'DEX'
     rollBonus(id)                   (optional) extra added to a creature's number (Call of Cthulhu: readied gun +50)
     order(entries)                  (styles without rolls) the turn order from { id: entry }
     rollRow                         the player's number input: { placeholder, bonus (show 'roll for me'), note(n), min } or null
     playerPicker(uid, I)            (optional) extra controls under the player's turn list → array of elements
     row(e, ctx)                     (optional) controls on a row → { control, name: [elements] }
                                     ctx = { dm, mine, enemy, current, I }
     listTop(dm)                     (optional) element above the turn list (Daggerheart: the Fear pool)
     isCurrent(e, I)                 (optional) whether a row is highlighted; default: the current turn while combat is on
     ask(ctx)                        whether to show the player the "answer the GM" banner;
                                     ctx = { I, myRoll, choice, state }
     askText(gmWord)                 that banner's text
     askLabel                        the DM's ask button, or null to hide it
     waitingText                     shown to the DM while asking ('rolls…')
     roundText(I, dm)                (optional) the round line; default 'Round N' during combat
     myTurnText                      (optional) banner when it's your turn and you're up
     dmControls(I)                   (optional) changes to the DM's buttons: { next, nextDisabled, prev, round, panel }
     start(upd, list)                (optional) adjust the "start combat" write
     next()                          (optional) handle the DM's Next button; return true if handled
     onWrap(I, round)                (optional) the round just ended; return true if handled
     canPrev(I, list)                (optional) false to block the Back button
     resetEachRound                  clear everyone's choices (speed/…) at the end of each round
     enemyForm                       which add-enemy inputs to show: { bonus, roll, boss, rel } (placeholder text or true),
                                     needRoll: message if the roll box must be filled, fixedZero: enemies don't roll
     enemyHint()                     help text under the add-enemy form (HTML), or null for the default
   } */
import { declareStyle } from "./declare.js";
import { fastslowStyle } from "./fastslow.js";
import { initiativeStyle } from "./initiative.js";
import { spotlightStyle } from "./spotlight.js";
import { statStyle } from "./stat.js";
import { SYS } from "../../systems/index.js";

let ALL_STYLES = null;
export const styles = () =>
  ALL_STYLES ||
  (ALL_STYLES = Object.fromEntries(
    [
      initiativeStyle,
      statStyle,
      fastslowStyle,
      declareStyle,
      spotlightStyle,
    ].map((s) => [s.id, s]),
  ));
export const style = () => styles()[SYS().turn] || styles().initiative;
export const rollMode = () => style().usesRolls;
