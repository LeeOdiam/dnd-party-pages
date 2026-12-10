/* Fuzzy matching for search-as-you-type lists: partial words, any word order and small typos
   ("skel", "skeleton warhorse" and "skelton" all find "Warhorse Skeleton"). */

// lower case, no accents or punctuation: "Will-o’-Wisp" -> "will o wisp"
export const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// edit distance counting swapped neighbours as one edit; stops early once it's over max
export function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null,
    prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (
        prev2 &&
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      )
        v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      low = Math.min(low, v);
    }
    if (low > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

const isSubsequence = (t, w) => {
  let i = 0;
  for (const c of w) if (c === t[i]) i++;
  return i === t.length;
};

// how well one typed word matches one word of a name (0 = not at all); `last` is the word still being typed
function wordScore(t, w, last) {
  if (w === t) return 100;
  if (w.startsWith(t)) return 70 + (25 * t.length) / w.length;
  if (t.length >= 4 && w.includes(t)) return 45; // "horse" in "warhorse"
  if (t.length >= 4) {
    const max = t.length >= 7 ? 2 : 1;
    // a typo in a whole word ("orge"), or, while still typing, in the start of a longer one ("skelt")
    let d = editDistance(t, w, max);
    if (last && d > max && t.length >= 5)
      for (const n of [t.length - 1, t.length, t.length + 1])
        if (n < w.length) d = Math.min(d, editDistance(t, w.slice(0, n), max));
    if (d <= max) return 40 - 10 * d;
    if (t[0] === w[0] && isSubsequence(t, w)) return 20; // "gbln" -> goblin
  }
  return 0;
}

/* Prepare a list once: fuzzyIndex(items, (item) => ({ name, alt, tags })).
   name: what's shown; alt: other names (optional); tags: extra search words, weaker matches (optional). */
export function fuzzyIndex(items, fields) {
  return items.map((item) => {
    const f = fields(item);
    const name = fold(f.name);
    return {
      item,
      name,
      words: [
        ...new Set((name + " " + fold(f.alt)).split(" ").filter(Boolean)),
      ],
      tags: fold(f.tags).split(" ").filter(Boolean),
    };
  });
}

/* Best matches first: [{ item, score }]. Every typed word must match the name or a tag. */
export function fuzzySearch(index, query, limit = 20) {
  const q = fold(query);
  const toks = q.split(" ").filter(Boolean);
  if (!toks.length) return [];
  const out = [];
  for (const e of index) {
    let score = 0;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i],
        last = i === toks.length - 1;
      let best = 0;
      for (const w of e.words) best = Math.max(best, wordScore(t, w, last));
      if (best < 60)
        for (const w of e.tags)
          best = Math.max(best, w === t ? 35 : wordScore(t, w, last) * 0.4);
      if (!best) {
        score = 0;
        break;
      }
      score += best;
    }
    if (!score) continue;
    if (e.name === q) score += 60;
    else if (e.name.startsWith(q)) score += 30;
    score -= e.name.length * 0.3; // "Skeleton" before "Skeleton Warhorse Rider"
    out.push({ item: e.item, score });
  }
  out.sort((a, b) => b.score - a.score);
  // drop weak stragglers once there are good matches ("deep" shouldn't offer "Despot")
  const floor = out.length ? out[0].score * 0.3 : 0;
  return out.filter((r) => r.score >= floor).slice(0, limit);
}
