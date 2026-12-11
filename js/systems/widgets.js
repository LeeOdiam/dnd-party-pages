/* Small UI pieces shared by the game panels (counters, boxes, amount input). */
import { condsOf } from "../combat/conditions.js";
import { W, quiet } from "../core/db.js";
import { h, toast } from "../core/dom.js";
import { phpOf } from "../core/state.js";
import { lifeSetHP, setLife } from "./hp.js";
import { SYS } from "./index.js";
import { setStats, stat } from "./stats.js";

/* ---------- small UI helpers ---------- */
// "Label 3 / 6 [−][+]" counter bound to stats/<uid>/<key>
export function counter(uid, key, label, opts = {}) {
  const v = stat(uid, key, opts.def || 0),
    max = opts.maxKey ? stat(uid, opts.maxKey, opts.maxDef || 0) : opts.max;
  const set = (n) => {
    n = Math.max(
      opts.min != null ? opts.min : 0,
      max != null && !opts.noCap ? Math.min(max, n) : n,
    );
    const o = { [key]: n };
    setStats(uid, o);
    if (opts.onChange) opts.onChange(n, v);
  };
  return h(
    "div",
    { class: "counter" },
    h("span", { class: "clabel" }, label),
    h(
      "button",
      {
        class: "cval",
        title: "Set",
        onclick: () => {
          const x = prompt(label, v);
          if (x !== null && x.trim() !== "" && Number.isFinite(+x))
            set(Math.round(+x));
        },
      },
      String(v) + (max != null && !opts.hideMax ? " / " + max : ""),
    ),
    h("button", { class: "iconbtn", onclick: () => set(v - 1) }, "−"),
    h("button", { class: "iconbtn", onclick: () => set(v + 1) }, "+"),
  );
}

export function boxes(total, marks) {
  // marks: array of 'x' | '/' | ''
  const b = h("span", { class: "boxes" });
  for (let i = 0; i < total; i++)
    b.append(
      h("i", {
        class:
          marks[i] === "x"
            ? "agg"
            : marks[i] === "/"
              ? "sup"
              : marks[i] === "m"
                ? "mark"
                : "",
      }),
    );
  return b;
}

export function amountRow(uid, buttons) {
  const id = "amt2-" + uid;
  const inp = h("input", {
    type: "number",
    inputmode: "numeric",
    placeholder: "Amount",
    "data-keep": id,
  });
  const val = () => Math.round(Number(inp.value));
  return h(
    "div",
    { style: "margin-top:8px" },
    inp,
    h(
      "div",
      { class: "actions" },
      ...buttons.map(([label, cls, fn]) =>
        h(
          "button",
          {
            class: cls,
            onclick: () => {
              const v = val();
              if (!(v > 0)) return toast("Enter an amount.");
              fn(v);
              inp.value = "";
            },
          },
          label,
        ),
      ),
    ),
  );
}

export function hpLine(uid, extra) {
  const hp = phpOf(uid);
  return h(
    "div",
    { class: "row", style: "justify-content:space-between;gap:8px" },
    h(
      "div",
      { style: "flex:1" },
      hp
        ? h(
            "span",
            { class: "life" },
            "❤️ " + hp.cur + " / " + hp.max + " " + SYS().hpName,
            hp.temp ? h("span", { class: "temp" }, " 🛡️+" + hp.temp) : null,
            extra || null,
          )
        : h(
            "span",
            { class: "muted", style: "font-size:13px" },
            SYS().hpName + " not tracked in the app",
          ),
    ),
    h(
      "button",
      {
        class: "btn-small btn-ghost",
        style: "flex:0 0 auto",
        onclick: () => lifeSetHP(uid),
      },
      hp ? "Edit " + SYS().hpName : "Track " + SYS().hpName,
    ),
  );
}

export const setHPDeath = (uid, hp, death, msg) => setLife(uid, hp, death, msg);

export function addCond(uid, id, v) {
  return W({ ["conds/p_" + uid + "/" + id]: v === undefined ? true : v }).catch(
    quiet,
  );
}

export function removeCond(uid, id) {
  if (condsOf("p_" + uid)[id])
    W({ ["conds/p_" + uid + "/" + id]: null }).catch(quiet);
}

// the character's level, in My character (games with levels: profile.level, unless their own panel shows it)
export function levelRow(uid) {
  const lv = SYS().level;
  if (!lv || lv.inPanel) return null;
  return counter(uid, "level", "⭐ Level", {
    min: 1,
    max: lv.max,
    def: 1,
    hideMax: true,
  });
}
