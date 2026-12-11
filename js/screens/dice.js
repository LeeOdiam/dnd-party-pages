/* The dice roller: a floating 🎲 on the player's and the DM's screens (drag it anywhere). Tap dice or type "2d6+3", choose who
   sees it (the table: a line in the combat log; or just me), and roll. A single d20 can roll with advantage or
   disadvantage. Games with their own dice add a roll of their own (the profile's dice: Daggerheart's Duality
   dice, Vampire pools with Hunger dice, Call of Cthulhu's d100, Cyberpunk's d10, Pathfinder against a DC).
   The DM's rolls are just for them unless they choose otherwise. Nothing but the log line is saved. */
import {
  DICE,
  addDie,
  addMod,
  diceText,
  natNote,
  oneD20,
  parseDice,
  rollDetail,
  rollDice,
  rollLine,
} from "../core/dice.js";
import { $, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { S, isDM, meUid, prof } from "../core/state.js";
import { store } from "../core/util.js";
import { SYS } from "../systems/index.js";

// this visit's choices and results (the dice box, advantage, each game roll's numbers, the last few rolls)
const st = { expr: "", adv: "", vals: {}, last: null, hist: [] };

const whoKey = () => "pq.diceTo." + (isDM() ? "dm" : "player");
export const diceTo = () => store.get(whoKey(), isDM() ? "me" : "table");

export function openDice() {
  openSheet("🎲 Dice", diceSheet);
}

/* ---------- the floating button: tap to open, drag to move; each phone remembers where ----------
   Saved as fractions of the room left on screen, so it lands in the same place after turning the phone. */
const FAB_KEY = "pq.diceFab",
  EDGE = 8, // kept this far inside the screen
  SLOP = 6; // a press that moves less than this is a tap

function placeFab(fab, pos) {
  const size = fab.offsetWidth || 56,
    w = window.innerWidth,
    hgt = window.innerHeight,
    room = (n) => Math.max(1, n - size);
  // first time: bottom right, above the question bar
  let x = pos ? pos.x * room(w) : w - size - 16,
    y = pos ? pos.y * room(hgt) : hgt - size - 96;
  x = Math.max(EDGE, Math.min(w - size - EDGE, x));
  y = Math.max(EDGE, Math.min(hgt - size - EDGE, y));
  fab.style.left = Math.round(x) + "px";
  fab.style.top = Math.round(y) + "px";
}

export function wireDice() {
  const fab = $("#diceFab");
  if (!fab) return;
  placeFab(fab, store.get(FAB_KEY, null));
  let start = null,
    moved = false;
  fab.addEventListener("pointerdown", (ev) => {
    if (ev.button > 0) return;
    start = {
      px: ev.clientX,
      py: ev.clientY,
      x: fab.offsetLeft,
      y: fab.offsetTop,
      id: ev.pointerId,
    };
    moved = false;
    try {
      fab.setPointerCapture(ev.pointerId);
    } catch {}
  });
  fab.addEventListener("pointermove", (ev) => {
    if (!start || ev.pointerId !== start.id) return;
    const dx = ev.clientX - start.px,
      dy = ev.clientY - start.py;
    if (!moved && Math.hypot(dx, dy) < SLOP) return;
    moved = true;
    fab.classList.add("dragging");
    const size = fab.offsetWidth || 56;
    fab.style.left =
      Math.max(EDGE, Math.min(window.innerWidth - size - EDGE, start.x + dx)) +
      "px";
    fab.style.top =
      Math.max(EDGE, Math.min(window.innerHeight - size - EDGE, start.y + dy)) +
      "px";
  });
  const end = () => {
    if (!start) return;
    start = null;
    fab.classList.remove("dragging");
    if (!moved) return;
    const size = fab.offsetWidth || 56;
    store.set(FAB_KEY, {
      x: fab.offsetLeft / Math.max(1, window.innerWidth - size),
      y: fab.offsetTop / Math.max(1, window.innerHeight - size),
    });
  };
  fab.addEventListener("pointerup", end);
  fab.addEventListener("pointercancel", end);
  // a drag ends with a click too: only a tap (or Enter / Space) opens the dice
  fab.addEventListener("click", () => {
    if (moved) {
      moved = false;
      return;
    }
    openDice();
  });
  window.addEventListener("resize", () =>
    placeFab(fab, store.get(FAB_KEY, null)),
  );
}

// a result: { total, unit, note, detail, line } → shown here, kept in the list, and to the table if chosen
function show(r, what) {
  const to = diceTo();
  st.last = { ...r, what, to };
  st.hist = [st.last, ...st.hist].slice(0, 6);
  if (to === "table" && S.code) {
    const me = prof(meUid()).name;
    logEvent(
      "🎲 " + me + (isDM() ? " (" + SYS().gm + ")" : "") + ": " + r.line,
    );
  }
  refreshSheet();
}

const rollLabel = (spec) => "🎲 Roll" + (spec ? " " + diceText(spec) : "");

function rollTyped() {
  const spec = parseDice(st.expr);
  if (!spec) return toast("Tap the dice, or type dice like 2d6+3.");
  const r = rollDice(spec, oneD20(spec) ? st.adv : "");
  const nat = natNote(r);
  show(
    {
      total: r.total,
      note: [
        r.adv === "adv" ? "advantage" : r.adv === "dis" ? "disadvantage" : "",
        nat,
      ]
        .filter(Boolean)
        .join(" · "),
      detail: rollDetail(r),
      line: rollLine(r),
    },
    r.text,
  );
}

// three buttons, one chosen: [["", "Normal"], ["adv", "Advantage"]…]
const seg = (opts, value, pick, cls) =>
  h(
    "div",
    { class: "seg" + (cls ? " " + cls : "") },
    opts.map(([v, label]) =>
      h(
        "button",
        {
          type: "button",
          class: "btn-small" + (v === value ? " on" : ""),
          "aria-pressed": v === value ? "true" : "false",
          onclick: () => pick(v),
        },
        label,
      ),
    ),
  );

// a game's own roll: its numbers, then Roll
function gameRoll(g) {
  const v = (st.vals[g.id] = st.vals[g.id] || {});
  for (const f of g.fields)
    if (!(f.id in v))
      v[f.id] =
        typeof f.def === "function"
          ? f.def(meUid())
          : f.def != null
            ? f.def
            : "";
  const field = (f) => {
    if (f.kind === "adv")
      return h(
        "div",
        { class: "dicefield wide" },
        seg(
          [
            ["", "Normal"],
            ["adv", "Advantage"],
            ["dis", "Disadvantage"],
          ],
          v[f.id] || "",
          (x) => {
            v[f.id] = x;
            refreshSheet();
          },
        ),
      );
    const id = "dg-" + g.id + "-" + f.id;
    const input =
      f.kind === "select"
        ? h(
            "select",
            {
              id,
              onchange: (ev) => (v[f.id] = Number(ev.target.value)),
            },
            f.options.map(([val, label]) =>
              h("option", { value: val, selected: val === v[f.id] }, label),
            ),
          )
        : h("input", {
            id,
            type: "number",
            inputmode: "numeric",
            min: f.min,
            max: f.max,
            placeholder: f.optional ? "optional" : "",
            value: v[f.id],
            oninput: (ev) => (v[f.id] = ev.target.value),
          });
    return h(
      "div",
      { class: "dicefield" },
      h("label", { for: id }, f.label),
      input,
    );
  };
  const go = () => {
    const vals = {};
    for (const f of g.fields) {
      if (f.kind === "adv") {
        vals[f.id] = v[f.id] || "";
        continue;
      }
      if (f.kind === "select") {
        vals[f.id] = Number(v[f.id]) || 0;
        continue;
      }
      const raw = v[f.id];
      if ((raw === "" || raw == null) && f.optional) {
        vals[f.id] = null;
        continue;
      }
      const n = Math.round(Number(raw));
      if (raw === "" || !(n >= f.min && n <= f.max))
        return toast(
          f.label + ": a number from " + f.min + " to " + f.max + ".",
        );
      vals[f.id] = n;
    }
    show(g.roll(vals), g.label);
  };
  return h(
    "div",
    { class: "card gameroll", "data-roll": g.id },
    h("h2", {}, g.label),
    h("div", { class: "dicefields" }, g.fields.map(field)),
    h("button", { class: "btn-gold", onclick: go }, "🎲 Roll"),
  );
}

function diceSheet() {
  const wrap = h("div", { class: "dicesheet" }),
    to = diceTo(),
    spec = parseDice(st.expr);
  wrap.append(
    seg(
      [
        ["table", "📢 To the table"],
        ["me", "🤫 Just me"],
      ],
      to,
      (x) => {
        store.set(whoKey(), x);
        refreshSheet();
      },
      "diceto",
    ),
  );
  // the last roll, big
  if (st.last)
    wrap.append(
      h(
        "div",
        { class: "diceresult", id: "diceResult" },
        h("small", {}, st.last.what),
        h(
          "b",
          {},
          String(st.last.total),
          st.last.unit ? h("span", {}, " " + st.last.unit) : null,
        ),
        st.last.note ? h("div", { class: "dicenote" }, st.last.note) : null,
        st.last.detail ? h("div", { class: "muted" }, st.last.detail) : null,
        h(
          "div",
          { class: "muted dicewho" },
          st.last.to === "table"
            ? "📢 Shown in the combat log"
            : "🤫 Only you saw this",
        ),
      ),
    );
  // dice to tap, or type
  const box = h("input", {
    id: "diceExpr",
    autocomplete: "off",
    placeholder: "Tap the dice, or type 2d6+3",
    value: st.expr,
    // typing doesn't redraw the sheet: it shows advantage for a single d20 and names the roll on the button
    oninput: (ev) => {
      st.expr = ev.target.value;
      const sp = parseDice(st.expr),
        adv = wrap.querySelector(".diceadv"),
        go = wrap.querySelector("#diceRoll");
      if (adv) adv.classList.toggle("hide", !oneD20(sp));
      if (go) go.textContent = rollLabel(sp);
    },
    onkeydown: (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        rollTyped();
      }
    },
  });
  wrap.append(
    h(
      "div",
      { class: "dicegrid" },
      DICE.map((s) =>
        h(
          "button",
          {
            type: "button",
            class: "btn-small",
            "data-die": s,
            onclick: () => {
              st.expr = addDie(st.expr, s);
              refreshSheet();
            },
          },
          "d" + s,
        ),
      ),
    ),
    h(
      "div",
      { class: "row diceline" },
      h(
        "button",
        {
          type: "button",
          class: "iconbtn",
          title: "Take 1 off",
          onclick: () => {
            st.expr = addMod(st.expr, -1);
            refreshSheet();
          },
        },
        "−1",
      ),
      box,
      h(
        "button",
        {
          type: "button",
          class: "iconbtn",
          title: "Add 1",
          onclick: () => {
            st.expr = addMod(st.expr, 1);
            refreshSheet();
          },
        },
        "+1",
      ),
      h(
        "button",
        {
          type: "button",
          class: "iconbtn",
          title: "Clear",
          onclick: () => {
            st.expr = "";
            st.adv = "";
            refreshSheet();
          },
        },
        "✕",
      ),
    ),
  );
  wrap.append(
    seg(
      [
        ["", "Normal"],
        ["adv", "Advantage"],
        ["dis", "Disadvantage"],
      ],
      st.adv,
      (x) => {
        st.adv = x;
        refreshSheet();
      },
      "diceadv" + (oneD20(spec) ? "" : " hide"),
    ),
  );
  wrap.append(
    h(
      "button",
      { class: "btn-gold btn-big", id: "diceRoll", onclick: rollTyped },
      rollLabel(spec),
    ),
  );
  // the game's own rolls
  for (const g of SYS().dice || []) wrap.append(gameRoll(g));
  // the last few
  if (st.hist.length > 1)
    wrap.append(
      h(
        "div",
        { class: "dicehist" },
        h("h2", {}, "Earlier"),
        st.hist
          .slice(1)
          .map((r) =>
            h(
              "div",
              { class: "muted" },
              r.what +
                " → " +
                r.total +
                (r.note ? " · " + r.note : "") +
                (r.to === "me" ? " 🤫" : ""),
            ),
          ),
      ),
    );
  return wrap;
}
