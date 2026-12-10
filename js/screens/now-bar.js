/* The Now/Next bar: pinned to the top of the screen during combat, so everyone can see whose turn it
   is (and who's next) when the current turn's row has scrolled out of view. It hides while that row
   is on screen. Tapping the bar scrolls to the current turn's row. */
import { initList } from "../combat/order.js";
import { picking } from "../combat/styles/fastslow.js";
import { style } from "../combat/styles/index.js";
import { $, avatar, currentScreen, h } from "../core/dom.js";
import { R, S, dmView, meUid, prof } from "../core/state.js";
import { nowAndNext } from "./turn-view.js";
import { gm } from "../systems/index.js";

const who = (e, dm) =>
  e.kind === "enemy" && dm
    ? who(dmView(e))
    : e.kind === "enemy"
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
      "🎭 " +
        (dm ? "Your" : gm() + "’s") +
        " turn" +
        (e ? ": " + (dm ? dmView(e) : e).name : ""),
    );
  } else if (now) {
    const w = who(now, dm),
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
        h("span", {}, who(next, dm).name),
      );
  }
  const s = state[dm];
  s.show = !!main && (I.active || st.rounds === false);
  if (s.show) {
    const parts = [main, sub];
    if (st.rounds !== false && I.round && !picking())
      parts.unshift(h("span", { class: "nowround" }, "R" + I.round));
    bar.replaceChildren(...parts.filter(Boolean));
    bar.onclick = () =>
      (currentRow(dm) || $(dm ? "#dInit" : "#pInit")).scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }
  listen();
  checkRow(dm);
}
// per screen (DM / player): whether the bar has something to say, whether the current row is on screen
const state = {
  true: { show: false, inView: false },
  false: { show: false, inView: false },
};
let barH = 64, // the bar's height with its margins (0 while it's hidden, so remembered)
  listening = false,
  queued = false;

const currentRow = (dm) =>
  $((dm ? "#dInit" : "#pInit") + " .init-item.current");

function apply(dm) {
  const s = state[dm],
    bar = $(dm ? "#dNowBar" : "#pNowBar"),
    on = s.show && !s.inView;
  bar.classList.toggle("hide", !on);
  document.body.classList.toggle("has-nowbar", on);
  if (!on) return;
  barH = bar.offsetHeight + 12;
  // top-down turn buttons stick just under this bar
  document.documentElement.style.setProperty(
    "--nowbar-h",
    bar.offsetHeight + 8 + "px",
  );
}

/* Hide the bar once the current row is on screen, with room above it for the bar; bring it back once
   the row has gone off screen or under the pinned turn buttons. In between, leave it: showing or hiding
   the bar can move the page by the bar's height, and this gap stops it flickering. */
function checkRow(dm) {
  const s = state[dm],
    row = s.show && currentRow(dm);
  if (!row) s.inView = false;
  else {
    const r = row.getBoundingClientRect(),
      tb = $(dm ? "#dTurnBar" : "#pTurnBar"),
      t = tb.getBoundingClientRect(),
      top = tb.classList.contains("dock-top") ? Math.max(0, t.bottom) : 0,
      bottom = tb.classList.contains("dock-bottom")
        ? Math.min(window.innerHeight, t.top)
        : window.innerHeight;
    if (r.top >= Math.max(top, barH) && r.bottom <= bottom) s.inView = true;
    else if (r.bottom <= top || r.top >= bottom) s.inView = false;
  }
  apply(dm);
}

// check again as the page scrolls (once per frame at most)
function listen() {
  if (listening) return;
  listening = true;
  const later = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(() => {
      queued = false;
      if (currentScreen === "dm" || currentScreen === "player")
        checkRow(currentScreen === "dm");
    });
  };
  window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later);
}
