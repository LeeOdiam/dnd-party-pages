/* Home screen and the My rooms list. */
import { B, authReady } from "../core/backend.js";
import { quiet } from "../core/db.js";
import { $, $$, avatar, errText, h, show } from "../core/dom.js";
import { S, app } from "../core/state.js";
import {
  checkAdminAndContinue,
  closeHosts,
  renderOwnerLine,
  resetLoginScreen,
  setLoginMode,
} from "../rooms/accounts.js";
import { unlinkRoom } from "../rooms/library.js";
import { enterRoom, stopWatching } from "../rooms/room.js";
import { openBackup } from "./backup.js";
import { showChars } from "./characters.js";
import { openProfile, setJoinStatus } from "./profile.js";
import { showWait } from "./router.js";

export async function renderMyRooms() {
  const box = $("#myRooms");
  if (!box || !B) return;
  await authReady;
  if (!app.user) {
    box.replaceChildren();
    return;
  }
  const uid = app.user.uid;
  let list = {};
  try {
    list = (await B.get("userRooms/" + uid)) || {};
  } catch {}
  const codes = Object.entries(list)
    .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    .map(([c]) => c);
  if (!codes.length) {
    box.replaceChildren();
    return;
  }
  const rows = await Promise.all(
    codes.map(async (c) => {
      const meta = await B.get("rooms/" + c + "/meta").catch(() => null);
      const mem = meta
        ? await B.get("rooms/" + c + "/members/" + uid).catch(() => null)
        : null;
      return { c, meta, mem };
    }),
  );
  if (!app.user || app.user.uid !== uid) return;
  const card = h(
    "div",
    { class: "card" },
    h(
      "div",
      { class: "card-head" },
      h("h2", {}, "My rooms"),
      h("span", { class: "pill" }, String(rows.length)),
    ),
  );
  const l = h("div", { class: "list" });
  rows.forEach(({ c, meta, mem }) => {
    const forget = h(
      "button",
      {
        class: "iconbtn",
        title: "Remove from list",
        onclick: (ev) => {
          ev.stopPropagation();
          B.remove("userRooms/" + uid + "/" + c)
            .then(renderMyRooms)
            .catch(quiet);
        },
      },
      "✕",
    );
    if (!meta || !mem) {
      unlinkRoom(c); // gone, or you're not in it: its character is free again
      l.append(
        h(
          "div",
          { class: "item offline" },
          h(
            "div",
            { class: "name" },
            h("b", {}, (meta && meta.name) || "Room " + c),
            h(
              "span",
              { class: "life" },
              !meta
                ? "Deleted by its creator"
                : "You\u2019re no longer in this room",
            ),
          ),
          forget,
        ),
      );
      return;
    }
    const tags = [
      meta.owner === uid ? "creator" : null,
      meta.dm === uid ? "DM" : null,
    ].filter(Boolean);
    l.append(
      h(
        "div",
        { class: "item myroom", onclick: () => openMyRoom(c) },
        avatar({ type: "emoji", emoji: mem.emoji, color: mem.color }, 40),
        h(
          "div",
          { class: "name" },
          h("b", {}, meta.name || "Room " + c),
          h(
            "span",
            { class: "life" },
            "as " +
              mem.name +
              " · code " +
              c +
              (tags.length ? " · " + tags.join(", ") : "") +
              (mem.status === "pending" ? " · waiting to be let in" : ""),
          ),
        ),
        h("button", { class: "btn-small btn-gold" }, "Open"),
      ),
    );
  });
  card.append(l);
  box.replaceChildren(card);
}

export async function openMyRoom(c) {
  showWait("Opening room " + c + "…");
  try {
    await enterRoom(c, null);
  } catch (e) {
    stopWatching();
    S.code = null;
    if (e && e.needProfile) {
      openProfile("join", c);
      setJoinStatus("Make a character for this room.");
      return;
    }
    showHome(
      e && e.message === "noroom"
        ? "That room was deleted by its creator."
        : errText(e),
    );
  }
}

export function showHome(msg) {
  const b = $("#homeMsg");
  b.textContent = msg || "";
  b.classList.toggle("on", !!msg);
  renderOwnerLine();
  renderMyRooms();
  show(B ? "home" : "setup");
}

// the home screen's buttons (wired once, at startup)
export function wireHome() {
  $$("[data-home]").forEach(
    (b) =>
      (b.onclick = () => {
        closeHosts();
        showHome();
      }),
  );

  $("#btnJoin").onclick = () => openProfile("join");

  $("#btnChars").onclick = () => showChars();
  $("#btnBackup").onclick = openBackup;

  $("#btnHost").onclick = async () => {
    await authReady;
    resetLoginScreen();
    setLoginMode(false);
    if (app.user && !app.user.anon) {
      show("login");
      checkAdminAndContinue();
      return;
    }
    show("login");
  };

  installHelp();
}

// "Install" on the home screen: the browser's own prompt where it has one, otherwise how to do it
function installHelp() {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;
  if (standalone) return;
  const btn = $("#btnInstall"),
    tip = $("#installTip");
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove("hide");
    tip.classList.add("hide");
  });
  btn.onclick = async () => {
    if (!deferred) return;
    deferred.prompt();
    try {
      await deferred.userChoice;
    } catch {}
    deferred = null;
    btn.classList.add("hide");
  };
  window.addEventListener("appinstalled", () => {
    btn.classList.add("hide");
    tip.classList.add("hide");
  });
  const ios =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  tip.textContent = ios
    ? "To install: tap the Share button in Safari, then “Add to Home Screen”."
    : "Tip: use your browser’s menu → “Add to Home Screen” to install it like an app.";
  tip.classList.remove("hide");
}
