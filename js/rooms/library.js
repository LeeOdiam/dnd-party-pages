/* Your characters, kept on this device (localStorage pq.chars). Made from the home screen (My characters), when
   joining a room, or in one. A character belongs to one game and is in one room at most (`room`).
   - Joining with a character fills the room with its numbers (seedRoom): what the room doesn't have yet.
   - While it's in a room, the room is where it changes (HP, level, AC…); those changes are copied back here
     (syncLinked), so the list stays current.
   - Leaving, being removed or the room being deleted frees it (unlinkRoom).
   - A player already in a room from before saved characters gets one made from the room (adoptFromRoom),
     unless they joined as "just a name and picture" (pq.persona.<code>), as DMs usually do.
   A character: { id, name, emoji, color, photo, game, nums: { level, hp, bonus, def, <sheet ids> }, trk (trackers),
                  passives: { <id>: n }, cur (HP now), room, roomName, seeded (room it was copied into), dead } */
import { passiveOf, privateOf } from "../combat/passives.js";
import { WR, quiet } from "../core/db.js";
import { privatePath } from "../core/schema.js";
import { R, S, inRoom, isDM, meUid, members, phpOf } from "../core/state.js";
import { cleanName, randKey, store } from "../core/util.js";
import { charStore } from "./character.js";
import { hpObj } from "../systems/hp.js";
import { SYS, systems } from "../systems/index.js";
import { lifeState } from "../systems/life.js";
import { stat } from "../systems/stats.js";

const KEY = "pq.chars";
export const chars = () => store.get(KEY, []);
const saveAll = (l) => store.set(KEY, l);
export const charById = (id) => chars().find((c) => c.id === id) || null;
export const charInRoom = (code) =>
  (code && chars().find((c) => c.room === code)) || null;
export const newCharId = () => "c" + randKey().slice(1);

export function saveChar(c) {
  const l = chars(),
    i = l.findIndex((x) => x.id === c.id);
  if (i >= 0) l[i] = c;
  else l.push(c);
  saveAll(l);
  return c;
}
export const deleteChar = (id) => saveAll(chars().filter((c) => c.id !== id));

/* ---------- which numbers a game's character has (from its profile: see systems/index.js) ---------- */
export function sheetFields(game) {
  const p = systems()[game] || systems().dnd5e,
    out = [];
  if (p.level)
    out.push({
      id: "level",
      label: "Level",
      kind: "stat",
      key: "level",
      min: 1,
      max: p.level.max,
    });
  for (const f of p.sheet || []) out.push(f);
  if (p.xp)
    out.push({
      id: "xp",
      label: "XP",
      kind: "stat",
      key: "xp",
      min: 0,
      max: 9999999,
      hint: "Experience points so far",
    });
  if (p.defense)
    out.push({
      id: "def",
      label: p.defense.label,
      kind: "stat",
      key: p.defense.key,
      min: 0,
      max: 99,
      hint: p.defense.hint,
    });
  for (const x of p.passives || [])
    out.push({
      id: x.id,
      label: "Passive " + x.name,
      kind: "private",
      min: 0,
      max: 99,
      hint: x.hint,
    });
  return out;
}
export const charValue = (c, f) =>
  f.kind === "private" ? (c.passives || {})[f.id] : (c.nums || {})[f.id];
export const gameName = (game) => (systems()[game] || systems().dnd5e).name;

/* ---------- duplicates: "Thorin" -> "Thorin 2", free, alive ---------- */
export function duplicateChar(id) {
  const c = charById(id);
  if (!c) return null;
  const stem = c.name.replace(/ \d+$/, "").slice(0, 13),
    taken = new Set(chars().map((x) => x.name));
  let n = 2;
  while (taken.has(stem + " " + n)) n++;
  return saveChar({
    ...JSON.parse(JSON.stringify(c)),
    id: newCharId(),
    name: cleanName(stem + " " + n),
    room: null,
    roomName: null,
    seeded: null,
    dead: false,
  });
}

/* ---------- in a room ---------- */
// seeded: the room it's in already has its numbers (else seedRoom copies them in)
export function linkChar(id, code, roomName, seeded = null) {
  const c = charById(id);
  if (!c) return;
  for (const o of chars()) if (o.room === code && o.id !== id) unlinkOne(o); // one character per room on this phone
  store.del("pq.persona." + code);
  saveChar({ ...charById(id), room: code, roomName: roomName || null, seeded });
}
function unlinkOne(c) {
  saveChar({ ...c, room: null, roomName: null, seeded: null });
}
// you're no longer in that room (left, removed, deleted): its character is free again
export function unlinkRoom(code) {
  for (const c of chars()) if (c.room === code) unlinkOne(c);
  store.del("pq.persona." + code);
}
// joined as "just a name and picture" (DMs, mostly): no character is made for you there
export const markPersona = (code) => store.set("pq.persona." + code, true);

const playing = () =>
  !!(
    S.code &&
    S.room &&
    S.meta &&
    S.member &&
    S.member.status === "in" &&
    !isDM()
  );

/* The character's numbers for a room, as whole nodes: php/<uid>, stats/<uid> (merged into `stats`), and its
   private passives. Only the ones it has. */
export function roomNumbers(c, uid, stats = {}) {
  const upd = {},
    priv = {};
  for (const f of sheetFields(c.game)) {
    const v = charValue(c, f);
    if (typeof v !== "number") continue;
    if (f.kind === "php") {
      const cur = typeof c.cur === "number" ? Math.min(c.cur, v) : v;
      upd["php/" + uid] = hpObj(Math.max(0, cur), v, 0);
    } else if (f.kind === "stat") stats[f.key] = v;
    else if (f.kind === "private") priv[f.id] = v;
  }
  // its trackers (systems/trackers.js), private like the passives
  if (c.trk && Object.keys(c.trk).length) priv.trk = c.trk;
  return { upd, stats, priv };
}

// after joining: give the room this character's numbers, where it doesn't have them yet
export function seedRoom() {
  if (!playing()) return;
  const c = charInRoom(S.code);
  if (!c || c.seeded === S.code || c.game !== SYS().id) return;
  if (!S.priv) return; // wait until this phone has read its private numbers (passives, trackers)
  const uid = meUid(),
    code = S.code,
    upd = {},
    outside = {};
  const { upd: rn, stats, priv } = roomNumbers(c, uid);
  if (rn["php/" + uid] && !phpOf(uid)) upd["php/" + uid] = rn["php/" + uid];
  for (const [k, v] of Object.entries(stats))
    if (stat(uid, k, null) == null) upd["stats/" + uid + "/" + k] = v;
  for (const [k, v] of Object.entries(priv))
    if (k === "trk") {
      if (!privateOf(uid).trk) outside[privatePath(code, uid) + "/trk"] = v;
    } else if (passiveOf(uid, k) == null)
      outside[privatePath(code, uid) + "/" + k] = v;
  const b = (c.nums || {}).bonus;
  if (typeof b === "number" && typeof charStore.get().bonus !== "number")
    charStore.set({ ...charStore.get(), bonus: b });
  saveChar({ ...c, seeded: code });
  if (Object.keys(upd).length || Object.keys(outside).length)
    WR({ ...inRoom(upd), ...outside }).catch(quiet);
}

// what the room says about this phone's character, copied back into the saved one
export function syncLinked() {
  if (!playing()) return;
  const c = charInRoom(S.code);
  if (!c || c.seeded !== S.code || c.game !== SYS().id) return;
  const n = fromRoom(c);
  if (JSON.stringify(n) !== JSON.stringify(c)) saveChar(n);
}

function fromRoom(c) {
  const uid = meUid(),
    m = members()[uid] || {},
    photo = (R().photos || {})[uid];
  const n = {
    ...c,
    nums: { ...(c.nums || {}) },
    passives: { ...(c.passives || {}) },
    name: m.name || c.name,
    emoji: m.emoji || c.emoji,
    color: m.color || c.color,
    photo: m.photo ? photo || c.photo || null : null,
    roomName: (S.meta && S.meta.name) || c.roomName || null,
    dead: lifeState(uid) === "dead",
  };
  // trackers: the room's, once this phone has read them
  if (S.priv) {
    const t = privateOf(uid).trk;
    if (t) n.trk = JSON.parse(JSON.stringify(t));
    else delete n.trk;
  }
  for (const f of sheetFields(c.game)) {
    if (f.kind === "php") {
      const hp = phpOf(uid);
      if (hp) {
        n.nums[f.id] = hp.max;
        n.cur = hp.cur;
      }
    } else if (f.kind === "stat") {
      const v = stat(uid, f.key, null);
      if (v != null) n.nums[f.id] = v;
    } else if (f.kind === "private" && S.priv) {
      const v = passiveOf(uid, f.id);
      if (v != null) n.passives[f.id] = v;
    } else if (f.kind === "bonus") {
      const b = charStore.get().bonus;
      if (typeof b === "number") n.nums[f.id] = b;
    }
  }
  return n;
}

// a player already in this room from before saved characters: make theirs from the room
export function adoptFromRoom() {
  if (!playing() || charInRoom(S.code) || store.get("pq.persona." + S.code))
    return;
  const uid = meUid(),
    m = members()[uid];
  if (!m) return;
  const c = {
    id: newCharId(),
    name: m.name,
    emoji: m.emoji || "🙂",
    color: m.color,
    photo: null,
    game: SYS().id,
    nums: {},
    passives: {},
    room: S.code,
    roomName: (S.meta && S.meta.name) || null,
    seeded: S.code, // the room already has its numbers
  };
  saveChar(fromRoom(c));
}

// on every room change (router.js): new character from before? fill the room? copy changes back
export function watchCharacter() {
  if (S.switching) return; // switchCharacter (rooms/character.js) is changing it
  adoptFromRoom();
  seedRoom();
  syncLinked();
}
