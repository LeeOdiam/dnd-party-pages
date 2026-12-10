import os, sys, time, shutil, tempfile, hashlib, threading, functools, http.server
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# After an update, one reload should run the new code. The service worker's own fetch goes through
# the browser's cache, and servers let the browser keep files: GitHub Pages for 10 minutes
# (max-age=600), `make serve` (python's http.server, no Cache-Control) for as long as the browser guesses.
# Each check below runs the real sw.js against a copy of the app, changes files, and reloads once.

SRC = os.path.dirname(HERE)
MARK = "// changed on the server"


class Pages(http.server.SimpleHTTPRequestHandler):
    """Sends the caching headers GitHub Pages sends."""
    def end_headers(self):
        f = self.translate_path(self.path.split("?")[0])
        if os.path.isfile(f):
            self.send_header("Cache-Control", "max-age=600")
            self.send_header("ETag", '"%s"' % hashlib.md5(open(f, "rb").read()).hexdigest())
        super().end_headers()
    def log_message(self, *a): pass


class Plain(http.server.SimpleHTTPRequestHandler):
    """What `make serve` runs."""
    def log_message(self, *a): pass


def check(label, handler):
    tmp = tempfile.mkdtemp()
    app = os.path.join(tmp, "app")
    shutil.copytree(SRC, app, ignore=shutil.ignore_patterns(".git", ".idea", "node_modules", "tests", "tools", "bestiary"))
    # a blank page in the app's folder, so the worker controls it without loading Firebase
    open(os.path.join(app, "blank.html"), "w").write("<!doctype html><title>blank</title><p id=v>old</p>")
    old = time.time() - 30 * 86400  # last changed a month ago: browsers then keep files for days
    for root, _, files in os.walk(app):
        for n in files:
            os.utime(os.path.join(root, n), (old, old))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(handler, directory=app))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    ctx = harness._state["browser"].new_context()  # its own cache; no request routing (that turns the cache off)
    try:
        p = ctx.new_page()
        p.goto("http://127.0.0.1:%d/blank.html" % srv.server_address[1])
        p.evaluate("navigator.serviceWorker.register('sw.js')")  # what main.js does once the page has loaded
        p.wait_for_function("!!navigator.serviceWorker.controller", timeout=15000)
        js = "fetch('js/combat/enemies.js').then(r => r.text()).then(t => t.includes(%r))" % MARK
        p.evaluate(js)  # the browser now has a copy of enemies.js
        with open(os.path.join(app, "js/combat/enemies.js"), "a") as f:
            f.write("\n" + MARK + "\n")
        open(os.path.join(app, "blank.html"), "w").write("<!doctype html><title>blank</title><p id=v>new</p>")
        p.reload()
        T(label + ": after one reload, the app code is the new one", p.evaluate(js))
        T(label + ": and so is the page", p.inner_text("#v") == "new")
        T(label + ": the offline copy is updated too", lambda: p.evaluate(
            "caches.match('js/combat/enemies.js', {ignoreSearch: true}).then(r => r && r.text()).then(t => !!t && t.includes(%r))" % MARK))
    finally:
        ctx.close()
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


check("GitHub Pages", Pages)
check("make serve", Plain)
