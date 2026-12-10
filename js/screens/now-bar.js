/* The Now/Next bar: pinned under the top bar while combat is on, so everyone can see whose turn it
   is (and who's next) without scrolling. The DM's copy has the Next button too.
   Tapping the bar scrolls to the turn list. */
import { initList } from "../combat/order.js";
import { picking } from "../combat/styles/fastslow.js";
import { style } from "../combat/styles/index.js";
import { $, avatar, h } from "../core/dom.js";
import { R, S, meUid, prof } from "../core/state.js";
import { nowAndNext } from "./turn-view.js";
import { gm } from "../systems/index.js";

const who = (e) =>
  e.kind === "enemy"
    ? {
        name: e.name + (e.bossSlow ? " (slow turn)" : ""),
        av: { type: "emoji", emoji: e.emoji },
        enemy: true,
      }
    : {
        name: e.uid === meUid() ? "You" : prof(e.uid).name,
        av: prof(e.uid).av,
      };

export function renderNowBar(dm) {
  const bar = $(dm ? "#dNowBar" : "#pNowBar"),
    I = R().init || {},
    st = style();
  const list = initList();
  const { now, next, wraps } = nowAndNext(list, I, st);
  let main = null,
    sub = null;
  if (picking()) {
    main = h("b", {}, "Round " + (I.round || 1) + ": choosing fast or slow");
  } else if (st.rounds === false && I.currentId === "gm") {
    const act = (I.gm || {}).act,
      e = act && list.find((x) => x.id === act);
    main = h(
      "b",
      {},
      "🎭 " + (dm ? "Your" : gm() + "’s") + " turn" + (e ? ": " + e.name : ""),
    );
  } else if (now) {
    const w = who(now),
      hp = dm && now.kind === "enemy" ? (S.hp || {})[now.key] : null;
    main = h(
      "span",
      { class: "row", style: "gap:8px;flex:1;min-width:0" },
      avatar(w.av, 32, w.enemy),
      h(
        "span",
        { class: "nowname" },
        h("small", {}, st.rounds === false ? "🔦 Spotlight" : "Now"),
        h("b", {}, w.name + (hp ? "  ❤️ " + hp.cur + "/" + hp.max : "")),
      ),
    );
    if (next)
      sub = h(
        "span",
        { class: "nownext" },
        h(
          "small",
          {},
          wraps ? "Next (round " + ((I.round || 1) + 1) + ")" : "Next",
        ),
        h("span", {}, who(next).name),
      );
  }
  const show = !!main && (I.active || st.rounds === false);
  bar.classList.toggle("hide", !show);
  document.body.classList.toggle("has-nowbar", show);
  if (!show) return;
  const parts = [main, sub];
  if (dm) {
    // same action, label and state as the Next button under the list
    const t = $("#dTurn");
    parts.push(
      h(
        "button",
        {
          class: "btn-gold btn-small",
          disabled: t.disabled,
          onclick: (ev) => {
            ev.stopPropagation();
            t.click();
          },
        },
        t.textContent,
      ),
    );
  }
  if (st.rounds !== false && I.round && !picking())
    parts.unshift(h("span", { class: "nowround" }, "R" + I.round));
  bar.replaceChildren(...parts.filter(Boolean));
  // top-down turn buttons stick just under this bar
  document.documentElement.style.setProperty(
    "--nowbar-h",
    bar.offsetHeight + 8 + "px",
  );
  bar.onclick = () =>
    $(dm ? "#dInit" : "#pInit").scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
}
