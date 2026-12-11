/* The join / create-room profile screen. */
import { B, ensureAuth } from "../core/backend.js";
import { COLORS, EMOJIS } from "../core/constants.js";
import { $, avatar, errText, h, show } from "../core/dom.js";
import { S, app } from "../core/state.js";
import { cleanName, store } from "../core/util.js";
import {
  charById,
  chars,
  linkChar,
  markPersona,
  watchCharacter,
} from "../rooms/library.js";
import { createRoom, enterRoom, stopWatching } from "../rooms/room.js";
import { charChoices, openCharEditor } from "./characters.js";
import { gameChoices } from "../systems/index.js";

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
  joinChoice = null;
  $("#joinTitle").textContent =
    mode === "host" ? "Create a room" : "Join a game";
  $("#btnDoJoin").textContent = mode === "host" ? "Create room" : "Join";
  $("#codeWrap").classList.toggle("hide", mode === "host");
  $("#roomNameWrap").classList.toggle("hide", mode !== "host");
  if (mode === "host") {
    // the last game picked (with its rule set), if it's still one of the choices
    const game = store.get("pq.lastSystem", "dnd5e") || "dnd5e";
    $("#roomSystem").value = gameChoices().some((c) => c.value === game)
      ? game
      : "dnd5e";
  }
  if (code) $("#joinCode").value = code;
  const last = store.get("pq.lastProfile", {});
  if (!$("#joinName").value && last.name) $("#joinName").value = last.name;
  setJoinStatus("");
  $("#btnDoJoin").disabled = false;
  renderPicker();
  show("join");
  lookUpRoom($("#joinCode").value.trim());
}

/* ---------- playing one of your saved characters (screens/characters.js) ---------- */
let joinChoice = null; // a saved character's id; null: just a name and picture
const roomInfo = {}; // room code -> { game, name }, or null when there's no such room

// the game the room plays: the one picked when creating a room, else the room's (once the code is typed)
function joinGame() {
  if (profileMode === "host") return $("#roomSystem").value || "dnd5e";
  const r = roomInfo[$("#joinCode").value.trim()];
  return r ? r.game : null;
}

async function lookUpRoom(code) {
  if (!/^\d{6}$/.test(code) || roomInfo[code] !== undefined)
    return renderJoinChars();
  renderJoinChars();
  try {
    await ensureAuth();
    const meta = await B.get("rooms/" + code + "/meta");
    roomInfo[code] = meta
      ? { game: meta.system || "dnd5e", name: meta.name || "" }
      : null;
  } catch {
    return;
  }
  renderJoinChars();
}

export function renderJoinChars() {
  const box = $("#joinChars"),
    game = joinGame(),
    code = profileMode === "host" ? "" : $("#joinCode").value.trim();
  let chosen = joinChoice && charById(joinChoice);
  if (chosen && chosen.game !== game) chosen = joinChoice = null; // another room's game
  $("#joinPersona").classList.toggle("hide", !!chosen);
  box.replaceChildren();
  if (!game) {
    if (chars().length)
      box.append(
        h("label", {}, "Play as"),
        h(
          "div",
          { class: "muted", style: "font-size:13px" },
          "Type the room code to choose one of your saved characters.",
        ),
      );
    return;
  }
  const pick = (c) => {
    joinChoice = c.id;
    renderJoinChars();
  };
  box.append(
    ...[
      h("label", {}, "Play as"),
      charChoices(game, code, pick, { selected: joinChoice }),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          {
            class: "btn-small",
            onclick: () =>
              openCharEditor({
                game,
                fixedGame: true,
                title: "New character",
                onSave: pick,
              }),
          },
          "＋ New character",
        ),
        chosen
          ? h(
              "button",
              {
                class: "btn-small btn-ghost",
                onclick: () => {
                  joinChoice = null;
                  renderJoinChars();
                },
              },
              "Just a name and picture",
            )
          : null,
      ),
      chosen
        ? null
        : h(
            "div",
            { class: "muted", style: "font-size:12px;margin-top:6px" },
            "Or just a name and picture, below (e.g. if you\u2019re running the game).",
          ),
    ].filter(Boolean), // no gaps where a part isn't shown
  );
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
    lookUpRoom(e.target.value); // which game: offer your characters for it
  });

  $("#roomSystem").addEventListener("change", () => renderJoinChars());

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
    const chosen = joinChoice && charById(joinChoice);
    const profile = chosen
      ? {
          name: chosen.name,
          emoji: chosen.emoji,
          color: chosen.color,
          photo: chosen.photo || undefined,
        }
      : currentProfile();
    const code = $("#joinCode").value.trim();
    if (profileMode === "join" && !/^\d{6}$/.test(code))
      return setJoinStatus("Enter the 6-digit room code.", true);
    if (!profile.name) return setJoinStatus("Enter your name.", true);
    if (chosen && chosen.room && chosen.room !== code)
      return setJoinStatus(
        chosen.name +
          " is already in another game. Choose it again to make a copy.",
        true,
      );
    if (!chosen) {
      store.set("pq.lastProfile", { name: profile.name });
      store.set("pq.avatar", app.draftAvatar);
    }
    $("#btnDoJoin").disabled = true;
    setJoinStatus(profileMode === "host" ? "Creating room…" : "Joining…");
    try {
      const res =
        profileMode === "host"
          ? await createRoom(profile)
          : await enterRoom(code, profile);
      // a saved character goes into the room with you; otherwise you're just a name and picture there
      if (res && res.isNew) {
        if (chosen) {
          linkChar(chosen.id, S.code, (res.meta && res.meta.name) || "");
          watchCharacter();
        } else markPersona(S.code);
      }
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

  gameChoices().forEach((c) =>
    $("#roomSystem").append(h("option", { value: c.value }, c.label)),
  );
}
