/* The bars pinned to the top of the screen.
   - Now/Next: during combat, whose turn it is (and who's next) when the current turn's row has
     scrolled out of view. It hides while that row is on screen. Tapping it scrolls to that row.
   - Questions (DM only): someone's hand is up and the question queue has scrolled out of view.
     Tapping it scrolls to the queue; its Done button is the queue's "Done, next".
   On the DM's screen both sit in one pinned holder (#dTopBars), questions on top. */
import { initList } from "../combat/order.js";
import { picking } from "../combat/styles/fastslow.js";
import { style } from "../combat/styles/index.js";
import { timerChip } from "../combat/timer.js";
import { $, avatar, currentScreen, h } from "../core/dom.js";
import { R, S, dmView, meUid, prof, queue } from "../core/state.js";
import { QTYPES, nextQuestion } from "./queue.js";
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
    const parts = [main, timerChip(), sub];
    if (st.rounds !== false && I.round && !picking())
      parts.unshift(h("span", { class: "nowround" }, "R" + I.round));
    bar.replaceChildren(...parts.filter(Boolean));
    bar.onclick = () =>
      (currentRow(dm) || $(dm ? "#dInit" : "#pInit")).scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
  }
  if (dm) renderQuestionBar();
  listen();
  check(dm);
}

let lastAsked = 0; // how many hands were up last time, to catch a new one

function renderQuestionBar() {
  const s = state[true],
    bar = $("#dQBar"),
    q = queue();
  s.qShow = q.length > 0;
  if (!s.qShow) {
    lastAsked = 0;
    return;
  }
  const uid = q[0],
    p = prof(uid),
    t = QTYPES[(R().qtype || {})[uid]];
  bar.replaceChildren(
    h(
      "span",
      { class: "row", style: "gap:8px;flex:1;min-width:0" },
      avatar(p.av, 32),
      h(
        "span",
        { class: "nowname" },
        h("small", {}, "✋ " + q.length + " waiting"),
        h("b", {}, p.name + (t ? " · " + t.icon + " " + t.label : "")),
      ),
    ),
    h(
      "button",
      {
        class: "btn-small btn-green",
        title: p.name + " is done: next question",
        onclick: (ev) => {
          ev.stopPropagation(); // not a tap on the bar
          nextQuestion();
        },
      },
      "✓ Done",
    ),
  );
  bar.onclick = () =>
    $("#dQueue").scrollIntoView({ behavior: "smooth", block: "center" });
  // a new hand: a short glow, so it's noticed
  if (q.length > lastAsked) {
    bar.classList.remove("ping");
    void bar.offsetWidth; // restarts the animation
    bar.classList.add("ping");
  }
  lastAsked = q.length;
}

// per screen (DM / player): whether each bar has something to say, and whether what it points at is
// on screen already (the current turn's row; the question queue)
const state = {
  true: { show: false, inView: false, qShow: false, qInView: false },
  false: { show: false, inView: false, qShow: false, qInView: false },
};
let barH = 64, // the Now/Next bar's height with its margins (0 while it's hidden, so remembered)
  qbarH = 52, // the same for the question bar, with the gap under it
  listening = false,
  queued = false;

const currentRow = (dm) =>
  $((dm ? "#dInit" : "#pInit") + " .init-item.current");
const nowOn = (s) => s.show && !s.inView;
const qOn = (s) => s.qShow && !s.qInView;

function apply(dm) {
  const s = state[dm],
    bar = $(dm ? "#dNowBar" : "#pNowBar"),
    on = nowOn(s),
    q = dm && qOn(s);
  bar.classList.toggle("hide", !on);
  if (dm) {
    $("#dQBar").classList.toggle("hide", !q);
    $("#dTopBars").classList.toggle("hide", !on && !q);
  }
  document.body.classList.toggle("has-nowbar", on || q);
  if (on) barH = bar.offsetHeight + 12;
  if (q) qbarH = $("#dQBar").offsetHeight + 6;
  if (!on && !q) return;
  // top-down turn buttons stick just under the pinned bars
  const pinned = dm ? $("#dTopBars") : bar;
  document.documentElement.style.setProperty(
    "--nowbar-h",
    pinned.offsetHeight + 8 + "px",
  );
}

const check = (dm) => {
  checkRow(dm);
  if (dm) checkQueue(dm);
  apply(dm);
};

/* Hide the bar once the current row is on screen, with room above it for the bars; bring it back once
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
        : window.innerHeight,
      above = barH + (qOn(s) ? qbarH : 0);
    if (r.top >= Math.max(top, above) && r.bottom <= bottom) s.inView = true;
    else if (r.bottom <= top || r.top >= bottom) s.inView = false;
  }
}

/* The same for the question queue: its first person (the one speaking) on screen below the bars hides
   the question bar; scrolled right away (or under the Now/Next bar) brings it back. */
function checkQueue(dm) {
  const s = state[dm],
    first = s.qShow && $("#dQueue .item");
  if (!first) {
    s.qInView = false;
    return;
  }
  const r = first.getBoundingClientRect(),
    under = nowOn(s) ? barH : 0;
  if (r.top >= under + qbarH && r.bottom <= window.innerHeight)
    s.qInView = true;
  else if (r.bottom <= under || r.top >= window.innerHeight) s.qInView = false;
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
        check(currentScreen === "dm");
    });
  };
  window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later);
}
