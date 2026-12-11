import os, sys, re, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, make_room, seed

# ================= 🧘 minimal view, per phone: the essentials stay, the rest waits behind More =================
vis = lambda p, sel: p.locator(sel).count() > 0 and p.locator(sel).first.is_visible()

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
dm, th, ga = P["Mira"], P["Thorin"], P["Gale"]
seed({"rooms/%s/php/%s" % (code, th.uid): {"cur": 20, "max": 30},
      "rooms/%s/stats/%s/xp" % (code, th.uid): 300,
      "private/%s/%s/trk/rage" % (code, th.uid): {"n": "Rage", "max": 3, "left": 3, "r": "long"}})
sync()
T("full view at first: a 🧘 Minimal view button, no More", lambda: th.inner_text("#player [data-minimal]") == "🧘 Minimal view" and not vis(th, "#player [data-more]"))
T("…level, XP, trackers, the queue and the log all shown", lambda: vis(th, "#pStatus .xp-row") and vis(th, "#pStatus .trk") and vis(th, "#pQueue") and "Level" in th.inner_text("#pStatus"))

th.click("#player [data-minimal]")
T("Minimal view: the button now says Full view, and More appears", lambda: th.inner_text("#player [data-minimal]") == "Full view" and th.inner_text("#player [data-more]") == "▾ More")
T("…HP, conditions and the turn order stay", lambda: vis(th, "#pStatus .hpbar") and "Condition" in th.inner_text("#pStatus") and vis(th, "#pInit"))
T("…level, XP, AC, passives and trackers wait", lambda: not vis(th, "#pStatus .xp-row") and not vis(th, "#pStatus .trk") and not vis(th, "#pStatus .passives") and not vis(th, "#pStatus .defrow") and "Level" not in th.inner_text("#pStatus"))
T("…so do the question queue (the ✋ button stays) and the log", lambda: not vis(th, "#pQueue") and vis(th, "#handbar") and not vis(th, "#player [data-log]"))
T("only this phone: Gale's is still in full view", lambda: vis(ga, "#pQueue") and ga.inner_text("#player [data-minimal]") == "🧘 Minimal view")
th.click("#player [data-more]")
T("▾ More shows everything again, for now", lambda: vis(th, "#pStatus .trk") and vis(th, "#pQueue") and th.inner_text("#player [data-more]") == "▴ Less")
th.click("#player [data-more]")
T("▴ Less tucks it away again", lambda: not vis(th, "#pStatus .trk"))

# your turn still shows in minimal view
dm.evaluate("([a, b, c]) => W({['rolls/' + a]: 15, ['rolls/' + b]: 12, ['rolls/' + c]: 3})", [th.uid, ga.uid, P["Ollie"].uid]); sync()
dm.click("#dStart"); sync()
T("your turn shows in minimal view", lambda: th.is_visible("#pTurn"))

th.reload(); sync()
T("remembered on this phone after a reload", lambda: th.inner_text("#player [data-minimal]") == "Full view" and not vis(th, "#pStatus .trk"))

# ---------- the DM ----------
dm.click("#dm [data-minimal]")
T("the DM's minimal view: the turn list, controls, players and questions stay", lambda: vis(dm, "#dInit") and vis(dm, "#dTurn") and vis(dm, "#dPlayers") and vis(dm, "#dQueue"))
T("…adding enemies and the tools wait behind one button", lambda: not vis(dm, "#eName") and not vis(dm, "#dEnc") and dm.inner_text("#dm .more-add") == "＋ Add enemies & tools")
T("…so do Rest / Give XP / Handouts and the log", lambda: not vis(dm, "#dHandouts") and not vis(dm, "#dm [data-log]"))
dm.click("#dm .more-add")
T("＋ Add enemies & tools opens them", lambda: vis(dm, "#eName") and vis(dm, "#dEnc") and vis(dm, "#dHandouts"))
dm.fill("#eName", "Bandit"); dm.fill("#eHP", "11"); dm.click("#eAdd"); sync()
T("…and adding works", lambda: "Bandit" in dm.inner_text("#dInit"))
dm.click("#dm .more-add")
T("…▴ Less closes them", lambda: not vis(dm, "#eName"))
dm.click("#dm [data-minimal]")
T("Full view: everything back", lambda: vis(dm, "#eName") and vis(dm, "#dHandouts") and not vis(dm, "#dm .more-add"))
