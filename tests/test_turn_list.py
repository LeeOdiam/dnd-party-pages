import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# What each screen shows, top to bottom: names, and '--Round N' for round lines.
def rows(p, sel):
    return p.evaluate("""s => [...document.querySelectorAll(s + ' > *')].map(e =>
        e.classList.contains('round-line') ? '--' + e.textContent.trim() :
        (e.querySelector('.name') ? e.querySelector('.name').firstChild.textContent : null)).filter(Boolean)""", sel)
before = lambda p, a, b: p.evaluate("([a,b]) => !!(document.querySelector(a).compareDocumentPosition(document.querySelector(b)) & 4)", [a, b])

code, P = make_room(players=("Thorin", "Gale"))
dm, th = P["Mira"], P["Thorin"]
th.evaluate("W({['rolls/'+user.uid]:15})"); P["Gale"].evaluate("W({['rolls/'+user.uid]:5})")
dm.evaluate("W({'init/enemies/k1':{name:'Ogre',emoji:'👹',roll:20},'init/enemies/k2':{name:'Imp',emoji:'👹',roll:10}})"); sync()
# turn order: Ogre 20, Thorin 15, Imp 10, Gale 5
T("before combat, bottom up: first to act at the bottom", rows(dm, "#dInit") == ["Gale", "Imp", "Thorin", "Ogre"])
T("no Now/Next bar before combat", not dm.is_visible("#dNowBar") and not th.is_visible("#pNowBar"))
dm.click("#dTurn"); sync(); dm.click("#dTurn"); sync()   # start, then Thorin's turn
T("bottom up: current turn last, round line where round 2 starts", rows(dm, "#dInit") == ["Ogre", "--Round 2", "Gale", "Imp", "Thorin"])
T("players see the same", rows(th, "#pInit") == ["Ogre", "--Round 2", "Gale", "Imp", "Thorin"])
T("bottom up: the GM's buttons are under the list, pinned", before(dm, "#dInit", "#dTurnBar") and "dock-bottom" in dm.get_attribute("#dTurnBar", "class"))
T("Now/Next bar: round, now and next", lambda: all(x in dm.inner_text("#dNowBar") for x in ("R1", "Thorin", "Imp")))
T("player's bar says it's them", "You" in th.inner_text("#pNowBar") and th.is_visible("#pNowBar"))
dm.click("#dNowBar button"); sync()
T("the bar's Next button moves the turn on", dm.evaluate("R().init.currentId") == "e_k2" and "Imp" in dm.inner_text("#dNowBar"))
dm.click("#dTurn"); sync()
T("last in the round: next shows the new round", "round 2" in dm.inner_text("#dNowBar").lower() and "Ogre" in dm.inner_text("#dNowBar"))
dm.click("#dTurn"); sync()
T("round 2: rotation starts over, line at the end", rows(dm, "#dInit") == ["--Round 3", "Gale", "Imp", "Thorin", "Ogre"] and "R2" in dm.inner_text("#dNowBar"))
# top down, on the DM's phone only
dm.click("#dm [data-flip]"); sync()
T("top down: current turn first", rows(dm, "#dInit") == ["Ogre", "Thorin", "Imp", "Gale", "--Round 3"])
T("top down: the buttons are above the list, pinned", before(dm, "#dTurnBar", "#dInit") and "dock-top" in dm.get_attribute("#dTurnBar", "class"))
T("the setting is per phone", rows(th, "#pInit") == ["--Round 3", "Gale", "Imp", "Thorin", "Ogre"])
dm.reload(); sync()
T("and it's remembered", rows(dm, "#dInit")[0] == "Ogre")
th.click("#player [data-flip]"); sync()
T("players can flip too; their controls move above the list", rows(th, "#pInit")[0] == "Ogre" and before(th, "#pTurnBar", "#pInit") and "dock" not in th.get_attribute("#pTurnBar", "class"))
dm.click("#dEnd"); dm.click("#dEnd"); sync()   # tap twice to confirm
T("combat over: no bar", not dm.is_visible("#dNowBar") and not th.is_visible("#pNowBar"))

# Daggerheart: no rounds, so no rotation or round lines; the bar shows the spotlight
close_pages()
code, P = make_room("daggerheart", players=("Thorin", "Gale"))
dm, th = P["Mira"], P["Thorin"]
dm.fill("#eName", "Bandit"); dm.click("#eAdd"); sync()
dm.click("#dStart"); sync()
th.click("#pTurnPick button:has-text(\"I’ll act\")"); sync()
T("spotlight: no round lines", not any(r.startswith("--") for r in rows(dm, "#dInit")))
T("spotlight: bar shows who has it", "spotlight" in dm.inner_text("#dNowBar").lower() and "Thorin" in dm.inner_text("#dNowBar"))
th.click("#pTurnPick button:has-text('I failed a roll')"); sync()
T("spotlight: bar shows the GM's turn", "Your turn" in dm.inner_text("#dNowBar") and "GM" in th.inner_text("#pNowBar"))

# Cosmere: while everyone chooses fast or slow, the bar says so
close_pages()
code, P = make_room("cosmere", players=("Thorin",))
dm = P["Mira"]
dm.click("#dStart"); sync()
T("fast/slow picks: bar says the round is choosing", "choosing fast or slow" in dm.inner_text("#dNowBar"))
