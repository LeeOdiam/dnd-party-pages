/* Shared HP helpers for every game: saving HP and down/dying state, temp HP, the "track HP" prompt. */
import { W, quiet } from "../core/db.js";
import { currentScreen, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { app, isDM, meUid, phpOf, prof } from "../core/state.js";
import { renderPlayer } from "../screens/player.js";
import { SYS } from "./index.js";
import { lifePhrase, lifeState } from "./life.js";

export function setLife(uid, hp, death, msg) {
  if (isDM() && uid !== meUid() && !app.undoLabel)
    app.undoLabel = prof(uid).name + ": HP / death saves";
  const phrase = lifePhrase(lifeState(uid), death);
  if (phrase) setTimeout(() => logEvent(prof(uid).name + " " + phrase), 0);
  const upd = {};
  if (hp !== undefined) upd["php/" + uid] = hp;
  if (death !== undefined) upd["death/" + uid] = death;
  return W(upd)
    .then(() => {
      if (msg) toast(msg);
    })
    .catch(quiet);
}

export const who = (uid) => (uid === meUid() ? "You" : prof(uid).name);

export function refreshLife() {
  if (currentScreen === "player") renderPlayer();
  refreshSheet();
}

export function lifeTemp(uid, amt) {
  const hp = phpOf(uid);
  if (!hp) return toast("Track HP first to use temp HP.");
  if (!(amt >= 0)) return toast("Enter the temp HP amount.");
  const old = hp.temp || 0;
  setLife(
    uid,
    hpObj(hp.cur, hp.max, amt),
    undefined,
    amt
      ? old
        ? "Temp HP replaced: " +
          old +
          " \u2192 " +
          amt +
          " (temp HP doesn\u2019t stack)."
        : amt + " temp HP added."
      : "Temp HP removed.",
  );
}

export function lifeSetHP(uid) {
  const hp = phpOf(uid);
  const mx = prompt("Maximum HP for " + prof(uid).name, hp ? hp.max : "");
  if (mx === null) return;
  const max = Math.round(Number(mx));
  if (!(max >= 1 && max <= 99999))
    return toast("Max HP should be a number like 24.");
  const cr = prompt("Current HP", hp ? Math.min(hp.cur, max) : max);
  if (cr === null) return;
  const cur = Math.round(Number(cr));
  if (!(cur >= 0 && cur <= max))
    return toast("Current HP should be between 0 and " + max + ".");
  const st = lifeState(uid);
  const tmp = hp ? hp.temp : 0;
  const zero = SYS().health.zeroDeath; // e.g. D&D: 0 HP means death saves
  if (cur === 0 && st === "ok" && zero)
    return setLife(
      uid,
      hpObj(cur, max, tmp),
      zero(),
      "At 0 HP: making death saves.",
    );
  setLife(
    uid,
    hpObj(cur, max, tmp),
    cur > 0 && st !== "dead" ? null : undefined,
    null,
  );
}

export function hpObj(cur, max, temp) {
  const o = { cur, max };
  if (temp > 0) o.temp = Math.min(99999, Math.round(temp));
  return o;
}

export function soak(hp, amt) {
  const t = (hp && hp.temp) || 0,
    used = Math.min(t, amt);
  return { temp: t - used, rest: amt - used, used };
}
