import os, sys, re, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed

# ================= ⏱ the turn timer: the DM's choice, a countdown for everyone, never skips a turn =================
I = lambda p: p.evaluate("JSON.parse(JSON.stringify(R().init || {}))")
chip = lambda p, sel: p.locator(sel + " .turntimer").first.inner_text() if p.locator(sel + " .turntimer").count() else ""

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
own, dm, th, ga = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"]
T("the DM has a ⏱ Timer button, off at first", lambda: dm.is_visible("#dTimer") and dm.inner_text("#dTimer") == "⏱ Timer")
T("players don't", not th.is_visible("#dTimer"))
dm.evaluate("([a, b, c]) => W({['rolls/' + a]: 15, ['rolls/' + b]: 12, ['rolls/' + c]: 8})", [th.uid, ga.uid, own.uid]); sync()
dm.click("#dStart"); sync()
T("no timer: no countdown, no turn record", lambda: I(dm).get("currentId") == "p_" + th.uid and "turn" not in I(dm) and dm.locator(".turntimer").count() == 0)

dm.click("#dTimer"); until(lambda: dm.is_visible("#sheetBody .timer-choices"))
T("choices: off, 30 s to 5 min", dm.locator("#sheetBody .timer-choices button").all_inner_texts() == ["Off", "30 s", "1 min", "1½ min", "2 min", "3 min", "5 min"])
dm.click("#sheetBody .timer-choices button[data-secs='60']"); sync()
T("1 min a turn: the button says so", lambda: dm.inner_text("#dTimer") == "⏱ 1 min" and dm.evaluate("R().settings.turnTimer") == 60)
T("the DM's phone starts the current turn's clock (server time)", lambda: I(dm).get("turn", {}).get("id") == "p_" + th.uid and isinstance(I(dm)["turn"].get("at"), (int, float)))
T("everyone sees it count down on the current turn: %s" % chip(ga, "#pInit .init-item.current"), lambda: re.match(r"^⏱ [01]:\d\d$", chip(ga, "#pInit .init-item.current") or "") and chip(dm, "#dInit .init-item.current").startswith("⏱"))
T("…Thorin, whose turn it is, in his banner too", lambda: chip(th, "#pTurn").startswith("⏱"))
t0 = chip(th, "#pTurn"); time.sleep(2.2)
T("it counts down: %s → %s" % (t0, chip(th, "#pTurn")), lambda: chip(th, "#pTurn") != t0)
seed({"rooms/%s/init/turn/at" % code: int(time.time() * 1000) - 55000}); sync()
T("the last 10 seconds are marked", lambda: "low" in th.locator("#pTurn .turntimer").get_attribute("class"))
th.evaluate("() => { window.__buzz = []; navigator.vibrate = (p) => (window.__buzz.push(p), true); }")
seed({"rooms/%s/init/turn/at" % code: int(time.time() * 1000) - 75000}); sync()
T("at 0: Time's up, counting the time over: %s" % chip(th, "#pTurn"), lambda: re.match(r"^⏰ Time’s up \+0:1\d$", chip(th, "#pTurn")) and "over" in th.locator("#pTurn .turntimer").get_attribute("class"))
T("…Thorin's phone buzzes, once", lambda: th.evaluate("window.__buzz.length") == 1)
time.sleep(1.2)
T("…not again", th.evaluate("window.__buzz.length") == 1)
T("…and nothing moves on by itself", I(dm)["currentId"] == "p_" + th.uid)

dm.click("#dTurn"); sync()
T("Next: Gale's turn gets a fresh clock", lambda: I(dm)["turn"]["id"] == "p_" + ga.uid and re.match(r"^⏱ (1:00|0:5\d)$", chip(ga, "#pTurn")))
T("…and Thorin's banner is gone", lambda: not th.is_visible("#pTurn"))
seed({"rooms/%s/init/turn/at" % code: int(time.time() * 1000) - 50000}); sync()
dm.click("#dTimer"); until(lambda: dm.is_visible("#timerRestart"))
dm.click("#timerRestart"); sync()
T("↻ Restart this turn's timer", lambda: re.match(r"^⏱ (1:00|0:5\d)$", chip(ga, "#pTurn")))
dm.click("#dUndoBtn"); sync()
T("Undo (back to Thorin) restarts the clock for his turn", lambda: I(dm)["currentId"] == "p_" + th.uid and I(dm)["turn"]["id"] == "p_" + th.uid)

# the Now bar shows it when the current row is off screen
th.set_viewport_size({"width": 390, "height": 500}); th.evaluate("window.scrollTo(0, 0)"); time.sleep(0.3)
T("in the Now bar too", lambda: th.is_visible("#pNowBar") and chip(th, "#pNowBar").startswith("⏱"))

# rules
R_ = "rooms/" + code
T("players can't change the timer", tryw(th, R_, {"settings/turnTimer": 600}) == "denied" and tryw(th, R_, {"init/turn": {"id": "p_x", "at": 1}}) == "denied")
T("the DM: 0 to 600 seconds", tryw(dm, R_, {"settings/turnTimer": 601}) == "denied" and tryw(dm, R_, {"settings/turnTimer": -1}) == "denied")
T("…a turn record is an id and a time, nothing else", tryw(dm, R_, {"init/turn": {"id": "p_x"}}) == "denied" and tryw(dm, R_, {"init/turn": {"id": "p_x", "at": 1, "z": 1}}) == "denied")
sync()

dm.click("#dTimer"); until(lambda: dm.is_visible("#sheetBody .timer-choices"))
dm.click("#sheetBody .timer-choices button[data-secs='0']"); sync()
T("Off: the countdowns go", lambda: dm.inner_text("#dTimer") == "⏱ Timer" and th.locator(".turntimer").count() == 0 and ga.locator(".turntimer").count() == 0)

# Daggerheart's spotlight has a timer too
code2, P2 = make_room("daggerheart", gm="GM", players=("Wren",))
gm2, wr = P2["GM"], P2["Wren"]
seed({"rooms/%s/settings/turnTimer" % code2: 30}); sync()
gm2.evaluate("u => W({'init/currentId': 'p_' + u, 'init/active': true})", wr.uid); sync()
T("Daggerheart: the spotlight gets a 30 s clock", lambda: I(gm2).get("turn", {}).get("id") == "p_" + wr.uid and re.match(r"^⏱ 0:(30|2\d)$", chip(wr, "#pInit .init-item.current") or chip(wr, "#pTurn")))
