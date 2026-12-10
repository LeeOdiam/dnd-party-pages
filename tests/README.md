# Tests

Browser tests that drive the real app in Chrome against a local fake of the Firebase
Realtime Database (`fakedb.js`). The fake enforces `../database.rules.json`, so the tests
also check that the security rules let the right people do the right things (and block cheating).

## Setup (once)

From the project folder: `make setup`, then `make test`. (`make` lists the other commands.)

To set up by hand instead:

```
poetry install                                # playwright, pytest, pytest-xdist (pyproject.toml)
cd tests && npm install                       # the fake database's one dependency (ws)
```

Run the commands below with `poetry run` (e.g. `poetry run pytest -n 8`), or activate the environment first with `eval $(poetry env activate)`.

The tests use Google Chrome at `/usr/bin/google-chrome` if it's there (set `PQ_CHROME` for another
path), otherwise Playwright's own Chromium (`python3 -m playwright install chromium`).

## Run

With pytest (from the project folder):

```
pytest -n 8                 # everything, 8 files at a time (about 15-20 s on a many-core machine)
pytest                      # everything, one file at a time
pytest -k daggerheart       # only files whose name matches
pytest -n 8 -x              # stop at the first failing file
```

Each `test_*.py` file is one pytest test. It fails if any check in it fails (the failed checks are
listed in the report), if the page throws a JavaScript error, or if the file crashes.

Or with the built-in runner, which prints every file's check count and time:

```
python3 tests/run_all.py                 # everything, in parallel (up to 8 workers)
python3 tests/run_all.py systems hosts   # only files whose name contains these words
python3 tests/run_all.py --quick pf2e    # test_core plus the files you name: for day-to-day work
python3 tests/test_core.py               # one file on its own
```

Either way, each worker has its own fake database, web server and Chrome on its own ports, and every
test file starts with an empty database, so files can't affect each other.

## Writing a test

Start the file with `from harness import *` (see `harness.py` for details):

```python
code, P = make_room("pf2e", players=("Thorin", "Gale"))   # a room with phones already inside
dm, th = P["Mira"], P["Thorin"]
th.click("#pStatus button:has-text('Track HP')"); sync()  # act, then sync()
T("Thorin's HP shows", "30 / 30" in th.inner_text("#pStatus"))
```

- **After every action, call `sync()`**, never `time.sleep()`. It waits until every write has been
  saved and every open phone has received every update (the fake database numbers each change).
  It also waits out the app's short double-tap guard on dice buttons.
- `until(fn)` waits for something that isn't a database update (a timer, a toast).
- `T(label, check)` records a check; `check` can be a function, which is retried for a few seconds.
- `ans[name] = ["12", "=20"]` answers that phone's next prompt dialogs.
- `tryw(page, path, update)` tries a raw database write and returns `'ALLOWED'` or `'denied'`.
- To control dice, set `window.PQ_TEST_ROLL = () => 7` in a page (`null` to stop).

## How the fake backend gets in

`fakeclient.js` is injected before the page loads and sets `window.PQ_BACKEND_FACTORY`.
The app uses it instead of Firebase when it's present, and only then exposes its module
exports as globals (`js/test-hook.js`) so tests can read state like `deathOf(user.uid)`.
Nothing in the live app depends on these files.

## Files

- `test_core.py`: joining, rooms, the question queue, initiative (through the real screens)
- `test_game_<game>.py`: one per game system; `games_common.py` has their shared helpers
- `harness.py`: the shared setup; `conftest.py` + `../pytest.ini`: pytest support; `run_all.py`: the runner
