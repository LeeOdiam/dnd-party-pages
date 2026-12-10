/* Starts the app and connects buttons to actions. */
import {
  myMonstersSheet,
  pickedExtras,
  resetLookup,
  setupLookup,
} from "./combat/bestiary.js";
import { encounterSheet } from "./combat/encounters.js";
import { addGroup, rollHP, toggleEnemyLook } from "./combat/enemies.js";
import { remindersSheet } from "./combat/reminders.js";
import { style } from "./combat/styles/index.js";
import { dmEnd, dmNext, dmPrev, dmStart } from "./combat/turns.js";
import { B, authReady } from "./core/backend.js";
import { ENEMY_EMOJIS } from "./core/constants.js";
import { W, WR, quiet } from "./core/db.js";
import {
  $,
  $$,
  closeSheet,
  confirmTap,
  errText,
  h,
  joinLink,
  keepAwake,
  openSheet,
  show,
  toast,
} from "./core/dom.js";
import { logEvent } from "./core/log.js";
import { R, S, app, meUid, queue } from "./core/state.js";
import { U, UNDO, doUndo } from "./core/undo.js";
import { cleanName, cleanRoll, store } from "./core/util.js";
import {
  checkAdminAndContinue,
  closeHosts,
  createInvite,
  openHosts,
  redeemInvite,
  resetLoginScreen,
  setLoginMode,
  signUpMode,
} from "./rooms/accounts.js";
import { closeRoom, renameRoom, toggleLock } from "./rooms/admin.js";
import {
  charStore,
  openCharacter,
  rollMyInitiative,
} from "./rooms/character.js";
import {
  createRoom,
  enterRoom,
  exitRoom,
  leaveVoluntarily,
  stopWatching,
} from "./rooms/room.js";
import { renderDM } from "./screens/dm.js";
import { showHome } from "./screens/home.js";
import {
  currentProfile,
  fileToAvatar,
  lastEmoji,
  openProfile,
  profileMode,
  renderPicker,
  setJoinStatus,
} from "./screens/profile.js";
import { askQuestion } from "./screens/queue.js";
import { route, showWait } from "./screens/router.js";
import { listOrder, setListOrder } from "./screens/turn-view.js";
import { SYSTEM_ORDER, systems } from "./systems/index.js";
import { exposeForTests } from "./test-hook.js";

/* =========================================================
   WIRING
   ========================================================= */
$$("[data-home]").forEach(
  (b) =>
    (b.onclick = () => {
      closeHosts();
      showHome();
    }),
);

$("#btnHosts").onclick = () => openHosts();

$("#btnInvite").onclick = () => createInvite();

$("#btnLoginMode").onclick = () => setLoginMode(!signUpMode);

$("#btnRedeem").onclick = () => redeemInvite();

$("#inviteCode").addEventListener("keydown", (e) => {
  if (e.key === "Enter") redeemInvite();
});

$("#btnSignOut2").onclick = async () => {
  await B.signOut();
  resetLoginScreen();
  setLoginMode(false);
};

$("#btnForgot").onclick = async () => {
  const st = $("#loginStatus");
  st.classList.remove("err");
  const email = $("#loginEmail").value.trim();
  if (!email) {
    st.textContent = "Type your email above, then tap Forgot password.";
    st.classList.add("err");
    return;
  }
  try {
    await B.resetPassword(email);
    st.textContent =
      "If that email has an account, a reset link is on its way.";
  } catch (e) {
    st.textContent = errText(e);
    st.classList.add("err");
  }
};

$("#btnJoin").onclick = () => openProfile("join");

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

$("#btnLogin").onclick = async () => {
  const st = $("#loginStatus");
  st.classList.remove("err");
  const email = $("#loginEmail").value.trim(),
    pw = $("#loginPw").value;
  if (app.user && !app.user.anon) {
    st.textContent = "Checking…";
    return checkAdminAndContinue();
  }
  if (!email || !pw) {
    st.textContent = "Enter your email and password.";
    st.classList.add("err");
    return;
  }
  st.textContent = signUpMode ? "Creating your account…" : "Signing in…";
  try {
    if (signUpMode) await B.signUpEmail(email, pw);
    else await B.signInEmail(email, pw);
    app.user = B.current() || app.user;
    $("#loginPw").value = "";
    await checkAdminAndContinue();
  } catch (e) {
    st.textContent = errText(e);
    st.classList.add("err");
  }
};

$("#copyUid").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("#myUid").value);
    toast("Copied");
  } catch {
    $("#myUid").select();
  }
};

$("#joinCode").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
});

$("#btnPhoto").onclick = () => $("#photoInput").click();

$("#btnNoPhoto").onclick = () => {
  app.draftAvatar = { type: "emoji", ...lastEmoji };
  renderPicker();
};

$("#photoInput").onchange = async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    app.draftAvatar = await fileToAvatar(f);
    renderPicker();
  } catch {
    setJoinStatus("Couldn’t read that picture. Try another one.", true);
  }
};

$("#btnDoJoin").onclick = async () => {
  const profile = currentProfile();
  const code = $("#joinCode").value.trim();
  if (profileMode === "join" && !/^\d{6}$/.test(code))
    return setJoinStatus("Enter the 6-digit room code.", true);
  if (!profile.name) return setJoinStatus("Enter your name.", true);
  store.set("pq.lastProfile", { name: profile.name });
  store.set("pq.avatar", app.draftAvatar);
  $("#btnDoJoin").disabled = true;
  setJoinStatus(profileMode === "host" ? "Creating room…" : "Joining…");
  try {
    if (profileMode === "host") await createRoom(profile);
    else await enterRoom(code, profile);
  } catch (e) {
    stopWatching();
    S.code = null;
    $("#btnDoJoin").disabled = false;
    if (e && e.needProfile)
      setJoinStatus("Enter your character\u2019s name.", true);
    else if (e && e.message === "noroom")
      setJoinStatus(
        "No room found with code " + code + ". Check the code with your host.",
        true,
      );
    else if (e && e.notAdmin)
      setJoinStatus(
        "This account can\u2019t create rooms. Ask the admin for an invite code.",
        true,
      );
    else setJoinStatus(errText(e), true);
  }
};

$("#waitCancel").onclick = () => exitRoom();

$$("[data-leave]").forEach((b) => (b.onclick = () => exitRoom()));

$$("[data-leavecampaign]").forEach(
  (b) =>
    (b.onclick = (e) =>
      confirmTap(
        e.currentTarget,
        "Tap again: remove my character",
        leaveVoluntarily,
      )),
);

$$("[data-rename]").forEach((b) => (b.onclick = renameRoom));

$("#pEditChar").onclick = () => openCharacter(false);

$("#pNewChar").onclick = () => openCharacter(true);

$$("[data-share]").forEach(
  (b) =>
    (b.onclick = async () => {
      const code = S.code,
        link = joinLink(code),
        text = "Join my game on Party Queue. Room code: " + code;
      try {
        if (navigator.share) {
          await navigator.share({ title: "Party Queue", text, url: link });
          return;
        }
      } catch {
        return;
      }
      try {
        await navigator.clipboard.writeText(text + "\n" + link);
        toast("Link copied");
      } catch {
        toast(link);
      }
    }),
);

document.addEventListener("click", (e) => {
  if (e.target.closest("[data-lock]") && !e.target.closest("[data-ownercard]"))
    toggleLock();
});

$$("[data-close]").forEach(
  (b) =>
    (b.onclick = (e) =>
      confirmTap(e.currentTarget, "Tap again: delete forever", closeRoom)),
);

$("#lStart").onclick = () => {
  if (S.meta.dm) W({ "meta/phase": "game" });
};

$("#handBtn").onclick = askQuestion;

$("#pRollMe").onclick = rollMyInitiative;

$("#pBonus").addEventListener("change", () => {
  charStore.set({
    ...charStore.get(),
    bonus: cleanRoll($("#pBonus").value) || 0,
  });
});

$("#dUndoBtn").onclick = doUndo;

$("#dEnc").onclick = () => openSheet("Encounters", encounterSheet);

$("#dLair").onclick = U("Add lair action", () => {
  if (Object.values((R().init || {}).enemies || {}).some((e) => e.lair))
    return toast("There\u2019s already a lair action in initiative.");
  const upd = {};
  addGroup({ lair: true }, upd);
  (S.fightGroups = S.fightGroups || []).push({ lair: true });
  WR(upd)
    .then(() => toast("🏰 Lair action added at initiative 20 (loses ties)"))
    .catch(quiet);
});

$("#dPartyHP").onclick = () =>
  W({ "settings/partyHP": (R().settings || {}).partyHP ? null : true })
    .then(() =>
      toast(
        (R().settings || {}).partyHP
          ? "Players can now see each other\u2019s HP"
          : "Player HP is hidden from the party",
      ),
    )
    .catch(quiet);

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

$("#dNext").onclick = U("Next question", () => {
  const q = queue();
  if (q.length) W({ ["hands/" + q[0]]: null, ["qtype/" + q[0]]: null });
});

$("#dClear").onclick = (e) => {
  const q = queue();
  if (!q.length) return;
  confirmTap(
    e.currentTarget,
    "Tap again to clear",
    U("Clear questions", () => {
      const upd = {};
      Object.keys(R().hands || {}).forEach((u) => {
        upd["hands/" + u] = null;
      });
      if (R().qtype) upd.qtype = null;
      W(upd);
    }),
  );
};

$("#dReorder").onclick = () => {
  app.reordering = !app.reordering;
  $("#dReorder").textContent = app.reordering ? "✓ Done" : "↕ Reorder";
  $("#dReorder").classList.toggle("btn-gold", app.reordering);
  $("#dReorderTip").classList.toggle("hide", !app.reordering);
  renderDM();
};

$("#dTurn").onclick = dmNext;

$("#sheetClose").onclick = closeSheet;

$("#sheet").addEventListener("click", (e) => {
  if (e.target.id === "sheet") closeSheet();
});

$("#dPrev").onclick = dmPrev;

$("#dStart").onclick = dmStart;

$("#dEnd").onclick = (e) =>
  confirmTap(e.currentTarget, "Tap again to end", dmEnd);

$("#dAsk").onclick = () => W({ "init/rollcall": true });

ENEMY_EMOJIS.forEach((e) => $("#eEmoji").append(h("option", { value: e }, e)));

setupLookup(); // monster suggestions while typing an enemy's name

SYSTEM_ORDER.forEach((k) =>
  $("#roomSystem").append(h("option", { value: k }, systems()[k].name)),
);

$("#dMine").onclick = () => openSheet("⭐ My monsters", myMonstersSheet);
$("#dNotes").onclick = () => openSheet("⏰ Round reminders", remindersSheet);
$("#dLook").onclick = () => toggleEnemyLook();
// Unknown enemies: what players see instead (optional)
$("#eMask").onchange = () =>
  $("#eAlias").classList.toggle("hide", !$("#eMask").checked);

$("#eAdd").onclick = U("Add enemies", () => {
  const g = {
    name: cleanName($("#eName").value) || "Enemy",
    emoji: $("#eEmoji").value,
    count: Math.max(
      1,
      Math.min(20, Math.round(Number($("#eCount").value)) || 1),
    ),
    bonus: cleanRoll($("#eBonus").value) || 0,
    fixed: cleanRoll($("#eRoll").value),
    hp: $("#eHP").value.trim(),
    hidden: $("#eHidden").checked,
    mask: $("#eMask").checked,
    alias: $("#eMask").checked ? cleanName($("#eAlias").value) : "",
    ...pickedExtras(), // picked from the monster list: its id, Daggerheart thresholds
  };
  const ef = style().enemyForm || {};
  if (ef.boss && $("#eBoss").checked) g.boss = true;
  const rel = Math.round(Number($("#eRel").value));
  if (ef.rel && rel >= 2) g.rel = Math.min(9, rel);
  if (ef.needRoll && g.fixed === null) {
    toast(ef.needRoll);
    return;
  }
  if (ef.fixedZero) g.fixed = 0;
  if (!rollHP(g.hp)) {
    toast("HP should be a number like 15 or dice like 2d6+3.");
    return;
  }
  const upd = {},
    r = addGroup(g, upd);
  (S.fightGroups = S.fightGroups || []).push(g);
  toast(
    (r.hidden ? "Hidden: " : "") +
      (g.fixed === null
        ? "rolled " + r.rolled.join(", ")
        : r.names.length + " added at " + g.fixed) +
      (r.hps.length ? " · HP " + r.hps.join(", ") : ""),
  );
  $("#eHP").value = "";
  $("#eName").value = "";
  $("#eRoll").value = "";
  $("#eCount").value = 1;
  $("#eHidden").checked = false;
  $("#eMask").checked = false;
  $("#eAlias").value = "";
  $("#eAlias").classList.add("hide");
  $("#eBoss").checked = false;
  $("#eRel").value = "";
  resetLookup();
  const pr = WR(upd); // records the undo step
  const lastU = UNDO[UNDO.length - 1];
  if (lastU && lastU.label === "Add enemies" && !lastU.after)
    lastU.after = () => {
      const i = S.fightGroups.indexOf(g);
      if (i >= 0) S.fightGroups.splice(i, 1);
    };
  pr.then(() => {
    if (!r.hidden && (R().init || {}).active)
      logEvent(
        "⚠️ " +
          r.names.join(", ") +
          (r.names.length > 1 ? " join" : " joins") +
          " the fight",
      );
  }).catch(quiet);
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") keepAwake();
});

/* ---------- install as an app + offline support ---------- */
if (
  "serviceWorker" in navigator &&
  location.protocol !== "file:" &&
  !window.PQ_BACKEND_FACTORY
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(quiet);
  });
}

(function installHelp() {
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
})();

// ⇅ on either screen: current turn at the bottom (default) or the top, on this phone
document.querySelectorAll("[data-flip]").forEach((b) => {
  b.onclick = () => {
    setListOrder(listOrder() === "up" ? "down" : "up");
    toast(
      listOrder() === "up"
        ? "Current turn at the bottom"
        : "Current turn at the top",
    );
    route();
  };
});

// a refused write has already shown its toast; don't also report it as an unhandled error
window.addEventListener("unhandledrejection", (ev) => {
  if (ev.reason && ev.reason.reported) ev.preventDefault();
});

/* ---------- startup ---------- */
(async function boot() {
  if (!B) {
    show("setup");
    return;
  }
  const saved = store.get("pq2.session");
  const urlCode = new URLSearchParams(location.search).get("code");
  if (saved && saved.code && (!urlCode || urlCode === saved.code)) {
    showWait("Rejoining room " + saved.code + "…");
    try {
      await enterRoom(saved.code, saved.profile || null);
    } catch (e) {
      stopWatching();
      S.code = null;
      store.del("pq2.session");
      if (e && e.needProfile) openProfile("join", saved.code);
      else
        showHome(
          e && e.message === "noroom"
            ? "That room was deleted by its creator."
            : errText(e),
        );
    }
  } else if (urlCode && /^\d{6}$/.test(urlCode)) openProfile("join", urlCode);
  else showHome();
})();

exposeForTests();
