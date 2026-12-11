/* 💾 Backup (home screen): everything the app keeps on this phone, in one file, and back again. Characters,
   the DM's own monsters and saved encounters live only on the phone (localStorage), so a lost phone or cleared
   browser loses them; a backup file is how they move to a new phone too.
   - Save a backup downloads party-queue-backup-<date>.json: { app: 'party-queue', backup: 1, made, chars,
     monsters: { <game>: [...] }, encounters, settings: { <key>: value } }.
   - Restore reads one and adds what this phone doesn't have: nothing here is overwritten or deleted. A
     character already here (same id) stays as it is; a restored character in a room this phone isn't in (or
     that already has one of yours) comes back free. Settings only fill in what this phone hasn't set.
   Room data (HP, the turn order, trackers in a room) is in the database, not here. */
import { B } from "../core/backend.js";
import { closeSheet, h, openSheet, refreshSheet, toast } from "../core/dom.js";
import { app } from "../core/state.js";
import { cleanName, safeColor, store } from "../core/util.js";
import { chars } from "../rooms/library.js";
import { systems } from "../systems/index.js";

const KEYS = {
  chars: "pq.chars",
  monsters: "pq.myMonsters.",
  encounters: "pq.encounters",
};
// settings worth carrying to a new phone (not the ones about one room, or where the dice button sits)
const SETTINGS = [
  /^pq\.avatar$/,
  /^pq\.lastProfile$/,
  /^pq\.lastSystem$/,
  /^pq\.listOrder$/,
  /^pq\.diceTo\.(dm|player)$/,
  /^pq\.gen\.[a-z0-9]+$/,
  /^pq\.bestiaryEd\.[a-z0-9]+$/,
];
const MAX_FILE = 20 * 1024 * 1024;

function storageKeys() {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i));
  } catch {}
  return out;
}

// what's on this phone now, as a backup
export function backupData() {
  const monsters = {},
    settings = {};
  for (const k of storageKeys()) {
    if (k.startsWith(KEYS.monsters)) {
      const l = store.get(k, []);
      if (Array.isArray(l) && l.length)
        monsters[k.slice(KEYS.monsters.length)] = l;
    } else if (SETTINGS.some((re) => re.test(k)))
      settings[k] = store.get(k, null);
  }
  return {
    app: "party-queue",
    backup: 1,
    made: new Date().toISOString(),
    chars: chars(),
    monsters,
    encounters: store.get(KEYS.encounters, []),
    settings,
  };
}

const count = (d) => ({
  chars: d.chars.length,
  monsters: Object.values(d.monsters).reduce((a, l) => a + l.length, 0),
  encounters: d.encounters.length,
});
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
// "2 characters, 3 of your monsters and 1 saved encounter" (only what there is)
function what(c) {
  const l = [
    c.chars && plural(c.chars, "character"),
    c.monsters && plural(c.monsters, "of your monsters", "of your monsters"),
    c.encounters && plural(c.encounters, "saved encounter"),
  ].filter(Boolean);
  return !l.length
    ? "nothing yet"
    : l.length === 1
      ? l[0]
      : l.slice(0, -1).join(", ") + " and " + l[l.length - 1];
}

export function saveBackup() {
  const d = backupData(),
    day = d.made.slice(0, 10);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(d, null, 1)], { type: "application/json" }),
  );
  const a = h("a", {
    href: url,
    download: "party-queue-backup-" + day + ".json",
    style: "display:none",
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  store.set("pq.backupMade", d.made);
  toast("💾 Backup saved: " + what(count(d)));
  refreshSheet();
}

/* ---------- reading one: only what the app itself would have made ---------- */
const num = (v, lo, hi) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi
    ? v
    : undefined;
const str = (v, max) =>
  typeof v === "string" && v.length <= max ? v : undefined;
const room = (v) => (typeof v === "string" && /^[0-9]{6}$/.test(v) ? v : null);

function numbers(o, lo, hi) {
  const out = {};
  if (o && typeof o === "object")
    for (const [k, v] of Object.entries(o))
      if (/^[A-Za-z]{1,20}$/.test(k) && num(v, lo, hi) !== undefined)
        out[k] = v;
  return out;
}
function trackers(o) {
  const out = {};
  if (!o || typeof o !== "object") return out;
  for (const [id, t] of Object.entries(o)) {
    if (!/^[a-z0-9]{1,12}$/.test(id) || !t || typeof t !== "object") continue;
    const n = str(t.n, 24),
      max = num(t.max, 1, 99),
      left = num(t.left, 0, 99),
      r = ["short", "long", "short1", "hd", "none"].includes(t.r) ? t.r : null;
    if (!n || max === undefined || left === undefined || left > max || !r)
      continue;
    out[id] = { n, max, left, r };
    if (t.g === "slots") out[id].g = "slots";
    if (num(t.o, 0, 999) !== undefined) out[id].o = t.o;
  }
  return out;
}
export function cleanChar(c) {
  if (!c || typeof c !== "object") return null;
  const id = str(c.id, 60),
    name = cleanName(c.name),
    game = typeof c.game === "string" && systems()[c.game] ? c.game : null;
  if (!id || !/^c[A-Za-z0-9_-]{3,59}$/.test(id) || !name || !game) return null;
  const out = {
    id,
    name,
    game,
    emoji: str(c.emoji, 16) || "🙂",
    color: safeColor(c.color),
    photo:
      typeof c.photo === "string" &&
      c.photo.startsWith("data:image/") &&
      c.photo.length < 600000
        ? c.photo
        : null,
    nums: numbers(c.nums, -9999999, 9999999),
    passives: numbers(c.passives, 0, 99),
    room: room(c.room),
    roomName: str(c.roomName, 60) || null,
    seeded: room(c.seeded),
    dead: c.dead === true,
  };
  if (num(c.cur, 0, 99999) !== undefined) out.cur = c.cur;
  const t = trackers(c.trk);
  if (Object.keys(t).length) out.trk = t;
  return out;
}
const cleanList = (l, ok) => (Array.isArray(l) ? l.filter(ok) : []);
const isMonster = (m) =>
  m &&
  typeof m === "object" &&
  typeof m.name === "string" &&
  m.name.length <= 60 &&
  typeof m.id === "string";
const isEncounter = (e) =>
  e &&
  typeof e === "object" &&
  typeof e.name === "string" &&
  Array.isArray(e.groups);

// a parsed file -> what can be restored from it, or a message saying why not
export function readBackup(o) {
  if (
    !o ||
    typeof o !== "object" ||
    o.app !== "party-queue" ||
    typeof o.backup !== "number"
  )
    return "That isn’t a Party Queue backup file.";
  if (o.backup > 1)
    return "That backup is from a newer version of the app. Update the app and try again.";
  const monsters = {};
  if (o.monsters && typeof o.monsters === "object")
    for (const [g, l] of Object.entries(o.monsters))
      if (systems()[g]) {
        const ok = cleanList(l, isMonster);
        if (ok.length) monsters[g] = ok;
      }
  const settings = {};
  if (o.settings && typeof o.settings === "object")
    for (const [k, v] of Object.entries(o.settings))
      if (
        SETTINGS.some((re) => re.test(k)) &&
        v != null &&
        JSON.stringify(v).length < 200000
      )
        settings[k] = v;
  return {
    made: str(o.made, 40) || null,
    chars: cleanList(o.chars, Boolean).map(cleanChar).filter(Boolean),
    monsters,
    encounters: cleanList(o.encounters, isEncounter),
    settings,
  };
}

// add what this phone doesn't have; returns what was added and what was already here
export async function restoreBackup(d) {
  const added = { chars: 0, monsters: 0, encounters: 0 },
    had = { chars: 0, monsters: 0, encounters: 0 };
  // which rooms this phone's account is in (a restored character can only be in one of those)
  let mine = {};
  try {
    if (app.user && B) mine = (await B.get("userRooms/" + app.user.uid)) || {};
  } catch {}
  const list = chars(),
    ids = new Set(list.map((c) => c.id));
  for (const c of d.chars) {
    if (ids.has(c.id)) {
      had.chars++;
      continue;
    }
    if (c.room && (!mine[c.room] || list.some((x) => x.room === c.room)))
      Object.assign(c, { room: null, roomName: null, seeded: null });
    list.push(c);
    ids.add(c.id);
    added.chars++;
  }
  store.set(KEYS.chars, list);
  for (const [g, l] of Object.entries(d.monsters)) {
    const now = store.get(KEYS.monsters + g, []),
      names = new Set(now.map((m) => String(m.name).toLowerCase()));
    for (const m of l)
      if (names.has(m.name.toLowerCase())) had.monsters++;
      else {
        now.push(m);
        names.add(m.name.toLowerCase());
        added.monsters++;
      }
    store.set(KEYS.monsters + g, now);
  }
  const encs = store.get(KEYS.encounters, []),
    same = new Set(encs.map((e) => JSON.stringify(e)));
  for (const e of d.encounters)
    if (same.has(JSON.stringify(e))) had.encounters++;
    else {
      encs.push(e);
      same.add(JSON.stringify(e));
      added.encounters++;
    }
  store.set(KEYS.encounters, encs);
  for (const [k, v] of Object.entries(d.settings))
    if (store.get(k, null) == null) store.set(k, v);
  return { added, had };
}

/* ---------- the sheet ---------- */
let picked = null; // a backup read from a file, waiting for "Add to this phone"

export function openBackup() {
  picked = null;
  openSheet("💾 Backup", backupSheet);
}

function backupSheet() {
  const wrap = h("div"),
    here = count(backupData()),
    last = store.get("pq.backupMade", null);
  const file = h("input", {
    type: "file",
    id: "backupFile",
    accept: ".json,application/json",
    style: "display:none",
    onchange: (ev) => readFile(ev.target.files && ev.target.files[0]),
  });
  wrap.append(
    h(
      "p",
      { class: "muted", style: "margin-top:0;font-size:13px" },
      "Your characters, your monsters and saved encounters are kept on this phone only. Save a backup file " +
        "now and then (and to move to a new phone). Games themselves are saved online.",
    ),
    h("div", { class: "backup-here" }, "On this phone: " + what(here)),
    last
      ? h(
          "div",
          { class: "muted", style: "font-size:12px;margin-top:2px" },
          "Last backup: " + new Date(last).toLocaleDateString(),
        )
      : "", // (append() would write out a null)
    h(
      "button",
      { class: "btn-gold btn-big", id: "backupSave", onclick: saveBackup },
      "💾 Save a backup file",
    ),
    file,
    h(
      "button",
      { class: "btn-big", id: "backupOpen", onclick: () => file.click() },
      "📂 Restore from a file",
    ),
  );
  if (picked)
    wrap.append(
      h(
        "div",
        { class: "card backup-found" },
        h(
          "b",
          {},
          "This backup" +
            (picked.made
              ? " from " + new Date(picked.made).toLocaleDateString()
              : ""),
        ),
        h(
          "div",
          { style: "font-size:14px;margin:4px 0 8px" },
          what(count(picked)),
        ),
        h(
          "div",
          { class: "muted", style: "font-size:12px;margin-bottom:8px" },
          "Adds what this phone doesn’t have. Nothing here is changed or deleted.",
        ),
        h(
          "button",
          {
            class: "btn-gold",
            id: "backupRestore",
            style: "width:100%",
            onclick: () =>
              restoreBackup(picked).then(({ added, had }) => {
                picked = null;
                const a = added.chars + added.monsters + added.encounters,
                  hd = had.chars + had.monsters + had.encounters;
                closeSheet();
                toast(
                  (a ? "📂 Added " + what(added) : "Nothing new to add") +
                    (hd ? " (" + hd + " already here)" : ""),
                  true,
                );
              }),
          },
          "📂 Add to this phone",
        ),
      ),
    );
  return wrap;
}

function readFile(f) {
  if (!f) return;
  if (f.size > MAX_FILE)
    return toast("That file is too big to be a backup.", true);
  const r = new FileReader();
  r.onload = () => {
    let o = null;
    try {
      o = JSON.parse(String(r.result));
    } catch {
      return toast("That file isn’t a Party Queue backup.", true);
    }
    const d = readBackup(o);
    if (typeof d === "string") return toast(d, true);
    picked = d;
    refreshSheet();
  };
  r.onerror = () => toast("Couldn’t read that file.", true);
  r.readAsText(f);
}
