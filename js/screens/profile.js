/* The join / create-room profile screen. */
import { COLORS, EMOJIS } from "../core/constants.js";
import { $, avatar, errText, h, show } from "../core/dom.js";
import { S, app } from "../core/state.js";
import { cleanName, store } from "../core/util.js";
import { createRoom, enterRoom, stopWatching } from "../rooms/room.js";
import { SYSTEM_ORDER, systems } from "../systems/index.js";

/* =========================================================
   PROFILE SCREEN
   ========================================================= */

export let lastEmoji = {
  emoji: app.draftAvatar.emoji || EMOJIS[0],
  color: app.draftAvatar.color || COLORS[0],
};

export let profileMode = "join";

export function renderPicker() {
  const ep = $("#emojiPicker");
  ep.replaceChildren();
  EMOJIS.forEach((e) =>
    ep.append(
      h(
        "button",
        {
          class:
            app.draftAvatar.type === "emoji" && app.draftAvatar.emoji === e
              ? "sel"
              : "",
          onclick: () => {
            lastEmoji.emoji = e;
            app.draftAvatar = { type: "emoji", ...lastEmoji };
            renderPicker();
          },
        },
        e,
      ),
    ),
  );
  const cp = $("#colorPicker");
  cp.replaceChildren();
  COLORS.forEach((c) => {
    const b = h("button", {
      class:
        "swatch" +
        (app.draftAvatar.type === "emoji" && app.draftAvatar.color === c
          ? " sel"
          : ""),
      onclick: () => {
        lastEmoji.color = c;
        app.draftAvatar = { type: "emoji", ...lastEmoji };
        renderPicker();
      },
    });
    b.style.background = c;
    cp.append(b);
  });
  $("#avatarPreview").replaceChildren(avatar(app.draftAvatar, 64));
  $("#btnNoPhoto").classList.toggle("hide", app.draftAvatar.type !== "photo");
}

export async function fileToAvatar(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = url;
    });
    const S2 = 112,
      c = document.createElement("canvas");
    c.width = c.height = S2;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    c.getContext("2d").drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      S2,
      S2,
    );
    return { type: "photo", data: c.toDataURL("image/jpeg", 0.75) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function openProfile(mode, code) {
  profileMode = mode;
  $("#joinTitle").textContent =
    mode === "host" ? "Create a room" : "Join a game";
  $("#btnDoJoin").textContent = mode === "host" ? "Create room" : "Join";
  $("#codeWrap").classList.toggle("hide", mode === "host");
  $("#roomNameWrap").classList.toggle("hide", mode !== "host");
  if (mode === "host")
    $("#roomSystem").value = store.get("pq.lastSystem", "dnd5e") || "dnd5e";
  if (code) $("#joinCode").value = code;
  const last = store.get("pq.lastProfile", {});
  if (!$("#joinName").value && last.name) $("#joinName").value = last.name;
  setJoinStatus("");
  $("#btnDoJoin").disabled = false;
  renderPicker();
  show("join");
}

export function setJoinStatus(msg, err) {
  const s = $("#joinStatus");
  s.textContent = msg;
  s.classList.toggle("err", !!err);
}

export function currentProfile() {
  const name = cleanName($("#joinName").value);
  const p = { name };
  if (app.draftAvatar.type === "photo") {
    p.photo = app.draftAvatar.data;
    p.emoji = lastEmoji.emoji;
    p.color = lastEmoji.color;
  } else {
    p.emoji = app.draftAvatar.emoji;
    p.color = app.draftAvatar.color;
  }
  return p;
}

// the name-and-picture screen (joining, or creating a room)
export function wireProfile() {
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
          "No room found with code " +
            code +
            ". Check the code with your host.",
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

  SYSTEM_ORDER.forEach((k) =>
    $("#roomSystem").append(h("option", { value: k }, systems()[k].name)),
  );
}
