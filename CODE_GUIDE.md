# Code guide

The app is plain HTML, CSS and JavaScript modules: no build step, no framework. GitHub Pages
serves the files as they are.

```
index.html              the screens (markup only)
css/app.css             all styles
icons/, manifest.json   app icons and the "install as an app" details
config.js               your Firebase settings
firebase.js             the Firebase SDK, bundled (exposes window.FB)
sw.js                   offline support; lists every file under js/
database.rules.json     security rules (paste into Firebase)
bestiary/               monster lists for the add-enemy lookup, one per game (generated: make bestiary)
js/
  main.js               starts the app: wires every screen's buttons, offline support, opens the right screen
  test-hook.js          generated (tools/fix-imports.js): lets tests read module exports
  core/
    schema.js           THE DATABASE LAYOUT: every path, and what belongs to a player or an enemy
    db.js               W / WR: every database write goes through these
    state.js            S (what this phone knows about the room), app (shared mutable values), read helpers
    backend.js          Firebase adapter (or the test stand-in) and sign-in
    dom.js              h() element builder, screens, toasts, the pop-up sheet
    undo.js, log.js, util.js, constants.js
    dice.js             dice: "2d6+3" read, rolled (advantage), written out; rollDie lets tests load the dice
    fuzzy.js            typo-tolerant search-as-you-type matching
  rooms/                creating/joining/leaving rooms, owner & DM actions, characters, admin/host accounts;
                        library.js: saved characters on the device (one room each, synced with the room)
  screens/              one file per screen (home, profile, lobby, player, dm) plus shared lists and the
                        bars pinned to the top (now-bar.js: Now/Next and the DM's question bar);
                        dice.js: the dice roller (the floating 🎲, for everyone); rules.js: the DM's 📘 Rules;
                        backup.js: 💾 Backup, everything kept on the phone to a file and back;
                        handouts.js: 📜 Handouts, the DM's letters and pictures for players;
                        minimal.js: 🧘 minimal view (per phone), extras behind More
  combat/
    order.js, turns.js  who's in the turn order; Next / Back / Start / End
    styles/             one file per turn style (see "Turn styles" below)
    enemies.js          the add-enemy form, adding groups, revealing hidden enemies, names
    enemy-hp.js         an enemy's HP: the row button, the HP sheet, typed commands, how hurt it looks
    encounters.js       saved encounters
    generator.js        the encounter generator at the top of Encounters (difficulty + theme → a fight)
    statblock.js        a monster's stat block for the DM (HP sheet, lookup ⓘ, generator lines)
    area.js             💥 Damage several: one amount to several targets, saves, one undo step
    surprise.js         😮 Surprise (D&D): 2014 loses the first turn, 2024 disadvantage on initiative
    rest.js             🌙 Rest: the DM rests the party; players finish theirs on a card (rest/<uid>)
    timer.js            ⏱ the turn timer: the DM's choice, a countdown on the current turn for everyone
    bestiary.js         the monster lookup on the add-enemy name box
    forms.js            the enemy's sheet: changing its form, Unknown to players
    abilities.js        Recharge and 3/Day abilities on enemy rows; the recharge roll at its turn
    difficulty.js       how hard the fight is; XP when it ends (given to the players: systems/xp.js)
    reminders.js        the DM's round reminders
    conditions.js       conditions, timers, concentration, reactions, legendary actions
    defense.js          AC (Daggerheart: Evasion / Difficulty) beside initiative; showing enemies' to players
    passives.js         D&D passive scores (private to the player and the DM) and the DM's quiet check
  systems/
    games/              one file per game (see "Games" below)
    index.js            the list of games and the profile format
    life.js             asks the current game about health; the shared status panel
    hp.js, stats.js, widgets.js   shared HP helpers, extra stats, small UI pieces
    trackers.js         a player's trackers: spell slots and counters (private to the player and the DM)
    xp.js               XP that adds up: the XP line in My character, Level up, the DM's Give XP
tests/                  browser tests against a fake database (see tests/README.md)
tools/fix-imports.js    regenerates every file's import lines
tools/update-sw.js      keeps sw.js's offline file list in step with js/
tools/bestiary/         builds bestiary/ (build.js) and the hand-written foes for games without open data
```

**Buttons:** each screen's module wires its own buttons in a `wire…()` function (`wireDM` in
`screens/dm.js`, `wireAddEnemy` in `combat/enemies.js`…), and `main.js` calls them all once at startup.
A new button goes in its screen's `wire…()`; if the code behind it is more than a line or two, give it
a named function (an `U("Label", …)` one if it should be undoable) and wire that.

## Games

Each game is one file in `js/systems/games/` exporting a profile: its name, what it calls the GM,
its turn style, its conditions and its health rules (what "down" means, the status panel,
the turn banner, extra enemy-HP commands). The full format is documented at the top of
`js/systems/index.js`. Shared code never checks which game is being played; it asks the profile.

**To add a game:** copy the closest existing game file in `js/systems/games/`, change it, add it to the list and to
`SYSTEM_ORDER` in `systems/index.js`, and add its id to `meta/system` in `database.rules.json`.

## Turn styles

How turns work is separate from the game, because several games share a style:

| Style | Used by | How it works |
|---|---|---|
| `initiative` | D&D, Pathfinder, Cyberpunk RED | rolled number, highest first |
| `stat` | Call of Cthulhu | DEX, +50 with a readied gun |
| `fastslow` | Cosmere | everyone picks fast or slow each round |
| `declare` | Vampire | declared action type each round |
| `spotlight` | Daggerheart | no turns: the spotlight is passed around |

Each style is one file in `js/combat/styles/`; the format is documented in `styles/index.js`.
The screens and the Next button ask the style what to show and do.

## Monster lookup

Typing in the DM's enemy name box suggests monsters from the current game's list (`bestiary/<game>.json`),
fuzzy-matched so typos, partial words and any word order work. Picking one fills the form: a name short
enough for the box, the picture, the initiative bonus (Call of Cthulhu: DEX), the HP dice, and the game's
extras (Daggerheart thresholds and Relentless, Cosmere's Boss box). Each entry's `fill` holds those values
in the form's terms, so the lookup code never checks which game is being played.

| Game | Source |
|---|---|
| D&D 5e | SRD 5.1 (2014) and 5.2 (2024), CC-BY-4.0; the DM picks the rule set in the list |
| Pathfinder 2e | Monster Core, Monster Core 2, NPC Core (ORC), via the Foundry VTT pf2e data |
| Daggerheart | the Daggerheart SRD (DPCGL) |
| Call of Cthulhu, Cyberpunk RED, Vampire, Cosmere | generic foes written by hand in `tools/bestiary/<game>.js` (no open data exists) |

Each monster's `stats` holds every stat we have (AC, saves, attacks, abilities, spells…), for later features;
the app doesn't use them yet. An enemy group added from the list remembers the
monster's id (`ref`, e.g. `dnd5e:2024/skeleton`) in saved encounters. Credits and licences are in each
list's `credit` field and shown in the lookup's footer. To refresh the lists: `make bestiary`. To add foes
to a hand-written game, edit its file in `tools/bestiary/` and run `make bestiary`.

**Changing form:** the DM taps an enemy's picture (or its 🔄 button, shown when the list knows the monster's
other forms) to change it mid-fight. Entries with `forms` list the other forms' ids: D&D shapechangers
(`formHP: "keep"`, HP carries over) and Daggerheart bosses' next phase (`formHP: "new"`, fresh HP and
thresholds). The sheet also searches the whole list, for polymorph and the like (new HP). Which monster an
enemy is comes from its name, so a renamed enemy keeps its name and just gets the new picture and HP.

**Unknown enemies:** with "🎭 Unknown" ticked (or "Make it Unknown" on the enemy's sheet), players see
"Unknown 1" with a ❓. The enemy's own record, which players can read and the combat log uses, holds only
that; the real name and picture are in the DM-only `secrets/<code>/masks/<key>`. `dmView(e)` (in
`core/state.js`) is what the DM sees, so DM-only displays use it, and anything players can see (records,
the log) keeps the public name. "Reveal what it is" puts the real name back.

**The DM's fight tools** (all use the monster each enemy was added as: `secrets/<code>/refs/<key>`, else its name):
- *Limited abilities:* list entries carry `abil` ([{ n, r: recharge min } or { n, u: uses a day }]) and
  `legend` (legendary actions per round, set up when the monster is added; a hidden enemy's wait in its DM-only
  record until it's revealed, so players can't tell it's there). Uses spent are DM-only
  (`secrets/<code>/abil`); at the start of the monster's turn the app rolls the d6 for used Recharge abilities.
- *The HP sheet:* tapping an enemy's HP opens a sheet (`hpSheet` in `combat/enemy-hp.js`): an amount, Damage / Heal /
  Set / Max / Temp, the game's own controls (`health.enemyHP.panel`: Daggerheart thresholds, Vampire superficial
  damage) and a box for typed commands ("7", "+5", "=20", "temp 8", "12 fire", "thr 7 14").
- *Typed damage:* entries carry `def` (immunities, resistances, weaknesses). Picking a damage type in the HP sheet
  (or typing "12 fire") applies them the way the game's profile says (`health.damageTypes`: "multiply" for D&D,
  "flat" for Pathfinder; `health.damageTypeList` is what the sheet offers).
- *Difficulty and XP:* the game's profile has `encounter` (see `systems/index.js`): D&D (2024 or 2014, from the
  rule set the DM picked in the lookup), Pathfinder threat and Daggerheart Battle Points. The party is the players
  in the room (the owner too, unless they're the DM) at a level the DM sets (kept on the DM's device).
  When combat ends the DM is offered the XP to share in the log. Cosmere rates threat (minion ½, rival 1, boss 4,
  ×2 for each tier above the party, per player); it has no XP sheet.
- *Encounter generator:* `combat/generator.js`, at the top of Encounters in games whose `encounter` has `gen`
  (D&D, Pathfinder, Daggerheart, Cosmere). The profile does the maths: the difficulties are ranges of
  `gen.value` (the same lines as `rate`), `fits` keeps monsters that suit the party, `kinds` and `places` make the
  themes. The generator tries the shapes in a random order (one big foe, a leader and followers, a pack, a mixed
  group; at most 3 kinds and 12 monsters) and keeps the first that lands inside the difficulty. Each line can be
  swapped for another monster that keeps it there. Adding uses `addEncounter`, so it rolls fresh HP and
  initiative, keeps each monster's `ref`, and Undo takes it back. Nothing is saved until the DM saves or adds it.
- *Enemy health for players:* with `settings/enemyLook` on, the DM's app writes a rough `look` (0 Unhurt to 4 Down)
  on each enemy's public record whenever its HP changes; the HP itself stays DM-only.
- *Round reminders:* `secrets/<code>/notes`, shown at the top of the DM's turn list when their round starts.
- *My monsters:* the DM's own, kept on the device (`pq.myMonsters.<game>`), first in the lookup.
- *Stat blocks:* `combat/statblock.js` draws the profile's `statBlock(m)` for a monster from the list: a combat card
  (sections with `card`), then Show all. Its roll buttons use `core/dice.js` (or the game's own `dice`), for the DM
  only: nothing is written. In the HP sheet (folded), from ⓘ in the lookup (with "Use this monster"), and under a
  generator line when its name is tapped.
- *Damage several:* `combat/area.js`. One amount (or dice, rolled once) to the ticked targets, each full, half,
  none (or double). With the profile's `monsterSaves`, the DC and save roll each enemy's from its stat block.
  Enemies go through `hpCommand` as if typed in their HP sheet ("20 fire", or `health.hurtEnemy`), players through
  `health.hurt`. Everything is one undo step (`undoGroup` in `core/undo.js`: every write while it runs joins) and
  the targets' own toasts are held back for a moment (`hushToasts`) so one summary shows. One log line, without
  hidden enemies.
- *Rule sets (D&D 2014 / 2024 / both):* the profile's `editions`; the room's is `meta/edition` (none: both),
  read with `roomEdition()` (`systems/index.js`). The Game list (`gameChoices`) shows each as an entry of its own
  ("dnd5e:2014"); the room creator picks it, and the DM can change it later (📘 Rules, `screens/rules.js`; the
  rules let the DM write `meta/edition` only). It decides the monster list (`edPref` / `edFixed` in
  `combat/bestiary.js`: one set only, no switch), difficulty and the generator (`rules2014` in the D&D profile),
  surprise, the lair action button (a `features.lair` getter) and the Exhaustion text (a `desc` getter).
  Without one (both, and every room from before) the monster list's switch decides, as before.
- *Surprise (D&D):* `combat/surprise.js`. Before combat the DM ticks who's surprised (`init/surprised`, and
  `init/surprise` for the rule in a room with both). 2014: starting combat marks their reaction used and Next
  skips them in round 1 (`skipSurprised`, in `dmStartInner` and `dmNext`). 2024: players' Roll for me rolls twice
  and keeps the lower (a player who had rolled is asked again); enemies roll again when combat starts and keep
  the lower, from the bonus saved when they were added (`secrets/<code>/ibonus`) or the monster list's.
- *Trackers:* `systems/trackers.js`, at the end of every game's panel (My character, and the DM's player sheet).
  Spell slots (`g: 'slots'`, ids `s1`…) and counters, in `private/<code>/<uid>/trk/<id>` `{ n, max, left, r, o }`:
  private like the passives, so only that player and the DM see them, and they go with a saved character (`trk`
  in `rooms/library.js`). The profile's `trackers` are the ready-made ones; `r` says when it comes back
  (`refilled()`): after any rest, a long rest, one after a short rest, Hit Dice (half with the 2014 rules) or by
  hand. Up to 10 are pips, more a −/+ counter.
- *XP:* `systems/xp.js` and the profile's `xp` (D&D, Pathfinder). Each player's total is `stats/<uid>/xp` (the
  rules allow 0 to 9,999,999 there; other stats stop at 999). `giveXP` adds to the ticked players as one undo step
  and one log line: from the end-of-fight sheet (`openXPSheet` in `combat/difficulty.js`, split between those
  ticked) and the DM's 🏆 Give XP. My character shows it once it exists (`xpRow`); Level up is a tap, never
  automatic (`xp.spend`: Pathfinder takes the 1,000 off; D&D's `levelUp` grows a Hit Dice tracker). Saved
  characters get an XP number (`sheetFields`).
- *An enemy's turn:* the DM's turn list opens the current enemy's row to `enemyTurnView` (`combat/statblock.js`):
  the stat block's `card: true` sections written out (roll buttons small, for tables that want them), sections
  marked `offTurn` (D&D reactions, legendary actions) and `card: 'names'` ones by name only, and 📖 Full stat
  block. Enemies the monster list doesn't know (typed in) get nothing. The list loads on first use
  (`bestiaryReady(game, route)` re-draws when it arrives).
- *Minimal view:* `screens/minimal.js`, per phone (`pq.minimal`, the `minimal` class on `<body>`). Anything with
  `data-extra` is hidden until a `[data-more]` button adds `show-extra`; `extra(el)` marks pieces built in code
  (level, AC, passives, XP, trackers in the panels). The DM's add-enemy form and tools are one `data-extra`
  block (`#dAddWrap`) with its own "＋ Add enemies & tools" button.
- *Turn timer:* `combat/timer.js`. `settings/turnTimer` is how long a turn has (seconds; none: off).
  `init/turn` = `{ id, at }` says when the current turn started: the DM's phone writes it whenever it sees
  `init/currentId` change (`syncTurnClock`, from the DM's render), so every turn style gets a clock without
  writing one. `timerChip()` goes on the current row, the Now bar and the player's "It's your turn" banner; one
  ticker repaints them every half second from server time (`onOffset`: Firebase's `.info/serverTimeOffset`).
  At 0 it shows Time's up and the overtime, and the current player's phone buzzes once. It never moves on.
- *Handouts:* `screens/handouts.js`. Outside `rooms/` so they can be private: `handouts/<code>/<id>` (title,
  text, `to`), `handoutImg/<code>/<id>` (the picture, shrunk to 1280 px JPEG, fetched when opened) and
  `hidx/<code>/<all|uid>/<id>` (when it was shared with whom). The rules let a player read a handout only when
  `hidx` lists it for them or for all; players watch those two lists and fetch what's new. The DM watches
  `handouts/<code>`. Saving again re-shares (players see it as new); what's been opened is kept per phone
  (`pq.hoSeen.<code>`). A replaced seat takes its handouts along (`moveHandouts`); deleting the room deletes
  all three.
- *Rests:* `combat/rest.js` and the profile's `rest`. The DM's 🌙 Rest (out of combat) writes everything the
  rules make automatic in one `WR` as one undo step (`undoGroup`; undo covers `private/` too): the game's
  `apply` for each player, tracker refills, `gm` (Daggerheart's Fear) and `rest/<uid> = 'short' | 'long'` for
  those `ask`ed. A player with `rest/<uid>` gets a card (`#pRest`) from `prompt`; Done writes `finish`'s changes
  and clears it, Skip just clears it (players may only delete their own; only the DM can set one).
- *Dice roller:* `screens/dice.js`. To the table writes one log line (players can add log lines); just me writes
  nothing. Players default to the table, the DM to just me (`pq.diceTo.<dm|player>`). The profile's `dice` add the
  game's own rolls (see `systems/index.js`).

**Saved characters** (`rooms/library.js`, screens in `screens/characters.js`): kept on the device
(`pq.chars`), each for one game and in one room at most. The profile's `level` and `sheet` (see `systems/index.js`)
say which numbers a character has; `defense` and `passives` are added. Joining with one fills the room with its
numbers where the room has none (`seedRoom`); after that the room is the truth and changes are copied back
(`syncLinked`, on every room change). Players in a room from before get one made from the room (`adoptFromRoom`)
unless they joined as just a name and picture (`pq.persona.<code>`). Leaving, removal and a deleted room free it
(`unlinkRoom`). The DM's difficulty uses the players' average level unless the DM sets one.
- *Backup:* `screens/backup.js` (💾 on the home screen). A file of `pq.chars`, `pq.myMonsters.<game>`,
  `pq.encounters` and a few settings (`SETTINGS`; nothing about one room). Restoring checks every character
  (`cleanChar`: only fields and values the app makes) and adds what's missing: same character id, monster name
  or identical encounter is skipped, a setting only fills a gap, and a character comes back linked to its room
  only if this phone's account is in that room and has no character there.
- *AC:* the game's profile has `defense` (D&D and Pathfinder: AC; Daggerheart: Evasion for players, Difficulty
  for adversaries). Players' is in `stats/<uid>`; an enemy's in the DM-only `secrets/<code>/ac/<key>`, filled from
  the list entry (`defense.fromMonster`). Showing it to players copies it onto the enemy's public record (`ac`):
  per enemy from its HP sheet, or every enemy while `settings/enemyAC` is on. See `combat/defense.js`.
- *Passive checks (D&D):* the profile's `passives`. Players' scores live in `private/<code>/<uid>`, outside
  `rooms/` because everyone in a room can read all of it; only that player and the DM can read them. The DM's
  check runs on the DM's phone alone: it writes nothing. A player's private data is cleared and moved with the rest
  of their data (`privatePath` in `core/schema.js`), so writes that clear a player use `WR` with `inRoom()`.

The lists aren't cached when the app installs (only the DM needs them): a phone saves a list the first
time it's used, so it then works offline.

## Conventions

- **Reading state:** `R()` is the current room's data; `S` holds what this phone knows.
- **Writing:** always `W({ 'path/in/room': value })` or `WR({ 'rooms/…': v, 'secrets/…': v })`.
  Several paths in one call are saved together. A refused write shows a toast once; end chains
  that don't need to react with `.catch(quiet)`. In tests, a path not listed in `core/schema.js`
  throws straight away.
- **Anything stored per player or per enemy** must be listed in `core/schema.js` (`PLAYER_DATA`,
  `clearEnemyData`), so leaving, kicking, new characters and new phones handle it automatically.
- **Values several files change** live on `app` (in `core/state.js`): an imported variable can't be
  reassigned from another file.
- **Undo:** wrap a DM action in `U('Label', fn)`; its first write becomes one undo step. For an action that makes
  several writes through other code (damage to several targets), `undoGroup('Label', fn)` makes them all one step.
- **Rules:** a new database path needs a rule in `database.rules.json`, or writes to it are refused.

## Developer commands

Everything goes through `make` (run `make` on its own to list the commands). First time: `make setup`
(needs Python 3, [Poetry](https://python-poetry.org), Node.js and npm; the Python test tools go in Poetry's
environment (`pyproject.toml`), the rest in the `node_modules` folders, nothing system-wide).

| Command | What it does |
|---|---|
| `make test` | every test, 8 files at a time (`JOBS=4` to change) |
| `make test-quick T=pf2e` | the core test plus files matching `pf2e`: for day-to-day work |
| `make test-one T=daggerheart` | only files matching `daggerheart` |
| `make check` | **before pushing**: imports, formatting, `sw.js`, rules JSON and every test |
| `make format` | fix every file's imports and format the code with Prettier |
| `make sw` | update `sw.js`'s offline file list after adding or removing a file under `js/` |
| `make bump` | the same, plus a new service worker version (after changing `icons/` or `manifest.json`) |
| `make firebase` | rebuild `firebase.js` from `tools/firebase-entry.js` (to use another Firebase function) |
| `make bestiary` | rebuild the monster lists in `bestiary/` (downloads the open game data first) |
| `make serve` | run the app at http://localhost:8000, against your real Firebase project |
| `make rules` | copy `database.rules.json` to the clipboard and show where to paste it |

After changing code: `make format`, then `make check`. If you added a database path, also update
`database.rules.json` and `js/core/schema.js`, then `make rules` to publish the rules.
