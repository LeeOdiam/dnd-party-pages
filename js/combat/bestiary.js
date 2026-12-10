/* Monster lookup on the DM's "Add enemies" form: as the name is typed, suggest foes from the current
   game's list (bestiary/<game>.json, built by tools/bestiary/build.js) and fill in the form from the
   one picked: name, picture, initiative bonus (or DEX), HP dice, and the game's extras (Daggerheart
   thresholds and Relentless, Cosmere bosses). */
import { style } from "./styles/index.js";
import { $, h, toast } from "../core/dom.js";
import { fuzzyIndex, fuzzySearch } from "../core/fuzzy.js";
import { S } from "../core/state.js";
import { store } from "../core/util.js";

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

// D&D has two rule sets with the same monster names: show the DM's preferred one
export const edPref = (data) => {
  const eds = data.editions || [];
  const p = store.get("pq.bestiaryEd." + data.game);
  return eds.includes(p) ? p : eds[0];
};

export function searchBestiary(data, index, query) {
  const ed = edPref(data);
  const preferred = new Set(
    ed ? data.list.filter((e) => e.ed === ed).map((e) => e.name) : [],
  );
  const res = fuzzySearch(index, query, MAX_SHOWN * 3).map((r) => r.item);
  return res
    .filter((e) => !ed || e.ed === ed || !preferred.has(e.name))
    .slice(0, MAX_SHOWN);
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
          e.ed && e.ed !== edPref(data)
            ? h("span", { class: "lookup-ed" }, " " + e.ed)
            : null,
        ),
        h("span", { class: "lookup-meta" }, details(e, ef)),
      ),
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
      eds.length > 1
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
      h(
        "button",
        {
          type: "button",
          class: "lookup-credit",
          title: data.credit,
          onclick: () => toast(data.credit),
        },
        data.label || "Credits",
      ),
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
  if (ef.boss) {
    $("#eBoss").checked = !!f.boss;
    filled["#eBoss"] = true;
  }
  picked = {
    id: e.id,
    game: data.game,
    hp: String(f.hp == null ? "" : f.hp),
    thr: f.thr || null,
    filled,
  };
  close();
  // next question: how many?
  $("#eCount").focus();
  $("#eCount").select();
}

/* Extras for the enemy group being added (main.js, "Add to initiative"): the monster's id, and
   Daggerheart damage thresholds. Only while the HP box still holds what the pick put there,
   so a typed-over form doesn't inherit a monster's numbers. */
export function pickedExtras() {
  if (!picked || $("#eHP").value.trim() !== picked.hp) return {};
  const x = { ref: picked.game + ":" + picked.id };
  if (picked.thr) x.thr = picked.thr;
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
