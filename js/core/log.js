/* The public combat log. */
import { B } from "./backend.js";
import { quiet } from "./db.js";
import { confirmTap, h } from "./dom.js";
import { R, S, base, isDM } from "./state.js";
import { randKey } from "./util.js";

/* ---------- combat log (public events only: never enemy HP or hidden enemies) ---------- */
export function logEvent(m) {
  if (!S.code || !m) return;
  B.set(base() + "/log/" + randKey(), {
    t: B.TS,
    m: String(m).slice(0, 160),
  }).catch(quiet);
}

export function pruneLog() {
  if (!isDM()) return;
  const ks = Object.entries(R().log || {}).sort((a, b) => a[1].t - b[1].t);
  if (ks.length <= 80) return;
  const upd = {};
  ks.slice(0, ks.length - 60).forEach(([k]) => {
    upd["log/" + k] = null;
  });
  B.update(base(), upd).catch(quiet);
}

export function renderLog(box) {
  box.replaceChildren();
  const ks = Object.values(R().log || {})
    .sort((a, b) => b.t - a.t)
    .slice(0, 25);
  const det = h("details", { class: "card logcard" });
  if (S.logOpen) det.open = true;
  det.addEventListener("toggle", () => {
    S.logOpen = det.open;
  });
  det.append(
    h(
      "summary",
      {},
      h("h2", { style: "display:inline" }, "📜 Combat log"),
      ks.length
        ? h(
            "span",
            { class: "pill", style: "margin-left:8px" },
            String(Object.keys(R().log || {}).length),
          )
        : null,
    ),
  );
  if (!ks.length)
    det.append(
      h(
        "div",
        { class: "empty" },
        "Nothing yet. Turns, knock-outs, conditions and death saves show up here.",
      ),
    );
  const fmt = (t) => {
    try {
      return new Date(t).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };
  ks.forEach((x) =>
    det.append(
      h(
        "div",
        { class: "logline" },
        h("span", { class: "muted" }, fmt(x.t) + "  "),
        x.m,
      ),
    ),
  );
  if (isDM() && ks.length)
    det.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: (ev) =>
              confirmTap(ev.currentTarget, "Tap again to clear", () =>
                B.remove(base() + "/log").catch(quiet),
              ),
          },
          "Clear log",
        ),
      ),
    );
  box.append(det);
}
