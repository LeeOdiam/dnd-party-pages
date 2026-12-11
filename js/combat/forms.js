/* The DM's sheet for one enemy (tap its picture, or its 🔄 button):
   - what players see: its name, or "Unknown" until the DM reveals what it is
   - changing its form mid-fight: a werewolf turning into a wolf (the same creature, so it keeps its HP),
     a boss's next phase (Daggerheart: a new stat block with fresh HP), or anything else in the monster
     list (polymorph, wild shape) */
import {
  bestiaryReady,
  lookupGame,
  monsterOfKey,
  saveRef,
  searchBestiary,
} from "./bestiary.js";
import { enemyACOn, monsterAC, shownAC } from "./defense.js";
import { enemyNames, rollHP } from "./enemies.js";
import { lookUpd } from "./enemy-hp.js";
import { style } from "./styles/index.js";
import { WR, quiet } from "../core/db.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { PUBLIC_UNKNOWN, R, S, dmView, maskOf } from "../core/state.js";
import { U } from "../core/undo.js";
import { cleanName } from "../core/util.js";

const formsOf = (data, m) =>
  m && m.forms
    ? m.forms.map((id) => data.list.find((e) => e.id === id)).filter(Boolean)
    : [];

// what the DM sees (an Unknown enemy's real name), or null once it's gone
const enemyByKey = (key) => {
  const v = ((R().init || {}).enemies || {})[key] || (S.secrets || {})[key];
  return v ? dmView({ key, ...v }) : null;
};
const isHidden = (key) => !((R().init || {}).enemies || {})[key];
const recordPath = (key) =>
  (isHidden(key)
    ? "secrets/" + S.code + "/enemies/"
    : "rooms/" + S.code + "/init/enemies/") + key;

// what players see for an Unknown enemy: "Hooded figure" instead of "Unknown 1"
export const renameUnknown = U("Rename", (key) => {
  const e = enemyByKey(key);
  if (!e || !e.shownAs) return;
  const v = prompt(
    "What should players see instead of the real name?",
    e.shownAs,
  );
  const name = cleanName(v);
  if (!name || name === e.shownAs) return;
  WR({ [recordPath(key) + "/name"]: name })
    .then(() => toast("Players now see " + name))
    .catch(quiet);
});

export const openForms = (e) =>
  openSheet(dmView(e).name, () => formSheet(e.key));

/* Players see "Unknown N" with a ❓; the real name and picture move to the DM-only masks.
   Revealing puts them back where players can see them. */
export const toggleUnknown = U(
  (key) => (maskOf(key) ? "Reveal what it is" : "Make it Unknown"),
  (key, alias) => {
    const e = enemyByKey(key);
    if (!e) return;
    const path = recordPath(key),
      mask = "secrets/" + S.code + "/masks/" + key;
    if (e.shownAs) {
      WR({
        [path + "/name"]: e.name,
        [path + "/emoji"]: e.emoji,
        [mask]: null,
      })
        .then(() => {
          toast("Players now see " + e.name);
          if (!isHidden(key))
            logEvent("🎭 " + e.shownAs + " turns out to be " + e.name);
        })
        .catch(quiet);
    } else {
      const shown = enemyNames(
        cleanName(alias) || PUBLIC_UNKNOWN.name,
        1,
        {},
        true,
      )[0];
      WR({
        [path + "/name"]: shown,
        [path + "/emoji"]: PUBLIC_UNKNOWN.emoji,
        [mask]: { name: e.name, emoji: e.emoji },
      })
        .then(() => toast("Players now see " + shown))
        .catch(quiet);
    }
  },
);

// on the DM's enemy row, when its monster has other forms or a next phase
export function formButton(e) {
  const r = bestiaryReady(lookupGame());
  const m = r && monsterOfKey(e.key, e.name);
  if (!m || !formsOf(r.data, m).length) return null;
  return h(
    "button",
    { class: "formbtn", title: "Change form", onclick: () => openForms(e) },
    m.formHP === "new" ? "🔄 Next phase" : "🔄 Change form",
  );
}

function option(key, to, mode, hp) {
  const f = to.fill || {};
  const what =
    mode === "keep" && hp
      ? "keeps HP " + hp.cur + " / " + hp.max
      : "new HP " + f.hp + (f.thr ? " (" + f.thr.join("/") + ")" : "");
  return h(
    "div",
    {
      class: "lookup-item",
      role: "button",
      onclick: () => changeForm(key, to, mode),
    },
    h("span", { class: "lookup-emoji" }, f.emoji || "👹"),
    h(
      "span",
      { class: "lookup-text" },
      h("span", { class: "lookup-name" }, to.name),
      h("span", { class: "lookup-meta" }, to.meta + " · " + what),
    ),
  );
}

export function formSheet(key) {
  const wrap = h("div"),
    e = enemyByKey(key);
  if (!e) {
    setTimeout(closeSheet); // removed from the fight meanwhile
    return wrap;
  }
  // what players see: works without the monster list too
  const alias = h("input", {
    maxlength: "16",
    autocomplete: "off",
    placeholder: PUBLIC_UNKNOWN.name,
    "data-keep": "alias",
    title: "What players see instead of the real name",
  });
  wrap.append(
    e.shownAs
      ? h(
          "div",
          { class: "row", style: "margin-bottom:10px" },
          h(
            "span",
            { class: "muted", style: "font-size:13px" },
            "Players see “" + e.shownAs + "” " + PUBLIC_UNKNOWN.emoji,
          ),
          h(
            "button",
            {
              class: "btn-small",
              style: "flex:0 0 auto",
              title: "Change what players see",
              onclick: () => renameUnknown(key),
            },
            "✎",
          ),
          h(
            "button",
            {
              class: "btn-small btn-gold",
              style: "flex:0 0 auto",
              onclick: () => toggleUnknown(key),
            },
            "👀 Reveal what it is",
          ),
        )
      : h(
          "div",
          { class: "row", style: "margin-bottom:10px" },
          alias,
          h(
            "button",
            {
              class: "btn-small",
              style: "flex:0 0 auto",
              onclick: () => toggleUnknown(key, alias.value),
            },
            "🎭 Make it Unknown",
          ),
        ),
  );
  const r = bestiaryReady(lookupGame(), refreshSheet);
  if (!r) {
    wrap.append(
      h("p", { class: "muted" }, "Loading the monster list (to change form)…"),
    );
    return wrap;
  }
  const { data, index } = r,
    m = monsterOfKey(key, e.name),
    hp = (S.hp || {})[key];
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      (m ? "Now: " + m.name : "Not a monster from the list") +
        (hp ? " · HP " + hp.cur + " / " + hp.max : ""),
    ),
  );
  const forms = formsOf(data, m);
  if (forms.length) {
    const mode = m.formHP === "new" ? "new" : "keep";
    wrap.append(
      h("label", {}, mode === "new" ? "Next phase" : "Its other forms"),
      h(
        "div",
        { class: "lookup-list" },
        forms.map((f) => option(key, f, mode, hp)),
      ),
    );
  }
  // anything else from the list: polymorph, wild shape, a surprise
  const q = h("input", {
    placeholder: "Search monsters (e.g. Brown Bear)",
    autocomplete: "off",
    "data-keep": "form-q",
  });
  const res = h("div", { class: "lookup-list" });
  const show = () =>
    res.replaceChildren(
      ...(q.value.trim().length < 2
        ? []
        : searchBestiary(data, index, q.value)
            .slice(0, 8)
            .map((f) => option(key, f, "new", hp))),
    );
  q.addEventListener("input", show);
  setTimeout(show); // after the sheet puts back what was typed (keepRebuild)
  wrap.append(
    h("label", {}, forms.length ? "Or something else" : "Turn it into"),
    q,
    res,
  );
  return wrap;
}

/* mode "keep": same creature, HP carries over. "new": the new form's own HP (rolled) and thresholds.
   A monster's name follows the form (keeping its number); a name the DM made up stays. */
export const changeForm = U("Change form", (key, to, mode) => {
  const e = enemyByKey(key);
  if (!e) return;
  const from = monsterOfKey(key, e.name);
  // an Unknown enemy changes behind its mask: players still see "Unknown N"
  const hidden = isHidden(key) || !!e.shownAs;
  const base = e.shownAs
    ? "secrets/" + S.code + "/masks/" + key
    : recordPath(key);
  const f = to.fill || {},
    num = (e.name.match(/ (\d+)$/) || [])[1],
    short = to.short || to.name;
  const name = !from ? e.name : num ? short.slice(0, 13) + " " + num : short;
  const upd = { [base + "/name"]: name };
  if (to.id) saveRef(key, lookupGame() + ":" + to.id);
  if (f.emoji) upd[base + "/emoji"] = f.emoji;
  if ((style().enemyForm || {}).rel)
    upd[recordPath(key) + "/rel"] = f.rel >= 2 ? Math.min(9, f.rel) : null;
  // its AC follows the form; players see the new one if they could see the old one (or every enemy's)
  const ac = monsterAC(to);
  if (ac != null) {
    upd["secrets/" + S.code + "/ac/" + key] = ac;
    if (!isHidden(key) && (shownAC(key) != null || enemyACOn()))
      upd["rooms/" + S.code + "/init/enemies/" + key + "/ac"] = ac;
  }
  const hp = (S.hp || {})[key];
  let note = "";
  if (mode === "new" || !hp) {
    const roll = rollHP(String(f.hp == null ? "" : f.hp)),
      n = roll && roll();
    if (n) {
      const o = { cur: n, max: n };
      if (f.thr) Object.assign(o, { major: f.thr[0], severe: f.thr[1] });
      upd["secrets/" + S.code + "/hp/" + key] = o;
      lookUpd(key, o, upd);
      note = " · HP " + n;
    }
  }
  WR(upd)
    .then(() => {
      closeSheet();
      toast(
        (name === e.name ? e.name + " changes form" : e.name + " → " + name) +
          note,
      );
      if (!hidden)
        logEvent(
          "🔄 " +
            e.name +
            (name === e.name ? " changes form" : " becomes " + name),
        );
    })
    .catch(quiet);
});
