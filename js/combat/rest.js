/* Rests, for the DM (🌙 Rest, out of combat): the party, or those ticked, takes the game's short or long rest (the
   profile's `rest`). The app does what the rules make automatic: full HP and Exhaustion −1 on a D&D long rest,
   trackers refilled (systems/trackers.js), Daggerheart's Fear. That's one Undo step and one log line. What each
   player rolls or picks themselves (Hit Dice, downtime moves, a recovery die) they answer on a card on their own
   phone: rest/<uid> = 'short' | 'long' until they finish or skip it.

   The profile's rest: {
     kinds: { short, long } names, icons: { short, long }, what: { short, long } what it does, for the DM,
     apply(kind, uid, upd, notes): the DM's part for one player, room-relative writes into upd; false when they
       can't rest (a note says why),
     ask: { short?, long? } which rests ask players something, prompt(kind, uid) -> { text, fields: [{ id, label,
       min, max, def } or { id, label, kind: 'select', options: [[value, label]], def }] },
     finish(kind, uid, values) -> { upd (room-relative), trk: { trackerId: left }, log },
     gm(kind, upd, notes, howMany)?: the GM's part (Daggerheart's Fear), halfHD()?: Hit Dice come back half,
     hdLabel?: the Hit Dice refill's name in the tracker form } */
import { WR, quiet } from "../core/db.js";
import {
  buzz,
  closeSheet,
  h,
  openSheet,
  refreshSheet,
  toast,
} from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { privatePath } from "../core/schema.js";
import { R, S, inRoom, inUids, meUid, prof } from "../core/state.js";
import { undoGroup } from "../core/undo.js";
import { SYS } from "../systems/index.js";
import { refilled, trackersOf } from "../systems/trackers.js";

// the DM's sheet: which rest, and who
const st = { kind: "short", pick: {} };

const party = () => inUids().filter((u) => u !== (S.meta && S.meta.dm));
export const canRest = () => !!SYS().rest && !(R().init || {}).active;

export function openRest() {
  if (!SYS().rest) return;
  st.pick = {};
  party().forEach((u) => (st.pick[u] = true));
  openSheet("🌙 Rest", restSheet);
}

function restSheet() {
  const r = SYS().rest,
    wrap = h("div"),
    uids = party();
  if (!r) return wrap;
  wrap.append(
    h(
      "div",
      { class: "seg", role: "group", "aria-label": "Which rest" },
      ["short", "long"].map((k) =>
        h(
          "button",
          {
            type: "button",
            class: st.kind === k ? "on" : "",
            "data-kind": k,
            "aria-pressed": String(st.kind === k),
            onclick: () => {
              st.kind = k;
              refreshSheet();
            },
          },
          r.icons[k] + " " + r.kinds[k],
        ),
      ),
    ),
    h("p", { class: "muted rest-what" }, r.what[st.kind]),
  );
  if (!uids.length) {
    wrap.append(h("p", { class: "muted" }, "No players in the room yet."));
    return wrap;
  }
  wrap.append(
    h("div", { class: "rest-who-head muted" }, "Who rests"),
    h(
      "div",
      { class: "rest-who" },
      uids.map((u) =>
        h(
          "label",
          { class: "check" },
          h("input", {
            type: "checkbox",
            "data-uid": u,
            checked: !!st.pick[u],
            onchange: (ev) => (st.pick[u] = ev.target.checked),
          }),
          " " + prof(u).name,
        ),
      ),
    ),
    h(
      "button",
      { class: "btn-gold btn-big", id: "restGo", onclick: applyRest },
      r.icons[st.kind] + " " + r.kinds[st.kind],
    ),
  );
  return wrap;
}

export function applyRest() {
  const r = SYS().rest,
    kind = st.kind;
  if (!r) return;
  const uids = party().filter((u) => st.pick[u]);
  if (!uids.length) return toast("Tick who rests.");
  const upd = {},
    out = {},
    notes = [],
    rested = [],
    half = !!(r.halfHD && r.halfHD());
  for (const u of uids) {
    if (!r.apply(kind, u, upd, notes)) continue;
    rested.push(u);
    for (const [id, t] of Object.entries(trackersOf(u))) {
      const left = refilled(t, kind, half);
      if (left !== t.left)
        out[privatePath(S.code, u) + "/trk/" + id + "/left"] = left;
    }
    if (r.ask && r.ask[kind] && r.prompt) upd["rest/" + u] = kind;
  }
  if (!rested.length)
    return toast(notes.join(". ") || "Nobody can rest.", true);
  if (r.gm) r.gm(kind, upd, notes, rested.length);
  const name = r.kinds[kind];
  undoGroup(name, () => WR({ ...inRoom(upd), ...out }))
    .then(() => {
      closeSheet();
      logEvent(
        r.icons[kind] +
          " " +
          name +
          ": " +
          rested.map((u) => prof(u).name).join(", "),
      );
      toast(
        r.icons[kind] +
          " " +
          name +
          (r.ask && r.ask[kind]
            ? ": players finish theirs on their phones"
            : "") +
          (notes.length ? ". " + notes.join(". ") : ""),
        true,
      );
    })
    .catch(quiet);
}

/* ---------- the player's card: what they roll or pick for this rest ---------- */
const vals = {};

export function renderRestCard(box) {
  if (!box) return;
  const r = SYS().rest,
    uid = meUid(),
    kind = r && r.prompt ? (R().rest || {})[uid] : null,
    key = kind ? S.code + ":" + kind : "";
  if (box.dataset.key === key) return; // keep what they've typed
  box.dataset.key = key;
  box.classList.toggle("hide", !kind);
  box.replaceChildren();
  if (!kind) return;
  buzz(120);
  const p = r.prompt(kind, uid);
  for (const k of Object.keys(vals)) delete vals[k];
  const fields = p.fields.map((f) => {
    vals[f.id] = f.def == null ? "" : f.def;
    const input =
      f.kind === "select"
        ? h(
            "select",
            {
              "data-field": f.id,
              onchange: (ev) => (vals[f.id] = ev.target.value),
            },
            f.options.map(([v, l]) =>
              h("option", { value: v, selected: v === f.def }, l),
            ),
          )
        : h("input", {
            type: "number",
            inputmode: "numeric",
            min: f.min,
            max: f.max,
            "data-field": f.id,
            value: vals[f.id],
            placeholder: "0",
            oninput: (ev) => (vals[f.id] = ev.target.value),
          });
    return h("label", { class: "sheetnum" }, h("span", {}, f.label), input);
  });
  box.append(
    h(
      "div",
      { class: "card-head" },
      h("h2", {}, r.icons[kind] + " " + r.kinds[kind]),
    ),
    h("p", { class: "rest-text" }, p.text),
    h("div", { class: "sheetnums" }, fields),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "btn-ghost", id: "restSkip", onclick: () => endRest(null) },
        "Skip",
      ),
      h(
        "button",
        {
          class: "btn-gold",
          id: "restDone",
          onclick: () => {
            const v = {};
            for (const f of p.fields) {
              if (f.kind === "select") {
                v[f.id] = vals[f.id];
                continue;
              }
              const raw = String(vals[f.id] == null ? "" : vals[f.id]).trim(),
                n = raw === "" ? 0 : Math.round(Number(raw));
              if (!(n >= f.min && n <= f.max))
                return toast(
                  f.label + ": a number from " + f.min + " to " + f.max + ".",
                );
              v[f.id] = n;
            }
            endRest(r.finish(kind, uid, v));
          },
        },
        "Done",
      ),
    ),
  );
}

// finished (done: { upd, trk, log }) or skipped (null): either way the card goes
function endRest(done) {
  const uid = meUid(),
    upd = { ["rest/" + uid]: null },
    out = {};
  if (done) {
    Object.assign(upd, done.upd);
    for (const [id, left] of Object.entries(done.trk || {}))
      out[privatePath(S.code, uid) + "/trk/" + id + "/left"] = left;
  }
  WR({ ...inRoom(upd), ...out })
    .then(() => {
      if (done && done.log) {
        logEvent(done.log);
        toast(done.log);
      }
    })
    .catch(quiet);
}
