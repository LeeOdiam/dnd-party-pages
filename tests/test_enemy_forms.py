import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ================= changing an enemy's form mid-fight =================
def add(p, query, name, count=1):
    p.fill("#eName", query)
    until(lambda: p.locator("#eLookup .lookup-item").count())
    p.locator("#eLookup .lookup-item", has=p.locator(".lookup-name", has_text=re.compile("^" + re.escape(name) + "( |$)"))).first.click()
    p.fill("#eCount", str(count)); p.click("#eAdd"); sync()
row = lambda p, n: p.locator("#dInit .item", has_text=n)
hpof = lambda p, n: tuple(map(int, re.search(r"(-?\d+) / (\d+)", row(p, n).inner_text()).groups()))
pickform = lambda p, n: p.locator("#sheetBody .lookup-item", has=p.locator(".lookup-name", has_text=re.compile("^" + re.escape(n) + "$"))).first.click()

# ---- D&D 5e: a werewolf changes shape and keeps its HP ----
code, P = make_room(gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
add(dm, "werewolf human", "Werewolf, Human Form", 2)
add(dm, "goblin", "Goblin")
T("5e: werewolves get a Change form button", lambda: row(dm, "Werewolf Huma 1").locator("button.formbtn").count() == 1)
T("5e: a goblin doesn't (no other forms)", row(dm, "Goblin").locator("button.formbtn").count() == 0)
T("5e: players don't get one", th.locator("#pInit button.formbtn").count() == 0)
ans["Mira"] = ["5"]; row(dm, "Werewolf Huma 1").locator("button.hp").click(); sync()
before = hpof(dm, "Werewolf Huma 1")
row(dm, "Werewolf Huma 1").locator("button.formbtn").click()
T("5e: the sheet offers its other forms, keeping HP", lambda: "Werewolf, Wolf Form" in dm.inner_text("#sheetBody") and "Werewolf, Hybrid Form" in dm.inner_text("#sheetBody") and "keeps HP %d / %d" % before in dm.inner_text("#sheetBody"))
pickform(dm, "Werewolf, Wolf Form"); sync()
T("5e: renamed, keeping its number", "Werewolf Wolf 1" in dm.inner_text("#dInit") and "Werewolf Huma 2" in dm.inner_text("#dInit"))
T("5e: same HP after changing: %s" % (hpof(dm, "Werewolf Wolf 1"),), hpof(dm, "Werewolf Wolf 1") == before)
T("5e: same place in the turn order", dm.evaluate("Object.values(R().init.enemies).filter(e=>/Werewolf/.test(e.name)).length") == 2)
T("5e: players see the new name", lambda: "Werewolf Wolf 1" in th.inner_text("#pInit"))
T("5e: the combat log says so", lambda: any("Werewolf Huma 1 becomes Werewolf Wolf 1" in l["m"] for l in dm.evaluate("Object.values(R().log||{})")))
T("5e: it can be undone", dm.is_visible("#dUndo"))
dm.click("#dUndoBtn"); sync()
T("5e: undo puts the old form back", lambda: "Werewolf Huma 1" in dm.inner_text("#dInit") and "Werewolf Wolf 1" not in dm.inner_text("#dInit"))

# polymorph: tap the goblin's picture and pick anything
row(dm, "Goblin").locator(".av").click()
T("5e: tapping an enemy's picture opens Change form", lambda: dm.is_visible("#sheet") and dm.text_content("#sheetTitle") == "Goblin" and "Change form" not in dm.text_content("#sheetTitle") and "Turn it into" in dm.inner_text("#sheetBody"))
dm.fill("#sheetBody input[placeholder^=Search]", "brown bear")
T("5e: search any monster", lambda: "Brown Bear" in dm.inner_text("#sheetBody"))
pickform(dm, "Brown Bear"); sync()
c, m = hpof(dm, "Brown Bear")
T("5e: turned into a Brown Bear with its own HP (%d)" % m, c == m and 9 <= m <= 36 and "Goblin" not in dm.inner_text("#dInit"))
dm.fill("#eName", "Greta"); dm.fill("#eHP", "20"); dm.click("#eAdd"); sync()
row(dm, "Greta").locator(".av").click()
dm.fill("#sheetBody input[placeholder^=Search]", "giant spider")
until(lambda: "Giant Spider" in dm.inner_text("#sheetBody"))
pickform(dm, "Giant Spider"); sync()
T("5e: a name the DM made up stays, the picture changes", "Greta" in dm.inner_text("#dInit") and dm.evaluate("Object.values(R().init.enemies).find(e=>e.name==='Greta').emoji") == "🕷️")
close_pages()

# ---- Daggerheart: a boss's next phase gets fresh HP, thresholds and Relentless ----
code, P = make_room("daggerheart", gm="Mira", players=("Thorin",))
dm = P["Mira"]
add(dm, "realm breaker", "Fallen Warlord: Realm-Breaker")
T("dh: the boss has a Next phase button", lambda: "Next phase" in row(dm, "Realm-Breaker").inner_text())
ans["Mira"] = ["=0"]; row(dm, "Realm-Breaker").locator("button.hp").click(); sync()
row(dm, "Realm-Breaker").locator("button.formbtn").click()
T("dh: offers the Undefeated Champion with new HP", lambda: "Fallen Warlord: Undefeated Champion" in dm.inner_text("#sheetBody") and "new HP 11" in dm.inner_text("#sheetBody"))
pickform(dm, "Fallen Warlord: Undefeated Champion"); sync()
hp = dm.evaluate("Object.values(S.hp)[0]")
T("dh: next phase at full HP with its thresholds: %s" % hp, hp == {"cur": 11, "max": 11, "major": 35, "severe": 58})
T("dh: and its Relentless (3)", dm.evaluate("Object.values(R().init.enemies)[0].rel") == 3 and "Unde. Champion" in dm.inner_text("#dInit"))
