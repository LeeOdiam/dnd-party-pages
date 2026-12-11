/* The encounter generator, at the top of the DM's 📋 Encounters sheet: pick a difficulty and a theme, and it
   builds a fight for the party from the game's monster list, in a shape a DM would build (one big foe, a leader
   and followers, a pack, or a mixed group) with at most 3 kinds and 12 monsters. It shows a preview first: swap
   any line, make a line 🎭 Unknown to players (with a name they see instead), tap a name for its stat block, or
   make another; then add it to
   the fight (or hidden), or save it with the encounters.
   The game's profile does the maths and knows its monsters (encounter.gen, see js/systems/index.js); this file
   only picks. */
import { bestiaryReady, edPref, groupOf, lookupGame } from "./bestiary.js";
import { party } from "./difficulty.js";
import { hasStatBlock, statBlockView } from "./statblock.js";
import { h, refreshSheet, toast } from "../core/dom.js";
import { S } from "../core/state.js";
import { cleanName, store } from "../core/util.js";
import { SYS } from "../systems/index.js";

export const MAX_FOES = 12;
const TRIES = 300; // random picks per shape before giving up on it

// places any game can offer; each game's profile says which of its monsters belong (and can add places of its own)
export const PLACES = {
  crypt: { emoji: "🪦", label: "Crypt & graveyard" },
  forest: { emoji: "🌲", label: "Forest & wilds" },
  swamp: { emoji: "🐊", label: "Swamp & marsh" },
  caves: { emoji: "🕳️", label: "Caves & underground" },
  city: { emoji: "🏙️", label: "City streets" },
  road: { emoji: "🛤️", label: "Bandits on the road" },
  cult: { emoji: "🕯️", label: "Cult & dark rites" },
  sea: { emoji: "🌊", label: "Sea & coast" },
  mountains: { emoji: "⛰️", label: "Mountains & hills" },
};
// creature types, as the theme list shows them
export const KIND_NAMES = {
  aberration: "Aberrations",
  animal: "Animals",
  beast: "Beasts",
  celestial: "Celestials",
  construct: "Constructs",
  dragon: "Dragons",
  elemental: "Elementals",
  fey: "Fey",
  fiend: "Fiends",
  fungus: "Fungi",
  giant: "Giants",
  humanoid: "Humanoids",
  monitor: "Monitors",
  monstrosity: "Monstrosities",
  ooze: "Oozes",
  plant: "Plants",
  spirit: "Spirits",
  undead: "Undead",
};
export const SHAPES = {
  one: "one big foe",
  leader: "a leader and followers",
  pack: "a pack",
  mixed: "a mixed group",
};

const rnd = (n) => Math.floor(Math.random() * n);
const anyOf = (list) => list[rnd(list.length)];
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// [{ e, n: 3 }] → the monster three times, as the game's maths counts foes
export const expand = (groups) =>
  groups.flatMap(({ e, n }) => Array(n).fill(e));
const howMany = (groups) => groups.reduce((a, g) => a + g.n, 0);

// "wolf, giant eagle" → a test for those words in a name (plurals too)
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function wordsRe(words) {
  const list = String(words || "")
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean);
  return list.length
    ? new RegExp("\\b(" + list.map(esc).join("|") + ")(s|es)?\\b", "i")
    : null;
}

/* The monsters a fight can use, before the party and theme: the DM's rule set (D&D), and each creature once
   (a shapechanger's forms count once, keeping its hybrid form; a later phase of a boss isn't a foe of its own). */
const lists = new WeakMap();
export function genList(data) {
  const ed = data.editions && data.editions.length ? edPref(data) : null,
    had = lists.get(data);
  if (had && had.ed === ed) return had.list;
  const later = new Set(),
    family = (e) => [e.id, ...e.forms].sort().join(" "),
    rep = new Map();
  for (const e of data.list) {
    if (ed && e.ed && e.ed !== ed) continue;
    if (!e.forms) continue;
    if (e.formHP === "new") e.forms.forEach((f) => later.add(f));
    else if (!rep.has(family(e)) || /hybrid|vampire form/i.test(e.name))
      rep.set(family(e), e);
  }
  const list = data.list.filter(
    (e) =>
      !(ed && e.ed && e.ed !== ed) &&
      !later.has(e.id) &&
      (!e.forms || e.formHP === "new" || rep.get(family(e)) === e),
  );
  lists.set(data, { ed, list });
  return list;
}

/* The themes for this game's list: Any, the places, then the creature types (each with 2 monsters or more).
   { id: "place:crypt" | "kind:undead" | "any", label, name, group, test(e) } */
export function themes(gen, data) {
  const list = genList(data),
    out = [{ id: "any", label: "Any", name: "Any", test: () => true }];
  for (const pl of gen.places || []) {
    const base = PLACES[pl.id] || {},
      name = pl.label || base.label || pl.id,
      re = wordsRe(pl.words),
      not = wordsRe(pl.not),
      kinds = new Set(pl.kinds || []);
    const test = (e) => {
      const text = e.name + " " + (e.tags || "");
      if (not && not.test(text)) return false;
      return (
        (kinds.size > 0 && gen.kinds(e).some((k) => kinds.has(k))) ||
        (!!re && re.test(text))
      );
    };
    if (list.filter(test).length >= 2)
      out.push({
        id: "place:" + pl.id,
        label: (pl.emoji || base.emoji || "📍") + " " + name,
        name,
        group: "Places",
        test,
      });
  }
  const seen = {};
  list.forEach((e) =>
    gen.kinds(e).forEach((k) => k && (seen[k] = (seen[k] || 0) + 1)),
  );
  Object.keys(seen)
    .filter((k) => seen[k] >= 2)
    .map((k) => {
      const name = KIND_NAMES[k] || k[0].toUpperCase() + k.slice(1);
      return {
        id: "kind:" + k,
        label: name,
        name,
        group: "Creatures",
        test: (e) => gen.kinds(e).includes(k),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label))
    .forEach((t) => out.push(t));
  return out;
}

// the monsters this fight can use: right for the party, and on theme (sharks only at sea: onlyAt)
export const genPool = (data, gen, p, theme) =>
  genList(data).filter((e) => {
    const at = gen.onlyAt && gen.onlyAt(e);
    return (
      gen.fits(e, p) && theme.test(e) && (!at || theme.id === "place:" + at)
    );
  });

/* ---------- building one ---------- */
function context(pool, gen, p, choice) {
  return {
    pool,
    cost: (e) => gen.cost(e, p),
    // how many of one monster can go in (minions come in groups in some games), with room for this many
    counts: (e, room) =>
      (
        (gen.counts && gen.counts(e, p)) || [
          1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
        ]
      ).filter((n) => n <= room),
    ok: (groups) => {
      const v = gen.value(expand(groups), p);
      return v >= choice.lo - 1e-9 && v <= choice.hi + 1e-9;
    },
  };
}

const BUILD = {
  // one monster that's the whole fight
  one(x) {
    const hits = x.pool.filter((e) => x.ok([{ e, n: 1 }]));
    return hits.length ? [{ e: anyOf(hits), n: 1 }] : null;
  },
  // several of one kind
  pack(x) {
    for (const e of shuffle(x.pool)) {
      const ns = x
        .counts(e, MAX_FOES)
        .filter((n) => n >= 2 && x.ok([{ e, n }]));
      if (ns.length) return [{ e, n: anyOf(ns) }];
    }
    return null;
  },
  // one stronger monster leading weaker ones
  leader(x) {
    for (let t = 0; t < TRIES; t++) {
      const lead = anyOf(x.pool),
        weaker = x.pool.filter((f) => x.cost(f) < x.cost(lead));
      if (!weaker.length) continue;
      const f = anyOf(weaker),
        ns = x.counts(f, MAX_FOES - 1).filter(
          (n) =>
            n >= 2 &&
            x.ok([
              { e: lead, n: 1 },
              { e: f, n },
            ]),
        );
      if (ns.length)
        return [
          { e: lead, n: 1 },
          { e: f, n: anyOf(ns) },
        ];
    }
    return null;
  },
  // two or three kinds
  mixed(x) {
    if (x.pool.length < 2) return null;
    for (let t = 0; t < TRIES; t++) {
      const k = Math.min(x.pool.length, 2 + rnd(2)),
        kinds = shuffle(x.pool).slice(0, k),
        groups = [];
      let room = MAX_FOES;
      for (const e of kinds.slice(0, -1)) {
        const cs = x.counts(e, Math.min(4, room - 1));
        if (!cs.length) break;
        const n = anyOf(cs);
        groups.push({ e, n });
        room -= n;
      }
      if (groups.length !== k - 1) continue;
      const last = kinds[k - 1],
        ns = x
          .counts(last, room)
          .filter((n) => x.ok([...groups, { e: last, n }]));
      if (ns.length)
        return [...groups, { e: last, n: anyOf(ns) }].sort(
          (a, b) => x.cost(b.e) - x.cost(a.e),
        );
    }
    return null;
  },
};

/* Builds a fight: { shape, groups: [{ e, n }], fit } or { groups: null, fit } (fit: how many monsters suit
   this party and theme). Shapes are tried in a random order, so any that can be built comes up. */
export function makeEncounter({ data, gen, p, choice, theme }) {
  const pool = genPool(data, gen, p, theme);
  if (!pool.length) return { groups: null, fit: 0 };
  const x = context(pool, gen, p, choice);
  for (const shape of shuffle(Object.keys(BUILD))) {
    const groups = BUILD[shape](x);
    if (groups) return { shape, groups, fit: pool.length };
  }
  return { groups: null, fit: pool.length };
}

// another monster in place of line i, keeping the difficulty (a leader or a single foe stays one); null if none fits
export function swapGroup({ data, gen, p, choice, theme, res, i }) {
  const x = context(genPool(data, gen, p, theme), gen, p, choice),
    others = res.groups.filter((_, j) => j !== i),
    used = new Set(res.groups.map((g) => g.e.id)),
    single = res.shape === "one" || (res.shape === "leader" && i === 0);
  for (const e of shuffle(x.pool)) {
    if (used.has(e.id)) continue;
    const ns = (single ? [1] : x.counts(e, MAX_FOES - howMany(others))).filter(
      (n) => {
        const groups = [...others];
        groups.splice(i, 0, { e, n });
        return x.ok(groups);
      },
    );
    if (ns.length) {
      const groups = [...others];
      groups.splice(i, 0, { e, n: anyOf(ns) });
      return { ...res, groups };
    }
  }
  return null;
}

/* ---------- the card ---------- */
// what the DM has picked (this visit, this room) and the preview
const st = {
  key: "",
  choice: null,
  theme: null,
  size: null,
  level: null,
  made: null,
  open: null, // the line whose stat block is showing (a monster id)
};

const plural = (n, one, many) => n + " " + (n === 1 ? one : many);

// the card at the top of the Encounters sheet, in games that have a generator. actions: { add(enc), save(enc) }
export function genCard(actions) {
  const prof = SYS(),
    enc = prof.encounter,
    gen = enc && enc.gen;
  if (!gen) return null;
  const game = lookupGame(),
    key = S.code + ":" + game;
  if (st.key !== key)
    Object.assign(st, {
      key,
      choice: null,
      theme: null,
      size: null,
      level: null,
      made: null,
    });
  const card = h(
    "div",
    { class: "card gen", id: "genCard" },
    h("h2", {}, "🎲 Make an encounter"),
  );
  const ready = bestiaryReady(game, refreshSheet);
  if (!ready) {
    card.append(h("div", { class: "gen-note" }, "Getting the monster list…"));
    return card;
  }
  const data = ready.data,
    room = party(),
    max = (prof.level && prof.level.max) || 20;
  const p = {
    size: st.size || room.size || 4,
    level: Math.min(max, st.level || room.level || 1),
  };
  const saved = store.get("pq.gen." + game, {}),
    choices = gen.choices(p),
    list = themes(gen, data);
  const choice =
      choices.find((c) => c.id === (st.choice || saved.choice)) ||
      choices.find((c) => c.mid) ||
      choices[0],
    theme = list.find((t) => t.id === (st.theme || saved.theme)) || list[0];
  const remember = () =>
    store.set("pq.gen." + game, {
      choice: st.choice || choice.id,
      theme: st.theme || theme.id,
    });
  const pick = (k) => (ev) => {
    st[k] = ev.target.value;
    st.made = null;
    remember();
    refreshSheet();
  };
  const diff = h(
    "select",
    { id: "genDiff", onchange: pick("choice") },
    choices.map((c) => h("option", { value: c.id }, c.label)),
  );
  diff.value = choice.id;
  const group = (g) =>
    list
      .filter((t) => t.group === g)
      .map((t) => h("option", { value: t.id }, t.label));
  const th = h(
    "select",
    { id: "genTheme", onchange: pick("theme") },
    h("option", { value: "any" }, "Any"),
    h("optgroup", { label: "Places" }, group("Places")),
    h("optgroup", { label: "Creatures" }, group("Creatures")),
  );
  th.value = theme.id;
  const num = (id, k, v, top) =>
    h("input", {
      type: "number",
      id,
      min: 1,
      max: top,
      inputmode: "numeric",
      value: v,
      onchange: (ev) => {
        const n = Math.round(Number(ev.target.value));
        if (!(n >= 1 && n <= top))
          toast("Type a number from 1 to " + top + ".");
        else {
          st[k] = n;
          st.made = null;
        }
        refreshSheet();
      },
    });
  const field = (id, label, input) =>
    h("div", {}, h("label", { for: id }, label), input);
  card.append(
    h(
      "div",
      { class: "row" },
      field("genDiff", "Difficulty", diff),
      field("genTheme", "Theme", th),
    ),
    h(
      "div",
      { class: "row" },
      field("genSize", "Players", num("genSize", "size", p.size, 12)),
      field(
        "genLevel",
        "Level" + (gen.tierOf ? " (tier " + gen.tierOf(p.level) + ")" : ""),
        num("genLevel", "level", p.level, max),
      ),
    ),
    h(
      "div",
      { class: "gen-note" },
      st.size || st.level
        ? h(
            "button",
            {
              class: "btn-small",
              id: "genRoom",
              onclick: () => {
                st.size = st.level = null;
                st.made = null;
                refreshSheet();
              },
            },
            "Use the room's party",
          )
        : room.size
          ? plural(room.size, "player", "players") +
            " in the room" +
            (room.level ? ", level " + room.level : "")
          : "No players in the room yet: set how many and their level",
      gen.note ? h("div", {}, gen.note(p)) : null,
    ),
    h(
      "button",
      {
        class: "btn-gold",
        id: "genGo",
        onclick: () => {
          remember();
          st.made = {
            res: makeEncounter({ data, gen, p, choice, theme }),
            p,
            choice,
            theme,
          };
          refreshSheet();
        },
      },
      st.made && st.made.res.groups ? "🎲 Make another" : "🎲 Make one",
    ),
  );
  if (st.made) card.append(preview(st.made, { data, gen, enc, game, actions }));
  return card;
}

function preview(made, { data, gen, enc, game, actions }) {
  const { res, p, choice, theme } = made,
    any = theme.id === "any";
  if (!res.groups)
    return h(
      "div",
      { class: "gen-none", id: "genNone" },
      res.fit
        ? "No mix of the " +
            plural(res.fit, "monster", "monsters") +
            (any ? "" : " in “" + theme.name + "”") +
            " that suit level " +
            p.level +
            " makes a " +
            choice.label +
            " fight for " +
            plural(p.size, "player", "players") +
            ". Try another theme or difficulty."
        : "Nothing " +
            (any ? "in this game's list" : "in “" + theme.name + "”") +
            " suits level " +
            p.level +
            ". Try another theme.",
    );
  const rt = enc.rate(expand(res.groups), p);
  const named = (hidden) => ({
    name: (any
      ? choice.label + " fight"
      : theme.name + " · " + choice.label
    ).slice(0, 30),
    groups: res.groups.map(({ e, n, mask, alias }) => {
      const g = groupOf(e, n, game);
      if (hidden) g.hidden = true;
      // Unknown to players: they see the alias (or "Unknown") until the DM reveals it
      if (mask) {
        g.mask = true;
        g.alias = cleanName(alias).slice(0, 16);
      }
      return g;
    }),
  });
  const swap = (i) => {
    const s = swapGroup({ data, gen, p, choice, theme, res, i });
    if (!s) return toast("Nothing else fits there. Try 🎲 Make another.");
    // the new monster keeps the line's 🎭 Unknown and the name players see
    const { mask, alias } = res.groups[i];
    s.groups[i] = { ...s.groups[i], mask, alias };
    made.res = s;
    refreshSheet();
  };
  return h(
    "div",
    { class: "gen-res", id: "genRes" },
    h(
      "div",
      { class: "gen-head" },
      h("b", {}, choice.label),
      " · " + SHAPES[res.shape],
    ),
    res.groups.map((g, i) =>
      h(
        "div",
        { class: "gen-line" + (g.mask ? " masked" : "") },
        h(
          "div",
          { class: "item", "data-id": g.e.id },
          h(
            "span",
            { class: "lookup-emoji" },
            (g.e.fill && g.e.fill.emoji) || "👹",
          ),
          h(
            "div",
            {
              class: "name" + (hasStatBlock(g.e) ? " gen-sb" : ""),
              title: hasStatBlock(g.e) ? "Tap for its stat block" : null,
              onclick: hasStatBlock(g.e)
                ? () => {
                    st.open = st.open === g.e.id ? null : g.e.id;
                    refreshSheet();
                  }
                : null,
            },
            h("b", {}, g.n + "× " + (g.e.short || g.e.name)),
            h(
              "span",
              { class: "life" },
              g.e.meta + (hasStatBlock(g.e) ? " · 📖" : ""),
            ),
          ),
          h(
            "button",
            {
              class: "iconbtn gen-mask" + (g.mask ? " on" : ""),
              title: "Unknown to players",
              "aria-pressed": g.mask ? "true" : "false",
              onclick: () => {
                g.mask = !g.mask;
                refreshSheet();
              },
            },
            "🎭",
          ),
          h(
            "button",
            {
              class: "iconbtn gen-swap",
              title: "Swap for another monster",
              onclick: () => swap(i),
            },
            "🎲",
          ),
        ),
        g.mask
          ? h("input", {
              class: "gen-alias",
              maxlength: "16",
              autocomplete: "off",
              "aria-label": "What players see instead of " + g.e.name,
              placeholder: "What players see (default: Unknown)",
              value: g.alias || "",
              oninput: (ev) => (g.alias = ev.target.value),
            })
          : null,
        st.open === g.e.id ? statBlockView(g.e) : null,
      ),
    ),
    h(
      "div",
      { class: "difficulty " + (rt.tone || "") },
      h("b", {}, "⚖️ " + rt.label),
      h("small", {}, rt.detail),
    ),
    h(
      "div",
      { class: "row gen-acts" },
      h(
        "button",
        {
          class: "btn-gold",
          id: "genAdd",
          onclick: () => {
            st.made = null;
            actions.add(named(false));
          },
        },
        "Add to fight",
      ),
      h(
        "button",
        {
          id: "genHidden",
          title: "Players don't see them until you reveal them",
          onclick: () => {
            st.made = null;
            actions.add(named(true));
          },
        },
        "🫥 Add hidden",
      ),
      h(
        "button",
        { id: "genSave", onclick: () => actions.save(named(false)) },
        "💾 Save",
      ),
    ),
  );
}
