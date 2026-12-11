/* A player's own trackers, on My character (and the DM's view of them): spell slots as pips, and counters like
   Rage, Hit Dice or Heroic Inspiration, ready-made for the game (the profile's `trackers`) or named by the
   player. Each says when it comes back: after any rest, after a long rest, one after a short rest, by hand
   (and D&D's Hit Dice). The DM's rests (combat/rest.js) refill them.
   Private like the passives: private/<code>/<uid>/trk/<id> { n, max, left, r, g: 'slots', o: order }, read and
   changed by that player and the DM only. Saved to the player's character (rooms/library.js). */
import { WR, quiet } from "../core/db.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { privatePath } from "../core/schema.js";
import { S, isDM, meUid } from "../core/state.js";
import { randKey } from "../core/util.js";
import { SYS } from "./index.js";

export const trackersOf = (uid) => ((S.priv || {})[uid] || {}).trk || {};

/* What a tracker has after a rest (kind: 'short' or 'long'). r: 'short' all back after any rest; 'long' all back
   after a long rest; 'short1' one back after a short rest, all after a long; 'hd' (D&D Hit Dice) all back after
   a long rest, or half (at least 1) when halfHD; 'none' by hand. */
export function refilled(t, kind, halfHD) {
  if (!t || t.r === "none") return t ? t.left : 0;
  if (kind === "long")
    return t.r === "hd" && halfHD
      ? Math.min(t.max, t.left + Math.max(1, Math.floor(t.max / 2)))
      : t.max;
  if (t.r === "short") return t.max;
  if (t.r === "short1") return Math.min(t.max, t.left + 1);
  return t.left;
}

// the refill choices this game offers (its rests' names), and a short tag for each
export function refillChoices() {
  const r = SYS().rest;
  if (!r) return [["none", "By hand"]];
  const sh = r.kinds.short.toLowerCase(),
    lg = r.kinds.long.toLowerCase();
  return [
    ["long", "All back after a " + lg],
    ["short", "All back after any rest"],
    ["short1", "One back after a " + sh + ", all after a " + lg],
    ...(r.hdLabel ? [["hd", r.hdLabel]] : []),
    ["none", "By hand"],
  ];
}
const refillLabel = (r) =>
  (refillChoices().find(([v]) => v === r) || [])[1] || "";
const TAGS = {
  long: "🌙",
  short: "☕🌙",
  short1: "☕1 🌙",
  hd: "🌙",
  none: "",
};

// the game's ready-made trackers (a list, or a function of the room's rules)
const readyMade = () => {
  const t = SYS().trackers;
  return (typeof t === "function" ? t() : t) || [];
};

function save(uid, id, t) {
  return WR({ [privatePath(S.code, uid) + "/trk/" + id]: t }).catch(quiet);
}
export const setLeft = (uid, id, n) => {
  const t = trackersOf(uid)[id];
  if (!t) return;
  WR({
    [privatePath(S.code, uid) + "/trk/" + id + "/left"]: Math.max(
      0,
      Math.min(t.max, n),
    ),
  }).catch(quiet);
};

// tap a pip: a filled one spends down to it, an empty one fills up to it
function pips(uid, id, t) {
  return h(
    "span",
    { class: "trk-pips", role: "group", "aria-label": t.n },
    Array.from({ length: t.max }, (_, i) =>
      h(
        "button",
        {
          type: "button",
          class: "pip" + (i < t.left ? " on" : ""),
          "aria-label":
            t.n + " " + (i + 1) + (i < t.left ? " (left)" : " (used)"),
          onclick: () => setLeft(uid, id, i < t.left ? i : i + 1),
        },
        "",
      ),
    ),
  );
}
function counter(uid, id, t) {
  return h(
    "span",
    { class: "trk-count" },
    h(
      "button",
      {
        type: "button",
        class: "iconbtn",
        onclick: () => setLeft(uid, id, t.left - 1),
      },
      "−",
    ),
    h("b", {}, t.left + " / " + t.max),
    h(
      "button",
      {
        type: "button",
        class: "iconbtn",
        onclick: () => setLeft(uid, id, t.left + 1),
      },
      "+",
    ),
  );
}
const meter = (uid, id, t) =>
  t.max <= 10 ? pips(uid, id, t) : counter(uid, id, t);

// the trackers section of a player's panel: for that player and the DM
export function trackersRow(uid) {
  if (!S.priv || (uid !== meUid() && !isDM())) return null;
  const all = Object.entries(trackersOf(uid)).sort(
    (a, b) => (a[1].o || 0) - (b[1].o || 0) || a[1].n.localeCompare(b[1].n),
  );
  const slots = all.filter(([, t]) => t.g === "slots"),
    rest = all.filter(([, t]) => t.g !== "slots");
  const wrap = h(
    "div",
    { class: "trk", "data-trk": uid },
    h(
      "div",
      { class: "trk-head" },
      h("b", {}, "🎒 Trackers"),
      h(
        "button",
        {
          type: "button",
          class: "btn-small btn-ghost",
          onclick: () => openAdd(uid),
        },
        "＋ Add",
      ),
    ),
  );
  if (!all.length)
    wrap.append(
      h(
        "div",
        { class: "muted trk-empty" },
        readyMade().length
          ? "Spell slots, " +
              readyMade()
                .filter((t) => !t.slots)
                .slice(0, 3)
                .map((t) => t.label)
                .join(", ") +
              "… tap ＋ Add."
          : "Anything you count: tap ＋ Add.",
      ),
    );
  if (slots.length)
    wrap.append(
      h(
        "div",
        { class: "trk-slots" },
        h(
          "div",
          { class: "trk-name" },
          h("span", {}, "✨ Spell slots"),
          h(
            "button",
            {
              type: "button",
              class: "iconbtn",
              title: "Change spell slots",
              onclick: () => openSlots(uid),
            },
            "✎",
          ),
        ),
        slots.map(([id, t]) =>
          h(
            "div",
            { class: "trk-line", "data-id": id },
            h("small", {}, String(t.o)),
            meter(uid, id, t),
          ),
        ),
      ),
    );
  rest.forEach(([id, t]) =>
    wrap.append(
      h(
        "div",
        { class: "trk-line", "data-id": id },
        h(
          "span",
          { class: "trk-name" },
          t.n,
          TAGS[t.r]
            ? h("small", { title: refillLabel(t.r) }, " " + TAGS[t.r])
            : null,
        ),
        meter(uid, id, t),
        h(
          "button",
          {
            type: "button",
            class: "iconbtn",
            title: "Change " + t.n,
            onclick: () => openEdit(uid, id),
          },
          "✎",
        ),
      ),
    ),
  );
  return wrap;
}

/* ---------- adding and changing ---------- */
let form = null; // { uid, id, n, max, r } while the sheet is open

function trackerForm(onDelete) {
  const f = form,
    wrap = h("div", { class: "trk-form" });
  const name = h("input", {
    id: "trkName",
    maxlength: "24",
    placeholder: "Name (e.g. Sorcery Points)",
    value: f.n,
    oninput: (ev) => (f.n = ev.target.value),
  });
  const max = h("input", {
    id: "trkMax",
    type: "number",
    inputmode: "numeric",
    min: 1,
    max: 99,
    placeholder: "How many",
    value: f.max == null ? "" : f.max,
    oninput: (ev) => (f.max = ev.target.value),
  });
  const r = h(
    "select",
    { id: "trkRefill", onchange: (ev) => (f.r = ev.target.value) },
    refillChoices().map(([v, l]) =>
      h("option", { value: v, selected: v === f.r }, l),
    ),
  );
  wrap.append(
    h("label", { for: "trkName" }, "Name"),
    name,
    h("label", { for: "trkMax" }, "How many"),
    max,
    h("label", { for: "trkRefill" }, "Comes back"),
    r,
    h(
      "div",
      { class: "actions" },
      onDelete
        ? h(
            "button",
            {
              class: "btn-small btn-ghost",
              id: "trkDelete",
              onclick: onDelete,
            },
            "Delete",
          )
        : null,
      h(
        "button",
        {
          class: "btn-gold",
          id: "trkSave",
          onclick: () => {
            const n = String(f.n || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 24),
              m = Math.round(Number(f.max));
            if (!n) return toast("Give it a name.");
            if (!(m >= 1 && m <= 99))
              return toast("How many: a number from 1 to 99.");
            const old = trackersOf(f.uid)[f.id];
            const t = {
              n,
              max: m,
              left: old ? Math.min(old.left, m) : m,
              r: refillChoices().some(([v]) => v === f.r) ? f.r : "none",
              o:
                old && old.o != null
                  ? old.o
                  : 100 + Object.keys(trackersOf(f.uid)).length,
            };
            save(f.uid, f.id, t).then(() => {
              closeSheet();
              toast((old ? "Saved " : "Added ") + n);
            });
          },
        },
        trackersOf(f.uid)[f.id] ? "Save" : "Add",
      ),
    ),
  );
  return wrap;
}

export function openAdd(uid) {
  form = {
    uid,
    id:
      "c" +
      randKey()
        .slice(-6)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "x"),
    n: "",
    max: null,
    r: "long",
  };
  if (!refillChoices().some(([v]) => v === form.r)) form.r = "none";
  openSheet("🎒 Add a tracker", () => {
    const wrap = h("div"),
      have = trackersOf(uid),
      picks = readyMade();
    if (picks.length)
      wrap.append(
        h(
          "p",
          { class: "muted", style: "margin-top:0;font-size:13px" },
          "Ready-made, or name your own below:",
        ),
        h(
          "div",
          { class: "trk-picks" },
          picks.map((p) =>
            h(
              "button",
              {
                type: "button",
                class: (
                  p.slots
                    ? Object.values(have).some((t) => t.g === "slots")
                    : have[p.id]
                )
                  ? " on"
                  : "",
                "data-pick": p.id,
                onclick: () => {
                  if (p.slots) return openSlots(uid);
                  const old = have[p.id],
                    m = typeof p.max === "function" ? p.max(uid) : p.max;
                  form = {
                    uid,
                    id: p.id,
                    n: old ? old.n : p.label,
                    max: old ? old.max : m || null,
                    r: old ? old.r : p.r,
                  };
                  refreshSheet();
                },
              },
              p.slots ? "✨ " + p.label : p.label,
            ),
          ),
        ),
      );
    wrap.append(trackerForm(null));
    return wrap;
  });
}

function openEdit(uid, id) {
  const t = trackersOf(uid)[id];
  if (!t) return;
  form = { uid, id, n: t.n, max: t.max, r: t.r };
  openSheet("🎒 " + t.n, () =>
    trackerForm(() =>
      save(uid, id, null).then(() => {
        closeSheet();
        toast("Deleted " + t.n);
      }),
    ),
  );
}

// spell slots: how many of each level (rank); 0 takes a level away
export function openSlots(uid) {
  const p = readyMade().find((x) => x.slots);
  if (!p) return;
  const have = trackersOf(uid),
    counts = {};
  for (let i = 1; i <= p.slots; i++) counts[i] = (have["s" + i] || {}).max || 0;
  openSheet("✨ Spell slots", () => {
    const wrap = h("div");
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        "How many slots of each " +
          p.unit.toLowerCase() +
          " (0 for none). They come back after a long rest.",
      ),
      h(
        "div",
        { class: "trk-slotform" },
        Object.keys(counts).map((i) =>
          h(
            "label",
            { class: "sheetnum" },
            p.unit + " " + i,
            h("input", {
              type: "number",
              inputmode: "numeric",
              min: 0,
              max: 9,
              "data-level": i,
              value: counts[i] || "",
              placeholder: "0",
              oninput: (ev) => (counts[i] = ev.target.value),
            }),
          ),
        ),
      ),
      h(
        "button",
        {
          class: "btn-gold btn-big",
          id: "slotsSave",
          onclick: () => {
            const upd = {},
              base = privatePath(S.code, uid) + "/trk/s";
            for (const [i, v] of Object.entries(counts)) {
              const n = Math.round(Number(v) || 0);
              if (!(n >= 0 && n <= 9))
                return toast(p.unit + " " + i + ": 0 to 9.");
              const old = have["s" + i];
              upd[base + i] = n
                ? {
                    n: p.unit + " " + i,
                    max: n,
                    left: old ? Math.min(old.left, n) : n,
                    r: p.r,
                    g: "slots",
                    o: +i,
                  }
                : null;
            }
            WR(upd)
              .then(() => {
                closeSheet();
                toast("Spell slots saved");
              })
              .catch(quiet);
          },
        },
        "Save",
      ),
    );
    return wrap;
  });
}
