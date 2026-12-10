/* Daggerheart: no initiative. Players pass the spotlight among themselves; it goes to the GM when someone
   fails a roll, rolls with Fear (+1 Fear) or gives the GM an opening. The GM gets one free move, then 1 Fear
   per extra move; an adversary cannot act twice in one GM turn unless it is Relentless (X).
   Optional tracker: 3 tokens each; once yours are used, wait until everyone has used theirs. */
import { initList } from "../order.js";
import { turnBookkeeping } from "../turns.js";
import { W, quiet } from "../../core/db.js";
import { h, toast } from "../../core/dom.js";
import { logEvent } from "../../core/log.js";
import { R, entityName, isDM, prof } from "../../core/state.js";
import { SYS, gm } from "../../systems/index.js";
import { lifeState } from "../../systems/life.js";
import { fearPool } from "../../systems/stats.js";

export function poolsUI(dm) {
  if (SYS().turn !== "spotlight") return null;
  const f = fearPool(),
    I = R().init || {},
    gmHas = I.currentId === "gm",
    g = I.gm || {};
  const setF = (n) =>
    W({ "pools/fear": Math.max(0, Math.min(12, n)) || null }).catch(quiet);
  const box = h(
    "div",
    { class: "pools", style: "margin-bottom:8px" },
    h(
      "div",
      { class: "row", style: "gap:8px" },
      h("b", { style: "flex:1" }, "😈 Fear: " + f + " / 12"),
      dm
        ? h(
            "button",
            {
              class: "iconbtn",
              style: "flex:0 0 auto",
              onclick: () => setF(f - 1),
            },
            "−",
          )
        : null,
      dm
        ? h(
            "button",
            {
              class: "iconbtn",
              style: "flex:0 0 auto",
              onclick: () => setF(f + 1),
            },
            "+",
          )
        : null,
    ),
  );
  if (!dm) return box;
  if (gmHas) {
    const moves = g.moves || 0;
    box.append(
      h(
        "div",
        { class: "muted", style: "font-size:12px;margin-top:6px" },
        moves
          ? "Moves this turn: " +
              moves +
              ". Each extra move costs 1 Fear. An adversary can\u2019t act twice in one turn (unless Relentless)."
          : "Your turn: one free move. Tap ⚔️ on an adversary, or make a scene move. Extra moves cost 1 Fear each.",
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-small", onclick: () => gmMove(null) },
          "🌋 Scene / hazard move" + (moves ? " (1 Fear)" : ""),
        ),
        h(
          "button",
          { class: "btn-small btn-gold", onclick: () => spotToPlayers() },
          "↩ Back to the players",
        ),
      ),
    );
  } else {
    box.append(
      h(
        "div",
        { class: "muted", style: "font-size:12px;margin-top:6px" },
        "Players have the spotlight. Take it for free when someone fails a roll, rolls with Fear, or leaves you an opening. Taking it any other time costs 1 Fear.",
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-small", onclick: () => spotToGM(null, "fail") },
          "❌ Failed roll",
        ),
        h(
          "button",
          { class: "btn-small", onclick: () => spotToGM(null, "fear") },
          "😈 Rolled with Fear (+1)",
        ),
        h(
          "button",
          { class: "btn-small", onclick: () => spotToGM(null, "opening") },
          "✨ Opening",
        ),
      ),
    );
  }
  box.append(
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        {
          class: "btn-small btn-ghost",
          onclick: () =>
            W({ "settings/tracker": dhTracker() ? null : true })
              .then(() =>
                toast(
                  dhTracker()
                    ? "Spotlight tracker on: 3 tokens each"
                    : "Spotlight tracker off",
                ),
              )
              .catch(quiet),
        },
        dhTracker() ? "🎟️ Spotlight tracker: on" : "🎟️ Spotlight tracker: off",
      ),
      h(
        "button",
        {
          class: "btn-small btn-ghost",
          title:
            "For tables with new players: lets you hand the spotlight to a player. Otherwise players pass it among themselves.",
          onclick: () =>
            W({ "settings/gmPass": gmPasses() ? null : true })
              .then(() =>
                toast(
                  gmPasses()
                    ? "You can now hand the spotlight to players (🔦 on their rows)"
                    : "Players pass the spotlight among themselves",
                ),
              )
              .catch(quiet),
        },
        gmPasses()
          ? "🧑‍🏫 I pass the spotlight: on"
          : "🧑‍🏫 I pass the spotlight: off",
      ),
    ),
  );
  return box;
}

export const dhTracker = () => !!(R().settings || {}).tracker;

// "Help new players": the GM can hand the spotlight to a player. Off by default, because players
// normally organise the spotlight among themselves.
export const gmPasses = () => !!(R().settings || {}).gmPass;

export const tokensUsed = (uid) => (R().tokens || {})[uid] || 0;

export const spotPlayers = () =>
  initList().filter((e) => e.kind === "player" && lifeState(e.uid) !== "dead");

export function spotlightUpd(uid, force) {
  const upd = { "init/currentId": "p_" + uid, "init/gm": null };
  if (isDM()) upd["init/active"] = true;
  if (!dhTracker()) return upd;
  let base = tokensUsed(uid);
  if (base >= 3) {
    if (
      spotPlayers().some((e) => e.uid !== uid && tokensUsed(e.uid) < 3) &&
      !force
    )
      return null;
    spotPlayers().forEach((e) => {
      upd["tokens/" + e.uid] = null;
    }); // everyone has used theirs: refill
    base = 0;
  }
  upd["tokens/" + uid] = base + 1;
  return upd;
}

export function spotToPlayer(uid, by) {
  if (!isDM() && (R().init || {}).currentId === "gm")
    return toast(
      "The " + gm() + " has the spotlight. Wait for it to come back.",
    );
  const upd = spotlightUpd(uid, isDM());
  if (!upd)
    return toast(
      prof(uid).name +
        " has used all 3 spotlight tokens. Someone who still has tokens goes first.",
    );
  if (isDM() && dhTracker() && tokensUsed(uid) >= 3)
    toast("Tokens refilled for everyone.");
  const notes = [];
  if (isDM())
    turnBookkeeping((R().init || {}).currentId, "p_" + uid, false, upd, notes);
  W(upd)
    .then(() => {
      logEvent(
        "🔦 " +
          (by && by !== uid
            ? prof(by).name + " passes the spotlight to "
            : "") +
          prof(uid).name,
      );
      notes.forEach((n) => logEvent(n));
    })
    .catch(quiet);
}

// The spotlight goes to the GM. `why`:
//   'fail'      someone failed a roll                  (free)
//   'fear'      someone rolled with Fear               (free, and the GM gains 1 Fear)
//   'opening'   the players look to the GM / leave an opening   (free)
//   'interrupt' the GM steps in with no trigger         (costs 1 Fear)
const GM_TRIGGERS = {
  fail: { icon: "❌", who: " failed a roll", none: "A failed roll" },
  fear: { icon: "😈", who: " rolled with Fear", none: "Rolled with Fear" },
  opening: { icon: "✨", who: " gave an opening", none: "An opening" },
  interrupt: { icon: "⚡", who: "", none: "The GM interrupts" },
};
export function spotToGM(by, why) {
  const t = GM_TRIGGERS[why] || GM_TRIGGERS.fail,
    f = fearPool();
  if (why === "interrupt" && f < 1)
    return toast(
      "No Fear to spend. Take the spotlight on a failed roll, a roll with Fear, or an opening.",
    );
  const upd = { "init/currentId": "gm", "init/gm": null };
  if (isDM()) upd["init/active"] = true;
  if (why === "fear" && f < 12) upd["pools/fear"] = f + 1;
  if (why === "interrupt") upd["pools/fear"] = f - 1 || null;
  W(upd)
    .then(() =>
      logEvent(
        t.icon +
          " " +
          (why === "interrupt"
            ? "The " + gm() + " spends 1 Fear to interrupt"
            : (by ? prof(by).name + t.who : t.none) +
              ": the " +
              gm() +
              " takes the spotlight" +
              (why === "fear" ? " (+1 Fear)" : "")),
      ),
    )
    .catch(quiet);
}

export function spotToPlayers() {
  W({ "init/currentId": null, "init/gm": null })
    .then(() => logEvent("↩ The spotlight goes back to the players"))
    .catch(quiet);
}

export function gmMove(key) {
  const I = R().init || {};
  if (I.currentId !== "gm")
    return toast(
      "The players have the spotlight. Take it first (a failed roll, a roll with Fear, or an opening).",
    );
  const g = I.gm || {},
    moves = g.moves || 0,
    f = fearPool();
  const e = key && (I.enemies || {})[key];
  const used = Object.assign({}, g.used || {}),
    n = key ? used[key] || 0 : 0,
    cap = key ? (e && e.rel) || 1 : 99;
  if (key && n >= cap)
    return toast(
      e.name +
        (cap > 1
          ? " has used all " + cap + " Relentless activations"
          : " has already acted") +
        " this turn.",
    );
  if (moves >= 1 && f < 1)
    return toast(
      "No Fear left to spend. Hand the spotlight back to the players.",
    );
  if (key) used[key] = n + 1;
  const ng = { moves: moves + 1 };
  if (Object.keys(used).length) ng.used = used;
  if (key) ng.act = "e_" + key;
  const upd = { "init/gm": ng, "init/currentId": "gm", "init/active": true };
  if (moves >= 1) upd["pools/fear"] = f - 1 || null;
  W(upd)
    .then(() => {
      logEvent(
        key ? "⚔️ " + e.name + " acts" : "🌋 The " + gm() + " makes a move",
      );
      if (moves >= 1) toast("Spent 1 Fear (" + (f - 1) + " left)");
    })
    .catch(quiet);
}

export function giveSpotlight(id) {
  if (id === "gm") return spotToGM(null, "opening");
  if (id.startsWith("p_")) return spotToPlayer(id.slice(2));
  const I = R().init || {},
    upd = { "init/currentId": id, "init/active": true },
    notes = [];
  if (!I.round) upd["init/round"] = 1;
  turnBookkeeping(I.currentId, id, false, upd, notes);
  W(upd)
    .then(() => {
      notes.forEach((n) => logEvent(n));
      if (id !== "gm") logEvent("🔦 " + entityName(id));
    })
    .catch(quiet);
}

export const spotlightStyle = {
  id: "spotlight",
  rounds: false, // no rounds: the list isn't rotated and has no round lines
  title: "Spotlight",
  usesRolls: false,
  order(entries) {
    const nm = (e) => (e.kind === "enemy" ? e.name : prof(e.uid).name) || "";
    return Object.values(entries).sort((a, b) =>
      a.kind === b.kind
        ? nm(a).localeCompare(nm(b))
        : a.kind === "player"
          ? -1
          : 1,
    );
  },
  rollRow: null,
  listTop: (dm) => poolsUI(dm),
  // the spotlight holder is highlighted even outside combat, and so is the adversary acting on the GM's turn
  isCurrent: (e, I) =>
    I.currentId === e.id || (I.currentId === "gm" && (I.gm || {}).act === e.id),
  row(e, { dm, enemy, current, I }) {
    const name = [];
    if (dhTracker() && !enemy)
      name.push(
        h(
          "span",
          { class: "life" },
          "🎟️ " +
            "●".repeat(3 - Math.min(3, tokensUsed(e.uid))) +
            "○".repeat(Math.min(3, tokensUsed(e.uid))) +
            " tokens",
        ),
      );
    if (enemy && e.rel > 1)
      name.push(h("span", { class: "tag" }, "Relentless " + e.rel));
    let control = null;
    if (dm && !enemy && gmPasses())
      control = h(
        "button",
        {
          class: "roll" + (current ? " btn-gold" : ""),
          title: "Give the spotlight",
          onclick: () => giveSpotlight(e.id),
        },
        "🔦",
      );
    if (dm && enemy) {
      // adversaries only act on the GM's turn
      const gmTurn = I.currentId === "gm",
        g = gmTurn ? I.gm || {} : {},
        n = (g.used || {})[e.key] || 0,
        cap = e.rel || 1,
        free = !(g.moves || 0);
      const title = !gmTurn
        ? "Players have the spotlight"
        : n >= cap
          ? "Already acted this turn"
          : free
            ? "Act (free move)"
            : "Act (costs 1 Fear)";
      control = h(
        "button",
        {
          class: "roll" + (gmTurn && n < cap ? " btn-gold" : ""),
          disabled: !gmTurn || n >= cap,
          title,
          onclick: () => gmMove(e.key),
        },
        gmTurn && n >= cap ? "✓" : "⚔️",
      );
    }
    return { control, name };
  },
  playerPicker(uid, I) {
    if (lifeState(uid) === "dead") return [];
    const out = [],
      cur = I.currentId,
      note = (t) =>
        h(
          "div",
          { class: "muted", style: "font-size:13px;margin-top:10px" },
          t,
        );
    if (cur === "p_" + uid) {
      out.push(
        note(
          "You have the spotlight. When you\u2019re done, pass it on. If your roll failed or came up with Fear, it goes to the " +
            gm() +
            ".",
        ),
        h(
          "div",
          { class: "actions" },
          ...spotPlayers()
            .filter((e) => e.uid !== uid)
            .map((e) =>
              h(
                "button",
                { class: "btn-small", onclick: () => spotToPlayer(e.uid, uid) },
                "🤝 " + prof(e.uid).name,
              ),
            ),
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            { class: "btn-small", onclick: () => spotToGM(uid, "fail") },
            "❌ I failed a roll",
          ),
          h(
            "button",
            { class: "btn-small", onclick: () => spotToGM(uid, "fear") },
            "😈 I rolled with Fear",
          ),
        ),
      );
    } else if (cur === "gm") {
      // the GM's turn: players wait (the button is shown greyed out)
      const act = (I.gm || {}).act;
      out.push(
        note(
          "🎭 The " +
            gm() +
            " has the spotlight" +
            (act ? ": " + entityName(act) + " is acting." : ".") +
            " It comes back to you after their move.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small",
              disabled: true,
              title: "Wait for the " + gm() + " to hand the spotlight back",
            },
            "🙋 I\u2019ll act",
          ),
        ),
      );
    } else {
      const done =
        dhTracker() &&
        tokensUsed(uid) >= 3 &&
        spotPlayers().some((e) => e.uid !== uid && tokensUsed(e.uid) < 3);
      out.push(
        note(
          cur
            ? prof(cur.slice(2)).name + " has the spotlight."
            : "No initiative here: whoever makes sense in the story steps up next.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            {
              class: "btn-small btn-gold",
              disabled: done,
              onclick: () => spotToPlayer(uid, uid),
            },
            done ? "Out of tokens: wait for the others" : "🙋 I\u2019ll act",
          ),
        ),
      );
    }
    if (dhTracker())
      out.push(
        note(
          "🎟️ Spotlight tokens left: " +
            (3 - Math.min(3, tokensUsed(uid))) +
            " / 3",
        ),
      );
    return out;
  },
  ask: () => false,
  askLabel: null,
  waitingText: "",
  myTurnText: "🔦 The spotlight is on you!",
  roundText: (I, dm) =>
    I.currentId === "gm"
      ? dm
        ? "🎭 Your turn"
        : "🎭 " + gm() + "\u2019s turn"
      : I.currentId
        ? ""
        : I.active
          ? "Players\u2019 turn"
          : "",
  dmControls: (I) =>
    I.currentId === "gm"
      ? { next: "↩ Back to the players", prev: false }
      : // stepping in without a trigger costs 1 Fear
        {
          next: "⚡ Interrupt (1 Fear)",
          nextDisabled: fearPool() < 1,
          prev: false,
        },
  start(upd) {
    upd["init/currentId"] = null;
  },
  next() {
    if ((R().init || {}).currentId === "gm") spotToPlayers();
    else spotToGM(null, "interrupt");
    return true;
  },
  enemyForm: { rel: true, fixedZero: true },
  enemyHint: () =>
    "Players pass the spotlight between themselves (turn on 🧑‍🏫 above to hand it out yourself, e.g. for new players). On your turn, tap ⚔️ on an adversary: the first move is free, each extra costs 1 Fear. Set <b>Relentless</b> for adversaries that can act more than once per turn. For an adversary with thresholds, type <b>thr 7 14</b> in its HP box, then type damage and it marks 1, 2 or 3 HP. Only you see HP.",
};
