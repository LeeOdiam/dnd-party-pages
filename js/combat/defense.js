/* AC: the number an attack has to beat (Daggerheart: players' Evasion, adversaries' Difficulty). The game's
   profile names it (defense, see systems/index.js). It's shown beside the initiative number in the turn list.
   - Players: stats/<uid>/<key>, set in My character (or by the DM). Everyone at the table sees it.
   - Enemies: secrets/<code>/ac/<key>, DM-only. The DM shows it to players one enemy at a time (its HP sheet) or
     all at once (settings/enemyAC, which also covers enemies added or revealed later): that copies the number
     onto the enemy's public record as `ac`. */
import { WR, quiet } from "../core/db.js";
import { h, toast } from "../core/dom.js";
import { R, S, isDM, meUid, prof, sec } from "../core/state.js";
import { U } from "../core/undo.js";
import { SYS } from "../systems/index.js";
import { setStats, stat } from "../systems/stats.js";

export const defense = () => SYS().defense || null;

// a typed AC: a whole number from 0 to 99, else null
export function cleanAC(v) {
  if (v === "" || v == null) return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 99 ? n : null;
}

// a monster from the list (or one of the DM's own): its AC, or null
export function monsterAC(m) {
  const d = defense();
  if (!d || !m) return null;
  const f = m.fill || {};
  return cleanAC(f.ac != null ? f.ac : d.fromMonster && d.fromMonster(m));
}

export const enemyACOn = () => !!(R().settings || {}).enemyAC;
// what the DM knows, and what players have been shown
export const enemyAC = (key) => {
  const v = sec("ac")[key];
  return typeof v === "number" ? v : null;
};
export const shownAC = (key) => {
  const e = ((R().init || {}).enemies || {})[key];
  return e && typeof e.ac === "number" ? e.ac : null;
};
const inFight = (key) => !!((R().init || {}).enemies || {})[key];
const publicPath = (key) => "rooms/" + S.code + "/init/enemies/" + key + "/ac";

/* ---------- the badge beside the initiative number ---------- */
// e: a turn-list entry. Players' AC for everyone; an enemy's for the DM, and for players once it's shown.
export function defBadge(e, dm) {
  const d = defense();
  if (!d || !e || e.lair || e.bossSlow) return null;
  if (e.kind !== "enemy") {
    const v = stat(e.uid, d.key, null);
    return v == null ? null : badge(v, d.label);
  }
  const shown = typeof e.ac === "number" ? e.ac : null,
    v = dm ? enemyAC(e.key) : shown;
  if (v == null) return null;
  if (!dm) return badge(v, d.enemyLabel);
  return badge(
    v,
    d.enemyLabel,
    shown != null ? "players can see it" : "only you can see it",
    shown != null,
  );
}

function badge(v, label, note, shown) {
  return h(
    "span",
    {
      class: "defbadge" + (shown ? " shown" : ""),
      title: label + " " + v + (note ? " (" + note + ")" : ""),
    },
    "🛡 " + v,
  );
}

/* ---------- players: My character (and the DM's sheet for each player) ---------- */
export function defenseRow(uid) {
  const d = defense();
  if (!d) return null;
  const v = stat(uid, d.key, null);
  return h(
    "div",
    { class: "row defrow", style: "margin-top:8px;gap:8px" },
    h(
      "span",
      { class: "life", style: "flex:1" },
      "🛡 " + d.label + ": " + (v == null ? "not set" : v),
    ),
    isDM() || uid === meUid()
      ? h(
          "button",
          {
            class: "btn-small btn-ghost",
            style: "flex:0 0 auto",
            onclick: () => askPlayerDefense(uid),
          },
          v == null ? "Set " + d.label : "Edit " + d.label,
        )
      : null,
  );
}

export function askPlayerDefense(uid) {
  const d = defense();
  if (!d) return;
  const x = prompt(
    d.label + " for " + prof(uid).name + " (leave empty to clear it)",
    stat(uid, d.key, ""),
  );
  if (x === null) return;
  if (!x.trim()) return setStats(uid, { [d.key]: null });
  const n = cleanAC(x);
  if (n == null) return toast(d.label + " should be a number from 0 to 99.");
  setStats(uid, { [d.key]: n });
}

/* ---------- enemies: the DM's HP sheet ---------- */
export function enemyACPanel(key) {
  const d = defense();
  if (!d) return null;
  const v = enemyAC(key),
    shown = shownAC(key) != null,
    visible = inFight(key);
  const inp = h("input", {
    type: "number",
    inputmode: "numeric",
    placeholder: d.enemyLabel,
    value: v == null ? "" : String(v),
    "data-keep": "enemy-ac",
    class: "enemy-ac",
  });
  inp.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      setEnemyAC(key, inp.value);
    }
  });
  return h(
    "div",
    { class: "acbox" },
    h(
      "div",
      { class: "row", style: "gap:8px" },
      h(
        "b",
        { style: "flex:1;font-size:14px" },
        "🛡 " +
          d.enemyLabel +
          ": " +
          (v == null ? "not set" : v) +
          (v == null || !visible
            ? ""
            : shown
              ? " · players see it"
              : " · only you see it"),
      ),
      visible && v != null
        ? h(
            "button",
            {
              class: "btn-small" + (shown ? "" : " btn-gold"),
              style: "flex:0 0 auto",
              onclick: () => toggleShowAC(key),
            },
            shown ? "🙈 Hide from players" : "👁 Show players",
          )
        : null,
    ),
    h(
      "div",
      { class: "row", style: "margin-top:6px" },
      inp,
      h(
        "button",
        {
          class: "btn-small",
          style: "flex:0 0 auto",
          onclick: () => setEnemyAC(key, inp.value),
        },
        "Set " + d.enemyLabel,
      ),
    ),
  );
}

// while players see it (that enemy's, or every enemy's), a change shows straight away
export const setEnemyAC = U(
  () => "Set " + ((defense() || {}).enemyLabel || "AC"),
  (key, raw) => {
    const d = defense();
    if (!d) return;
    const empty = !String(raw == null ? "" : raw).trim(),
      n = empty ? null : cleanAC(raw);
    if (!empty && n == null)
      return toast(d.enemyLabel + " should be a number from 0 to 99.");
    const upd = { ["secrets/" + S.code + "/ac/" + key]: n };
    if (inFight(key) && (shownAC(key) != null || enemyACOn()))
      upd[publicPath(key)] = n;
    WR(upd)
      .then(() =>
        toast(n == null ? d.enemyLabel + " cleared" : d.enemyLabel + " " + n),
      )
      .catch(quiet);
  },
);

export const toggleShowAC = U(
  (key) =>
    (shownAC(key) != null ? "Hide " : "Show ") +
    ((defense() || {}).enemyLabel || "AC"),
  (key) => {
    const d = defense(),
      v = enemyAC(key),
      showing = shownAC(key) != null;
    if (!d || !inFight(key) || (!showing && v == null)) return;
    WR({ [publicPath(key)]: showing ? null : v })
      .then(() =>
        toast(
          showing
            ? "Players no longer see its " + d.enemyLabel
            : "Players now see its " + d.enemyLabel + ": " + v,
        ),
      )
      .catch(quiet);
  },
);

// the DM's switch: every enemy's AC for players, including enemies added or revealed while it's on
export const toggleEnemyAC = U("Enemy AC for players", () => {
  const d = defense();
  if (!d) return;
  const on = !enemyACOn(),
    upd = { ["rooms/" + S.code + "/settings/enemyAC"]: on || null };
  for (const k of Object.keys((R().init || {}).enemies || {})) {
    const v = enemyAC(k);
    upd[publicPath(k)] = on && v != null ? v : null;
  }
  WR(upd)
    .then(() =>
      toast(
        on
          ? "Players now see every enemy's " + d.enemyLabel
          : "Enemy " + d.enemyLabel + " hidden from players",
      ),
    )
    .catch(quiet);
});

// for addGroup and reveal (enemies.js): the record players see gets the AC while the switch is on
export function acForRecord(v) {
  return enemyACOn() && v != null ? v : null;
}
