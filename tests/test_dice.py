import os, sys, time, re, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ---- fairness: call the app's dice directly, many times ----
code, P = make_room(players=("Thorin",))
th = P["Thorin"]
N = 20000
counts = th.evaluate("n => { const c = Array(21).fill(0); for (let i = 0; i < n; i++) c[rollDie(20)]++; return c; }", N)
faces = counts[1:]
T("d20 only rolls 1-20", counts[0] == 0 and sum(faces) == N)
# chi-square with 19 degrees of freedom: above 43.8 happens by chance only 0.1% of the time
exp = N / 20
chi = sum((c - exp) ** 2 / exp for c in faces)
T("d20 is uniform (chi-square %.1f < 43.8)" % chi, chi < 43.8)
d6 = th.evaluate("() => { const c = Array(7).fill(0); for (let i = 0; i < 6000; i++) c[rollDie(6)]++; return c; }")
T("d6 rolls only 1-6, every face seen", d6[0] == 0 and all(x > 800 for x in d6[1:]))

# ---- the death-save rules for every face, through the real "Roll for me" button ----
expect = lambda r: "nat20" if r == 20 else "nat1" if r == 1 else "success" if r >= 10 else "fail"
wrong = []
for r in range(1, 21):
    th.evaluate("W({['death/'+user.uid]:{s:0,f:0}})"); sync()        # fresh: dying, 0/0
    th.evaluate("r => { window.PQ_TEST_ROLL = () => r; }", r)
    th.click("#pStatus button:has-text('Roll for me')"); sync()
    d = th.evaluate("deathOf(user.uid)")
    got = "nat20" if d is None else "nat1" if d.get("f") == 2 else "fail" if d.get("f") == 1 else "success" if d.get("s") == 1 else str(d)
    if got != expect(r): wrong.append((r, got))
    until(lambda: th.is_enabled("#pStatus button:has-text('Roll for me')") if th.locator("#pStatus button:has-text('Roll for me')").count() else True)
th.evaluate("window.PQ_TEST_ROLL = null")
T("every face 1-20 gives the right death-save result %s" % (wrong or ""), not wrong)
