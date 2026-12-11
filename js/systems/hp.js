/* Shared HP helpers for every game: saving HP and down/dying state, temp HP, the "track HP" prompt. */
import { W, quiet } from "../core/db.js";
import { currentScreen, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { app, deathOf, isDM, meUid, phpOf, prof } from "../core/state.js";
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

/* A rest's healing, added to a multi-path update: HP to cur (0..max), temp HP to temp when given. Coming back
   from 0 HP ends dying / being down, as healing does (not for the dead). */
export function restHeal(uid, cur, upd, temp) {
  const hp = phpOf(uid);
  if (!hp) return;
  const c = Math.max(0, Math.min(hp.max, Math.round(cur))),
    t = temp == null ? hp.temp || 0 : temp;
  if (c === hp.cur && t === (hp.temp || 0)) return;
  upd["php/" + uid] = hpObj(c, hp.max, t);
  const d = deathOf(uid);
  if (c > 0 && hp.cur <= 0 && d && !d.dead) upd["death/" + uid] = null;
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

/* ---------- typed damage against a monster from the list: "12 fire", "12 slashing magic" ----------
   def (from the monster list): { imm, res, vul | weak: [{ t: type, v: amount (Pathfinder), x: words that
   cancel it }], notes }. The game says how they work (profile health.damageTypes):
     "multiply" (D&D): immune 0, resistant half (rounded down), vulnerable double
     "flat" (Pathfinder): immune 0, the highest weakness that applies is added, the highest resistance taken off */
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];

function applies(list, words) {
  return (list || []).filter((d) => {
    const t = String(d.t).toLowerCase();
    const hit =
      words.includes(t) ||
      t === "all-damage" ||
      (t === "physical" && words.some((w) => PHYSICAL.includes(w)));
    const cancelled = (d.x || []).some((x) => {
      const s = String(x).toLowerCase();
      return words.some((w) => w.length > 2 && (s === w || s.includes(w)));
    });
    return hit && !cancelled;
  });
}

export function typedDamage(def, n, words, mode) {
  if (!def) return { n, note: null };
  const imm = applies(def.imm, words),
    res = applies(def.res, words),
    vul = applies(mode === "flat" ? def.weak : def.vul, words);
  const what = words.join(" ");
  if (imm.length) return { n: 0, note: "Immune to " + what + ": no damage." };
  if (mode === "flat") {
    const w = Math.max(0, ...vul.map((d) => d.v || 0)),
      r = Math.max(0, ...res.map((d) => d.v || 0)),
      out = Math.max(0, n + w - r);
    if (!w && !r) return { n, note: null };
    return {
      n: out,
      note:
        n +
        " " +
        what +
        (w ? " + weakness " + w : "") +
        (r ? " − resistance " + r : "") +
        " = " +
        out +
        ".",
    };
  }
  if (res.length && vul.length) return { n, note: null };
  if (res.length)
    return {
      n: Math.floor(n / 2),
      note: "Resists " + what + ": " + n + " → " + Math.floor(n / 2) + ".",
    };
  if (vul.length)
    return {
      n: n * 2,
      note: "Vulnerable to " + what + ": " + n + " → " + n * 2 + ".",
    };
  return { n, note: null };
}

// for the HP sheet: "Immune: poison · Resists: cold · Vulnerable: bludgeoning"
export function defSummary(def) {
  if (!def) return "";
  // "bludgeoning, piercing, slashing (not magic)": the ones a weapon can get past are grouped and say so
  const list = (l) => {
    const groups = new Map();
    for (const d of l || []) {
      const x = [
        ...new Set((d.x || []).map((y) => String(y).toLowerCase())),
      ].filter((y) => y !== "magical" && y !== "silvered");
      const tail = x.length ? " (not " + x.join("/") + ")" : "";
      if (!groups.has(tail)) groups.set(tail, []);
      const t = d.t + (d.v ? " " + d.v : "");
      if (!groups.get(tail).includes(t)) groups.get(tail).push(t);
    }
    return [...groups].map(([tail, ts]) => ts.join(", ") + tail);
  };
  return [
    ["Immune", list(def.imm)],
    ["Resists", list(def.res)],
    ["Vulnerable", list(def.vul)],
    ["Weak", list(def.weak)],
  ]
    .filter(([, l]) => l.length)
    .map(([k, l]) => k + ": " + l.join("; "))
    .join(" · ");
}

// words that cancel a defense ("magic", "silver"…): the HP sheet offers them as ticks
export const defExceptions = (def) =>
  def
    ? [
        ...new Set(
          [...(def.imm || []), ...(def.res || []), ...(def.weak || [])]
            .flatMap((d) => d.x || [])
            .map((x) => String(x).toLowerCase())
            .filter((x) => x !== "magical" && x !== "silvered"),
        ),
      ].slice(0, 5)
    : [];
