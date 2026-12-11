import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, make_room, seed, ans

# ================= damage to several targets (DM, 💥 Damage several): one amount, saves, full/half/none, one undo =================
def load(p, *rolls):
    p.evaluate("q => { window.PQ_Q = q.slice(); window.PQ_TEST_ROLL = (s) => window.PQ_Q.length ? window.PQ_Q.shift() : 1; }", list(rolls))
logs = lambda p: p.evaluate("Object.values(R().log||{}).sort((a,b)=>a.t-b.t).map(x=>x.m)")
def add(p, name, count=1, hidden=False, mask=False):
    p.fill("#eName", name)
    until(lambda: p.locator("#eLookup .lookup-item").count())
    p.locator("#eLookup .lookup-item").first.click()
    p.fill("#eCount", str(count))
    if hidden: p.check("#eHidden")
    if mask: p.check("#eMask")
    p.click("#eAdd"); sync()
# every enemy as the DM sees it: {real name: key}
def enemies(p):
    return dict(p.evaluate("Object.entries({...((R().init||{}).enemies||{}), ...(S.secrets||{})}).filter(([,e]) => !e.lair).map(([k,e]) => [dmView({key:k,...e}).name, k])"))
hp = lambda p, k: p.evaluate("k => (S.hp||{})[k] && S.hp[k].cur", k)
row = lambda p, tid: p.locator("#sheetBody .area-t[data-t='%s']" % tid)
def open_area(p):
    p.click("#dArea"); until(lambda: p.is_visible("#areaApply"))

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
dm, th, ga = P["Mira"], P["Thorin"], P["Gale"]
add(dm, "goblin warrior", 2)
add(dm, "goblin warrior", 1, mask=True)
add(dm, "goblin warrior", 1, hidden=True)
add(dm, "imp")
E = enemies(dm)
seed({**{"secrets/%s/hp/%s" % (code, k): {"cur": 20, "max": 20} for k in E.values()},
      "rooms/%s/php/%s" % (code, th.uid): {"cur": 30, "max": 30},
      "rooms/%s/php/%s" % (code, ga.uid): {"cur": 25, "max": 25},
      "rooms/%s/conds/p_%s/concentrating" % (code, th.uid): True})
sync()
g1, g2, imp = E["Goblin Warrio 1"], E["Goblin Warrio 2"], E["Imp"]
masked = [k for n, k in E.items() if n.startswith("Goblin Warrio") and k not in (g1, g2) and not dm.evaluate("k => !!(S.secrets||{})[k]", k)][0]
hid = [k for k in E.values() if dm.evaluate("k => !!(S.secrets||{})[k]", k)][0]

open_area(dm)
T("everyone who can be hit: 5 enemies (the hidden one marked) and 3 players", dm.locator("#sheetBody .area-t").count() == 8 and "🫥" in row(dm, "e_" + hid).inner_text())
dm.fill("#areaAmt", "20")
dm.locator("#sheetBody .area-quick button", has_text="All enemies").click()
T("typing the damage then tapping All enemies works: the 4 enemies players can see, not the hidden one", lambda: dm.evaluate("[...document.querySelectorAll('#sheetBody .area-t.on')].length") == 4 and not row(dm, "e_" + hid).locator("input").is_checked())
row(dm, "p_" + th.uid).locator("input").check()
row(dm, "e_" + hid).locator("input").check()
dm.select_option("#areaType", "fire")
T("each ticked target shows what it will take; the imp is immune to fire: %s" % row(dm, "e_" + imp).inner_text().split("\n")[-2:], lambda: "→ 20" in row(dm, "e_" + g1).inner_text() and "→ 0 (20, immune)" in row(dm, "e_" + imp).inner_text())
dm.select_option("#areaSave", "dex"); dm.fill("#areaDC", "15")
load(dm, 18, 18, 18, 18, 18)
dm.click("#areaRollSaves")
T("🎲 Roll saves rolls each ticked enemy's DEX from its stat block (goblin +2): 18 + 2 = 20 · Half", lambda: "DEX 18 + 2 = 20 · Half" in row(dm, "e_" + g1).inner_text() and "½ Half" in row(dm, "e_" + g1).locator(".area-how").inner_text())
T("…players aren't rolled for: the DM sets theirs", "Player" in row(dm, "p_" + th.uid).inner_text() and "💥 Full" in row(dm, "p_" + th.uid).locator(".area-how").inner_text())
row(dm, "e_" + g2).locator(".area-how").click()
T("tapping cycles Half → None → Full (no Double in D&D)", lambda: "None" in row(dm, "e_" + g2).locator(".area-how").inner_text())
row(dm, "e_" + g2).locator(".area-how").click()
T("…back to Full", lambda: "Full" in row(dm, "e_" + g2).locator(".area-how").inner_text() and "→ 20" in row(dm, "e_" + g2).inner_text())
T("Apply counts who takes damage: 6", "Apply to 6" in dm.inner_text("#areaApply"))
dm.click("#areaApply"); sync()
T("goblin 1 saved: 20 − 10 = 10; goblin 2 set to full: 0", lambda: [hp(dm, g1), hp(dm, g2)] == [10, 0])
T("the masked and hidden goblins took half: 10", [hp(dm, masked), hp(dm, hid)] == [10, 10])
T("the imp is immune to fire: still 20", hp(dm, imp) == 20)
T("Thorin took the full 20 (30 → 10), through the game's own damage", dm.evaluate("u => phpOf(u).cur", th.uid) == 10)
T("…and has to save to keep concentrating (DC 10)", dm.evaluate("u => condsOf('p_' + u).concentrating", th.uid) == 10)
T("Gale wasn't ticked: untouched", dm.evaluate("u => phpOf(u).cur", ga.uid) == 25)
L = logs(dm)
T("one line in the log, half marked, the masked goblin as Unknown, the hidden one left out: %s" % L[0], L[0].startswith("💥 Fire damage hits ") and "Goblin Warrio 1 (half)" in L[0] and "Unknown" in L[0] and "Thorin" in L[0] and "Imp (half)" in L[0] and L[0].count("Goblin Warrio") == 2)
T("…and the downed goblin's own line", "💀 Goblin Warrio 2 is down" in L)
T("one toast for it all", "20 damage to 6 targets" in dm.inner_text("#toast"))
T("one Undo step: %s" % dm.inner_text("#dUndoBtn"), dm.inner_text("#dUndoBtn") == "↶ Undo: Damage to 6")
dm.click("#dUndoBtn"); sync()
T("Undo puts every HP back, Thorin's too, and his concentration", lambda: [hp(dm, k) for k in (g1, g2, masked, hid, imp)] == [20] * 5 and dm.evaluate("u => [phpOf(u).cur, condsOf('p_' + u).concentrating]", th.uid) == [30, True])

# dice, rolled once for everyone
open_area(dm)
dm.fill("#areaAmt", "3d6")
row(dm, "e_" + g1).locator("input").check(); row(dm, "e_" + g2).locator("input").check()
T("dice in the box: rolled once, for everyone, when applied", "rolled once" in dm.inner_text("#sheetBody"))
load(dm, 2, 3, 4)
dm.click("#areaApply"); sync()
T("3d6 = 9 to both goblins", lambda: [hp(dm, g1), hp(dm, g2)] == [11, 11])
open_area(dm)
dm.fill("#areaAmt", "abc"); dm.click("#areaApply")
T("not a number or dice: it asks for the damage", "Type the damage" in dm.inner_text("#toast"))
dm.fill("#areaAmt", "5"); dm.locator("#sheetBody .area-quick button", has_text="Clear").click(); dm.click("#areaApply")
T("nobody ticked: it says so", "Tick who's hit" in dm.inner_text("#toast"))
dm.click("#sheetClose")
seed({"secrets/%s/hp/%s" % (code, imp): None}); sync()
open_area(dm)
T("an enemy without HP can't be ticked", row(dm, "e_" + imp).locator("input").is_disabled() and "No HP set" in row(dm, "e_" + imp).inner_text())
dm.click("#sheetClose")
T("players don't have the button", not th.is_visible("#dArea"))
close_pages()

# ---------- Pathfinder: basic saves (a critical failure takes double) ----------
code, P = make_room("pf2e", gm="Mira", players=("Thorin",))
dm = P["Mira"]
add(dm, "goblin warrior", 2)
E = enemies(dm); ks = sorted(E.values())
seed({"secrets/%s/hp/%s" % (code, k): {"cur": 30, "max": 30} for k in ks}); sync()
open_area(dm)
dm.fill("#areaAmt", "8")
dm.locator("#sheetBody .area-quick button", has_text="All enemies").click()
dm.select_option("#areaSave", "ref"); dm.fill("#areaDC", "20")
load(dm, 1, 20)
dm.click("#areaRollSaves")
how = lambda k: row(dm, "e_" + k).locator(".area-how").inner_text()
hows = sorted([how(k) for k in ks])
T("Reflex +7 vs DC 20: a natural 1 is a critical failure (double), a natural 20 a critical success (none): %s" % hows, hows == ["✖2 Double", "🚫 None"])
order = {k: ("Double" in how(k)) for k in ks}
dm.click("#areaApply"); sync()
T("…8 doubled to 16, and none", lambda: sorted(hp(dm, k) for k in ks) == [14, 30])
close_pages()

# ---------- Daggerheart: an adversary's thresholds ----------
code, P = make_room("daggerheart", gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
add(dm, "bear")
k = list(enemies(dm).values())[0]
seed({"rooms/%s/stats/%s/hpSlots" % (code, th.uid): 6, "rooms/%s/stats/%s/major" % (code, th.uid): 7, "rooms/%s/stats/%s/severe" % (code, th.uid): 14}); sync()
open_area(dm)
dm.fill("#areaAmt", "10")
row(dm, "e_" + k).locator("input").check(); row(dm, "p_" + th.uid).locator("input").check()
dm.click("#areaApply"); sync()
T("Daggerheart: 10 against the bear's thresholds (9 / 17) marks 2 HP (7 → 5)", lambda: hp(dm, k) == 5)
T("…and 10 against Thorin's (7 / 14) marks 2 of his HP slots", dm.evaluate("u => stat(u, 'hpMarked', 0)", th.uid) == 2)
close_pages()

# ---------- Vampire: superficial (halved) or aggravated ----------
code, P = make_room("vtm5", gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
add(dm, "ancilla")
k = list(enemies(dm).values())[0]
seed({"rooms/%s/stats/%s/hpMax" % (code, th.uid): 7}); sync()
open_area(dm)
T("Vampire asks superficial or aggravated", dm.is_visible("#areaKind"))
dm.fill("#areaAmt", "4")
row(dm, "e_" + k).locator("input").check(); row(dm, "p_" + th.uid).locator("input").check()
dm.click("#areaApply"); sync()
T("superficial 4 is halved: 2 to the ancilla (7 → 5) and 2 boxes for Thorin", lambda: hp(dm, k) == 5 and dm.evaluate("u => vtmTrack(u, 'hp').sup", th.uid) == 2)
open_area(dm)
dm.select_option("#areaKind", "agg"); dm.fill("#areaAmt", "1")
row(dm, "p_" + th.uid).locator("input").check()
dm.click("#areaApply"); sync()
T("aggravated isn't halved: 1 aggravated box", lambda: dm.evaluate("u => vtmTrack(u, 'hp').agg", th.uid) == 1)
