/* The DM screen. */
import { watchTurns } from "../combat/abilities.js";
import { openArea } from "../combat/area.js";
import {
  bestiaryReady,
  lookupGame,
  myMonstersSheet,
} from "../combat/bestiary.js";
import { condChips } from "../combat/conditions.js";
import {
  defBadge,
  defense,
  enemyACOn,
  toggleEnemyAC,
} from "../combat/defense.js";
import { renderDifficulty, renderXPBanner } from "../combat/difficulty.js";
import { encounterSheet } from "../combat/encounters.js";
import { addLair, renderHidden } from "../combat/enemies.js";
import { enemyLookOn, toggleEnemyLook } from "../combat/enemy-hp.js";
import { initList } from "../combat/order.js";
import { openPassiveCheck, passiveList } from "../combat/passives.js";
import {
  remindersOn,
  remindersSheet,
  renderReminders,
} from "../combat/reminders.js";
import { canRest, openRest } from "../combat/rest.js";
import { style } from "../combat/styles/index.js";
import { openSurprise, surprisedMap } from "../combat/surprise.js";
import {
  openTimer,
  renderTimerButton,
  syncTurnClock,
} from "../combat/timer.js";
import { dmEnd, dmNext, dmPrev, dmStart } from "../combat/turns.js";
import { W, quiet } from "../core/db.js";
import {
  $,
  $$,
  avatar,
  confirmTap,
  currentScreen,
  h,
  openSheet,
  toast,
} from "../core/dom.js";
import { renderLog } from "../core/log.js";
import {
  R,
  S,
  app,
  inUids,
  isOwner,
  meUid,
  prof,
  queue,
} from "../core/state.js";
import { doUndo, renderUndo } from "../core/undo.js";
import { kick } from "../rooms/admin.js";
import { handoutList, openHandouts } from "./handouts.js";
import { renderNowBar } from "./now-bar.js";
import { renderLock, renderOwnerCard, renderPendingCards } from "./owner.js";
import { clearQuestions, nextQuestion, renderQueueList } from "./queue.js";
import { renderConn } from "./router.js";
import { openRules, rulesShort } from "./rules.js";
import { renderInitList } from "./turn-list.js";
import { placeControls } from "./turn-view.js";
import { SYS, feature } from "../systems/index.js";
import { lifeState, lifeSummary, statusPanel } from "../systems/life.js";
import { stat } from "../systems/stats.js";
import { hasXP, openGiveXP } from "../systems/xp.js";

// the monster list, for the enemy rows' Change form buttons: draw again once it has downloaded
const redraw = () => currentScreen === "dm" && renderDM();

export function renderDM() {
  bestiaryReady(lookupGame(), redraw);
  watchTurns(); // Recharge rolls at the start of a monster's turn
  const I = R().init || {};
  $("#dCode").textContent = S.code;
  $("#dName").textContent = S.meta.name || "";
  renderPendingCards($("#dPending"));
  const q = queue();
  $("#dQCount").textContent = q.length + " waiting";
  renderQueueList($("#dQueue"));
  const st = style(),
    ef = st.enemyForm || {};
  $("#dRound").textContent = st.roundText
    ? st.roundText(I, true)
    : I.active
      ? "Round " + (I.round || 1)
      : I.rollcall
        ? "Waiting for " + st.waitingText
        : "";
  $("#dInitTitle").textContent = st.title;
  $("#dReorder").classList.toggle("hide", !st.usesRolls);
  $("#dAsk").classList.toggle("hide", !st.askLabel);
  if (st.askLabel) $("#dAsk").textContent = st.askLabel;
  $("#dLair").classList.toggle("hide", !feature("lair"));
  // D&D: surprise before combat, and the room's rules (2014, 2024 or both)
  const nSur = Object.keys(surprisedMap()).length;
  $("#dSurprise").classList.toggle("hide", !feature("surprise") || !!I.active);
  $("#dSurprise").textContent = "😮 Surprise" + (nSur ? " (" + nSur + ")" : "");
  $("#dRules").classList.toggle("hide", !SYS().editions);
  if (SYS().editions) $("#dRules").textContent = "📘 Rules: " + rulesShort();
  // add-enemy form: only the inputs this turn style uses
  $("#eBossWrap").classList.toggle("hide", !ef.boss);
  $("#eRel").classList.toggle("hide", !ef.rel);
  $("#eBonus").classList.toggle("hide", !ef.bonus);
  if (ef.bonus) $("#eBonus").placeholder = ef.bonus;
  $("#eRoll").classList.toggle("hide", !ef.roll);
  if (ef.roll) $("#eRoll").placeholder = ef.roll;
  const def = defense();
  $("#eAC").classList.toggle("hide", !def);
  if (def) $("#eAC").placeholder = def.enemyLabel;
  if (!S.eHintDefault) S.eHintDefault = $("#eHint").innerHTML;
  $("#eHint").innerHTML = (st.enemyHint && st.enemyHint()) || S.eHintDefault;
  renderInitList($("#dInit"), { dm: true });
  renderHidden();
  const list = initList();
  $("#dStart").classList.toggle("hide", !!I.active);
  $("#dEnd").classList.toggle("hide", !I.active && !list.length);
  // the turn style can change the Next / Back buttons (e.g. Cosmere waits for everyone's pick)
  const c = (st.dmControls && st.dmControls(I)) || {};
  $("#dTurn").textContent = c.next || "Next turn ▶";
  $("#dTurn").disabled = !list.length || !!c.nextDisabled;
  $("#dPrev").classList.toggle("hide", c.prev === false);
  $("#dPrev").disabled = !I.active || !!c.prevDisabled;
  if (c.round) $("#dRound").textContent = c.round;
  $("#dPicking").replaceChildren(...(c.panel ? [c.panel] : []));
  const uids = inUids().filter((u) => u !== meUid());
  $("#dPCount").textContent =
    uids.filter((u) => prof(u).online).length + " / " + uids.length + " online";
  const pl = $("#dPlayers");
  pl.replaceChildren();
  if (!uids.length)
    pl.append(
      h("div", { class: "empty" }, "No players yet. Share the room code."),
    );
  const rolls = R().rolls || {};
  uids.forEach((u) => {
    const p = prof(u);
    const nm = h(
      "div",
      {
        class: "name",
        style: "cursor:pointer",
        onclick: () => openSheet(p.name, () => statusPanel(u)),
      },
      p.name,
      S.meta.owner === u ? h("span", { class: "tag" }, "owner") : null,
      lifeSummary(u, true),
      SYS().level && stat(u, "level", null) != null
        ? h("span", { class: "life" }, "⭐ Level " + stat(u, "level", 1))
        : null,
      defBadge({ kind: "player", uid: u }, true),
      typeof rolls[u] === "number"
        ? h("span", { class: "life" }, "🎲 Rolled " + rolls[u])
        : I.rollcall
          ? h("span", { class: "life" }, "🎲 No roll yet")
          : null,
      condChips("p_" + u, false),
    );
    pl.append(
      h(
        "div",
        {
          class:
            "item" +
            (p.online ? "" : " offline") +
            (lifeState(u) === "dead" ? " dead" : ""),
        },
        h("span", { class: "dot" + (p.online ? " on" : "") }),
        avatar(p.av, 36),
        nm,
        h(
          "button",
          {
            class: "iconbtn",
            title: "HP, death saves and conditions",
            onclick: () => openSheet(p.name, () => statusPanel(u)),
          },
          "❤️",
        ),
        S.meta.owner === u
          ? null
          : h(
              "button",
              {
                class: "iconbtn",
                title: "Remove player",
                onclick: (ev) =>
                  confirmTap(ev.currentTarget, "Sure?", () => kick(u)),
              },
              "✕",
            ),
      ),
    );
  });
  renderOwnerCard();
  renderLock();
  renderConn();
  $$("#dm [data-log]").forEach(renderLog);
  $$("#dm [data-leavecampaign]").forEach((x) =>
    x.classList.toggle("hide", isOwner()),
  );
  renderUndo();
  renderDifficulty($("#dDiff"));
  renderReminders($("#dRemind"));
  renderXPBanner($("#dXP"));
  // ⏱ the turn timer: its button, and init/turn kept in step with the current turn
  renderTimerButton($("#dTimer"));
  syncTurnClock();
  $("#dNotes").classList.toggle("hide", !remindersOn());
  $("#dLook").textContent = enemyLookOn()
    ? "🩸 Players see enemy health"
    : "🩸 Enemy health hidden";
  $("#dLook").title = enemyLookOn()
    ? "Players see how hurt enemies look (Unhurt, Bloodied…), never their HP. Tap to hide."
    : "Tap to let players see how hurt enemies look (Unhurt, Bloodied…), never their HP.";
  // every enemy's AC for players (one enemy at a time: its HP sheet)
  $("#dAC").classList.toggle("hide", !def);
  if (def) {
    $("#dAC").textContent = enemyACOn()
      ? "🛡 Players see enemy " + def.enemyLabel
      : "🛡 Enemy " + def.enemyLabel + " hidden";
    $("#dAC").title = enemyACOn()
      ? "Players see every enemy's " +
        def.enemyLabel +
        ", including new ones. Tap to hide them all."
      : "Tap to show players every enemy's " +
        def.enemyLabel +
        ". To show just one, use its HP sheet.";
  }
  $("#dPassive").classList.toggle("hide", !passiveList());
  const ph = !!(R().settings || {}).partyHP;
  // under the players: 🌙 Rest (out of combat) and 🏆 Give XP in the games that have them, 📜 Handouts
  $("#dRest").classList.toggle("hide", !canRest());
  $("#dGiveXP").classList.toggle("hide", !hasXP());
  $("#dHandouts").textContent =
    "📜 Handouts" +
    (handoutList().length ? " (" + handoutList().length + ")" : "");
  $("#dPartyHP").textContent = ph ? "❤️ Party sees HP" : "❤️ HP hidden";
  $("#dPartyHP").title = ph
    ? "Players can see each other\u2019s HP. Tap to hide."
    : "Only you see players\u2019 HP. Tap to share it with the party.";
  // keep the current turn and the buttons together, and pin the Now/Next bar
  placeControls("dInit", "dTurnBar", true);
  renderNowBar(true);
}

// whether players see each other's HP
function togglePartyHP() {
  return W({ "settings/partyHP": (R().settings || {}).partyHP ? null : true })
    .then(() =>
      toast(
        (R().settings || {}).partyHP
          ? "Players can now see each other\u2019s HP"
          : "Player HP is hidden from the party",
      ),
    )
    .catch(quiet);
}

// the DM screen's buttons (the add-enemy form: wireAddEnemy in combat/enemies.js)
export function wireDM() {
  $("#dUndoBtn").onclick = doUndo;

  $("#dEnc").onclick = () => openSheet("Encounters", encounterSheet);
  $("#dArea").onclick = openArea;
  $("#dRest").onclick = openRest;
  $("#dTimer").onclick = openTimer;
  $("#dHandouts").onclick = openHandouts;
  $("#dGiveXP").onclick = openGiveXP;

  $("#dNext").onclick = nextQuestion;

  $("#dReorder").onclick = () => {
    app.reordering = !app.reordering;
    $("#dReorder").textContent = app.reordering ? "✓ Done" : "↕ Reorder";
    $("#dReorder").classList.toggle("btn-gold", app.reordering);
    $("#dReorderTip").classList.toggle("hide", !app.reordering);
    renderDM();
  };

  $("#dTurn").onclick = dmNext;

  $("#dPrev").onclick = dmPrev;

  $("#dStart").onclick = dmStart;

  $("#dEnd").onclick = (e) =>
    confirmTap(e.currentTarget, "Tap again to end", dmEnd);

  $("#dAsk").onclick = () => W({ "init/rollcall": true });

  $("#dMine").onclick = () => openSheet("⭐ My monsters", myMonstersSheet);
  $("#dNotes").onclick = () => openSheet("⏰ Round reminders", remindersSheet);
  $("#dLook").onclick = () => toggleEnemyLook();
  $("#dAC").onclick = () => toggleEnemyAC();
  $("#dPassive").onclick = openPassiveCheck;

  $("#dLair").onclick = addLair;
  $("#dSurprise").onclick = openSurprise;
  $("#dRules").onclick = openRules;

  $("#dPartyHP").onclick = togglePartyHP;

  $("#dClear").onclick = clearQuestions;
}
