/* Passive scores (D&D: Perception, Insight, Investigation; the game's profile lists them: passives) and the
   DM's quiet check against them.
   - Players enter theirs in My character (the DM can change them too). They're private: private/<code>/<uid>/<id>,
     which only that player and the DM can read (see core/schema.js), watched in rooms/room.js (S.priv).
   - The DM's check runs only on the DM's phone: it writes nothing and logs nothing, so players' phones show
     nothing and no one is tipped off that there was something to notice. */
import { WR, quiet } from "../core/db.js";
import { h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { privatePath } from "../core/schema.js";
import { S, inUids, isDM, meUid, prof } from "../core/state.js";
import { SYS, gm } from "../systems/index.js";
import { lifeState } from "../systems/life.js";

export const passiveList = () => SYS().passives || null;
export const privateOf = (uid) => (S.priv || {})[uid] || {};
export function passiveOf(uid, id) {
  const v = privateOf(uid)[id];
  return typeof v === "number" ? v : null;
}

/* ---------- My character (and the DM's sheet for each player) ---------- */
export function passivesRow(uid) {
  const list = passiveList();
  if (!list || !(isDM() || uid === meUid())) return null;
  const self = uid === meUid();
  return h(
    "div",
    { class: "passives", style: "margin-top:8px" },
    h(
      "div",
      { class: "muted", style: "font-size:12px" },
      "Passive scores · only " +
        (self ? "you" : prof(uid).name) +
        " and the " +
        gm() +
        " see these",
    ),
    h(
      "div",
      { class: "passive-grid" },
      list.map((p) => {
        const v = passiveOf(uid, p.id);
        return h(
          "button",
          {
            class: v == null ? "btn-ghost" : "",
            title: "Passive " + p.name + ": tap to change",
            onclick: () => askPassive(uid, p),
          },
          h("small", {}, p.icon + " " + p.name),
          h("b", {}, v == null ? "–" : String(v)),
        );
      }),
    ),
  );
}

export function askPassive(uid, p) {
  const v = passiveOf(uid, p.id);
  const x = prompt(
    "Passive " +
      p.name +
      " for " +
      prof(uid).name +
      " (leave empty to clear it)",
    v == null ? "" : v,
  );
  if (x === null) return;
  const n = Math.round(Number(x));
  if (x.trim() && !(Number.isFinite(n) && n >= 0 && n <= 99))
    return toast("Passive " + p.name + " should be a number from 0 to 99.");
  WR({ [privatePath(S.code, uid) + "/" + p.id]: x.trim() ? n : null }).catch(
    quiet,
  );
}

/* ---------- the DM's check ---------- */
let skill = null, // the passive being checked
  dc = ""; // the DC typed in
// advantage (+5) or disadvantage (−5) for one player's passive, e.g. dim light: "<uid>:<id>" -> 5 | -5
const adv = {};
const ADV_NEXT = { 0: 5, 5: -5, "-5": 0 };

export function openPassiveCheck() {
  dc = "";
  openSheet("👁 Passive check", passiveSheet);
  setTimeout(() => {
    const i = document.querySelector("#sheetBody .passive-dc");
    if (i) i.focus();
  }, 60);
}

// who passes: [{ uid, base, adv, total, result: 'pass' | 'fail' | 'out' | 'unset' | 'nodc' }]
export function passiveResults(id, target) {
  const dm = S.meta && S.meta.dm;
  return inUids()
    .filter((u) => u !== dm && lifeState(u) !== "dead")
    .map((uid) => {
      const base = passiveOf(uid, id),
        a = adv[uid + ":" + id] || 0,
        total = base == null ? null : base + a;
      const result =
        lifeState(uid) !== "ok"
          ? "out" // unconscious: notices nothing
          : base == null
            ? "unset"
            : target == null
              ? "nodc"
              : total >= target
                ? "pass"
                : "fail";
      return { uid, base, adv: a, total, result };
    });
}

export function passiveSheet() {
  const list = passiveList() || [],
    wrap = h("div");
  if (!list.length) return wrap;
  if (!list.some((p) => p.id === skill)) skill = list[0].id;
  const p = list.find((x) => x.id === skill);
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Only you see this. Nothing is saved or logged, and players' phones show nothing.",
    ),
    h(
      "div",
      { class: "actions" },
      list.map((x) =>
        h(
          "button",
          {
            class: "btn-small" + (x.id === skill ? " btn-gold" : ""),
            onclick: () => {
              skill = x.id;
              refreshSheet();
            },
          },
          x.icon + " " + x.name,
        ),
      ),
    ),
  );
  const inp = h("input", {
    type: "number",
    inputmode: "numeric",
    placeholder: "DC, e.g. 15",
    class: "passive-dc",
    "data-keep": "passive-dc",
  });
  inp.addEventListener("input", () => {
    dc = inp.value;
    refreshSheet();
  });
  wrap.append(
    h(
      "div",
      { class: "row", style: "margin-top:8px;gap:8px" },
      h("b", { style: "flex:0 0 auto" }, "Passive " + p.name + " DC"),
      inp,
    ),
  );
  const n = Math.round(Number(dc)),
    target = String(dc).trim() !== "" && Number.isFinite(n) ? n : null;
  const res = passiveResults(skill, target);
  const names = (r) =>
    res
      .filter((x) => x.result === r)
      .map((x) => prof(x.uid).name)
      .join(", ");
  if (target != null && res.length)
    wrap.append(
      h(
        "div",
        { class: "passive-summary", style: "margin-top:10px" },
        names("pass")
          ? h("div", { class: "pass" }, "✅ Notices it: " + names("pass"))
          : h("div", {}, "✅ Nobody notices it"),
        names("fail") || names("out")
          ? h(
              "div",
              { class: "fail" },
              "❌ Misses it: " +
                [names("fail"), names("out")].filter(Boolean).join(", "),
            )
          : null,
        names("unset")
          ? h(
              "div",
              { class: "muted" },
              "❔ No passive " + p.name + " yet: " + names("unset"),
            )
          : null,
      ),
    );
  if (!res.length)
    wrap.append(h("div", { class: "empty" }, "No players in the room yet."));
  const icon = { pass: "✅", fail: "❌", out: "💤", unset: "❔", nodc: "" };
  res.forEach((r) => {
    const key = r.uid + ":" + skill;
    wrap.append(
      h(
        "div",
        { class: "item passive-row " + r.result, style: "margin-top:6px" },
        h(
          "div",
          { class: "name" },
          prof(r.uid).name,
          h(
            "span",
            { class: "life" },
            r.result === "out"
              ? "unconscious"
              : r.base == null
                ? "not entered"
                : r.adv
                  ? r.base + (r.adv > 0 ? " + 5" : " − 5") + " = " + r.total
                  : String(r.base),
          ),
        ),
        h(
          "button",
          {
            class: "btn-small" + (r.adv ? " btn-gold" : " btn-ghost"),
            style: "flex:0 0 auto",
            title: "Advantage (+5) or disadvantage (−5) on this passive",
            onclick: () => {
              adv[key] = ADV_NEXT[adv[key] || 0];
              refreshSheet();
            },
          },
          r.adv > 0 ? "+5 adv" : r.adv < 0 ? "−5 dis" : "±0",
        ),
        h("div", { class: "roll" }, icon[r.result]),
      ),
    );
  });
  return wrap;
}
