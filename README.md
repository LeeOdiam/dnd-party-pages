# Party Queue

A question queue and initiative tracker for tabletop games, used on everyone's phone at the table.
Players raise a hand to ask the DM something and see whose turn it is; the DM runs the turn order,
enemies (with a monster lookup and HP tracking), conditions and the queue from one screen.

Games: D&D 5e, Pathfinder 2e, Daggerheart, Cosmere RPG, Call of Cthulhu 7e, Vampire: The Masquerade 5e
and Cyberpunk RED. Each brings its own turn style, conditions and health rules.

It's plain HTML, CSS and JavaScript with no build step. GitHub Pages serves the files as they are,
and Firebase (free plan) keeps everyone in the room in sync.

## Getting started

- **Running your own copy:** [SETUP.md](SETUP.md) walks through Firebase and GitHub Pages (about 15 minutes).
- **Working on the code:** [CODE_GUIDE.md](CODE_GUIDE.md) explains how it fits together and the rules to follow.
- **Tests:** [tests/README.md](tests/README.md).

The developer commands are in the Makefile; `make` lists them:

```
make setup     install what the tests and tools need (once)
make serve     run the app at http://localhost:8000
make test      run every test
make check     everything to do before pushing: imports, formatting, sw.js, rules, tests
make rules     copy the security rules to paste into Firebase
```

## What's where

```
index.html, css/, js/   the app (js/main.js starts it; the folders are described in CODE_GUIDE.md)
icons/, manifest.json   app icons and the "install as an app" details
sw.js                   offline support
config.js               your Firebase settings
firebase.js             the Firebase SDK, bundled (make firebase)
database.rules.json     the database's security rules
bestiary/               monster lists for the DM's enemy lookup (make bestiary; credits in bestiary/README.md)
tests/                  browser tests against a fake database
tools/                  developer tools: imports, formatting, sw.js, the monster lists
```

Monster data comes from open game content; see [bestiary/README.md](bestiary/README.md) for the
credits and licences.
