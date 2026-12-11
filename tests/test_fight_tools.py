import os, sys, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ===== the DM's fight tools: abilities, typed damage, difficulty, XP, enemy health, reminders, aliases, own monsters =====
def add(p, query, name, count=1, ed=None):
    p.fill("#eName", query)
    until(lambda: p.locator("#eLookup .lookup-item").count())
    if ed: p.click("#eLookup .lookup-foot button:text-is('%s')" % ed); until(lambda: p.locator("#eLookup .lookup-item").count())
    p.locator("#eLookup .lookup-item", has=p.locator(".lookup-name", has_text=re.compile("^" + re.escape(name) + "( |$)"))).first.click()
    p.fill("#eCount", str(count)); p.click("#eAdd"); sync()
row = lambda p, n: p.locator("#dInit .item", has_text=n).first
def hp(p, n): return tuple(map(int, re.search(r"(-?\d+) / (\d+)", row(p, n).inner_text()).groups()))
def dmg(p, n, text): enemy_hp(p, row(p, n), text)
log = lambda p: [l["m"] for l in p.evaluate("Object.values(R().log||{})")]
key_of = lambda p, n: p.evaluate("n => Object.entries(R().init.enemies).find(([k,e]) => dmView({key:k,...e}).name === n)[0]", n)

code, P = make_room(gm="Mira", players=("Thorin", "Gale"))
dm, th = P["Mira"], P["Thorin"]

# ---- 3: legendary actions and limited abilities ----
add(dm, "adult red dragon", "Adult Red Dragon")
k = key_of(dm, "Adult Red Dragon")
dm.evaluate("k => W({['init/enemies/' + k + '/roll']: 25})", k); sync()   # acts first
T("3: a legendary monster gets 3 legendary actions", dm.evaluate("k => R().legend && R().legend[k]", k) == {"max": 3, "left": 3})
T("3: its limited abilities show on its row", lambda: "⚡ Fire Breath" in row(dm, "Adult Red Dragon").inner_text() and "Legendary Resistance 3/3" in row(dm, "Adult Red Dragon").inner_text())
T("3: players don't see them", "Fire Breath" not in th.inner_text("#pInit"))
row(dm, "Adult Red Dragon").locator("button.abil", has_text="Legendary Resistance").click(); sync()
T("3: tap Legendary Resistance: 2 left", lambda: "Legendary Resistance 2/3" in row(dm, "Adult Red Dragon").inner_text())
row(dm, "Adult Red Dragon").locator("button.abil", has_text="Fire Breath").click(); sync()
T("3: tap Fire Breath: used, waiting to recharge", lambda: "⏳ Fire Breath (5–6)" in row(dm, "Adult Red Dragon").inner_text())
T("3: players can't read the uses", th.evaluate("B.get('secrets/%s/abil').then(()=>'read').catch(()=>'denied')" % code) == "denied")
th.evaluate("W({['rolls/'+user.uid]:1})"); P["Gale"].evaluate("W({['rolls/'+user.uid]:2})"); sync()
dm.evaluate("window.PQ_TEST_ROLL = () => 2")
dm.click("#dStart"); sync()   # the dragon (highest roll) starts
cur = lambda: dm.evaluate("R().init.currentId")
def to_dragon():
    for _ in range(4):
        dm.click("#dTurn"); sync()
        if cur() == "e_" + k: return
to_dragon()
T("3: its turn, rolled 2: Fire Breath isn't back", lambda: "not back (rolled 2" in dm.inner_text("#toast") and "⏳ Fire Breath" in row(dm, "Adult Red Dragon").inner_text())
dm.evaluate("window.PQ_TEST_ROLL = () => 6")
to_dragon()
T("3: next turn, rolled 6: recharged", lambda: "recharged (rolled 6)" in dm.inner_text("#toast") and "⚡ Fire Breath" in row(dm, "Adult Red Dragon").inner_text())
dm.evaluate("window.PQ_TEST_ROLL = null")

# ---- 4: resistances in the HP prompt, typed damage ----
add(dm, "skeleton", "Skeleton", ed="2014")
dmg(dm, "Skeleton", "=20")
row(dm, "Skeleton").locator("button.hp").click(); sync()
T("4: the HP sheet lists its defenses", lambda: "Immune: poison" in dm.inner_text("#sheetBody") and "Vulnerable: bludgeoning" in dm.inner_text("#sheetBody"))
T("4: and marks them in the damage types", "bludgeoning (weak)" in dm.inner_text("#sheetBody select") and "poison (immune)" in dm.inner_text("#sheetBody select"))
dm.click("#sheetClose"); sync()
dmg(dm, "Skeleton", "6 bludgeoning")
T("4: vulnerable: 6 bludgeoning takes 12 (%s)" % (hp(dm, "Skeleton"),), hp(dm, "Skeleton")[0] == 8 and "Vulnerable to bludgeoning" in dm.inner_text("#toast"))
dmg(dm, "Skeleton", "5 poison")
T("4: immune: 5 poison does nothing", hp(dm, "Skeleton")[0] == 8 and "Immune" in dm.inner_text("#toast"))
dmg(dm, "Skeleton", "3 fire")
T("4: no defense: 3 fire is 3", hp(dm, "Skeleton")[0] == 5)
add(dm, "lich", "Lich", ed="2014")
dmg(dm, "Lich", "=100")
dmg(dm, "Lich", "10 slashing")
T("4: immune to nonmagical slashing", hp(dm, "Lich")[0] == 100)
dmg(dm, "Lich", "10 slashing magic")
T("4: but a magic weapon gets through", hp(dm, "Lich")[0] == 90)
dmg(dm, "Lich", "9 cold")
T("4: resistant: 9 cold is halved to 4", hp(dm, "Lich")[0] == 86)

# ---- 5: difficulty ----
T("5: the DM is asked for the party level", lambda: "How hard" in dm.inner_text("#dDiff"))
ans["Mira"] = ["20"]; dm.click("#dDiff"); sync()
T("5: with a level set, the fight is rated (2014 rules, chosen in the lookup): %s" % dm.inner_text("#dDiff").split("\n")[0], lambda: re.search(r"Trivial|Easy|Medium|Hard|Deadly", dm.inner_text("#dDiff")) and "3 × level 20" in dm.inner_text("#dDiff") and "2014 rules" in dm.inner_text("#dDiff"))
T("5: players don't see it", not th.is_visible("#dDiff"))

# ---- 9: enemy health for players ----
T("9: off by default: players see no health", "Bloodied" not in th.inner_text("#pInit") and "Unhurt" not in th.inner_text("#pInit"))
dm.click("#dLook"); sync()
T("9: turned on: the dragon looks Unhurt, the skeleton (5/20) Near death", lambda: "Unhurt" in th.locator("#pInit .item", has_text="Adult Red").inner_text() and "Near death" in th.locator("#pInit .item", has_text="Skeleton").inner_text())
dmg(dm, "Lich", "=40")
T("9: the Lich at 40/100 looks Bloodied to players", lambda: "🩸 Bloodied" in th.locator("#pInit .item", has_text="Lich").inner_text())
T("9: never the HP itself", " / " not in th.inner_text("#pInit"))
dmg(dm, "Lich", "=0")
T("9: down", lambda: "💀 Down" in th.locator("#pInit .item", has_text="Lich").inner_text())
dm.click("#dLook"); sync()
T("9: turned off again: gone", lambda: "Down" not in th.inner_text("#pInit") and not dm.evaluate("Object.values(R().init.enemies).some(e => e.look != null)"))

# ---- 10: round reminders ----
dm.click("#dNotes"); sync()
r_now = dm.evaluate("R().init.round")
dm.fill("#sheetBody input[type=number]", str(r_now + 1)); dm.fill("#sheetBody input[placeholder^='e.g.']", "Reinforcements arrive"); dm.click("#sheetBody button:text-is('Add')"); sync()
T("10: reminder listed", "Reinforcements arrive" in dm.inner_text("#sheetBody"))
dm.click("#sheetClose"); sync()
T("10: not shown before its round", "Reinforcements" not in dm.inner_text("#dRemind"))
T("10: players can't read reminders", th.evaluate("B.get('secrets/%s/notes').then(()=>'read').catch(()=>'denied')" % code) == "denied")
for _ in range(8):
    if dm.evaluate("R().init.round") > r_now: break
    dm.click("#dTurn"); sync()
T("10: shown when its round starts", lambda: "Round %d: Reinforcements arrive" % (r_now + 1) in dm.inner_text("#dRemind"))
dm.click("#dRemind button:text-is('Done')"); sync()
T("10: Done hides it", "Reinforcements" not in dm.inner_text("#dRemind"))

# ---- 11: what players see for an Unknown enemy ----
dm.fill("#eName", "Bandit Captain"); dm.check("#eMask")
T("11: a name box appears for what players see", dm.is_visible("#eAlias"))
dm.fill("#eAlias", "Hooded figure"); dm.fill("#eHP", "30"); dm.click("#eAdd"); sync()
T("11: players see Hooded figure", lambda: "Hooded figure" in th.inner_text("#pInit") and "Bandit Captain" not in th.inner_text("#pInit"))
row(dm, "Bandit Captain").locator(".av").click(); sync()
ans["Mira"] = ["Masked stranger"]; dm.click("#sheetBody button[title='Change what players see']"); sync()
T("11: renamed from the enemy's sheet", lambda: "Masked stranger" in th.inner_text("#pInit"))
dm.click("#sheetClose"); sync()

# ---- 6: XP when the fight ends ----
dmg(dm, "Skeleton", "=0")
dm.click("#dEnd"); dm.click("#dEnd"); sync()
T("6: after combat the DM is offered XP to share", lambda: "XP to share" in dm.inner_text("#dXP"))
dm.click("#dXP button:text-is('Share XP')"); sync()
T("6: the sheet ticks the defeated ones (Lich, Skeleton)", lambda: dm.locator("#sheetBody .xp-foe input:checked").count() == 2)
sheet = dm.inner_text("#sheetBody")
T("6: 2014 Lich 33,000 + Skeleton 50 = 33,050 for 3 players (the owner plays too), 11,016 each: %s" % sheet.split("\n")[-3:], "33,050 XP total · 3 players" in sheet and "11,016 XP each" in sheet)
dm.click("#xpPost"); sync()  # only the log line (test_xp.py gives it to the players)
T("6: posted to the log", any("11,016 XP each" in m for m in log(dm)))
T("6: the banner goes", "XP to share" not in dm.inner_text("#dXP"))

# ---- 12: the DM's own monsters ----
dm.fill("#eName", "Goblin Chief"); dm.fill("#eHP", "3d6+2"); dm.fill("#eBonus", "3")
dm.click("#dMine"); sync()
dm.click("#sheetBody button:has-text('Save')"); sync()
T("12: saved to my monsters", "Goblin Chief" in dm.inner_text("#sheetBody"))
dm.click("#sheetClose"); sync()
dm.fill("#eName", ""); dm.fill("#eHP", ""); dm.fill("#eBonus", "")
dm.fill("#eName", "gob chi")
until(lambda: dm.locator("#eLookup .lookup-item").count())
T("12: it comes first in the lookup, starred", "Goblin Chief ⭐" in dm.locator("#eLookup .lookup-item").first.inner_text())
dm.locator("#eLookup .lookup-item").first.click()
T("12: picking it fills the form", dm.input_value("#eHP") == "3d6+2" and dm.input_value("#eBonus") == "3")
dm.reload(); sync()
dm.fill("#eName", "goblin chief"); until(lambda: dm.locator("#eLookup .lookup-item").count())
T("12: still there after a reload (kept on this device)", "Goblin Chief" in dm.locator("#eLookup .lookup-item").first.inner_text())
dm.press("#eName", "Escape"); dm.fill("#eName", "")
dm.click("#dMine"); sync()
dm.locator("#sheetBody .item", has_text="Goblin Chief").locator("button[title=Delete]").click()
dm.locator("#sheetBody .item", has_text="Goblin Chief").locator("button[title=Delete]").click(); sync()
T("12: deleted", "Goblin Chief" not in dm.inner_text("#sheetBody"))
dm.click("#sheetClose"); sync()
close_pages()

# ---- 4 and 5 in Pathfinder: flat resistances and weaknesses; threat ----
code, P = make_room("pf2e", gm="Mira", players=("Thorin", "Gale", "Ann", "Bo"))
dm = P["Mira"]
add(dm, "skeleton guard", "Skeleton Guard")
dmg(dm, "Skeleton Guard", "=20")
dmg(dm, "Skeleton Guard", "8 slashing")
T("pf2e 4: resistance 5: 8 slashing does 3", hp(dm, "Skeleton Guard")[0] == 17)
add(dm, "werewolf", "Werewolf")
dmg(dm, "Werewolf", "=60")
dmg(dm, "Werewolf", "6 slashing silver")
T("pf2e 4: weakness silver 5: 6 slashing silver does 11", hp(dm, "Werewolf")[0] == 49)
ans["Mira"] = ["1"]; dm.click("#dDiff"); sync()
T("pf2e 5: threat for 5 level-1 characters (4 players and the owner): %s" % dm.inner_text("#dDiff").split("\n")[0], lambda: "threat" in dm.inner_text("#dDiff") and "5 × level 1" in dm.inner_text("#dDiff"))
close_pages()

# ---- 5 in Daggerheart: Battle Points ----
code, P = make_room("daggerheart", gm="Mira", players=("Thorin", "Gale"))
dm = P["Mira"]
add(dm, "acid burr", "Acid Burrower")
T("dh 5: Battle Points, no level needed: %s" % dm.inner_text("#dDiff").split("\n"), lambda: "5 of 11 Battle Points for 3 PCs" in dm.inner_text("#dDiff"))
T("dh 10: no reminders button without rounds", not dm.is_visible("#dNotes"))
