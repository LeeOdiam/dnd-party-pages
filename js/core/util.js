/* Small helpers: local storage, input cleaning, fair dice, ids. */
import { COLORS } from "./constants.js";

export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v == null ? d : JSON.parse(v);
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

export const safeColor = (c) =>
  /^#[0-9a-fA-F]{6}$/.test(c || "") ? c : COLORS[0];

export const cleanName = (n) =>
  String(n || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);

export function cleanRoll(r) {
  if (r === "" || r == null) return null;
  const n = Math.round(Number(r));
  return Number.isFinite(n) && n >= -20 && n <= 99 ? n : null;
}

// fair die roll using the browser's cryptographic random source (no modulo bias)
export function rollDie(sides) {
  if (window.PQ_TEST_ROLL) return window.PQ_TEST_ROLL(sides); // tests can load the dice
  try {
    const a = new Uint32Array(1),
      lim = Math.floor(0x100000000 / sides) * sides;
    do {
      crypto.getRandomValues(a);
    } while (a[0] >= lim);
    return 1 + (a[0] % sides);
  } catch {
    return 1 + Math.floor(Math.random() * sides);
  }
}

export function randKey() {
  return "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
