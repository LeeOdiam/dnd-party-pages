import os, sys, re, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, make_room, seed

# ================= an enemy's turn: the DM sees its attacks in its row (rolls optional: real dice first) =================
def add(dm, name, count=1, hp=None):
    dm.fill("#eName", name)
    if hp is None:
        until(lambda: dm.locator("#eLookup .lookup-item").count())
        dm.locator("#eLookup .lookup-item").first.click()
    else:
        dm.fill("#eHP", str(hp))
    dm.fill("#eCount", str(count)); dm.click("#eAdd"); sync()
panel = "#dInit .turn-attacks"
cur = lambda p: p.evaluate("R().init.currentId")
def turn_to(dm, pred):
    for _ in range(8):
        if pred(cur(dm)): return True
        dm.click("#dTurn"); sync()
    return False

code, P = make_room("dnd5e", gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
add(dm, "goblin warrior")
add(dm, "Bandit Bob", hp=11)
add(dm, "adult red dragon")
dm.evaluate("([a, b]) => W({['rolls/' + a]: 30, ['rolls/' + b]: 29})", [th.uid, P["Ollie"].uid]); sync()
names = dm.evaluate("Object.fromEntries(Object.entries(R().init.enemies).map(([k, e]) => [e.name, 'e_' + k]))")
gob = [v for k, v in names.items() if k.startswith("Goblin")][0]
bob = names["Bandit Bob"]
dragon = [v for k, v in names.items() if "Dragon" in k][0]
dm.click("#dStart"); sync()
T("a player's turn: no attacks shown", lambda: cur(dm).startswith("p_") and dm.locator(panel).count() == 0)

turn_to(dm, lambda c: c == gob)
T("the goblin's turn: its row opens to what it can do", lambda: dm.locator(panel).count() == 1)
txt = dm.inner_text(panel)
T("…its attacks written out, to roll with real dice", "Scimitar" in txt and "Melee Attack Roll: +4" in txt and "1d6 + 2" in txt and "Shortbow" in txt)
T("…its bonus action too", "Nimble Escape" in txt)
T("…its speed (AC and HP are already in the row)", "Speed 30 ft." in txt and not re.search(r"\bAC \d", txt.split("\n")[0]))
T("…right under its row", dm.evaluate("() => document.querySelector('#dInit .init-item.current').nextElementSibling.classList.contains('turn-attacks')"))
btn = dm.locator(panel + " .sb-roll button").first
T("rolling is there if wanted, but small: %s" % btn.inner_text(), btn.inner_text() == "🎲 +4 to hit")
dm.evaluate("() => { window.PQ_TEST_ROLL = () => 13; }")
btn.click()
T("…a roll shows its result in place, for the DM only", lambda: dm.locator(panel + " .sb-res").first.inner_text().startswith("→ 17") and not any("17" in m for m in dm.evaluate("Object.values(R().log||{}).map(x => x.m)")))
dm.click(panel + " .ta-full"); until(lambda: dm.is_visible("#sheetBody .statblock"))
T("📖 Full stat block opens", "goblin" in dm.inner_text("#sheetTitle").lower() and dm.is_visible("#sheetBody .statblock"))
dm.click("#sheetClose")
T("players never see it", th.locator(".turn-attacks").count() == 0)

turn_to(dm, lambda c: c == bob)
T("an enemy typed in by hand (no stat block): nothing extra", lambda: cur(dm) == bob and dm.locator(panel).count() == 0)

turn_to(dm, lambda c: c == dragon)
heads = lambda: [t.lower() for t in dm.locator(panel + " .ta-head").all_inner_texts()]
T("a dragon: its actions in full", lambda: "actions" in heads() and "Fire Breath" in dm.inner_text(panel))
T("…legendary actions (used on other turns) only by name: %s" % dm.locator(panel + " .ta-names").all_inner_texts(), lambda: not any(h.startswith(("reactions", "legendary")) for h in heads()) and any(n.startswith("Legendary actions") for n in dm.locator(panel + " .ta-names").all_inner_texts()))

# Unknown enemies: the DM still sees the real attacks
code2, P2 = make_room("dnd5e", gm="GM", players=("Ann",))
gm = P2["GM"]
gm.fill("#eName", "goblin warrior")
until(lambda: gm.locator("#eLookup .lookup-item").count())
gm.locator("#eLookup .lookup-item").first.click()
gm.check("#eMask"); gm.click("#eAdd"); sync()
gm.evaluate("([a, b]) => W({['rolls/' + a]: 1, ['rolls/' + b]: 0})", [P2["Ann"].uid, P2["Ollie"].uid]); sync()
gm.click("#dStart"); sync()
turn_to(gm, lambda c: c.startswith("e_"))
T("an Unknown enemy: the DM still sees its real attacks", lambda: "Scimitar" in gm.inner_text(panel) and P2["Ann"].locator(".turn-attacks").count() == 0)

# other games use their own stat blocks
code3, P3 = make_room("pf2e", gm="GM", players=("Kyra",))
g3 = P3["GM"]
g3.fill("#eName", "goblin warrior")
until(lambda: g3.locator("#eLookup .lookup-item").count())
g3.locator("#eLookup .lookup-item").first.click(); g3.click("#eAdd"); sync()
g3.evaluate("([a, b]) => W({['rolls/' + a]: 1, ['rolls/' + b]: 0})", [P3["Kyra"].uid, P3["Ollie"].uid]); sync()
g3.click("#dStart"); sync()
turn_to(g3, lambda c: c.startswith("e_"))
T("Pathfinder: its Strikes", lambda: "STRIKES" in g3.inner_text(panel).upper())
