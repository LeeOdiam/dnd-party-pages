# Code guide

The app is plain HTML, CSS and JavaScript modules: no build step, no framework. GitHub Pages
serves the files as they are.

```
index.html              the screens (markup only)
css/app.css             all styles
config.js               your Firebase settings
firebase.js             the Firebase SDK, bundled (exposes window.FB)
sw.js                   offline support; lists every file under js/
database.rules.json     security rules (paste into Firebase)
js/
  main.js               starts the app and connects buttons to actions
  test-hook.js          generated (tools/fix-imports.js): lets tests read module exports
  core/
    schema.js           THE DATABASE LAYOUT: every path, and what belongs to a player or an enemy
    db.js               W / WR: every database write goes through these
    state.js            S (what this phone knows about the room), app (shared mutable values), read helpers
    backend.js          Firebase adapter (or the test stand-in) and sign-in
    dom.js              h() element builder, screens, toasts, the pop-up sheet
    undo.js, log.js, util.js, constants.js
  rooms/                creating/joining/leaving rooms, owner & DM actions, characters, admin/host accounts
  screens/              one file per screen (home, profile, lobby, player, dm) plus shared lists
  combat/
    order.js, turns.js  who's in the turn order; Next / Back / Start / End
    styles/             one file per turn style (see "Turn styles" below)
    enemies.js, encounters.js
  conditions/           conditions, timers, concentration, reactions, legendary actions
  systems/              one file per game (see "Games" below), plus:
    index.js            the list of games and the profile format
    life.js             asks the current game about health; the shared status panel
    hp.js, stats.js, widgets.js   shared HP helpers, extra stats, small UI pieces
tests/                  browser tests against a fake database (see tests/README.md)
tools/fix-imports.js    regenerates every file's import lines
```

## Games

Each game is one file in `js/systems/` exporting a profile: its name, what it calls the GM,
its turn style, its conditions and its health rules (what "down" means, the status panel,
the turn banner, extra enemy-HP commands). The full format is documented at the top of
`js/systems/index.js`. Shared code never checks which game is being played; it asks the profile.

**To add a game:** copy the closest existing game file, change it, add it to the list and to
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
- **Undo:** wrap a DM action in `U('Label', fn)`; its first write becomes one undo step.
- **Rules:** a new database path needs a rule in `database.rules.json`, or writes to it are refused.

## After changing code

1. `node tools/fix-imports.js` fixes every file's imports and reports any name that isn't
   defined anywhere (run `npm install` in `tools/` once first).
   Code is formatted with [Prettier](https://prettier.io) (default settings): `cd tools && npm run format`,
   or use your editor's Prettier extension. `npm run check` checks imports and formatting without changing anything.
2. New file under `js/`? Add it to `APP_FILES` in `sw.js` and bump `VERSION`.
3. `pytest -n 8` (or `python3 tests/run_all.py`) runs every check in well under a minute; see `tests/README.md`.
