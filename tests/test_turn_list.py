import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# What each screen shows, top to bottom: names, and '--Round N' for round lines.
def rows(p, sel):
    return p.evaluate("""s => [...document.querySelectorAll(s + ' > *')].map(e =>
        e.classList.contains('round-line') ? '--' + e.textContent.trim() :
        (e.querySelector('.name') ? e.querySelector('.name').firstChild.textContent : null)).filter(Boolean)""", sel)
# is the current turn's row on screen (and not under the pinned turn buttons)?
on_screen = lambda p, sel: p.evaluate("""s => { const r = document.querySelector(s + ' .init-item.current'); if (!r) return false;
    const b = r.getBoundingClientRect(), t = document.querySelector(s === '#dInit' ? '#dTurnBar' : '#pTurnBar').getBoundingClientRect();
    return b.top >= 0 && b.bottom <= innerHeight && !(b.bottom > t.top && b.top < t.bottom); }""", sel)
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
T("Now/Next bar: round, now and next", lambda: all(x in dm.text_content("#dNowBar") for x in ("R1", "Thorin", "Imp")))
T("player's bar says it's them", "You" in th.text_content("#pNowBar"))
T("the bar has no Next button: the turn buttons already stay on screen", dm.locator("#dNowBar button").count() == 0)
T("at the top of the page the current turn is under the pinned buttons, so the bar shows", lambda: not on_screen(dm, "#dInit") and dm.is_visible("#dNowBar"))
dm.evaluate("document.querySelector('#dInit .init-item.current').scrollIntoView({block: 'center'})")
T("bar hidden while the current turn is on screen", lambda: on_screen(dm, "#dInit") and not dm.is_visible("#dNowBar"))
dm.evaluate("window.scrollTo(0, document.body.scrollHeight)")
T("bar shows once the current turn scrolls away", lambda: not on_screen(dm, "#dInit") and dm.is_visible("#dNowBar"))
dm.click("#dNowBar")
T("tapping the bar brings the current turn back into view", lambda: on_screen(dm, "#dInit"))
T("... and the bar hides again", lambda: not dm.is_visible("#dNowBar"))
dm.click("#dTurn"); sync()
T("Next turn moves the bar on", dm.evaluate("R().init.currentId") == "e_k2" and "Imp" in dm.text_content("#dNowBar"))
dm.click("#dTurn"); sync()
T("last in the round: next shows the new round", "round 2" in dm.text_content("#dNowBar").lower() and "Ogre" in dm.text_content("#dNowBar"))
dm.click("#dTurn"); sync()
T("round 2: rotation starts over, line at the end", rows(dm, "#dInit") == ["--Round 3", "Gale", "Imp", "Thorin", "Ogre"] and "R2" in dm.text_content("#dNowBar"))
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
T("spotlight: bar shows who has it", "spotlight" in dm.text_content("#dNowBar").lower() and "Thorin" in dm.text_content("#dNowBar"))
th.click("#pTurnPick button:has-text('I failed a roll')"); sync()
T("spotlight: bar shows the GM's turn", "Your turn" in dm.text_content("#dNowBar") and "GM" in th.text_content("#pNowBar"))

# Cosmere: while everyone chooses fast or slow, the bar says so
close_pages()
code, P = make_room("cosmere", players=("Thorin",))
dm = P["Mira"]
dm.click("#dStart"); sync()
T("fast/slow picks: bar says the round is choosing (no current turn, so it shows)", "choosing fast or slow" in dm.text_content("#dNowBar") and dm.is_visible("#dNowBar"))

# A long turn list: the current turn is far down the page, and the bar takes you to it
close_pages()
code, P = make_room(players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
th.evaluate("W({['rolls/'+user.uid]:30})")
dm.evaluate("W(Object.fromEntries([...Array(16)].map((_, i) => ['init/enemies/k' + i, {name: 'Goblin ' + (i + 1), emoji: '👺', roll: 20 - i}])))"); sync()
dm.click("#dStart"); sync()
dm.evaluate("window.scrollTo(0, 0)")
T("long list: Thorin acts first, at the bottom of the list, off screen", lambda: dm.evaluate("R().init.currentId") == "p_" + th.uid and not on_screen(dm, "#dInit"))
T("long list: so the bar shows", lambda: dm.is_visible("#dNowBar"))
dm.click("#dNowBar")
T("long list: tapping the bar scrolls to the current turn, not the middle of the list", lambda: on_screen(dm, "#dInit"))
T("long list: then the bar hides", lambda: not dm.is_visible("#dNowBar"))
th.evaluate("window.scrollTo(0, 0)")
T("long list: the player's bar shows when their turn is off screen", lambda: not on_screen(th, "#pInit") and th.is_visible("#pNowBar"))
th.click("#pNowBar")
T("long list: and takes the player to it too", lambda: on_screen(th, "#pInit") and not th.is_visible("#pNowBar"))
