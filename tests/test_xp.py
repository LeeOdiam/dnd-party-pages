import os, sys, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed, ans

# ================= XP that adds up: each player's total, given by the DM, Level up when there's enough =================
logs = lambda p: p.evaluate("Object.values(R().log||{}).sort((a,b)=>a.t-b.t).map(x=>x.m)")
xp = lambda p, uid: p.evaluate("u => stat(u, 'xp', null)", uid)
level = lambda p, uid: p.evaluate("u => stat(u, 'level', null)", uid)
def give(dm, amt, split=False, skip=()):
    dm.click("#dGiveXP"); until(lambda: dm.is_visible("#xpGive"))
    dm.fill("#xpAmt", str(amt))
    if split: dm.click("#sheetBody .seg button[data-split='true']")
    for u in skip: dm.uncheck("#sheetBody input[data-uid='%s']" % u)
    dm.click("#xpGive"); sync()

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
own, dm, th, ga = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"]
OL, TH, GA = own.uid, th.uid, ga.uid
T("no XP in My character until there is some", "XP" not in th.inner_text("#pStatus"))
T("the DM has 🏆 Give XP under the players", lambda: dm.is_visible("#dGiveXP"))
seed({"rooms/%s/init/active" % code: True}); sync()
T("…during a fight too (Rest isn't)", lambda: dm.is_visible("#dGiveXP") and not dm.is_visible("#dRest"))
seed({"rooms/%s/init/active" % code: None}); sync()

dm.click("#dGiveXP"); until(lambda: dm.is_visible("#xpGive"))
T("the sheet: an amount, each or split, every player ticked", dm.locator("#sheetBody .rest-who input:checked").count() == 3 and dm.is_disabled("#xpGive"))
dm.fill("#xpAmt", "300")
T("the button says what each gets", lambda: dm.inner_text("#xpGive") == "🏆 Give 300 XP each" and not dm.is_disabled("#xpGive"))
dm.click("#sheetClose")
give(dm, 300)
T("everyone ticked gets 300", lambda: [xp(dm, u) for u in (OL, TH, GA)] == [300, 300, 300])
T("…one line in the log: %s" % logs(dm)[-1], logs(dm)[-1] == "🏆 300 XP each: Ollie, Thorin, Gale")
T("…one Undo step", dm.inner_text("#dUndoBtn") == "↶ Undo: XP")
dm.click("#dUndoBtn"); sync()
T("Undo takes it back", lambda: [xp(dm, u) for u in (OL, TH, GA)] == [None, None, None])
give(dm, 300)
give(dm, 900, split=True, skip=(OL,))
T("split between the ticked ones: 900 → 450 each for Thorin and Gale", lambda: [xp(dm, u) for u in (OL, TH, GA)] == [300, 750, 750])

# ---------- My character ----------
T("My character shows XP and what the next level needs (level 1 → 2: 300)", lambda: "🏆 XP" in th.inner_text("#pStatus .xp-row") and "750 / 300" in th.inner_text("#pStatus .xp-row"))
T("…enough: ⭐ Level up to 2", th.inner_text("#pStatus .xp-up") == "⭐ Level up to 2")
T("the level doesn't change by itself", level(dm, TH) is None)
th.click("#pStatus .xp-up"); sync()
T("Level up: level 2, the XP stays (D&D counts it all)", lambda: level(dm, TH) == 2 and xp(dm, TH) == 750)
T("…the log: %s" % logs(dm)[-1], logs(dm)[-1] == "⭐ Thorin reached level 2!")
T("…now 150 to level 3 (900)", lambda: "750 / 900" in th.inner_text("#pStatus .xp-row") and "150 XP to level 3" in th.inner_text("#pStatus .xp-row") and th.locator("#pStatus .xp-up").count() == 0)
T("…the bar: from level 2's 300 to 900", lambda: th.evaluate("document.querySelector('#pStatus .xpbar i').style.width") == "75%")
ans["Thorin"] = ["2,700"]; th.click("#pStatus .xp-row button[title='Set XP']"); sync()
T("✎ sets it (commas are fine)", lambda: xp(dm, TH) == 2700)
seed({"private/%s/%s/trk/hd" % (code, TH): {"n": "Hit Dice", "max": 2, "left": 1, "r": "hd"}}); sync()
th.click("#pStatus .xp-up"); sync()
T("Level up to 3: a Hit Dice tracker the size of the level gets one more", lambda: level(dm, TH) == 3 and th.evaluate("u => trackersOf(u).hd", TH) == {"n": "Hit Dice", "max": 3, "left": 2, "r": "hd"})
T("…one level at a time: 2,700 is enough for 4 too", lambda: th.inner_text("#pStatus .xp-up") == "⭐ Level up to 4")
dm.locator("#dPlayers .item", has_text="Thorin").locator("button[title^='HP']").click(); sync()
T("the DM sees it in the player's sheet, and can level them up", lambda: "2,700 / 2,700" in dm.inner_text("#sheetBody .xp-row") and dm.locator("#sheetBody .xp-up").count() == 1)
dm.click("#sheetClose")
seed({"rooms/%s/stats/%s/level" % (code, GA): 20, "rooms/%s/stats/%s/xp" % (code, GA): 400000}); sync()
T("level 20: the highest", lambda: "The highest level" in ga.inner_text("#pStatus .xp-row") and "400,000" in ga.inner_text("#pStatus .xp-row"))

# ---------- the rules ----------
R_ = "rooms/" + code
T("a player can't change someone else's XP", tryw(ga, R_, {"stats/%s/xp" % TH: 99999}) == "denied")
T("whole numbers, 0 to 9,999,999", tryw(th, R_, {"stats/%s/xp" % TH: -5}) == "denied" and tryw(th, R_, {"stats/%s/xp" % TH: 10000000}) == "denied" and tryw(th, R_, {"stats/%s/xp" % TH: 1.5}) == "denied")
T("…over 999 is fine (other numbers stop there)", tryw(th, R_, {"stats/%s/xp" % TH: 355000}) == "ALLOWED" and tryw(th, R_, {"stats/%s/ac" % TH: 1000}) == "denied")
tryw(th, R_, {"stats/%s/xp" % TH: 2700}); sync()

# ---------- saved with the character ----------
char = lambda p: p.evaluate("() => chars().find(c => c.room === S.code) || null")
T("saved to Thorin's character", lambda: (char(th) or {}).get("nums", {}).get("xp") == 2700)
T("the character sheet has an XP number (D&D, Pathfinder)", th.evaluate("sheetFields('dnd5e').some(f => f.id === 'xp') && sheetFields('pf2e').some(f => f.id === 'xp') && !sheetFields('coc7').some(f => f.id === 'xp')"))

# ---------- the end of a fight ----------
dm.fill("#eName", "goblin warrior")
until(lambda: dm.locator("#eLookup .lookup-item").count())
dm.locator("#eLookup .lookup-item").first.click(); dm.fill("#eCount", "2"); dm.click("#eAdd"); sync()
keys = dm.evaluate("Object.keys(R().init.enemies)")
seed({"secrets/%s/hp/%s" % (code, k): {"cur": 0, "max": 10} for k in keys}); sync()
dm.evaluate("app.lastXP = captureFightXP(); renderXPBanner(document.querySelector('#dXP'))")
dm.click("#dXP button:text-is('Share XP')"); sync()
T("Share XP: the defeated foes, and who gets it (every player)", lambda: dm.locator("#sheetBody .xp-foe input:checked").count() == 2 and dm.locator("#sheetBody .xp-who input:checked").count() == 3)
before = {u: xp(dm, u) or 0 for u in (OL, TH, GA)}
each = int(re.search(r"Give ([\d,]+) XP each", dm.inner_text("#xpShare")).group(1).replace(",", ""))
dm.uncheck("#sheetBody .xp-who input[data-uid='%s']" % OL)
each2 = int(re.search(r"Give ([\d,]+) XP each", dm.inner_text("#xpShare")).group(1).replace(",", ""))
T("unticking a player shares it between fewer (%d → %d each)" % (each, each2), each2 == (each * 3) // 2 or each2 > each)
dm.click("#xpShare"); sync()
T("Give: added to Thorin's and Gale's XP, not Ollie's", lambda: [xp(dm, u) - before[u] if xp(dm, u) is not None else 0 for u in (OL, TH, GA)] == [0, each2, each2])
T("…the banner goes, and the log says it: %s" % logs(dm)[-1], lambda: "XP to share" not in dm.inner_text("#dXP") and logs(dm)[-1].startswith("🏆 %s XP each (" % format(each2, ",")) and logs(dm)[-1].endswith(": Thorin, Gale"))

# ---------- Pathfinder: 1,000 a level, spent ----------
code2, P2 = make_room("pf2e", gm="GM", players=("Kyra",))
gm2, ky = P2["GM"], P2["Kyra"]
give(gm2, 1200, skip=(P2["Ollie"].uid,))
T("Pathfinder: 1,200 of 1,000", lambda: "1,200 / 1,000" in ky.inner_text("#pStatus .xp-row"))
ky.click("#pStatus .xp-up"); sync()
T("Level up spends 1,000: level 2, 200 XP", lambda: [level(gm2, ky.uid), xp(gm2, ky.uid)] == [2, 200])

# ---------- games without XP ----------
code3, P3 = make_room("coc7", gm="Keeper", players=("Ada",))
seed({"rooms/%s/stats/%s/xp" % (code3, P3["Ada"].uid): 50}); sync()
T("Call of Cthulhu: no Give XP, no XP line", lambda: P3["Keeper"].is_visible("#dPlayers") and not P3["Keeper"].is_visible("#dGiveXP") and "XP" not in P3["Ada"].inner_text("#pStatus"))
