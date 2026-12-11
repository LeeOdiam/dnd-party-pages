/* Monster lookup on the DM's "Add enemies" form: as the name is typed, suggest foes from the current
   game's list (bestiary/<game>.json, built by tools/bestiary/build.js) and fill in the form from the
   one picked: name, picture, initiative bonus (or DEX), HP dice, and the game's extras (Daggerheart
   thresholds and Relentless, Cosmere bosses). */
import { cleanAC, defense, monsterAC } from "./defense.js";
import { rollHP } from "./enemies.js";
import { hasStatBlock, openStatBlock } from "./statblock.js";
import { style } from "./styles/index.js";
import { B } from "../core/backend.js";
import { $, confirmTap, h, refreshSheet, toast } from "../core/dom.js";
import { fuzzyIndex, fuzzySearch } from "../core/fuzzy.js";
import { S, sec } from "../core/state.js";
import { cleanName, cleanRoll, store } from "../core/util.js";
import { roomEdition } from "../systems/index.js";

const MAX_SHOWN = 30;
const lists = {}; // game id -> Promise of { data, index } (one download per game per visit)
const ready = {}, // game id -> { data, index } once downloaded
  waiting = {}; // game id -> Set of functions to call when it arrives
let shown = [], // the rows on screen: [{ e, el }]
  active = -1, // highlighted row (arrow keys)
  picked = null, // what the last pick filled in: { id, game, hp, thr, filled }
  seq = 0; // ignore answers to queries that have been typed over

export const lookupGame = () => (S.meta && S.meta.system) || "dnd5e";

export function loadBestiary(game) {
  if (!lists[game])
    lists[game] = fetch("bestiary/" + game + ".json")
      .then((r) => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      })
      .then((data) => {
        ready[game] = {
          data,
          index: fuzzyIndex(data.list, (e) => ({ name: e.name, tags: e.tags })),
        };
        (waiting[game] || []).forEach((f) => f());
        delete waiting[game];
        return ready[game];
      })
      .catch((err) => {
        // offline before the list was ever saved, or a game without a list: try again later
        setTimeout(() => delete lists[game], 30000);
        throw err;
      });
  return lists[game];
}

// the list if it's already here, else null: it starts downloading, and onLoad runs when it arrives
// (for things drawn straight away, like the enemy rows' Change form buttons)
export function bestiaryReady(game, onLoad) {
  if (ready[game]) return ready[game];
  if (onLoad) (waiting[game] = waiting[game] || new Set()).add(onLoad);
  loadBestiary(game).catch(() => {});
  return null;
}

// D&D has two rule sets with the same monster names: the room's (meta/edition), else the DM's preferred one
export const edFixed = (data) => {
  const ed = roomEdition();
  return !!ed && (data.editions || []).includes(ed);
};
export const edPref = (data) => {
  const eds = data.editions || [];
  if (edFixed(data)) return roomEdition();
  const p = store.get("pq.bestiaryEd." + data.game);
  return eds.includes(p) ? p : eds[0];
};

export function searchBestiary(data, index, query) {
  const ed = edPref(data);
  const preferred = new Set(
    ed ? data.list.filter((e) => e.ed === ed).map((e) => e.name) : [],
  );
  const res = fuzzySearch(index, query, MAX_SHOWN * 3).map((r) => r.item);
  // the DM's own monsters first
  const mine = myMonsters(data.game),
    mineHits = fuzzySearch(
      fuzzyIndex(mine, (e) => ({ name: e.name, tags: e.tags })),
      query,
      10,
    ).map((r) => r.item);
  // a room with one rule set only offers its monsters; otherwise the other set's fill in names this one lacks
  const strict = edFixed(data);
  return [
    ...mineHits,
    ...res.filter(
      (e) => !ed || e.ed === ed || (!strict && !preferred.has(e.name)),
    ),
  ].slice(0, MAX_SHOWN);
}

// which monster an enemy is, from its name: "Werewolf Huma 2" is the second "Werewolf Human"
// (numbered names are cut to 13 characters, see enemyNames in enemies.js)
export function monsterOf(data, name) {
  const stem = String(name || "").replace(/ \d+$/, "");
  if (!stem) return null;
  const hits = data.list.filter((e) => {
    const n = e.short || e.name;
    return (
      n === stem ||
      e.name === stem ||
      (stem.length === 13 && n.slice(0, 13) === stem)
    );
  });
  const ed = edPref(data);
  return hits.find((e) => !e.ed || e.ed === ed) || hits[0] || null;
}

/* Which monster an enemy is: the one it was added as (secrets/<code>/refs), else matched by its name.
   null when the list isn't downloaded yet or it isn't a monster from the list. */
export function monsterOfKey(key, name) {
  const game = lookupGame(),
    r = bestiaryReady(game);
  if (!r) return null;
  const ref = sec("refs")[key];
  if (ref && ref.startsWith(game + ":")) {
    const id = ref.slice(game.length + 1);
    const hit = [...myMonsters(game), ...r.data.list].find((e) => e.id === id);
    if (hit) return hit;
  }
  return monsterOf(
    { ...r.data, list: [...myMonsters(game), ...r.data.list] },
    name,
  );
}

/* Remembers which monster an enemy is. Saved on its own, quietly: if the database rules haven't been
   published yet, adding the enemy still works (the tools fall back to matching its name). */
export function saveRef(key, ref) {
  if (!ref) return;
  B.update("", {
    ["secrets/" + S.code + "/refs/" + key]: String(ref).slice(0, 100),
  }).catch(() => {});
}

// an enemy's initiative bonus (2024 surprise rolls it again), saved quietly on its own like saveRef
export function saveBonus(key, bonus) {
  B.update("", {
    ["secrets/" + S.code + "/ibonus/" + key]: Math.max(
      -20,
      Math.min(40, Math.round(bonus) || 0),
    ),
  }).catch(() => {});
}

/* ---------- the DM's own monsters, kept on this device per game ---------- */
export const myMonsters = (game) => store.get("pq.myMonsters." + game, []);
const saveMine = (game, list) => store.set("pq.myMonsters." + game, list);
const slugOf = (n) =>
  "mine:" +
  String(n)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// what's in the add-enemy form, as one of the DM's monsters
export function saveFormAsMonster() {
  const ef = style().enemyForm || {},
    name = cleanName($("#eName").value),
    hp = $("#eHP").value.trim();
  if (!name) return toast("Type the monster’s name first.");
  if (!rollHP(hp))
    return toast("HP should be a number like 15 or dice like 2d6+3.");
  const fill = { emoji: $("#eEmoji").value };
  if (hp) fill.hp = hp;
  const bonus = cleanRoll($("#eBonus").value),
    roll = cleanRoll($("#eRoll").value),
    rel = Math.round(Number($("#eRel").value));
  if (ef.bonus && bonus != null) fill.bonus = bonus;
  if (ef.needRoll && roll != null) fill.roll = roll; // Call of Cthulhu: DEX
  if (ef.rel && rel >= 2) fill.rel = Math.min(9, rel);
  if (ef.boss && $("#eBoss").checked) fill.boss = true;
  const x = pickedExtras();
  if (x.thr) fill.thr = x.thr;
  const ac = cleanAC($("#eAC").value);
  if (defense() && ac != null) fill.ac = ac;
  const game = lookupGame(),
    list = myMonsters(game).filter((e) => e.name !== name);
  const bits = ["⭐ My monster"];
  if (hp) bits.push("HP " + hp);
  list.push({
    id: slugOf(name),
    name,
    meta: bits.join(" · "),
    tags: "mine my",
    fill,
  });
  saveMine(game, list);
  toast("Saved “" + name + "” to your monsters");
  refreshSheet();
}

export function myMonstersSheet() {
  const game = lookupGame(),
    list = myMonsters(game),
    wrap = h("div");
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Your own monsters for this game, kept on this device. They come first when you type a name. " +
        "To add one, fill in the add-enemy form (name, HP, bonus…) and save it here.",
    ),
    h(
      "button",
      {
        class: "btn-gold",
        style: "width:100%",
        disabled: !$("#eName").value.trim(),
        onclick: saveFormAsMonster,
      },
      $("#eName").value.trim()
        ? "⭐ Save “" + cleanName($("#eName").value) + "” from the form"
        : "Fill in the add-enemy form first",
    ),
  );
  if (!list.length)
    wrap.append(h("div", { class: "empty" }, "No monsters of your own yet."));
  list
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((e) =>
      wrap.append(
        h(
          "div",
          { class: "item", style: "margin-top:6px" },
          h("span", { class: "lookup-emoji" }, e.fill.emoji || "👹"),
          h(
            "div",
            { class: "name" },
            h("b", {}, e.name),
            h(
              "span",
              { class: "life" },
              e.meta.replace("⭐ My monster · ", ""),
            ),
          ),
          h(
            "button",
            {
              class: "iconbtn",
              title: "Delete",
              onclick: (ev) =>
                confirmTap(ev.currentTarget, "Delete?", () => {
                  saveMine(
                    game,
                    myMonsters(game).filter((x) => x.id !== e.id),
                  );
                  refreshSheet();
                }),
            },
            "✕",
          ),
        ),
      ),
    );
  return wrap;
}

const box = () => $("#eLookup");

function close() {
  const b = box();
  if (!b) return;
  b.classList.add("hide");
  b.replaceChildren();
  shown = [];
  active = -1;
  $("#eName").setAttribute("aria-expanded", "false");
  $("#eName").removeAttribute("aria-activedescendant");
}

function setActive(i) {
  if (!shown.length) return;
  active = (i + shown.length) % shown.length;
  shown.forEach((r, j) => r.el.classList.toggle("on", j === active));
  const el = shown[active].el;
  $("#eName").setAttribute("aria-activedescendant", el.id);
  el.scrollIntoView({ block: "nearest" });
}

const signed = (n) => (n >= 0 ? "+" : "−") + Math.abs(n);

// the description line: the list's own line plus what the form will get
function details(e, ef) {
  const f = e.fill || {},
    bits = [e.meta];
  if (!/\b(HP|Health)\b/.test(e.meta)) bits.push("HP " + f.hp);
  if (ef.bonus && f.bonus != null)
    bits.push(
      (ef.bonus === true || ef.bonus === "Bonus" ? "Init" : ef.bonus) +
        " " +
        signed(f.bonus),
    );
  if (ef.rel && f.rel) bits.push("Relentless " + f.rel);
  return bits.join(" · ");
}

// the typed words in bold, at the start of a word
function highlight(name, query) {
  const toks = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1);
  if (!toks.length) return [name];
  const esc = toks.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp("\\b(" + esc.join("|") + ")", "gi");
  const out = [];
  let last = 0,
    m;
  while ((m = re.exec(name))) {
    out.push(name.slice(last, m.index), h("b", {}, m[0]));
    last = m.index + m[0].length;
  }
  out.push(name.slice(last));
  return out;
}

function render(data, list, query) {
  const b = box(),
    ef = style().enemyForm || {};
  b.replaceChildren();
  shown = [];
  active = -1;
  if (!list.length) {
    b.append(h("div", { class: "lookup-empty" }, "No match: add it by name."));
  }
  list.forEach((e, i) => {
    const el = h(
      "div",
      {
        class: "lookup-item",
        role: "option",
        id: "eLook" + i,
        onclick: () => pick(data, e),
      },
      h("span", { class: "lookup-emoji" }, e.fill.emoji || "👹"),
      h(
        "span",
        { class: "lookup-text" },
        h(
          "span",
          { class: "lookup-name" },
          highlight(e.name, query),
          e.id.startsWith("mine:")
            ? h("span", { class: "lookup-ed" }, " ⭐")
            : null,
          e.ed && e.ed !== edPref(data)
            ? h("span", { class: "lookup-ed" }, " " + e.ed)
            : null,
        ),
        h("span", { class: "lookup-meta" }, details(e, ef)),
      ),
      hasStatBlock(e)
        ? h(
            "button",
            {
              type: "button",
              class: "iconbtn lookup-info",
              title: "Stat block",
              "aria-label": "Stat block for " + e.name,
              onclick: (ev) => {
                ev.stopPropagation();
                openStatBlock(e, () => pick(data, e));
              },
            },
            "ⓘ",
          )
        : null,
    );
    shown.push({ e, el });
    b.append(el);
  });
  // footer: rule set switch (D&D) and where the monsters come from
  const eds = data.editions || [];
  b.append(
    h(
      "div",
      { class: "lookup-foot" },
      eds.length > 1 && edFixed(data)
        ? h("span", { class: "lookup-eds" }, "Rules: " + edPref(data))
        : eds.length > 1
          ? h(
              "span",
              { class: "lookup-eds" },
              "Rules: ",
              eds.map((ed) =>
                h(
                  "button",
                  {
                    type: "button",
                    class: "btn-small" + (ed === edPref(data) ? " on" : ""),
                    onclick: () => {
                      store.set("pq.bestiaryEd." + data.game, ed);
                      suggest(true);
                    },
                  },
                  ed,
                ),
              ),
            )
          : null,
      data.credit
        ? h(
            "button",
            {
              type: "button",
              class: "lookup-credit",
              title: data.credit,
              onclick: () => toast(data.credit),
            },
            data.label || "Credits",
          )
        : null,
    ),
  );
  place(b);
  b.classList.remove("hide");
  $("#eName").setAttribute("aria-expanded", "true");
}

// upwards over the turn list, so it never covers the rest of the form (a tap meant for the HP box would
// pick a monster). If the name box is near the top of the screen, scroll a little to make room first.
const ROOM = 200;
function place(b) {
  const vv = window.visualViewport;
  const space = () => {
    const r = $("#eName").getBoundingClientRect(),
      top = vv ? vv.offsetTop : 0,
      height = vv ? vv.height : window.innerHeight;
    return { above: r.top - top - 8, below: top + height - r.bottom - 8 };
  };
  let { above, below } = space();
  if (above < ROOM && window.scrollY > 0) {
    // without pushing the name box under a phone keyboard
    const by = Math.min(ROOM - above, window.scrollY, Math.max(0, below - 60));
    if (by > 0) {
      window.scrollBy(0, -by);
      ({ above, below } = space());
    }
  }
  const up = above >= 140 || above >= below;
  b.classList.toggle("down", !up);
  b.style.maxHeight = Math.max(140, Math.min(380, up ? above : below)) + "px";
}

// show suggestions for what's in the name box
export function suggest(keepActive) {
  const q = $("#eName").value.trim();
  const mine = ++seq;
  if (q.length < 2) return close();
  const game = lookupGame();
  loadBestiary(game)
    .catch(() => ({ data: { game, list: [], label: "" }, index: [] })) // offline: still the DM's own
    .then(({ data, index }) => {
      if (mine !== seq || $("#eName").value.trim() !== q) return; // typed over meanwhile
      if (document.activeElement !== $("#eName") && !keepActive) return;
      render(data, searchBestiary(data, index, q), q);
    })
    .catch(close);
}

// clear what a pick filled in, unless the DM has changed it since
function unfill() {
  if (!picked) return;
  for (const [sel, v] of Object.entries(picked.filled))
    if (sel === "#eBoss") $(sel).checked = false;
    else if (sel === "#eEmoji") {
      if ($(sel).value === v) $(sel).selectedIndex = 0; // back to the default picture
    } else if ($(sel).value === v) $(sel).value = "";
}

// fill the form from a monster; remembers what it filled so a later pick can undo it
export function pick(data, e) {
  const ef = style().enemyForm || {},
    f = e.fill || {},
    filled = {};
  const set = (sel, v) => {
    $(sel).value = v;
    filled[sel] = $(sel).value;
  };
  unfill(); // the previous pick's values this monster doesn't have
  $("#eName").value = e.short || e.name;
  const emo = $("#eEmoji");
  if (f.emoji && [...emo.options].some((o) => o.value === f.emoji))
    set("#eEmoji", f.emoji);
  if (f.hp != null) set("#eHP", f.hp);
  if (ef.bonus && f.bonus != null) set("#eBonus", f.bonus);
  if (ef.roll && f.roll != null) set("#eRoll", f.roll);
  if (ef.rel && f.rel) set("#eRel", f.rel);
  const ac = monsterAC(e); // AC (Daggerheart: Difficulty), in games that have it
  if (ac != null) set("#eAC", ac);
  if (ef.boss) {
    $("#eBoss").checked = !!f.boss;
    filled["#eBoss"] = true;
  }
  picked = {
    id: e.id,
    game: data.game,
    hp: String(f.hp == null ? "" : f.hp),
    thr: f.thr || null,
    legend: e.legend || null,
    filled,
  };
  close();
  // next question: how many?
  $("#eCount").focus();
  $("#eCount").select();
}

// a monster from the list as an enemy group for addGroup (enemies.js), as the form would add it after a pick
export function groupOf(e, count, game) {
  const ef = style().enemyForm || {},
    f = e.fill || {};
  const g = {
    name: e.short || e.name,
    emoji: f.emoji || "👹",
    count,
    bonus: ef.bonus && f.bonus != null ? f.bonus : 0,
    fixed: ef.roll && f.roll != null ? f.roll : null,
    hp: f.hp == null ? "" : String(f.hp),
    ref: game + ":" + e.id,
  };
  if (ef.fixedZero) g.fixed = 0;
  if (ef.rel && f.rel >= 2) g.rel = Math.min(9, f.rel);
  if (ef.boss && f.boss) g.boss = true;
  if (f.thr) g.thr = f.thr;
  if (e.legend) g.legend = e.legend;
  const ac = monsterAC(e);
  if (ac != null) g.ac = ac;
  return g;
}

/* Extras for the enemy group being added (wireAddEnemy in enemies.js, "Add to initiative"): the monster's id, and
   Daggerheart damage thresholds. Only while the HP box still holds what the pick put there,
   so a typed-over form doesn't inherit a monster's numbers. */
export function pickedExtras() {
  if (!picked || $("#eHP").value.trim() !== picked.hp) return {};
  const x = { ref: picked.game + ":" + picked.id };
  if (picked.thr) x.thr = picked.thr;
  if (picked.legend) x.legend = picked.legend;
  return x;
}

// after adding: a monster's bonus shouldn't stick to the next enemy (one the DM typed still does)
export function resetLookup() {
  unfill();
  picked = null;
  close();
}

export function setupLookup() {
  const inp = $("#eName");
  inp.setAttribute("role", "combobox");
  inp.setAttribute("aria-autocomplete", "list");
  inp.setAttribute("aria-controls", "eLookup");
  inp.setAttribute("aria-expanded", "false");
  inp.addEventListener("input", () => suggest());
  inp.addEventListener("focus", () => {
    if (!picked) suggest();
  });
  inp.addEventListener("keydown", (ev) => {
    const open = shown.length && !box().classList.contains("hide");
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      if (!open) return suggest();
      ev.preventDefault();
      setActive(active + (ev.key === "ArrowDown" ? 1 : -1));
    } else if (ev.key === "Enter" && open) {
      ev.preventDefault();
      const r = shown[active >= 0 ? active : 0];
      if (r) r.el.click();
    } else if (ev.key === "Escape" && open) {
      ev.preventDefault();
      close();
    }
  });
  // tapping the list doesn't take the focus from the name box, so leaving the box closes the list
  inp.addEventListener("blur", close);
  box().addEventListener("mousedown", (ev) => ev.preventDefault());
}
