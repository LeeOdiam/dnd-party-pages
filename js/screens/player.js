/* The player screen. */
import { initList } from "../combat/order.js";
import { renderRestCard } from "../combat/rest.js";
import { speedOf } from "../combat/styles/common.js";
import { style } from "../combat/styles/index.js";
import { surpriseNote } from "../combat/surprise.js";
import { timerChip } from "../combat/timer.js";
import { W, quiet } from "../core/db.js";
import { $, $$, avatar, buzz, h, keepRebuild } from "../core/dom.js";
import { renderLog } from "../core/log.js";
import { R, S, isOwner, meUid, members, prof, queue } from "../core/state.js";
import { cleanRoll } from "../core/util.js";
import {
  charStore,
  openCharacter,
  rollMyInitiative,
} from "../rooms/character.js";
import { renderPlayerHandouts } from "./handouts.js";
import { renderNowBar } from "./now-bar.js";
import { renderOwnerCard } from "./owner.js";
import { askQuestion, renderQueueList } from "./queue.js";
import { renderConn } from "./router.js";
import { renderInitList } from "./turn-list.js";
import { placeControls } from "./turn-view.js";
import { gm } from "../systems/index.js";
import { lifeState, statusPanel, turnBanner } from "../systems/life.js";

export function renderPlayer() {
  const uid = meUid(),
    p = prof(uid),
    I = R().init || {};
  $("#pCode").textContent = S.code;
  $("#pName").textContent = S.meta.name || "";
  $("#pMe").replaceChildren(
    avatar(p.av, 34),
    h(
      "b",
      {
        class: "name",
        style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap",
      },
      p.name,
    ),
  );
  const st = style(),
    myRoll = (R().rolls || {})[uid],
    choice = speedOf("p_" + uid),
    mySt = lifeState(uid);
  $("#pRound").textContent = st.roundText
    ? st.roundText(I, false)
    : I.active
      ? "Round " + (I.round || 1)
      : "";
  renderInitList($("#pInit"), {});
  $("#pInitTitle").textContent = st.title;
  const rr = st.rollRow;
  $("#pRollRow").classList.toggle("hide", !rr);
  $("#pBonusRow").classList.toggle("hide", !(rr && rr.bonus));
  if (rr) $("#pRollInput").placeholder = rr.placeholder;
  $("#pTurnPick").replaceChildren(
    ...(st.playerPicker ? st.playerPicker(uid, I) : []),
  );
  $("#pRollNote").textContent =
    rr && typeof myRoll === "number"
      ? rr.note(myRoll) + " (send again to change it)"
      : "";
  keepRebuild($("#pStatus"), statusPanel(uid));
  $$("#player [data-leavecampaign]").forEach((b) =>
    b.classList.toggle("hide", isOwner()),
  );
  const noDM = !(S.meta.dm && members()[S.meta.dm]);
  $("[data-offline]") &&
    $$("#player [data-nodm]").forEach((b) => {
      b.classList.toggle("on", noDM);
    });
  const myTurn = !!((I.active || st.isCurrent) && I.currentId === "p_" + uid);
  // on deck: the creature after the current one
  const L0 = initList(),
    ci = L0.findIndex((e) => e.id === I.currentId);
  const onDeck = !!(
    I.active &&
    !myTurn &&
    L0.length > 1 &&
    ci >= 0 &&
    L0[(ci + 1) % L0.length].id === "p_" + uid
  );
  $("#pNext").classList.toggle("on", onDeck);
  if (onDeck && !S.wasNext) buzz(120);
  S.wasNext = onDeck;
  if (document.activeElement !== $("#pBonus")) {
    const b = charStore.get().bonus;
    $("#pBonus").value = b ? b : "";
  }
  $("#pTurn").textContent =
    st.myTurnText && mySt === "ok" ? st.myTurnText : turnBanner(mySt);
  if (myTurn) {
    const tc = timerChip(); // ⏱ how long the turn has left
    if (tc) $("#pTurn").append(" ", tc);
  }
  $("#pTurn").classList.toggle("on", myTurn);
  if (myTurn && !S.wasMyTurn) buzz([200, 100, 200]);
  S.wasMyTurn = myTurn;
  const enemyIds = Object.keys(I.enemies || {});
  if (
    S.knownEnemies &&
    I.active &&
    enemyIds.some((id) => !S.knownEnemies.has(id))
  ) {
    $("#pNew").classList.add("on");
    buzz([80, 60, 80, 60, 200]);
    clearTimeout(S.newTimer);
    S.newTimer = setTimeout(() => $("#pNew").classList.remove("on"), 5000);
  }
  S.knownEnemies = new Set(enemyIds);
  const ask = st.ask({ I, myRoll, choice, state: mySt });
  $("#pAsk").textContent = st.askText ? st.askText(gm()) : "";
  if (ask && !S.askShown) buzz(150);
  S.askShown = ask;
  $("#pAsk").classList.toggle("on", ask);
  // surprised (D&D): what it means for you now
  const sn = surpriseNote(meUid());
  $("#pSurprise").textContent = sn || "";
  $("#pSurprise").classList.toggle("on", !!sn);
  // a rest the DM started: what this player rolls or picks for it
  renderRestCard($("#pRest"));
  // handouts: a banner for a new one, and the card to open them again
  renderPlayerHandouts();
  const q = queue();
  $("#pQCount").textContent = q.length + " waiting";
  renderQueueList($("#pQueue"));
  const pos = q.indexOf(uid),
    inQ = pos >= 0;
  const btn = $("#handBtn");
  btn.textContent = inQ ? "Leave the queue" : "✋ I have a question";
  btn.className = inQ ? "btn-ghost" : "btn-gold";
  $("#handPos").textContent =
    pos === 0
      ? "🗣️ You’re up, ask away!"
      : inQ
        ? "You’re #" + (pos + 1) + " in line"
        : "";
  if (pos === 0 && !S.wasTop) buzz([120, 80, 120]);
  S.wasTop = pos === 0;

  renderOwnerCard();
  renderConn();
  $$("#player [data-log]").forEach(renderLog);
  placeControls("pInit", "pTurnBar");
  renderNowBar(false);
}

// the player screen's buttons
export function wirePlayer() {
  $("#pEditChar").onclick = () => openCharacter(false);

  $("#pNewChar").onclick = () => openCharacter(true);

  $("#handBtn").onclick = askQuestion;

  $("#pRollMe").onclick = rollMyInitiative;

  $("#pBonus").addEventListener("change", () => {
    charStore.set({
      ...charStore.get(),
      bonus: cleanRoll($("#pBonus").value) || 0,
    });
  });

  $("#pRollBtn").onclick = () => {
    const v = cleanRoll($("#pRollInput").value);
    const rr = style().rollRow;
    if (v !== null && rr && rr.min && v < rr.min) {
      $("#pRollNote").textContent = "Enter a number from " + rr.min + " to 99.";
      return;
    }
    if (v === null) {
      $("#pRollNote").textContent = "Enter a number from -20 to 99.";
      return;
    }
    $("#pRollInput").value = "";
    W({ ["rolls/" + meUid()]: v }).catch(quiet);
  };

  $("#pRollInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("#pRollBtn").click();
  });
}
