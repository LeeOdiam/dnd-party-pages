/* The database layout, in one place.

   rooms/<code>/            one room (6-digit code). Security rules: database.rules.json
     meta                   owner, dm, phase ('lobby' | 'game'), locked, created, name, system,
                            edition (the rule set: D&D '2014' | '2024'; none: both)
     members/<uid>          name, emoji, color, photo (bool), status ('in' | 'pending'), joined
     photos/<uid>           small JPEG data URL
     presence/<uid>         true while that phone is connected
     hands/<uid>            time the hand went up (question queue)
     qtype/<uid>            kind of question: 'quick' | 'rules' | 'action'
     rolls/<uid>            initiative roll (or DEX, or tiebreak)
     init                   active, round, currentId, rollcall, order[], enemies/<key>, picking, gm,
                            surprised/<p_uid|e_key> and surprise ('2014' | '2024': the rule) (D&D surprise)
                            turn { id, at }: when the current turn started, for the turn timer (combat/timer.js)
                            (an enemy: name, emoji, roll, boss, rel, look 0-4 when enemyLook is on,
                            ac once the DM shows it to players)
     php/<uid>              player HP { cur, max, temp }
     death/<uid>            down / dying state (fields depend on the game)
     stats/<uid>/<name>     other numbers a game tracks (Sanity, Stress, Hunger…, and AC / Evasion)
                            (-999 to 999; xp, the XP total, up to 9,999,999: systems/xp.js)
     conds/<p_uid|e_key>/<id>     conditions (true, a level, or a custom label)
     ctimers/<p_uid|e_key>/<id>   condition timers { left, anchor, at }
     react/<p_uid|e_key>    reaction used this round
     speed/<p_uid|e_key>    a per-round choice: fast/slow, declared action, readied gun
     legend/<key>           legendary actions { max, left }
     tokens/<uid>           Daggerheart spotlight tokens used
     pools                  fear (Daggerheart)
     settings               partyHP, tracker, gmPass, enemyLook (players see how hurt enemies look),
                            enemyAC (players see every enemy's AC), turnTimer (seconds a turn has; none: off)
     log/<id>               public combat log { t, m }
     rest/<uid>             'short' | 'long': the DM's rest is waiting for this player's part (combat/rest.js)
   secrets/<code>/          DM-only: enemies/<key> (hidden enemies; a hidden enemy's legendary actions
                            wait in its record as `legend` until it's revealed), hp/<key> (enemy HP),
                            ac/<key> (its AC; Daggerheart: Difficulty),
                            masks/<key> (the real name and picture of an enemy players see as "Unknown"),
                            refs/<key> (which monster from the list it is, e.g. "dnd5e:2024/skeleton"),
                            abil/<key>/<i> (uses spent of its limited abilities: Recharge, 3/Day),
                            notes/<id> (the DM's round reminders { round, text, done }),
                            ibonus/<key> (the initiative bonus it was added with: 2024 surprise rolls again)
   private/<code>/<uid>/<id>  a player's own numbers only they and the DM can read (D&D passives:
                            perception, insight, investigation), and trk/<id> (their trackers: spell slots,
                            Rage… { n name, max, left, r refill, g 'slots', o order }, systems/trackers.js). Outside rooms/, because everyone in a room
                            can read all of it; cleared and moved with the player's other data (privatePath)
   handouts/<code>/<id>     the DM's handouts { t, x, img, at, to: 'all' | 'none' | {uid: true} } (screens/handouts.js)
   handoutImg/<code>/<id>   a handout's picture (JPEG data URL)
   hidx/<code>/<all|uid>/<id>   when it was shared, and with whom: a player may read a handout listed for them
                            or for all (database.rules.json). All three go when the room is deleted
   userRooms/<uid>/<code>   the rooms in someone's "My rooms" list
   admins, hosts, invites   accounts (see SETUP.md)

   Players are keyed by uid; when players and enemies share a node, keys are p_<uid> / e_<key>. */

export const ROOM_NODES = [
  "meta",
  "members",
  "photos",
  "presence",
  "hands",
  "qtype",
  "rolls",
  "init",
  "php",
  "death",
  "stats",
  "conds",
  "ctimers",
  "react",
  "speed",
  "legend",
  "tokens",
  "pools",
  "rest",
  "settings",
  "log",
];

// Everything stored about one player, apart from members/ and photos/.
//   'character': belongs to the character, so it's cleared when they make a new one.
//   'seat': belongs to the person at the table (their place in the queue, spotlight tokens).
export const PLAYER_DATA = [
  { node: "rolls", key: "uid", scope: "character" },
  { node: "php", key: "uid", scope: "character" },
  { node: "death", key: "uid", scope: "character" },
  { node: "stats", key: "uid", scope: "character" },
  { node: "conds", key: "p_", scope: "character" },
  { node: "ctimers", key: "p_", scope: "character" },
  { node: "react", key: "p_", scope: "character" },
  { node: "speed", key: "p_", scope: "character" },
  { node: "rest", key: "uid", scope: "character" },
  { node: "hands", key: "uid", scope: "seat" },
  { node: "qtype", key: "uid", scope: "seat" },
  { node: "tokens", key: "uid", scope: "seat" },
];
const playerPath = (d, uid) =>
  d.node + "/" + (d.key === "p_" ? "p_" : "") + uid;

// Adds to `upd` (room-relative paths) the writes that delete a player's data.
// scope 'all' = leaving or removed; 'character' = starting a new character.
export function clearPlayerData(uid, upd, scope = "all") {
  for (const d of PLAYER_DATA)
    if (scope === "all" || d.scope === scope) upd[playerPath(d, uid)] = null;
  return upd;
}

// Adds to `upd` the writes that move a player's data to another uid (new phone taking over a spot).
export function movePlayerData(from, to, room, upd) {
  for (const d of PLAYER_DATA) {
    const v = (room[d.node] || {})[(d.key === "p_" ? "p_" : "") + from];
    if (v != null) {
      upd[playerPath(d, to)] = v;
      upd[playerPath(d, from)] = null;
    }
  }
  return upd;
}

// A player's private data (outside the room: see above), and the whole room's, as root paths.
export const privateRoot = (code) => "private/" + code;
export const privatePath = (code, uid) => privateRoot(code) + "/" + uid;

// Everything stored about one enemy, as root paths (some live in the DM-only secrets).
export function clearEnemyData(code, key, room, secrets, upd) {
  const id = "e_" + key;
  for (const node of ["conds", "ctimers", "react", "speed"])
    if ((room[node] || {})[id] != null)
      upd["rooms/" + code + "/" + node + "/" + id] = null;
  if ((room.legend || {})[key] != null)
    upd["rooms/" + code + "/legend/" + key] = null;
  for (const node of ["hp", "ac", "masks", "refs", "abil", "ibonus"])
    if (((secrets || {})[node] || {})[key] != null)
      upd["secrets/" + code + "/" + node + "/" + key] = null;
  return upd;
}
