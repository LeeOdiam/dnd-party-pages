/* How hard the fight is (shown to the DM while building it) and the XP when it ends.
   The game's profile does the maths (encounter: see js/systems/index.js); this file finds the foes
   (enemies added from the monster list) and the party (players in the room, and a level the DM sets). */
import { bestiaryReady, lookupGame, monsterOfKey } from "./bestiary.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { R, S, app, dmView, inUids } from "../core/state.js";
import { store } from "../core/util.js";
import { SYS } from "../systems/index.js";
import { stat } from "../systems/stats.js";
import { everyone, giveXP, hasXP, ticked, whoTicks } from "../systems/xp.js";

export const fmt = (n) => Math.round(n).toLocaleString("en-US");

// the party: players in the room (not the DM), at the level the DM set for this room (on this device),
// else the average of the levels the players have entered (their characters' Level)
const players = () => {
  const dm = S.meta && S.meta.dm;
  return inUids().filter((u) => u !== dm);
};
export const setLevel = () => store.get("pq.partyLevel." + S.code, null);
export function playersLevel() {
  const ls = players()
    .map((u) => stat(u, "level", null))
    .filter((v) => typeof v === "number");
  return ls.length
    ? Math.round(ls.reduce((a, v) => a + v, 0) / ls.length)
    : null;
}
export const partyLevel = () => setLevel() || playersLevel();
export function party() {
  return {
    size: players().length,
    level: partyLevel(),
    auto: !setLevel() && !!playersLevel(), // from the players' levels
  };
}

export function askPartyLevel() {
  const auto = playersLevel(),
    max = (SYS().level && SYS().level.max) || 20;
  const v = prompt(
    "Party level (1–" +
      max +
      ")?" +
      (auto
        ? " Leave it empty to use the players' levels (" + auto + ")."
        : ""),
    setLevel() || "",
  );
  if (v === null) return;
  if (!v.trim()) {
    store.del("pq.partyLevel." + S.code);
    refreshSheet();
    return toast(
      auto ? "Party level from the players: " + auto : "Party level cleared",
    );
  }
  const n = Math.round(Number(v));
  if (!(n >= 1 && n <= max))
    return toast("Type a level from 1 to " + max + ".");
  store.set("pq.partyLevel." + S.code, n);
  refreshSheet();
  toast("Party level " + n);
}

// every enemy in the fight (hidden ones too), as the DM sees it, with its monster from the list
export function foes() {
  const all = {
    ...((R().init || {}).enemies || {}),
    ...(S.secrets || {}),
  };
  return Object.entries(all)
    .filter(([, e]) => e && !e.lair)
    .map(([key, e]) => {
      const v = dmView({ key, ...e });
      return { key, name: v.name, entry: monsterOfKey(key, v.name) };
    });
}

// the line on the DM's screen: "⚖️ Moderate  1,050 XP · …"
export function renderDifficulty(el) {
  const enc = SYS().encounter,
    list = enc ? foes() : [];
  el.classList.toggle("hide", !list.length);
  el.replaceChildren();
  if (!list.length) return;
  if (!bestiaryReady(lookupGame())) return el.classList.add("hide");
  const p = party(),
    known = list.filter((f) => f.entry),
    other = list.length - known.length;
  el.onclick = enc.level
    ? () => {
        askPartyLevel();
        renderDifficulty(el);
      }
    : null;
  if (!known.length) return el.classList.add("hide");
  if (!p.size) {
    el.append(h("b", {}, "⚖️ No players in the room yet"));
    return;
  }
  if (enc.level && !p.level) {
    el.append(
      h("b", {}, "⚖️ How hard is this fight?"),
      h("small", {}, "Tap to set the party level"),
    );
    return;
  }
  const r = enc.rate(
    known.map((f) => f.entry),
    p,
  );
  el.className = "difficulty " + (r.tone || "");
  el.append(
    h("b", {}, "⚖️ " + r.label),
    h(
      "small",
      {},
      r.detail +
        (other ? " · " + other + " not from the monster list" : "") +
        (enc.level
          ? p.auto
            ? " · level from the players; tap to set it yourself"
            : " · tap to change the level"
          : ""),
    ),
  );
}

/* ---------- XP when the fight ends ---------- */
// enemies removed while down count too (the DM taps ✕ on them during the fight)
const fallenKey = () => "pq.fallen." + S.code;
export const clearFallen = () => store.del(fallenKey());
export function noteFallen(key) {
  const enc = SYS().encounter,
    hp = (S.hp || {})[key];
  if (!enc || !enc.xp || !hp || hp.cur > 0) return;
  const e = ((R().init || {}).enemies || {})[key];
  if (!e) return;
  const v = dmView({ key, ...e }),
    m = monsterOfKey(key, v.name),
    xp = m && enc.xp(m, party());
  if (xp)
    store.set(fallenKey(), [
      ...store.get(fallenKey(), []),
      { name: v.name, xp, down: true },
    ]);
}

// before combat ends (when the enemies are still there): who fought, and their XP
export function captureFightXP() {
  const enc = SYS().encounter;
  if (!enc || !enc.xp) return null;
  const p = party();
  const rows = [
    ...store.get(fallenKey(), []),
    ...foes().map((f) => {
      const hp = (S.hp || {})[f.key];
      return {
        name: f.name,
        xp: f.entry ? enc.xp(f.entry, p) : 0,
        down: !!hp && hp.cur <= 0,
      };
    }),
  ].filter((r) => r.xp > 0);
  if (!rows.length) return null;
  // ticked: the defeated ones, or everyone if the DM didn't track HP down to 0
  const anyDown = rows.some((r) => r.down);
  rows.forEach((r) => (r.on = anyDown ? r.down : true));
  return { rows, party: p, award: enc.award };
}

// after combat: "🏆 1,450 XP to share", until the DM shares or dismisses it, or starts another fight
export function renderXPBanner(el) {
  const cap = app.lastXP;
  if (!cap) return el.replaceChildren();
  const total = cap.rows.filter((r) => r.on).reduce((a, r) => a + r.xp, 0);
  el.replaceChildren(
    h(
      "div",
      { class: "banner remind xp" },
      h(
        "span",
        { style: "flex:1" },
        "🏆 Combat over: " + fmt(total) + " XP to share",
      ),
      h(
        "button",
        { class: "btn-small", onclick: () => openXPSheet(cap) },
        "Share XP",
      ),
      h(
        "button",
        {
          class: "btn-small",
          title: "Dismiss",
          onclick: () => {
            app.lastXP = null;
            el.replaceChildren();
          },
        },
        "✕",
      ),
    ),
  );
}

export function openXPSheet(cap) {
  if (!cap.pick) cap.pick = everyone(); // who gets it: every player at first
  openSheet("🏆 Combat over: XP", () => {
    const wrap = h("div"),
      who = ticked(cap.pick),
      size = Math.max(1, who.length || cap.party.size);
    const total = cap.rows.filter((r) => r.on).reduce((a, r) => a + r.xp, 0),
      each = cap.award(total, size);
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        "Tick the enemies the party defeated.",
      ),
    );
    cap.rows.forEach((r) =>
      wrap.append(
        h(
          "label",
          { class: "check xp-foe", style: "margin:4px 0" },
          h("input", {
            type: "checkbox",
            checked: r.on,
            onchange: (ev) => {
              r.on = ev.target.checked;
              refreshSheet();
            },
          }),
          " " + r.name + " · " + fmt(r.xp) + " XP" + (r.down ? " 💀" : ""),
        ),
      ),
    );
    if (hasXP())
      wrap.append(
        h(
          "div",
          { class: "rest-who-head muted", style: "margin-top:10px" },
          "Who gets it",
        ),
        whoTicks(cap.pick, refreshSheet),
      );
    const line =
      "🏆 " +
      fmt(each) +
      " XP each (" +
      fmt(total) +
      " XP for " +
      size +
      " player" +
      (size > 1 ? "s" : "") +
      ")";
    const done = (msg) => {
      app.lastXP = null;
      closeSheet();
      toast(msg);
    };
    wrap.append(
      h(
        "div",
        { class: "card", style: "margin-top:10px;text-align:center" },
        h(
          "div",
          { style: "font-size:22px;font-weight:700" },
          fmt(each) + " XP each",
        ),
        h(
          "div",
          { class: "muted", style: "font-size:13px" },
          fmt(total) +
            " XP total · " +
            size +
            " player" +
            (size > 1 ? "s" : ""),
        ),
      ),
      // games with XP that adds up: it goes onto each player's total; else just the log line
      hasXP()
        ? h(
            "button",
            {
              class: "btn-gold btn-big",
              id: "xpShare",
              disabled: !total || !who.length,
              onclick: () =>
                giveXP(who, each, fmt(total) + " XP for " + size).then(
                  (ok) => ok && done("🏆 " + fmt(each) + " XP each"),
                ),
            },
            "🏆 Give " + fmt(each) + " XP each",
          )
        : "", // (append() would write out a null)
      h(
        "button",
        {
          class: hasXP() ? "btn-ghost" : "btn-gold btn-big",
          id: "xpPost",
          disabled: !total,
          style: hasXP() ? "width:100%;margin-top:8px" : "",
          onclick: () => {
            logEvent(line);
            done("XP posted to the combat log");
          },
        },
        hasXP() ? "Only post it to the combat log" : "Post to the combat log",
      ),
    );
    return wrap;
  });
}
