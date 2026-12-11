/* XP that adds up (games whose profile has `xp`: D&D, Pathfinder). Each player's total is stats/<uid>/xp: the DM
   gives it at the end of a fight (combat/difficulty.js) or any time (🏆 Give XP under the players), as one undo
   step and one log line. My character shows it from the first XP on, with how far it is to the next level; once
   there's enough, Level up (the player or the DM taps it: the level never changes by itself). Saved with the
   character (rooms/library.js adds an XP number to the sheet). */
import { WR, quiet } from "../core/db.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { S, inRoom, inUids, isDM, meUid, prof } from "../core/state.js";
import { undoGroup } from "../core/undo.js";
import { SYS } from "./index.js";
import { stat } from "./stats.js";

export const XP_MAX = 9999999;
export const fmtXP = (n) => Math.round(n).toLocaleString("en-US");
const players = () => inUids().filter((u) => u !== (S.meta && S.meta.dm));
export const hasXP = () => !!SYS().xp;

// where a character is: { xp, level, need (XP for the next level, null at the top), from (the bar's start) }
export function xpState(uid) {
  const x = SYS().xp,
    xp = stat(uid, "xp", 0),
    level = stat(uid, "level", 1),
    need = x.next(level);
  return {
    xp,
    level,
    need,
    from: x.spend ? 0 : x.from(level),
    ready: need != null && xp >= need,
  };
}

// My character (and the DM's player sheet): from the first XP on
export function xpRow(uid) {
  if (!hasXP() || stat(uid, "xp", null) == null) return null;
  const s = xpState(uid),
    mine = uid === meUid() || isDM(),
    pct =
      s.need == null
        ? 100
        : Math.max(
            0,
            Math.min(
              100,
              ((s.xp - s.from) / Math.max(1, s.need - s.from)) * 100,
            ),
          );
  return h(
    "div",
    { class: "xp-row" },
    h(
      "div",
      { class: "counter" },
      h("span", { class: "clabel" }, "🏆 XP"),
      h(
        "button",
        {
          class: "cval",
          title: "Set XP",
          disabled: !mine,
          onclick: () => setXP(uid),
        },
        fmtXP(s.xp) + (s.need != null ? " / " + fmtXP(s.need) : ""),
      ),
    ),
    h(
      "div",
      { class: "xpbar" },
      h("i", { style: "width:" + pct.toFixed(1) + "%" }),
    ),
    s.ready && mine
      ? h(
          "button",
          { class: "btn-gold btn-small xp-up", onclick: () => levelUp(uid) },
          "⭐ Level up to " + (s.level + 1),
        )
      : h(
          "div",
          { class: "muted xp-note" },
          s.need == null
            ? "The highest level"
            : s.ready
              ? "Enough XP for level " + (s.level + 1)
              : fmtXP(s.need - s.xp) + " XP to level " + (s.level + 1),
        ),
  );
}

function setXP(uid) {
  const v = prompt("XP", stat(uid, "xp", 0));
  if (v === null) return;
  const n = Math.round(Number(String(v).replace(/[,\s]/g, "")));
  if (!(n >= 0 && n <= XP_MAX))
    return toast("XP: a number from 0 to " + fmtXP(XP_MAX) + ".");
  WR(inRoom({ ["stats/" + uid + "/xp"]: n })).catch(quiet);
}

// one level up (the profile says whether XP is spent: Pathfinder's 1,000 a level)
export function levelUp(uid) {
  const x = SYS().xp,
    s = xpState(uid);
  if (!s.ready) return;
  const lv = s.level + 1,
    upd = { ["stats/" + uid + "/level"]: lv },
    out = {};
  if (x.spend) upd["stats/" + uid + "/xp"] = s.xp - s.need;
  if (x.levelUp) x.levelUp(uid, lv, upd, out);
  WR({ ...inRoom(upd), ...out })
    .then(() => {
      logEvent("⭐ " + prof(uid).name + " reached level " + lv + "!");
      toast("⭐ Level " + lv + "!");
    })
    .catch(quiet);
}

// add XP to these players: one undo step, one log line
export function giveXP(uids, each, why) {
  const n = Math.max(0, Math.min(XP_MAX, Math.round(each) || 0));
  if (!uids.length || !n) return Promise.resolve(false);
  const upd = {};
  for (const u of uids)
    upd["stats/" + u + "/xp"] = Math.min(XP_MAX, stat(u, "xp", 0) + n);
  return undoGroup("XP", () => WR(inRoom(upd)))
    .then(() => {
      logEvent(
        "🏆 " +
          fmtXP(n) +
          " XP each" +
          (why ? " (" + why + ")" : "") +
          ": " +
          uids.map((u) => prof(u).name).join(", "),
      );
      return true;
    })
    .catch((e) => (quiet(e), false));
}

/* ---------- the DM's 🏆 Give XP (a quest, a milestone, a fight the app didn't count) ---------- */
const st = { amt: "", split: false, pick: {} };

// ticks for who gets it (the end-of-fight sheet uses them too)
export function whoTicks(pick, onchange) {
  return h(
    "div",
    { class: "rest-who" },
    players().map((u) =>
      h(
        "label",
        { class: "check xp-who" },
        h("input", {
          type: "checkbox",
          "data-uid": u,
          checked: !!pick[u],
          onchange: (ev) => {
            pick[u] = ev.target.checked;
            if (onchange) onchange();
          },
        }),
        " " + prof(u).name,
      ),
    ),
  );
}
export const everyone = () =>
  Object.fromEntries(players().map((u) => [u, true]));
export const ticked = (pick) => players().filter((u) => pick[u]);

export function openGiveXP() {
  st.amt = "";
  st.split = false;
  st.pick = everyone();
  openSheet("🏆 Give XP", giveSheet);
}

function giveSheet() {
  const wrap = h("div");
  // what the sheet says now: who, the amount typed, and each one's share
  const now = () => {
    const who = ticked(st.pick),
      n = Math.round(Number(st.amt)) || 0;
    return {
      who,
      n,
      each: st.split ? Math.floor(n / Math.max(1, who.length)) : n,
    };
  };
  const btn = h(
    "button",
    {
      class: "btn-gold btn-big",
      id: "xpGive",
      onclick: () => {
        const { who, n, each } = now();
        if (!(n > 0 && n <= XP_MAX))
          return toast("XP: a number from 1 to " + fmtXP(XP_MAX) + ".");
        giveXP(who, each).then((ok) => {
          if (!ok) return;
          closeSheet();
          toast("🏆 " + fmtXP(each) + " XP each");
        });
      },
    },
    "",
  );
  const label = () => {
    const { who, each } = now();
    btn.textContent =
      each > 0 && who.length
        ? "🏆 Give " + fmtXP(each) + " XP each"
        : "🏆 Give XP";
    btn.disabled = !(each > 0 && who.length);
  };
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "For a quest, a milestone or a fight the app didn’t count. It adds to each player’s XP.",
    ),
    h("input", {
      id: "xpAmt",
      type: "number",
      inputmode: "numeric",
      min: 1,
      max: XP_MAX,
      placeholder: "XP",
      value: st.amt,
      oninput: (ev) => {
        st.amt = ev.target.value;
        label();
      },
    }),
    h(
      "div",
      { class: "seg", role: "group", "aria-label": "Each or split" },
      [
        [false, "Each player gets it"],
        [true, "Split between them"],
      ].map(([v, l]) =>
        h(
          "button",
          {
            type: "button",
            class: st.split === v ? "on" : "",
            "data-split": String(v),
            "aria-pressed": String(st.split === v),
            onclick: () => {
              st.split = v;
              refreshSheet();
            },
          },
          l,
        ),
      ),
    ),
    h("div", { class: "rest-who-head muted" }, "Who gets it"),
    whoTicks(st.pick, label),
    btn,
  );
  label();
  return wrap;
}
