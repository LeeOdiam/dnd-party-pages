import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# The DM's question bar: pinned to the top when someone's hand is up and the question queue is off screen.
code, P = make_room(players=("Thorin", "Gale"))
dm, th, ga = P["Mira"], P["Thorin"], P["Gale"]
for p, r in ((th, 15), (ga, 5)):
    p.evaluate("W({['rolls/'+user.uid]:%d})" % r)
dm.evaluate("W({'init/enemies/k1':{name:'Ogre',emoji:'👹',roll:20},'init/enemies/k2':{name:'Imp',emoji:'👹',roll:10}})"); sync()
bottom = lambda: dm.evaluate("window.scrollTo(0, document.body.scrollHeight)")
top = lambda: dm.evaluate("window.scrollTo(0, 0)")
bar = lambda: dm.text_content("#dQBar")
rect = lambda sel: dm.evaluate("s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom] }", sel)

bottom()
T("nobody waiting: no question bar", lambda: not dm.is_visible("#dQBar") and not dm.is_visible("#dTopBars"))
th.click("#handBtn"); th.click("#sheetBody button:has-text('Just raise')"); sync()
T("a hand goes up while the queue is off screen: the bar shows who", lambda: dm.is_visible("#dQBar") and "Thorin" in bar() and "1 waiting" in bar())
T("... with a glow, so it's noticed", "ping" in dm.get_attribute("#dQBar", "class"))
T("it's pinned to the top of the screen", lambda: abs(rect("#dQBar")[0]) < 2)
top()
T("queue on screen: no bar", lambda: not dm.is_visible("#dQBar"))
bottom()
T("scrolled away again: the bar is back", lambda: dm.is_visible("#dQBar"))
ga.click("#handBtn"); ga.click("#sheetBody button:has-text('Rules question')"); sync()
T("a second hand: still the one speaking, and the count", lambda: "Thorin" in bar() and "2 waiting" in bar() and "Gale" not in bar())
T("players never get the question bar", th.locator("#dQBar").is_visible() is False and ga.locator("#dQBar").is_visible() is False)

# in combat both bars pin to the top, the question bar above the Now/Next bar, not on top of it
dm.click("#dTurn"); sync(); top(); bottom()  # at the bottom of the page the queue and the current turn are both off screen
T("combat: both bars at once", lambda: dm.is_visible("#dQBar") and dm.is_visible("#dNowBar"))
T("questions on top, Now/Next right under it", lambda: rect("#dQBar")[1] <= rect("#dNowBar")[0] and rect("#dNowBar")[0] - rect("#dQBar")[1] < 12)
dm.evaluate("document.querySelector('#dInit .init-item.current').scrollIntoView({block: 'center'})")
T("the current turn's row isn't hidden under the two bars", lambda: rect("#dInit .init-item.current")[0] >= rect("#dTopBars")[1] or not dm.is_visible("#dNowBar"))

# Done on the bar: the one speaking is done, without scrolling up
bottom()
until(lambda: dm.is_visible("#dQBar"))
y = dm.evaluate("scrollY")
dm.click("#dQBar button:has-text('Done')"); sync()
T("Done: next question, Gale's rules question now", lambda: "Gale" in bar() and "Rules question" in bar() and "1 waiting" in bar())
T("... Thorin's hand is down for everyone", lambda: "Thorin" not in dm.text_content("#dQueue") and th.evaluate("queue().length") == 1)
T("... and the page didn't move", abs(dm.evaluate("scrollY") - y) < 80)
T("Done can be undone", "Next question" in dm.text_content("#dUndoBtn"))
dm.click("#dQBar")
T("tapping the bar goes to the queue", lambda: rect("#dQueue")[0] >= 0 and rect("#dQueue")[1] <= 844)
T("... and the bar goes away", lambda: not dm.is_visible("#dQBar"))
dm.click("#dNext"); sync(); bottom()
T("queue empty: no bar, even scrolled away", lambda: not dm.is_visible("#dQBar"))
T("Now/Next bar still works on its own", lambda: dm.is_visible("#dNowBar") and dm.is_visible("#dTopBars"))
