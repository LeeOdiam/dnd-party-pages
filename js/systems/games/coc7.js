/* Call of Cthulhu 7e: major wounds, dying, Sanity. */
import { h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { deathOf, phpOf, prof } from "../../core/state.js";
import { hpObj, setLife } from "../hp.js";
import {
  deadBox,
  downText,
  genericPhrase,
  hpSummary,
  lifeLabel,
  standardPanel,
} from "../life.js";
import { C, setStats, stat } from "../stats.js";
import { addCond, amountRow, counter, hpLine, removeCond } from "../widgets.js";

/* ---------- Call of Cthulhu 7e: major wounds, dying, Sanity ---------- */
export function cocDamage(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Already dead.");
  if (!hp) return toast("Track HP first.");
  if (amt >= hp.max)
    return setLife(
      uid,
      hpObj(0, hp.max, 0),
      { dead: true },
      "A single wound of " + amt + " (max HP " + hp.max + "): killed outright.",
    );
  const major = d.major || amt >= Math.ceil(hp.max / 2);
  const cur = Math.max(0, hp.cur - amt);
  const death = {};
  if (major) death.major = true;
  if (cur === 0 && major) death.dying = true;
  let msg =
    !d.major && major
      ? "Major wound! Make a CON roll or fall unconscious."
      : null;
  if (cur === 0 && major)
    msg =
      "At 0 HP with a major wound: dying. CON roll at the end of each round.";
  else if (cur === 0) {
    msg = "At 0 HP: unconscious (no major wound, so not dying).";
    addCond(uid, "unconscious");
  }
  setLife(uid, hpObj(cur, hp.max, 0), death.major ? death : undefined, msg);
}

export function cocHeal(uid, amt) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  if (d.dead) return toast("Dead.");
  const cur = Math.min(hp.max, hp.cur + amt);
  const major = d.major && cur < Math.ceil(hp.max / 2);
  if (hp.cur === 0 && cur > 0) removeCond(uid, "unconscious");
  setLife(
    uid,
    hpObj(cur, hp.max, 0),
    major ? { major: true } : null,
    d.major && !major ? "Major wound healed." : null,
  );
}

export function cocLoseSan(uid, amt) {
  const san = stat(uid, "san", 0),
    left = Math.max(0, san - amt);
  setStats(uid, { san: left });
  const tips = [];
  if (amt >= 5)
    tips.push(
      "5+ Sanity lost at once: make an INT roll. If it succeeds, temporary insanity (and a bout of madness).",
    );
  if (left === 0) tips.push("Sanity 0: permanently insane.");
  logEvent("🌀 " + prof(uid).name + " lost " + amt + " Sanity");
  toast(tips.join(" ") || "Lost " + amt + " Sanity.");
}

export function cocPanel(uid, wrap) {
  const hp = phpOf(uid),
    d = deathOf(uid) || {};
  wrap.append(
    hpLine(
      uid,
      d.major ? h("span", { class: "life bad" }, " 🩸 Major wound") : null,
    ),
  );
  if (d.dead) return deadBox(uid, wrap, true);
  if (d.dying)
    wrap.append(
      h(
        "div",
        { class: "deathbox" },
        h("b", {}, "💀 Dying"),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Make a CON roll at the end of each round. One failure and the investigator dies. First Aid can stabilise them.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small btn-green",
              onclick: () =>
                logEvent("🎲 " + prof(uid).name + " passed a CON roll"),
            },
            "✔ Passed CON roll",
          ),
          h(
            "button",
            {
              class: "btn-small btn-red",
              onclick: () =>
                setLife(
                  uid,
                  undefined,
                  { dead: true, major: true },
                  "Failed CON roll: dead.",
                ),
            },
            "✖ Failed CON roll",
          ),
          h(
            "button",
            {
              class: "btn-small",
              onclick: () =>
                setLife(
                  uid,
                  hpObj(1, hp.max, 0),
                  { major: true },
                  "First Aid: stabilised at 1 HP.",
                ),
            },
            "First Aid worked",
          ),
        ),
      ),
    );
  else if (d.major && hp && hp.cur > 0)
    wrap.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: () => addCond(uid, "unconscious"),
          },
          "Failed CON roll: unconscious",
        ),
      ),
    );
  if (hp)
    wrap.append(
      amountRow(uid, [
        ["Damage", "btn-red", (v) => cocDamage(uid, v)],
        ["Heal", "btn-green", (v) => cocHeal(uid, v)],
      ]),
    );
  wrap.append(
    counter(uid, "san", "🌀 Sanity", { max: 99, hideMax: true }),
    amountRow(uid + "s", [["Lose Sanity", "", (v) => cocLoseSan(uid, v)]]),
    counter(uid, "luck", "🍀 Luck", { max: 99, hideMax: true }),
    counter(uid, "mp", "✨ Magic points", { max: 99, hideMax: true }),
  );
}

export const coc7 = {
  id: "coc7",
  name: "Call of Cthulhu 7e",
  gm: "Keeper",
  turn: "stat",
  hpName: "HP",
  sheet: [
    { id: "hp", label: "Max HP", kind: "php", min: 1, max: 999 },
    { id: "san", label: "Sanity", kind: "stat", key: "san", min: 0, max: 99 },
    { id: "luck", label: "Luck", kind: "stat", key: "luck", min: 0, max: 99 },
    {
      id: "mp",
      label: "Magic points",
      kind: "stat",
      key: "mp",
      min: 0,
      max: 99,
    },
  ],
  initLabel: "DEX",
  features: {},
  conds: [
    C("unconscious", "💤", "Unconscious", "Out of action."),
    C("prone", "🛌", "Prone", "On the ground."),
    C(
      "bout",
      "🌀",
      "Bout of madness",
      "Lasts a few rounds; the Keeper takes control of the reaction.",
    ),
    C(
      "temp_insane",
      "😵",
      "Temporary insanity",
      "Lasts hours; prone to more bouts and delusions.",
    ),
    C(
      "indef_insane",
      "🏚️",
      "Indefinite insanity",
      "Lasts months; needs treatment.",
    ),
    C(
      "phobia",
      "😨",
      "Phobia",
      "An irrational fear picked up from an encounter.",
    ),
    C("mania", "🤪", "Mania", "A compulsion picked up from an encounter."),
  ],
  health: {
    state: (uid) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid);
      return d.dead
        ? "dead"
        : d.dying
          ? "dying"
          : hp && hp.cur <= 0
            ? "stable"
            : "ok";
    },
    summary: (uid, showHP) => {
      const d = deathOf(uid) || {},
        hp = phpOf(uid),
        st = coc7.health.state(uid);
      if (st === "dead") return lifeLabel("💀 Dead", true);
      if (st === "dying")
        return lifeLabel("💀 Dying (CON roll each round)", true);
      if (st === "stable") return lifeLabel("💤 Unconscious");
      if (d.major)
        return lifeLabel(
          "🩸 Major wound" +
            (showHP && hp ? " · " + hp.cur + "/" + hp.max : ""),
          true,
        );
      return hpSummary(uid, showHP);
    },
    panel: (uid) => standardPanel(uid, cocPanel),
    phrase: genericPhrase,
    turnBanner: (st) =>
      downText(st, {
        dying: "💀 You\u2019re dying: CON roll at the end of the round",
      }),
  },
};
