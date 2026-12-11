/* ⏱ Turn timer: how long each turn has, the DM's choice (off at first). Everyone sees it count down on the
   current turn: its row in the turn list, the Now bar, and the "It's your turn" banner. At 0 it says Time's up
   and counts the time over, and the phone whose turn it is buzzes. Nothing happens by itself: the DM moves on
   (or restarts the clock).
   settings/turnTimer = seconds (0 / none: off). init/turn = { id: the current turn's id, at: server time it
   started }, written by the DM's phone whenever it sees the current turn change, so every turn style gets it
   (Next, Back, Start, the spotlight, fast/slow) without each writing it. Phones count from the server's clock
   (Firebase's serverTimeOffset), so they agree. */
import { B } from "../core/backend.js";
import { W, quiet } from "../core/db.js";
import { buzz, closeSheet, h, openSheet, toast } from "../core/dom.js";
import { R, app, isDM, meUid } from "../core/state.js";

export const TIMER_CHOICES = [0, 30, 60, 90, 120, 180, 300];
export const timerSecs = () => (R().settings || {}).turnTimer || 0;
export const timerLabel = (s) =>
  !s
    ? "Off"
    : s < 60
      ? s + " s"
      : s % 60
        ? Math.floor(s / 60) + "½ min"
        : s / 60 + " min";
const now = () => Date.now() + (app.clockOffset || 0);

// seconds left on this turn (below 0: over), or null when there's no timer running
export function turnLeft() {
  const secs = timerSecs(),
    I = R().init || {},
    t = I.turn;
  if (
    !secs ||
    !I.currentId ||
    !t ||
    t.id !== I.currentId ||
    typeof t.at !== "number"
  )
    return null;
  return secs - (now() - t.at) / 1000;
}

const mmss = (s) => {
  const n = Math.max(0, Math.round(s));
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
};
function paint(el, left) {
  el.textContent =
    left > 0 ? "⏱ " + mmss(Math.ceil(left)) : "⏰ Time’s up +" + mmss(-left);
  el.classList.toggle("low", left > 0 && left <= 10);
  el.classList.toggle("over", left <= 0);
}

// the countdown for the current turn (null when off); the ticker keeps every one of them up to date
export function timerChip() {
  const left = turnLeft();
  if (left == null) return null;
  ensureTicker();
  const el = h("span", { class: "turntimer", "data-turntimer": "" });
  paint(el, left);
  return el;
}

let ticker = null,
  buzzed = null;
function tick() {
  const left = turnLeft(),
    els = document.querySelectorAll("[data-turntimer]");
  if (left == null) {
    els.forEach((e) => e.remove());
    return;
  }
  els.forEach((e) => paint(e, left));
  // time's up on my turn: one buzz
  const I = R().init || {},
    key = I.currentId + "@" + (I.turn || {}).at;
  if (left <= 0 && I.currentId === "p_" + meUid() && buzzed !== key) {
    buzzed = key;
    buzz([300, 100, 300]);
  }
}
function ensureTicker() {
  if (ticker) return;
  ticker = setInterval(tick, 500);
  if (B && B.onOffset) B.onOffset((ms) => (app.clockOffset = ms || 0));
}

/* ---------- the DM's phone keeps init/turn in step with the current turn ---------- */
let writing = null;
export function syncTurnClock() {
  if (!isDM() || !timerSecs()) return;
  const I = R().init || {},
    id = I.currentId || null,
    t = I.turn;
  if (!id) {
    if (t && writing !== "none") {
      writing = "none";
      W({ "init/turn": null }).finally(() => (writing = null));
    }
    return;
  }
  if (t && t.id === id) return;
  if (writing === id) return;
  writing = id;
  W({ "init/turn": { id, at: B.TS } })
    .catch(quiet)
    .finally(() => (writing = null));
}
export function restartTimer() {
  const id = (R().init || {}).currentId;
  if (id) W({ "init/turn": { id, at: B.TS } }).catch(quiet);
}

/* ---------- the DM's ⏱ button: how long, or off ---------- */
export function renderTimerButton(btn) {
  const s = timerSecs();
  btn.textContent = "⏱ " + (s ? timerLabel(s) : "Timer");
  btn.classList.toggle("btn-ghost", !s);
}
export function openTimer() {
  openSheet("⏱ Turn timer", () => {
    const s = timerSecs(),
      running = turnLeft() != null;
    return h(
      "div",
      {},
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        "How long each turn has. Everyone sees it count down on the current turn; when it runs out it says " +
          "Time’s up and the player’s phone buzzes. It never skips a turn: you move on.",
      ),
      h(
        "div",
        { class: "timer-choices" },
        TIMER_CHOICES.map((n) =>
          h(
            "button",
            {
              type: "button",
              class: n === s ? "on" : "",
              "data-secs": String(n),
              onclick: () =>
                W({ "settings/turnTimer": n || null })
                  .then(() => {
                    closeSheet();
                    toast(
                      n ? "⏱ " + timerLabel(n) + " a turn" : "Turn timer off",
                    );
                  })
                  .catch(quiet),
            },
            timerLabel(n),
          ),
        ),
      ),
      running
        ? h(
            "button",
            {
              class: "btn-big",
              id: "timerRestart",
              onclick: () => {
                restartTimer();
                closeSheet();
              },
            },
            "↻ Restart this turn’s timer",
          )
        : null,
    );
  });
}
