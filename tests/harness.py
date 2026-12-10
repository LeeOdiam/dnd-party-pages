"""Shared setup for the browser tests.

A test file starts with `from harness import *` and then just does things:

    own = page("own")                    # a phone (a fresh browser context) with the app loaded
    own.click("#btnHost"); sync()        # wait until every change has reached every open phone
    T("lobby shows", own.is_visible("#lobby"))

  page(name)      open a phone. Dialogs (prompt/confirm) answer from ans[name] (a list), else "".
  sync(*pages)    wait until all writes are saved and every page has every update (default: all pages).
                  Use this after an action instead of time.sleep().
  until(fn)       wait until fn() is truthy (for things that aren't database updates, e.g. a timer).
  T(label, ok)    record a check. `ok` can be a function: it's retried for a few seconds.
  tryw(p, path, upd)  try a raw database write as that phone: 'ALLOWED' or 'denied'.
  enemy_hp(p, row, *cmds)  change an enemy's HP from the DM's HP sheet ('7', '+5', '=20', '12 fire'…).
  make_room(...)  create a room with players directly in the database (see below).

Run one file:   python3 tests/test_core.py
Run them all:   python3 tests/run_all.py          (in parallel; see run_all.py)

Each test file gets a fresh fake database. Within one process the web server and Chrome are reused.
"""
import atexit, json, os, random, socket, subprocess, sys, time

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
WORKER = int(os.environ.get("PQ_WORKER", "0"))
DB_PORT = 9200 + WORKER
WEB_PORT = 8081 + WORKER
URL = "http://127.0.0.1:%d/index.html" % WEB_PORT
FAKE = open(os.path.join(HERE, "fakeclient.js")).read()
CHROME = os.environ.get("PQ_CHROME", "/usr/bin/google-chrome")

errs = []  # page errors (JS exceptions) in the current test file
ans = {}  # dialog answers per page name: ans["Mira"] = ["12", "=20"]
_pages = []  # open pages in the current test file
_state = {"db": None, "web": None, "pw": None, "browser": None, "fails": 0, "name": ""}


def _wait_port(port, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                return
        except OSError:
            time.sleep(0.03)
    raise RuntimeError("nothing listening on port %d" % port)


def _start_process():
    """Web server and Chrome: once per process."""
    if _state["browser"]:
        return
    os.makedirs(os.path.join(HERE, "logs"), exist_ok=True)
    # serve the app from a thread in this process, so it goes away with the process
    import functools, http.server, threading
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", WEB_PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    _state["web"] = srv
    _state["pw"] = sync_playwright().start()
    # Google Chrome if it's installed, otherwise Playwright's own Chromium (make setup installs it)
    _state["browser"] = _state["pw"].chromium.launch(
        executable_path=CHROME if os.path.exists(CHROME) else None, args=["--no-sandbox", "--no-proxy-server"])
    _wait_port(WEB_PORT)


def begin(name):
    """Start a test file: a fresh fake database, no open pages."""
    _start_process()
    _state["name"], _state["fails"], _state["list_order"] = name, 0, None
    errs.clear(); ans.clear()
    log = open(os.path.join(HERE, "logs", name + ".log"), "w")
    _state["db"] = subprocess.Popen(
        ["node", os.path.join(HERE, "fakedb.js"), os.path.join(ROOT, "database.rules.json"), os.path.join(HERE, "seed.json")],
        env=dict(os.environ, PORT=str(DB_PORT)), stdout=log, stderr=subprocess.STDOUT)
    _wait_port(DB_PORT)


def end():
    """Finish a test file: report page errors, close everything it opened."""
    print("PAGE ERRORS:", errs)
    for p in list(_pages):
        try: p.context.close()
        except Exception: pass
    _pages.clear()
    if _state["db"]:
        _state["db"].kill(); _state["db"].wait(); _state["db"] = None
    return _state["fails"]


def shutdown():
    if _state["db"]: _state["db"].kill()
    if _state["browser"]:
        try: _state["browser"].close(); _state["pw"].stop()
        except Exception: pass
    if _state["web"]: _state["web"].shutdown()
    _state.update(browser=None, web=None, db=None)


# ---------------------------------------------------------------- phones
def page(*args, permissions=None, storage=None, init=None):
    """page(name) or page(browser, name). storage: localStorage values to start with."""
    name = [a for a in args if isinstance(a, str)][0]
    c = _state["browser"].new_context(viewport={"width": 390, "height": 844})
    if permissions: c.grant_permissions(permissions)
    c.add_init_script("window.PQ_FAKE_PORT=%d;" % DB_PORT)
    if _state.get("list_order"):
        storage = dict(storage or {}, **{"pq.listOrder": _state["list_order"]})
    if storage:
        c.add_init_script("".join("localStorage.setItem(%s,%s);" % (json.dumps(k), json.dumps(json.dumps(v))) for k, v in storage.items()))
    if init: c.add_init_script(init)
    c.add_init_script(FAKE)
    p = c.new_page()
    p.pq_name = name
    p.on("pageerror", lambda e: errs.append(name + ": " + str(e)))
    p.on("dialog", lambda d: d.accept(ans[name].pop(0) if ans.get(name) else ""))
    p.goto(URL)
    # the app is up once a screen shows and the fake database is connected
    p.wait_for_function("window.PQ_FAKE && PQ_FAKE.connected() && [...document.querySelectorAll('.screen')].some(s => s.offsetParent)")
    _pages.append(p)
    p.on("close", lambda _: _pages.remove(p) if p in _pages else None)
    sync(p)
    return p


def close_pages():
    """Close every phone opened so far in this test file."""
    for p in list(_pages):
        try: p.context.close()
        except Exception: pass
    _pages.clear()


def list_order(v):
    """Turn list layout for phones opened from now on: 'down' (current turn at the top) or 'up' (the app's
    default). Tests that read the list top to bottom in turn order use list_order("down")."""
    _state["list_order"] = v


def _probe(p):
    try:
        # busy also counts the app's short guard against double taps on dice buttons (S.saving)
        return p.evaluate("window.PQ_FAKE ? [PQ_FAKE.rev(), PQ_FAKE.busy() + (window.S && S.saving ? 1 : 0), PQ_FAKE.connected()] : null")
    except Exception:
        return None  # navigating or closing


def sync(*pages, timeout=10):
    """Wait until nothing is waiting for the database and every page has seen the latest update.
    Checks twice in a row, so follow-up writes made straight after an update are caught too."""
    pages = [p for p in (pages or _pages) if not p.is_closed()]
    end, last, stable = time.time() + timeout, None, 0
    while time.time() < end:
        st = [_probe(p) for p in pages]
        ok = all(s and s[2] and s[1] == 0 for s in st) and len({s[0] for s in st}) <= 1
        key = st[0][0] if ok and st else None
        stable = stable + 1 if ok and key == last else 0
        last = key
        if stable >= 2:
            return
        time.sleep(0.015)
    raise TimeoutError("sync: pages didn't settle: %s" % [(getattr(p, "pq_name", "?"), _probe(p)) for p in pages])


def until(fn, timeout=4, every=0.03):
    """Wait until fn() returns something truthy; returns it (or the last value after the timeout)."""
    end = time.time() + timeout
    while True:
        try: v = fn()
        except Exception: v = None
        if v or time.time() > end:
            return v
        time.sleep(every)


def T(label, ok):
    if callable(ok):
        ok = until(ok, timeout=3)
    ok = bool(ok)
    if not ok: _state["fails"] += 1
    print(("PASS " if ok else "FAIL ") + label, flush=True)
    return ok


def enemy_hp(p, row, *cmds):
    """Change an enemy's HP from the DM's HP sheet, one command at a time, typed in its command box:
    '7' damage, '+5' heal, '=20' set, 'max 30', 'temp 8', '12 fire', or the game's own ('thr 7 14', 's6').
    row: the enemy's row in the turn list (a locator). The sheet closes after a change; if a command is
    refused (bad input), it's closed here so the next one starts fresh."""
    for c in cmds:
        row.locator("button.hp").click()
        # the sheet puts the cursor in its amount box a moment after opening; wait for that, or it can
        # land between typing the command and pressing Enter
        try: p.wait_for_function("document.activeElement && document.activeElement.matches('#sheetBody .hpamt')", timeout=2000)
        except Exception: pass  # no amount box (a refused or odd state): type anyway
        p.fill("#sheetBody input.hpcmd", c)
        p.press("#sheetBody input.hpcmd", "Enter")
        try:  # a change closes the sheet once it's saved; under load that can take a moment
            p.wait_for_selector("#sheet", state="hidden", timeout=3000)
        except Exception:  # refused (bad input): close it so the next command starts fresh
            p.click("#sheetClose")
        sync()


def tryw(p, path, upd):
    return p.evaluate("([p,u])=>B.update(p,u).then(()=>'ALLOWED').catch(()=>'denied')", [path, upd])


# ---------------------------------------------------------------- rooms without clicking
def seed(changes):
    """Write straight into the fake database, skipping the security rules (test setup only)."""
    import urllib.request
    req = urllib.request.Request("http://127.0.0.1:%d/seed" % DB_PORT, method="POST",
                                 data=json.dumps([[k, v] for k, v in changes.items()]).encode())
    urllib.request.urlopen(req, timeout=5).read()


def make_room(system="dnd5e", gm="Mira", players=("Thorin", "Gale"), phase="game", owner="Ollie", name=None, open_pages=True):
    """Create a room directly in the database and open a phone for each person, already inside it.
    The owner is the admin account (owner@test.com). Returns (code, {name: page}) and each page has .uid."""
    code = str(random.randint(100000, 999999))
    now = int(time.time() * 1000)
    people = {owner: "OWNER1"}
    for n in ([gm] if gm else []) + list(players):
        if n not in people: people[n] = "anon_" + n.lower() + "_" + code
    meta = {"owner": "OWNER1", "phase": phase, "locked": False, "created": now}
    if system != "dnd5e": meta["system"] = system
    if gm: meta["dm"] = people[gm]
    if name: meta["name"] = name
    ch = {"rooms/%s/meta" % code: meta, "ownerRooms/OWNER1/%s" % code: now}
    for i, (n, u) in enumerate(people.items()):
        ch["rooms/%s/members/%s" % (code, u)] = {"name": n, "emoji": "🧙", "color": "#7c5cff", "photo": False, "status": "in", "joined": now + i}
        ch["userRooms/%s/%s" % (u, code)] = {"at": now}
    seed(ch)
    pages = {}
    if open_pages:
        for n, u in people.items():
            auth = {"uid": u, "email": "owner@test.com" if u == "OWNER1" else None, "anon": u != "OWNER1"}
            p = page(n, storage={"fake.auth": auth, "pq2.session": {"code": code}})
            p.uid = u
            pages[n] = p
        sync()
    return code, pages


# ---------------------------------------------------------------- running a file on its own
if os.environ.get("PQ_RUNNER") != "1":
    _main = sys.modules.get("__main__")
    if _main and getattr(_main, "__file__", "").startswith(HERE):
        begin(os.path.basename(_main.__file__)[:-3])
        def _finish():
            fails = end(); shutdown()
            if fails: os._exit(1)
        atexit.register(_finish)
