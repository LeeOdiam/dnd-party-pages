/* Conditions, timers, concentration, reactions and legendary actions. */
import { initList } from "../combat/order.js";
import { W, quiet } from "../core/db.js";
import { h, openSheet, toast } from "../core/dom.js";
import { logEvent } from "../core/log.js";
import {
  R,
  app,
  entityName,
  isDM,
  isHiddenEnemy,
  meUid,
} from "../core/state.js";
import { U } from "../core/undo.js";
import { randKey } from "../core/util.js";
import { feature, sysConds } from "../systems/index.js";

export const condInfo = (id, v) =>
  sysConds().find((c) => c.id === id) ||
  (id.startsWith("x_")
    ? {
        id,
        icon: "🩹",
        name: typeof v === "string" ? v : "Note",
        desc: "",
        custom: true,
      }
    : null);

export const condsOf = (t) => (R().conds || {})[t] || {};

export const canEditConds = (t) => isDM() || t === "p_" + meUid();

/* ---------- conditions ---------- */
export function condChips(t, editable, label) {
  const c = condsOf(t),
    box = h("div", { class: "chips" });
  const tms = (R().ctimers || {})[t] || {};
  Object.keys(c)
    .sort()
    .forEach((id) => {
      if (id === "concentrating") {
        box.append(
          h(
            "span",
            { class: "chip conc" + (typeof c[id] === "number" ? " bad" : "") },
            typeof c[id] === "number"
              ? "🧠 CON save DC " + c[id] + "!"
              : "🧠 Concentrating",
          ),
        );
        return;
      }
      const info = condInfo(id, c[id]);
      if (!info) return;
      const tm = tms[id];
      box.append(
        h(
          "span",
          {
            class:
              "chip" +
              (info.deathAt && c[id] >= info.deathAt ? " bad" : "") +
              (tm ? " timer" : ""),
          },
          info.icon +
            " " +
            info.name +
            (info.max ? " " + c[id] : "") +
            (tm ? " ⏱" + tm.left : ""),
        ),
      );
    });
  if ((R().react || {})[t])
    box.append(h("span", { class: "chip" }, "⤾ Reaction used"));
  if (t.startsWith("e_")) {
    const lg = (R().legend || {})[t.slice(2)];
    if (lg)
      box.append(
        isDM()
          ? h(
              "button",
              {
                class: "chip legend",
                title: "Use a legendary action",
                onclick: (ev) => {
                  ev.stopPropagation();
                  useLegendary(t.slice(2));
                },
              },
              "⚜ " + lg.left + "/" + lg.max,
            )
          : h(
              "span",
              { class: "chip" },
              "⚜ Legendary " + lg.left + "/" + lg.max,
            ),
      );
  }
  if (editable)
    box.append(
      h(
        "button",
        {
          class: "chip add",
          onclick: (ev) => {
            ev.stopPropagation();
            openSheet("Conditions: " + label, () => condSheet(t));
          },
        },
        Object.keys(c).length ? "✎ Edit" : "＋ Condition",
      ),
    );
  return box.childNodes.length ? box : null;
}

export function condSheet(t) {
  const c = condsOf(t),
    wrap = h("div");
  if (!canEditConds(t)) {
    wrap.append(
      h("div", { class: "empty" }, "You can’t change these conditions."),
    );
    return wrap;
  }
  const all = sysConds(),
    groups = [];
  all
    .filter((x) => !x.max)
    .forEach((x) => {
      let g = groups.find((g) => g.name === (x.group || ""));
      if (!g) groups.push((g = { name: x.group || "", list: [] }));
      g.list.push(x);
    });
  groups.forEach((g) => {
    const grid = h("div", { class: "condgrid" });
    g.list.forEach((x) => {
      const on = !!c[x.id];
      grid.append(
        h(
          "button",
          {
            class: "cond" + (on ? " on" : ""),
            onclick: () => setCond(t, x.id, on ? null : true),
          },
          h("b", {}, x.icon + " " + x.name + (on ? " ✓" : "")),
          h("small", {}, x.desc),
        ),
      );
    });
    if (g.name)
      wrap.append(
        h(
          "div",
          { style: "margin:10px 0 4px;font-weight:600;font-size:13px" },
          g.name,
        ),
      );
    wrap.append(grid);
  });
  all
    .filter((x) => x.max)
    .forEach((x) => {
      const lvl = c[x.id] || 0;
      wrap.append(
        h(
          "div",
          { class: "cond" + (lvl ? " on" : ""), style: "margin-top:6px" },
          h(
            "div",
            { class: "row", style: "justify-content:space-between" },
            h(
              "b",
              { style: "flex:1" },
              x.icon +
                " " +
                x.name +
                ": " +
                (lvl ? (x.id === "exhaustion" ? "level " : "") + lvl : "none"),
            ),
            h(
              "button",
              {
                class: "iconbtn",
                style: "flex:0 0 auto",
                disabled: !lvl,
                onclick: () => setCond(t, x.id, lvl > 1 ? lvl - 1 : null),
              },
              "−",
            ),
            h(
              "button",
              {
                class: "iconbtn",
                style: "flex:0 0 auto",
                disabled: lvl >= x.max,
                onclick: () => setCond(t, x.id, lvl + 1),
              },
              "+",
            ),
          ),
          h("small", {}, x.desc),
        ),
      );
    });
  // custom conditions (anything the game has that isn't in the list)
  const customs = Object.keys(c).filter((k) => k.startsWith("x_"));
  const cIn = h("input", {
    maxlength: "30",
    placeholder: "Other condition or injury",
    "data-keep": "cust-" + t,
  });
  wrap.append(
    h(
      "div",
      { class: "cond", style: "margin-top:6px" },
      h("b", {}, "🩹 Other"),
      ...customs.map((k) =>
        h(
          "div",
          { class: "row", style: "margin-top:4px" },
          h("span", { style: "flex:1" }, String(c[k])),
          h(
            "button",
            {
              class: "iconbtn",
              title: "Remove",
              onclick: () => setCond(t, k, null),
            },
            "✕",
          ),
        ),
      ),
      h(
        "div",
        { class: "row", style: "margin-top:6px" },
        cIn,
        h(
          "button",
          {
            style: "flex:0 0 auto",
            onclick: () => {
              const v = String(cIn.value || "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 30);
              if (!v) return;
              cIn.value = "";
              setCond(t, "x_" + randKey().slice(-8), v);
            },
          },
          "Add",
        ),
      ),
    ),
  );
  // concentration
  const conc = c.concentrating;
  if (feature("concentration"))
    wrap.append(
      h(
        "button",
        {
          class: "cond" + (conc ? " on" : ""),
          style: "width:100%;margin-top:6px",
          onclick: () => setCond(t, "concentrating", conc ? null : true),
        },
        h("b", {}, "🧠 Concentrating on a spell" + (conc ? " ✓" : "")),
        h(
          "small",
          {},
          "Taking damage asks for a Constitution save (DC 10 or half the damage, whichever is higher). Ends at 0 HP.",
        ),
      ),
    );
  const cb = concBox(t);
  if (cb) wrap.append(cb);
  // reaction
  const used = !!(R().react || {})[t];
  if (feature("reaction"))
    wrap.append(
      h(
        "button",
        {
          class: "cond" + (used ? " on" : ""),
          style: "width:100%;margin-top:6px",
          onclick: () => toggleReaction(t),
        },
        h("b", {}, "⤾ Reaction " + (used ? "used this round ✓" : "available")),
        h("small", {}, "Comes back automatically at the start of its turn."),
      ),
    );
  // legendary actions (DM, enemies)
  if (isDM() && t.startsWith("e_") && feature("legendary")) {
    const k = t.slice(2),
      lg = (R().legend || {})[k],
      mx = lg ? lg.max : 0;
    wrap.append(
      h(
        "div",
        { class: "cond", style: "margin-top:6px" },
        h(
          "div",
          { class: "row" },
          h(
            "b",
            { style: "flex:1" },
            "⚜ Legendary actions per round: " + (mx || "none"),
          ),
          h(
            "button",
            {
              class: "iconbtn",
              style: "flex:0 0 auto",
              disabled: !mx,
              onclick: () => setLegendaryMax(k, mx - 1),
            },
            "−",
          ),
          h(
            "button",
            {
              class: "iconbtn",
              style: "flex:0 0 auto",
              disabled: mx >= 9,
              onclick: () => setLegendaryMax(k, mx + 1),
            },
            "+",
          ),
        ),
        h(
          "small",
          {},
          "Tap the ⚜ badge on its row to use one. They refill at the start of its turn.",
        ),
      ),
    );
  }
  // timers for active conditions
  const active = Object.keys(c).filter(
    (id) =>
      id !== "concentrating" && condInfo(id, c[id]) && !condInfo(id, c[id]).max,
  );
  if (active.length) {
    const tms = (R().ctimers || {})[t] || {};
    const box = h(
      "div",
      { class: "cond", style: "margin-top:6px" },
      h("b", {}, "⏱ How long do they last?"),
      h(
        "small",
        {},
        "Timers count down as turns pass and remove the condition when they run out.",
      ),
    );
    active.forEach((id) => {
      const info = condInfo(id, c[id]),
        tm = tms[id];
      const sel = h("select", {
        class: "timer",
        onchange: (e) => setTimer(t, id, e.target.value),
      });
      const opts = timerOptions(t);
      if (
        tm &&
        !opts.some(
          (o) =>
            o.v &&
            JSON.parse(o.v).left === tm.left &&
            JSON.parse(o.v).anchor === tm.anchor &&
            JSON.parse(o.v).at === tm.at,
        )
      )
        opts.splice(1, 0, {
          v: JSON.stringify(tm),
          label:
            tm.left +
            " left (" +
            (tm.at === "end" ? "end of " : "start of ") +
            entityName(tm.anchor) +
            "\u2019s turn)",
        });
      opts.forEach((o) => {
        const op = h("option", { value: o.v }, o.label);
        if (
          tm &&
          o.v &&
          JSON.stringify(JSON.parse(o.v)) ===
            JSON.stringify({ left: tm.left, anchor: tm.anchor, at: tm.at })
        )
          op.selected = true;
        if (!tm && !o.v) op.selected = true;
        sel.append(op);
      });
      box.append(
        h(
          "div",
          { style: "margin-top:6px" },
          h(
            "div",
            { style: "font-size:13px;font-weight:600" },
            info.icon + " " + info.name + (tm ? " (" + tm.left + " left)" : ""),
          ),
          sel,
        ),
      );
    });
    wrap.append(box);
  }
  return wrap;
}

export function setCond(t, id, v) {
  if (isDM() && !app.undoLabel) app.undoLabel = "Conditions: " + entityName(t);
  const had = condsOf(t)[id];
  const upd = { ["conds/" + t + "/" + id]: v };
  if (v == null && ((R().ctimers || {})[t] || {})[id])
    upd["ctimers/" + t + "/" + id] = null;
  if (!isHiddenEnemy(t)) {
    const info = condInfo(id, v || had),
      nm = entityName(t);
    if (id === "concentrating") {
      if (v === true && !had)
        logEvent("🧠 " + nm + " is concentrating on a spell");
      else if (v == null && had)
        logEvent("🧠 " + nm + " stopped concentrating");
    } else if (info && info.max)
      logEvent(info.icon + " " + nm + ": " + info.name + " " + (v || 0));
    else if (info && info.custom) {
      if (v) logEvent("🩹 " + nm + ": " + v);
    } else if (info && v && !had)
      logEvent(info.icon + " " + nm + " is now " + info.name);
    else if (info && v == null && had)
      logEvent(info.icon + " " + nm + " is no longer " + info.name);
  }
  const dinfo = condInfo(id),
    dies = dinfo && dinfo.deathAt && v >= dinfo.deathAt;
  if (dies && t.startsWith("p_")) upd["death/" + t.slice(2)] = { dead: true };
  W(upd)
    .then(() => {
      if (dies)
        toast(
          dinfo.name +
            " level " +
            v +
            (t.startsWith("p_") ? ": the character dies." : ": it dies."),
        );
    })
    .catch(quiet);
}

/* ---------- conditions: timers, concentration, reactions, legendary ---------- */
export function timerOptions(t) {
  const I = R().init || {},
    cur = I.active ? I.currentId : null;
  const own = initList().some((e) => e.id === t) ? t : cur || t;
  const o = [
    { v: "", label: "No timer (until removed)" },
    {
      v: JSON.stringify({ left: 1, anchor: own, at: "end" }),
      label: "Until the end of its next turn",
    },
  ];
  if (cur && cur !== t)
    o.push({
      v: JSON.stringify({ left: 1, anchor: cur, at: "end" }),
      label: "Until the end of " + entityName(cur) + "’s next turn",
    });
  [1, 2, 3, 10].forEach((n) =>
    o.push({
      v: JSON.stringify({ left: n, anchor: cur || own, at: "start" }),
      label:
        n === 10 ? "1 minute (10 rounds)" : n + " round" + (n > 1 ? "s" : ""),
    }),
  );
  return o;
}

export function setTimer(t, c, json) {
  W({ ["ctimers/" + t + "/" + c]: json ? JSON.parse(json) : null }).catch(
    quiet,
  );
}

export function concDC(amt) {
  return Math.max(10, Math.min(99, Math.floor(amt / 2)));
}

// call after damage lands on `t` (player or enemy)
export function concentrationAfterDamage(t, amt, droppedTo0) {
  const c = condsOf(t).concentrating;
  if (!c) return;
  if (droppedTo0) {
    W({ ["conds/" + t + "/concentrating"]: null }).catch(quiet);
    logEvent("🧠 " + entityName(t) + " lost concentration (dropped to 0 HP)");
    return;
  }
  const dc = Math.max(typeof c === "number" ? c : 0, concDC(amt));
  W({ ["conds/" + t + "/concentrating"]: dc }).catch(quiet);
  toast(
    "🧠 " +
      entityName(t) +
      ": Constitution save DC " +
      dc +
      " to keep concentrating",
  );
}

export function concResolve(t, kept) {
  W({ ["conds/" + t + "/concentrating"]: kept ? true : null }).catch(quiet);
  if (!kept) logEvent("🧠 " + entityName(t) + " lost concentration");
  toast(kept ? "🧠 Concentration kept" : "🧠 Concentration lost");
}

export function concBox(t) {
  const c = condsOf(t).concentrating;
  if (typeof c !== "number") return null;
  return h(
    "div",
    { class: "deathbox", style: "margin-top:8px" },
    h("b", {}, "🧠 Concentration check: Constitution save DC " + c),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "btn-green btn-small", onclick: () => concResolve(t, true) },
        "✔ Kept it",
      ),
      h(
        "button",
        { class: "btn-red btn-small", onclick: () => concResolve(t, false) },
        "✖ Lost it",
      ),
    ),
  );
}

export const toggleReaction = U("Reaction", (t) => {
  W({ ["react/" + t]: (R().react || {})[t] ? null : true }).catch(quiet);
});

export const useLegendary = U("Legendary action", (k) => {
  const lg = (R().legend || {})[k];
  if (!lg) return;
  if (lg.left <= 0) return toast("No legendary actions left this round.");
  W({ ["legend/" + k + "/left"]: lg.left - 1 }).catch(quiet);
});

export function setLegendaryMax(k, max) {
  W({ ["legend/" + k]: max > 0 ? { max, left: max } : null }).catch(quiet);
}
