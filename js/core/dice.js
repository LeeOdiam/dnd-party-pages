/* Dice: "2d6+3", "d20", "1d8 + 2d6 - 1", "d%" (a d100). Parsing, rolling (advantage keeps the better of two
   d20s), and the text for results and the log. Rolls go through rollDie, so tests can load the dice. */
import { rollDie } from "./util.js";

export const DICE = [4, 6, 8, 10, 12, 20, 100];
const MAX_DICE = 100,
  MAX_SIDES = 1000,
  MAX_MOD = 9999;

/* "2d6+3" → { terms: [{ n: 2, sides: 6, sign: 1 }], mod: 3 }, or null if it isn't dice.
   Several terms of the same die are kept apart ("1d6+1d6" stays two terms) except when built by tapping. */
export function parseDice(text) {
  const s = String(text || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[−–]/g, "-")
    .replace(/d%/g, "d100");
  if (!s || !/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/.test(s)) return null;
  const terms = [];
  let mod = 0,
    dice = 0;
  for (const m of s.matchAll(/([+-]?)(\d*d\d+|\d+)/g)) {
    const sign = m[1] === "-" ? -1 : 1,
      t = m[2];
    if (t.includes("d")) {
      const [a, b] = t.split("d"),
        n = a === "" ? 1 : +a,
        sides = +b;
      if (!(n >= 1) || !(sides >= 2) || sides > MAX_SIDES) return null;
      dice += n;
      terms.push({ n, sides, sign });
    } else mod += sign * +t;
  }
  if (!terms.length || dice > MAX_DICE || Math.abs(mod) > MAX_MOD) return null;
  return { terms, mod };
}

// back to text: { terms, mod } → "2d6+1d4+3"
export function diceText(spec) {
  let out = "";
  spec.terms.forEach((t, i) => {
    out += (t.sign < 0 ? "-" : i ? "+" : "") + t.n + "d" + t.sides;
  });
  if (spec.mod) out += (spec.mod > 0 ? "+" : "-") + Math.abs(spec.mod);
  return out;
}

// one more of a die (tapping d6 twice makes 2d6), or a change to the modifier
export function addDie(text, sides) {
  const spec = parseDice(text) || { terms: [], mod: 0 };
  const t = spec.terms.find((x) => x.sides === sides && x.sign > 0);
  if (t) t.n = Math.min(MAX_DICE, t.n + 1);
  else spec.terms.push({ n: 1, sides, sign: 1 });
  return diceText(spec);
}
export function addMod(text, by) {
  const spec = parseDice(text);
  if (!spec) return text;
  spec.mod = Math.max(-MAX_MOD, Math.min(MAX_MOD, spec.mod + by));
  return diceText(spec);
}

// advantage and disadvantage only mean something for a single d20
export const oneD20 = (spec) =>
  !!spec &&
  spec.terms.length === 1 &&
  spec.terms[0].n === 1 &&
  spec.terms[0].sides === 20;

/* Rolls it. adv: "adv" or "dis" for a single d20.
   → { total, parts: [{ n, sides, sign, rolls, dropped }], mod, text, nat } (nat: the d20 kept, for one d20) */
export function rollDice(spec, adv) {
  const parts = spec.terms.map((t) => ({
    ...t,
    rolls: Array.from({ length: t.n }, () => rollDie(t.sides)),
  }));
  let nat = null;
  if (oneD20(spec)) {
    nat = parts[0].rolls[0];
    if (adv === "adv" || adv === "dis") {
      const other = rollDie(20),
        keep = adv === "adv" ? Math.max(nat, other) : Math.min(nat, other);
      parts[0].dropped = keep === nat ? other : nat;
      parts[0].rolls = [keep];
      nat = keep;
    }
  }
  const total =
    parts.reduce((a, p) => a + p.sign * p.rolls.reduce((x, y) => x + y, 0), 0) +
    spec.mod;
  return {
    total,
    parts,
    mod: spec.mod,
    nat,
    adv: nat != null && adv ? adv : null,
    text: diceText(spec),
  };
}

// "2d6+3" typed → the roll, or null if it isn't dice
export function rollExpr(text, adv) {
  const spec = parseDice(text);
  return spec ? rollDice(spec, adv) : null;
}

// what was rolled: "4, 2 +3" (a d20 with advantage: "17 (dropped 5)")
export function rollDetail(r) {
  const bits = r.parts.map((p, i) => {
    const s =
      p.rolls.join(", ") +
      (p.dropped != null ? " (not " + p.dropped + ")" : "");
    return (
      (p.sign < 0 ? "− " : i ? "+ " : "") +
      (r.parts.length > 1 ? "[" + s + "]" : s)
    );
  });
  if (r.mod) bits.push((r.mod > 0 ? "+ " : "− ") + Math.abs(r.mod));
  return bits.join(" ");
}

// a natural 20 or 1 on a single d20
export const natNote = (r) =>
  r.nat === 20 ? "natural 20" : r.nat === 1 ? "natural 1" : "";

// the log line: "2d6+3: 4, 2 +3 = 9", kept short enough for the log
export function rollLine(r) {
  let d = rollDetail(r);
  if (d.length > 80) d = d.slice(0, 77) + "…";
  const how =
    r.adv === "adv" ? " (advantage)" : r.adv === "dis" ? " (disadvantage)" : "";
  const nat = natNote(r);
  return r.text + how + ": " + d + " = " + r.total + (nat ? " · " + nat : "");
}

// +3 / −2, for bonuses
export const signed = (n) => (n < 0 ? "−" + Math.abs(n) : "+" + n);
// the dice in some text, ready to roll: "2d6 + 5 bludgeoning" → "2d6+5", "1D3+DB" → "1d3"; null if none
export function diceOf(text) {
  const m = String(text || "")
    .toLowerCase()
    .replace(/[−–]/g, "-")
    .match(/\d*d\d+(\s*[+-]\s*\d+(?!\s*d))?/);
  if (!m) return null;
  const t = m[0].replace(/\s+/g, "");
  return parseDice(t) ? t : null;
}
