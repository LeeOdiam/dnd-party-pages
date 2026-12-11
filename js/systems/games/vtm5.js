/* Vampire: The Masquerade 5e: superficial / aggravated trackers. */
import { h, toast } from "../../core/dom.js";
import { deathOf } from "../../core/state.js";
import { setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, setStats, stat } from "../stats.js";
import { amountRow, boxes, counter } from "../widgets.js";

/* ---------- Vampire: superficial / aggravated trackers ---------- */
export function vtmTrack(uid, pre) {
  return {
    max: stat(uid, pre + "Max", 0),
    sup: stat(uid, pre + "Sup", 0),
    agg: stat(uid, pre + "Agg", 0),
  };
}

export function vtmMarks(t) {
  const m = [];
  for (let i = 0; i < t.agg; i++) m.push("x");
  for (let i = 0; i < t.sup; i++) m.push("/");
  return m;
}

export function vtmDamage(uid, pre, amt, type) {
  const t = vtmTrack(uid, pre);
  if (!t.max) return toast("Set the tracker size first.");
  const pts = type === "sup" ? Math.ceil(amt / 2) : amt;
  let { sup, agg } = t;
  for (let i = 0; i < pts; i++) {
    if (sup + agg < t.max) {
      if (type === "sup") sup++;
      else agg++;
    } else if (sup > 0) {
      sup--;
      agg++;
    } // impaired: each new point turns a / into an X
    else break;
  }
  const o = { [pre + "Sup"]: sup, [pre + "Agg"]: agg };
  const notes = [
    type === "sup"
      ? "Superficial " + amt + " halved to " + pts + "."
      : pts + " aggravated.",
  ];
  if (sup + agg >= t.max && t.sup + t.agg < t.max)
    notes.push((pre === "hp" ? "Health" : "Willpower") + " full: Impaired.");
  if (pre === "hp" && agg >= t.max) {
    const mortal = stat(uid, "mortal", 0);
    setLife(uid, undefined, mortal ? { dead: true } : { torpor: true }, null);
    notes.push(
      mortal
        ? "Health full of aggravated damage: dead."
        : "Health full of aggravated damage: torpor.",
    );
  }
  if (pre === "wp" && agg >= t.max)
    notes.push("Willpower full of aggravated damage: they break down.");
  setStats(uid, o, notes.join(" "));
}

export function vtmHeal(uid, pre, type) {
  const t = vtmTrack(uid, pre);
  if (type === "sup" && t.sup)
    setStats(
      uid,
      { [pre + "Sup"]: t.sup - 1 },
      pre === "hp"
        ? "Healed 1 superficial (a vampire makes a Rouse check)."
        : null,
    );
  if (type === "agg" && t.agg) {
    setStats(uid, { [pre + "Agg"]: t.agg - 1 });
    if (pre === "hp" && (deathOf(uid) || {}).torpor)
      setLife(uid, undefined, null, null);
  }
}

export function vtmTrackUI(uid, pre, label) {
  const t = vtmTrack(uid, pre);
  const box = h(
    "div",
    { class: "cond", style: "margin-top:8px" },
    h(
      "div",
      { class: "row" },
      h(
        "b",
        { style: "flex:1" },
        label + (t.max && t.sup + t.agg >= t.max ? "  · Impaired" : ""),
      ),
      boxes(t.max, vtmMarks(t)),
    ),
    counter(uid, pre + "Max", "Tracker size", { max: 15, hideMax: true }),
    amountRow(uid + pre, [
      ["/ Superficial", "", (v) => vtmDamage(uid, pre, v, "sup")],
      ["X Aggravated", "btn-red", (v) => vtmDamage(uid, pre, v, "agg")],
    ]),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "btn-small", onclick: () => vtmHeal(uid, pre, "sup") },
        "Heal 1 /",
      ),
      h(
        "button",
        { class: "btn-small", onclick: () => vtmHeal(uid, pre, "agg") },
        "Heal 1 X",
      ),
    ),
  );
  return box;
}

export function vtmPanel(uid, wrap) {
  const d = deathOf(uid) || {};
  if (d.dead) return deadBox(uid, wrap);
  if (d.torpor)
    wrap.append(
      h(
        "div",
        { class: "deathbox stable" },
        h("b", {}, "⚰️ Torpor"),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Health is full of aggravated damage. Heal aggravated damage to wake.",
        ),
      ),
    );
  wrap.append(
    vtmTrackUI(uid, "hp", "❤️ Health"),
    vtmTrackUI(uid, "wp", "🧠 Willpower"),
    counter(uid, "hunger", "🩸 Hunger", { max: 5 }),
    counter(uid, "humanity", "🕊️ Humanity", { max: 10, def: 7 }),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          class: "btn-small btn-ghost",
          onclick: () =>
            setStats(uid, { mortal: stat(uid, "mortal", 0) ? 0 : 1 }),
        },
        stat(uid, "mortal", 0)
          ? "🧍 Mortal (tap for vampire)"
          : "🧛 Vampire (tap for mortal)",
      ),
    ),
  );
}

export const vtm5 = {
  id: "vtm5",
  name: "Vampire: The Masquerade 5e",
  gm: "Storyteller",
  turn: "declare",
  hpName: "Health",
  sheet: [
    {
      id: "hpMax",
      label: "Health boxes",
      kind: "stat",
      key: "hpMax",
      min: 1,
      max: 20,
    },
    {
      id: "wpMax",
      label: "Willpower boxes",
      kind: "stat",
      key: "wpMax",
      min: 1,
      max: 20,
    },
    {
      id: "humanity",
      label: "Humanity",
      kind: "stat",
      key: "humanity",
      min: 0,
      max: 10,
    },
  ],
  initLabel: "Action",
  features: {},
  conds: [
    C("frenzy", "😡", "Frenzy", "The Beast takes over."),
    C(
      "terror_frenzy",
      "😱",
      "Terror frenzy",
      "Fleeing in blind panic (Rötschreck).",
    ),
    C("compulsion", "🌀", "Compulsion", "A clan compulsion is in effect."),
    C("staked", "🪵", "Staked", "Paralysed until the stake is removed."),
    C("blood_bound", "🩸", "Blood bound", "Bound to another vampire."),
  ],
  health: {
    state: (uid) => {
      const d = deathOf(uid) || {};
      return d.dead ? "dead" : d.torpor ? "stable" : "ok";
    },
    summary: (uid, showHP) => {
      const st = vtm5.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "stable") return lifeLabel("⚰️ Torpor", true);
      const t = vtmTrack(uid, "hp"),
        imp = t.max && t.sup + t.agg >= t.max;
      if (showHP && t.max)
        return h(
          "span",
          { class: "life" + (imp ? " bad" : "") },
          imp ? "Impaired " : "Health ",
          boxes(t.max, vtmMarks(t)),
          stat(uid, "hunger", 0) ? " 🩸" + stat(uid, "hunger", 0) : "",
        );
      if (imp) return lifeLabel("🩸 Impaired", true);
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, vtmPanel),
    phrase: genericPhrase,
    turnBanner: (st) => downText(st, { stable: "⚰️ You\u2019re in torpor" }),
    enemyHP: {
      help: () => "\nSuperficial damage (halved): s6",
      // in the DM's HP sheet: superficial damage, halved
      panel: (hp, run, amount) =>
        hp
          ? h(
              "button",
              {
                class: "btn-small",
                style: "width:100%;margin-top:6px",
                onclick: () => {
                  const n = amount();
                  if (!(n > 0)) return toast("Enter an amount.");
                  run("s" + n);
                },
              },
              "Superficial (halved)",
            )
          : null,
      parse(t, hp) {
        const m = t.match(/^s(\d+)$/);
        if (!m) return null;
        if (!hp) return { error: "Set HP first (e.g. =7)." };
        const pts = Math.ceil(+m[1] / 2);
        return {
          cur: hp.cur - pts,
          dmg: pts,
          note: "Superficial " + m[1] + " halved to " + pts + ".",
        };
      },
    },
  },
};
