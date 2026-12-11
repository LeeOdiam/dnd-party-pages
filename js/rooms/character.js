/* Your character in a room (remembered per campaign on this device). */
import { surprisedRoll } from "../combat/surprise.js";
import { COLORS, EMOJIS } from "../core/constants.js";
import { W, WR, quiet } from "../core/db.js";
import {
  $,
  avatar,
  closeSheet,
  h,
  openSheet,
  refreshSheet,
  toast,
} from "../core/dom.js";
import { logEvent } from "../core/log.js";
import { clearPlayerData, privatePath } from "../core/schema.js";
import { R, S, inRoom, meUid, members } from "../core/state.js";
import {
  cleanName,
  cleanRoll,
  rollDie,
  safeColor,
  store,
} from "../core/util.js";
import {
  charById,
  charInRoom,
  linkChar,
  roomNumbers,
  saveChar,
} from "./library.js";
import { openCharacterPicker } from "../screens/characters.js";
import { fileToAvatar } from "../screens/profile.js";
import { SYS } from "../systems/index.js";

/* ---------- per room on this device: the initiative bonus ---------- */
// each campaign has its own character, so the bonus is remembered per room (saved characters: rooms/library.js)
export const charStore = {
  get: () => store.get("pq.char." + S.code, {}),
  set: (c) => store.set("pq.char." + S.code, c),
};

/* ---------- changing character in a room (Change character, or after dying) ----------
   The old one leaves the party (it stays in your saved list, free); this one joins with its own numbers. */
export function switchCharacter(c) {
  const uid = meUid(),
    code = S.code,
    old = members()[uid] || {},
    prev = charInRoom(code);
  const upd = clearPlayerData(
    uid,
    {
      ["members/" + uid + "/name"]: c.name,
      ["members/" + uid + "/emoji"]: c.emoji || "🙂",
      ["members/" + uid + "/color"]: safeColor(c.color),
      ["members/" + uid + "/photo"]: !!c.photo,
      ["photos/" + uid]: c.photo || null,
    },
    "character",
  );
  const { upd: hp, stats, priv } = roomNumbers(c, uid);
  Object.assign(upd, hp);
  if (Object.keys(stats).length) upd["stats/" + uid] = stats;
  // its initiative bonus (kept per room on this device)
  const oldStore = charStore.get(),
    cs = { ...oldStore },
    b = (c.nums || {}).bonus;
  delete cs.bonus;
  if (typeof b === "number") cs.bonus = b;
  charStore.set(cs);
  // no copying the room back into a saved character until the room holds the new one
  S.switching = true;
  linkChar(c.id, code, S.meta && S.meta.name);
  WR({
    ...inRoom(upd),
    [privatePath(code, uid)]: Object.keys(priv).length ? priv : null,
  })
    .then(() => {
      const now = charById(c.id);
      if (now) saveChar({ ...now, seeded: code });
      logEvent(
        "🆕 " +
          (old.name || "A character") +
          " leaves the party. " +
          c.name +
          " joins!",
      );
      toast("Welcome, " + c.name + "!");
      closeSheet();
    })
    .catch((e) => {
      charStore.set(oldStore);
      if (prev) linkChar(prev.id, code, S.meta && S.meta.name, code);
      quiet(e);
    })
    .finally(() => {
      S.switching = false;
    });
}

export function characterSheet(isNew) {
  return () => {
    const uid = meUid(),
      m = members()[uid] || {};
    if (!S.charDraft)
      S.charDraft = {
        emoji: m.emoji || EMOJIS[0],
        color: m.color || COLORS[0],
        photo: isNew ? null : (R().photos || {})[uid] || null,
      };
    const d = S.charDraft,
      wrap = h("div");
    if (isNew)
      wrap.append(
        h(
          "p",
          { class: "muted", style: "margin-top:0;font-size:13px" },
          (m.name || "Your character") +
            " leaves the party. The new character starts fresh: no HP, conditions, trackers or initiative roll yet.",
        ),
      );
    const nameIn = h("input", {
      maxlength: "16",
      placeholder: "Character name",
      "data-keep": "char-name-" + (isNew ? "n" : "e"),
    });
    if (!isNew && !S.charNameSet) {
      nameIn.value = m.name || "";
      S.charNameSet = true;
    }
    wrap.append(h("label", {}, "Name"), nameIn, h("label", {}, "Picture"));
    const av = d.photo
      ? { type: "photo", data: d.photo }
      : { type: "emoji", emoji: d.emoji, color: d.color };
    const grid = h("div", { class: "picker" });
    EMOJIS.forEach((e) =>
      grid.append(
        h(
          "button",
          {
            class: !d.photo && d.emoji === e ? "sel" : "",
            onclick: () => {
              d.emoji = e;
              d.photo = null;
              refreshSheet();
            },
          },
          e,
        ),
      ),
    );
    const cols = h("div", { class: "picker", style: "margin-top:8px" });
    COLORS.forEach((c) => {
      const b = h("button", {
        class: "swatch" + (!d.photo && d.color === c ? " sel" : ""),
        onclick: () => {
          d.color = c;
          d.photo = null;
          refreshSheet();
        },
      });
      b.style.background = c;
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
          toast("Couldn\u2019t read that picture.");
        }
      },
    });
    wrap.append(
      grid,
      cols,
      h(
        "div",
        { class: "preview" },
        avatar(av, 56),
        file,
        h(
          "button",
          { class: "btn-ghost btn-small", onclick: () => file.click() },
          "📷 Use a photo",
        ),
      ),
    );
    wrap.append(
      h(
        "button",
        {
          class: "btn-gold btn-big",
          style: "margin-top:14px",
          onclick: () => saveCharacter(isNew, nameIn.value),
        },
        isNew ? "Create character" : "Save",
      ),
    );
    return wrap;
  };
}

export function openCharacter(isNew) {
  if (isNew) return openCharacterPicker(); // make a new one, or pick one of your saved characters
  S.charDraft = null;
  S.charNameSet = false;
  openSheet(isNew ? "New character" : "Edit character", characterSheet(isNew));
}

export function saveCharacter(isNew, rawName) {
  const uid = meUid(),
    m = members()[uid] || {},
    d = S.charDraft || {};
  const name = cleanName(rawName);
  if (!name) return toast("Give your character a name.");
  const upd = {
    ["members/" + uid + "/name"]: name,
    ["members/" + uid + "/emoji"]: d.emoji || "🙂",
    ["members/" + uid + "/color"]: safeColor(d.color),
    ["members/" + uid + "/photo"]: !!d.photo,
    ["photos/" + uid]: d.photo || null,
  };
  if (isNew) clearPlayerData(uid, upd, "character");
  // a new character starts without the old one's private numbers (passives), which live outside the room
  (isNew ? WR({ ...inRoom(upd), [privatePath(S.code, uid)]: null }) : W(upd))
    .then(() => {
      if (isNew) {
        charStore.set({});
        logEvent(
          "🆕 " +
            (m.name || "A character") +
            " leaves the party. " +
            name +
            " joins!",
        );
        toast("Welcome, " + name + "!");
      } else if (m.name && m.name !== name)
        logEvent("✎ " + m.name + " is now " + name);
      S.charDraft = null;
      closeSheet();
    })
    .catch(quiet);
}

export function rollMyInitiative() {
  const c = charStore.get(),
    bonus = cleanRoll($("#pBonus").value) || 0;
  charStore.set({ ...c, bonus });
  // surprised under the 2024 rules: two dice, the lower kept
  const sr = surprisedRoll(SYS().initDie || 20),
    d = sr ? sr.d : rollDie(SYS().initDie || 20),
    total = Math.max(-20, Math.min(99, d + bonus));
  W({ ["rolls/" + meUid()]: total })
    .then(() =>
      toast(
        "🎲 " +
          (sr ? "(" + sr.note + ") " : "") +
          d +
          (bonus ? (bonus > 0 ? " + " : " − ") + Math.abs(bonus) : "") +
          " = " +
          total,
      ),
    )
    .catch(quiet);
}
