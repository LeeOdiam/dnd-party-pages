/* Saved characters on screen (the data: rooms/library.js):
   - My characters (home screen): the list, with where each one is; new, edit, duplicate, delete
   - the character sheet: name, picture, game, level and the numbers copied from a character sheet
   - choosing one: when joining a room (screens/profile.js), and in a room (Change character, or after dying),
     where a character already in another room can't come along, but a duplicate can */
import { COLORS, EMOJIS } from "../core/constants.js";
import {
  $,
  avatar,
  closeSheet,
  confirmTap,
  h,
  openSheet,
  refreshSheet,
  show,
  toast,
} from "../core/dom.js";
import { S } from "../core/state.js";
import { cleanName, store } from "../core/util.js";
import { switchCharacter } from "../rooms/character.js";
import {
  charById,
  charInRoom,
  charValue,
  chars,
  deleteChar,
  duplicateChar,
  gameName,
  newCharId,
  saveChar,
  sheetFields,
} from "../rooms/library.js";
import { openMyRoom } from "./home.js";
import { fileToAvatar } from "./profile.js";
import {
  SYS,
  SYSTEM_ORDER,
  parseGameChoice,
  systems,
} from "../systems/index.js";

const avOf = (c) =>
  c.photo
    ? { type: "photo", data: c.photo }
    : { type: "emoji", emoji: c.emoji, color: c.color };

// one character in a list: picture, name, game and level, and where it is
export function charRow(c, buttons) {
  const lvl = (c.nums || {}).level;
  return h(
    "div",
    { class: "item charrow" + (c.dead ? " dead" : "") },
    avatar(avOf(c), 40),
    h(
      "div",
      { class: "name" },
      h("b", {}, c.name),
      h(
        "span",
        { class: "life" },
        gameName(c.game) +
          (lvl ? " · Level " + lvl : "") +
          (c.dead ? " · 💀 died" : ""),
      ),
      h(
        "span",
        { class: "life charwhere" + (c.room ? " inroom" : "") },
        c.room
          ? "In " + (c.roomName || "room") + " · code " + c.room
          : "Free to join a game",
      ),
    ),
    ...(buttons || []).filter(Boolean),
  );
}

/* ---------- My characters (home screen) ---------- */
export function showChars() {
  renderChars();
  show("mychars");
}

export function renderChars() {
  const box = $("#charList"),
    list = chars().sort(
      (a, b) => !!a.dead - !!b.dead || a.name.localeCompare(b.name),
    );
  box.replaceChildren();
  if (!list.length)
    box.append(
      h(
        "div",
        { class: "empty" },
        "No characters yet. Make one here, then bring it into a game when you join.",
      ),
    );
  list.forEach((c) =>
    box.append(
      charRow(c, [
        c.room
          ? h(
              "button",
              {
                class: "btn-small btn-gold",
                title: "Changes to a character in a game are made in the game",
                onclick: () => openMyRoom(c.room),
              },
              "Open",
            )
          : h(
              "button",
              {
                class: "iconbtn",
                title: "Edit",
                onclick: () =>
                  openCharEditor({ id: c.id, onSave: renderChars }),
              },
              "✎",
            ),
        h(
          "button",
          {
            class: "iconbtn",
            title: "Duplicate",
            onclick: () => {
              const d = duplicateChar(c.id);
              renderChars();
              toast("Made " + d.name + ", a free copy of " + c.name);
            },
          },
          "⧉",
        ),
        c.room
          ? null
          : h(
              "button",
              {
                class: "iconbtn",
                title: "Delete",
                onclick: (ev) =>
                  confirmTap(ev.currentTarget, "Delete?", () => {
                    deleteChar(c.id);
                    renderChars();
                  }),
              },
              "✕",
            ),
      ]),
    ),
  );
}

/* ---------- the character sheet ---------- */
let draft = null;

// opts: { id (edit), game, fixedGame (can't change game), onSave(c), title }
export function openCharEditor(opts = {}) {
  const c = opts.id ? charById(opts.id) : null;
  draft = c
    ? JSON.parse(JSON.stringify(c))
    : {
        name: "",
        emoji: EMOJIS[0],
        color: COLORS[0],
        photo: null,
        game:
          opts.game ||
          parseGameChoice(store.get("pq.lastSystem", "dnd5e")).system,
        nums: {},
        passives: {},
      };
  openSheet(opts.title || (c ? "✎ " + c.name : "New character"), () =>
    editorSheet(c, opts),
  );
}

function editorSheet(c, opts) {
  const d = draft,
    wrap = h("div");
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Kept on this phone. Copy the numbers from your character sheet; you can change them in the game too.",
    ),
  );
  const nameIn = h("input", {
    maxlength: "16",
    placeholder: "Character name",
    value: d.name || "",
    "data-keep": "ce-name",
  });
  wrap.append(h("label", {}, "Name"), nameIn, h("label", {}, "Picture"));
  const grid = h("div", { class: "picker" });
  EMOJIS.forEach((e) =>
    grid.append(
      h(
        "button",
        {
          class: !d.photo && d.emoji === e ? "sel" : "",
          onclick: () => {
            Object.assign(d, { emoji: e, photo: null });
            refreshSheet();
          },
        },
        e,
      ),
    ),
  );
  const cols = h("div", { class: "picker", style: "margin-top:8px" });
  COLORS.forEach((col) => {
    const b = h("button", {
      class: "swatch" + (!d.photo && d.color === col ? " sel" : ""),
      onclick: () => {
        Object.assign(d, { color: col, photo: null });
        refreshSheet();
      },
    });
    b.style.background = col;
    cols.append(b);
  });
  const file = h("input", {
    type: "file",
    accept: "image/*",
    class: "hide",
    onchange: async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      try {
        d.photo = (await fileToAvatar(f)).data;
        refreshSheet();
      } catch {
        toast("Couldn’t read that picture.");
      }
    },
  });
  wrap.append(
    grid,
    cols,
    h(
      "div",
      { class: "preview" },
      avatar(avOf(d), 56),
      file,
      h(
        "button",
        { class: "btn-ghost btn-small", onclick: () => file.click() },
        "📷 Use a photo",
      ),
    ),
  );
  // the game (fixed when it's made for a room)
  if (opts.fixedGame)
    wrap.append(
      h(
        "div",
        { class: "muted", style: "margin-top:10px" },
        "🎲 " + gameName(d.game),
      ),
    );
  else {
    const sel = h("select", {
      onchange: (ev) => {
        d.game = ev.target.value;
        refreshSheet();
      },
    });
    SYSTEM_ORDER.forEach((k) => {
      const o = h("option", { value: k }, systems()[k].name);
      if (k === d.game) o.selected = true;
      sel.append(o);
    });
    wrap.append(h("label", {}, "Game"), sel);
  }
  // the numbers to copy from the character sheet
  const fields = sheetFields(d.game),
    inputs = {};
  if (fields.length)
    wrap.append(
      h("label", {}, "From your character sheet"),
      h(
        "div",
        { class: "sheetnums" },
        fields.map((f) => {
          const v = charValue(d, f);
          inputs[f.id] = h("input", {
            type: "number",
            inputmode: "numeric",
            placeholder: "–",
            value: typeof v === "number" ? String(v) : "",
            "data-keep": "ce-" + d.game + "-" + f.id,
          });
          return h(
            "label",
            { class: "sheetnum" },
            h("span", {}, f.label),
            inputs[f.id],
            f.hint ? h("small", {}, f.hint) : null,
          );
        }),
      ),
    );
  wrap.append(
    h(
      "button",
      {
        class: "btn-gold btn-big",
        style: "margin-top:14px",
        onclick: () => saveEditor(c, opts, nameIn, fields, inputs),
      },
      c ? "Save" : "Create character",
    ),
  );
  return wrap;
}

function saveEditor(c, opts, nameIn, fields, inputs) {
  const d = draft,
    name = cleanName(nameIn.value);
  if (!name) return toast("Give your character a name.");
  const nums = {},
    passives = {};
  for (const f of fields) {
    const raw = inputs[f.id].value.trim();
    if (!raw) continue;
    const n = Math.round(Number(raw));
    if (!(Number.isFinite(n) && n >= f.min && n <= f.max))
      return toast(
        f.label + " should be a number from " + f.min + " to " + f.max + ".",
      );
    if (f.kind === "private") passives[f.id] = n;
    else nums[f.id] = n;
  }
  const out = saveChar({
    ...d,
    id: c ? c.id : newCharId(),
    name,
    nums,
    passives,
    cur:
      typeof d.cur === "number" && typeof nums.hp === "number"
        ? Math.min(d.cur, nums.hp)
        : undefined,
  });
  draft = null;
  closeSheet();
  toast((c ? "Saved " : "Made ") + name);
  if (opts.onSave) opts.onSave(out);
}

/* ---------- choosing one ---------- */
// The characters for this game. A character in another room can't be chosen, but a copy of it can.
export function charChoices(game, code, onChoose, opts = {}) {
  const list = chars()
    .filter((c) => c.game === game && c.id !== opts.except)
    .sort(
      (a, b) =>
        !!a.dead - !!b.dead ||
        !!(a.room && a.room !== code) - !!(b.room && b.room !== code) ||
        a.name.localeCompare(b.name),
    );
  const wrap = h("div", { class: "list charchoices" });
  if (!list.length)
    wrap.append(
      h(
        "div",
        { class: "empty" },
        "No saved " + gameName(game) + " characters yet.",
      ),
    );
  list.forEach((c) =>
    wrap.append(
      charRow(c, [
        h(
          "button",
          {
            class:
              "btn-small" +
              (opts.selected === c.id ? " btn-gold" : " btn-ghost"),
            onclick: () => pickChar(c, code, onChoose),
          },
          opts.selected === c.id ? "✓ Chosen" : "Choose",
        ),
      ]),
    ),
  );
  return wrap;
}

function pickChar(c, code, onChoose) {
  if (c.room && c.room !== code) return elsewhere(c, onChoose);
  if (c.dead && !confirm(c.name + " died. Play them anyway?")) return;
  onChoose(c);
}

// one room per character: say so, and offer a copy
function elsewhere(c, onChoose) {
  openSheet("Already in a game", () =>
    h(
      "div",
      {},
      h(
        "p",
        { class: "elsewhere" },
        c.name +
          " is already in " +
          (c.roomName || "another room") +
          " (code " +
          c.room +
          "). A character can only be in one room at a time.",
      ),
      h(
        "p",
        { class: "muted", style: "font-size:13px" },
        "A duplicate is a separate copy: it can have its own level, HP and everything else.",
      ),
      h(
        "button",
        {
          class: "btn-gold btn-big",
          onclick: () => {
            const d = duplicateChar(c.id);
            closeSheet();
            toast("Made " + d.name + ", a copy of " + c.name);
            onChoose(d);
          },
        },
        "⧉ Duplicate " + c.name + " and use the copy",
      ),
      h(
        "button",
        { class: "btn-ghost btn-big", onclick: closeSheet },
        "Cancel",
      ),
    ),
  );
}

/* ---------- in a room: change character (also after dying) ---------- */
export function openCharacterPicker() {
  const game = SYS().id;
  openSheet("Change character", () => {
    const cur = charInRoom(S.code),
      wrap = h("div");
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        (cur ? cur.name : "Your character") +
          " leaves the party (and stays in your list). The one you choose joins with its own HP, level and numbers.",
      ),
      h(
        "button",
        {
          class: "btn-gold btn-big",
          onclick: () =>
            openCharEditor({
              game,
              fixedGame: true,
              title: "New character",
              onSave: switchCharacter,
            }),
        },
        "＋ Make a new character",
      ),
      h("label", {}, "Or one of yours"),
      charChoices(game, S.code, switchCharacter, { except: cur && cur.id }),
    );
    return wrap;
  });
}

// the My characters screen's own button (the home screen's is wired in home.js)
export function wireCharacters() {
  $("#charNew").onclick = () => openCharEditor({ onSave: renderChars });
}
