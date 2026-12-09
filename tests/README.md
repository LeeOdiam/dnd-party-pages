# Tests

Browser tests that drive the real app in Chrome against a local fake of the Firebase
Realtime Database (`fakedb.js`). The fake enforces `../database.rules.json`, so the tests
also check that the security rules let the right people do the right things (and block cheating).

## Setup (once)

```
cd tests
npm install                       # the fake database's one dependency (ws)
pip install playwright            # and a Chrome/Chromium install
```

The tests launch Chrome from `/usr/bin/google-chrome`; change `executable_path` in a test if yours lives elsewhere.

## Run

```
python3 tests/run_all.py                 # everything (about 10 minutes)
python3 tests/run_all.py systems hosts   # only files whose name contains these words
```

Each file starts its own fake database and a local web server on port 8081, so run one at a time.

## How the fake backend gets in

`fakeclient.js` is injected before the page loads and sets `window.PQ_BACKEND_FACTORY`.
The app uses it instead of Firebase when it's present. Nothing in the live app depends on these files.
