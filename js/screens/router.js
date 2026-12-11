/* Which screen to show, based on the room state. */
import { syncOrder } from "../combat/turns.js";
import { $, $$, keepAwake, refreshSheet, show } from "../core/dom.js";
import { pruneLog } from "../core/log.js";
import { S, isDM } from "../core/state.js";
import { unlinkRoom, watchCharacter } from "../rooms/library.js";
import { leaveRoom, maybeWatchSecrets } from "../rooms/room.js";
import { renderDM } from "./dm.js";
import { renderLobby } from "./lobby.js";
import { renderPlayer } from "./player.js";
import { gm } from "../systems/index.js";
import { watchKnockouts } from "../systems/life.js";

/* ---------- routing ---------- */
export function route() {
  if (!S.code) return;
  if (S.meta === null) {
    unlinkRoom(S.code); // your saved character there is free again
    leaveRoom(
      S.seenMeta
        ? "The room was deleted by its creator."
        : "That room no longer exists.",
    );
    return;
  }
  if (S.member === null && S.seenMember) {
    unlinkRoom(S.code);
    leaveRoom(
      S.lastStatus === "pending"
        ? "The DM didn’t let you in."
        : "You were removed from the room.",
    );
    return;
  }
  if (S.meta === undefined || !S.member) {
    showWait("Joining room " + S.code + "…");
    return;
  }
  if (S.member.status === "pending") {
    renderLobby();
    show("lobby");
    gmWords($("#lobby"));
    return;
  }
  if (!S.room) {
    showWait("Loading the room…");
    return;
  }
  if (S.meta.phase !== "game") {
    renderLobby();
    show("lobby");
    gmWords($("#lobby"));
    return;
  }
  if (isDM()) {
    renderDM();
    show("dm");
  } else {
    renderPlayer();
    show("player");
  }
  refreshSheet();
  gmWords($("#" + (isDM() ? "dm" : "player")));
  gmWords($("#sheet"));
  keepAwake();
}

export function gmWords(root) {
  const g = gm();
  if (g === "DM" || !root) return;
  const fix = (t) =>
    t
      .replace(/\bDM\b/g, g)
      .replace(/\bDMs\b/g, g + "s")
      .replace(/\bDM\u2019s\b/g, g + "\u2019s");
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());)
    if (/\bDM/.test(n.nodeValue)) n.nodeValue = fix(n.nodeValue);
  root.querySelectorAll("[title]").forEach((el) => {
    if (/\bDM/.test(el.title)) el.title = fix(el.title);
  });
}

export function afterRoomChange() {
  maybeWatchSecrets();
  if (isDM()) pruneLog();
  if (isDM() && S.meta.phase === "game") {
    watchKnockouts(); // e.g. Pathfinder: a knocked-out player's initiative moves
    syncOrder();
  }
  watchCharacter(); // your saved character: fill the room from it, or copy changes back (rooms/library.js)
  route();
}

export function showWait(msg) {
  $("#waitMsg").textContent = msg;
  show("wait");
}

export function renderConn() {
  $$("[data-conn]").forEach((d) => d.classList.toggle("on", S.connected));
  $$("[data-offline]").forEach((b) => {
    b.textContent = S.connected
      ? ""
      : "Offline. Reconnecting… (changes will sync when you’re back)";
    b.classList.toggle("on", !S.connected);
  });
}
