import os, sys, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed, ans

# ================= rests: the DM rests the party (🌙 Rest); players finish theirs on their phones =================
def load(p, *rolls):
    p.evaluate("q => { window.PQ_Q = q.slice(); window.PQ_TEST_ROLL = (s) => window.PQ_Q.length ? window.PQ_Q.shift() : 1; }", list(rolls))
logs = lambda p: p.evaluate("Object.values(R().log||{}).sort((a,b)=>a.t-b.t).map(x=>x.m)")
trk = lambda p, uid: p.evaluate("u => JSON.parse(JSON.stringify(trackersOf(u)))", uid)
left = lambda p, uid: {k: t["left"] for k, t in trk(p, uid).items()}
hp = lambda p, uid: p.evaluate("u => phpOf(u)", uid)
conds = lambda p, uid: p.evaluate("u => condsOf('p_' + u)", uid)
stats = lambda p, uid, *ks: [p.evaluate("([u, k]) => stat(u, k, null)", [uid, k]) for k in ks]
asked = lambda p, uid: p.evaluate("u => (R().rest || {})[u] || null", uid)
def rest(dm, kind, skip=()):
    dm.click("#dRest"); until(lambda: dm.is_visible("#restGo"))
    dm.click("#sheetBody .seg button[data-kind='%s']" % kind)
    for u in skip: dm.uncheck("#sheetBody input[data-uid='%s']" % u)
    dm.click("#restGo"); sync()
def tracker(n, mx, lf, r, **kw):
    return {"n": n, "max": mx, "left": lf, "r": r, **kw}

# ---------- D&D ----------
code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale", "Pip"))
own, dm, th, ga, pip = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"], P["Pip"]
TH, GA, PIP = th.uid, ga.uid, pip.uid
def setup():
    seed({"rooms/%s/php/%s" % (code, TH): {"cur": 10, "max": 30, "temp": 5},
          "rooms/%s/conds/p_%s/exhaustion" % (code, TH): 2,
          "rooms/%s/php/%s" % (code, GA): {"cur": 0, "max": 20},
          "rooms/%s/death/%s" % (code, GA): {"s": 1, "f": 2},
          "private/%s/%s/trk" % (code, TH): {
              "rage": tracker("Rage", 3, 0, "short1"), "ki": tracker("Focus Points", 4, 0, "short"),
              "hd": tracker("Hit Dice", 5, 1, "hd"), "s1": tracker("Level 1", 4, 1, "long", g="slots", o=1),
              "insp": tracker("Heroic Inspiration", 1, 0, "none")}})
    sync()
setup()
T("the DM has a 🌙 Rest button out of combat", lambda: dm.is_visible("#dRest"))
T("players don't", not th.is_visible("#dRest"))
seed({"rooms/%s/init/active" % code: True}); sync()
T("not during a fight", lambda: not dm.is_visible("#dRest"))
seed({"rooms/%s/init/active" % code: None}); sync()
dm.click("#dRest"); until(lambda: dm.is_visible("#restGo"))
T("the sheet: short or long, what it does, who rests (every player ticked)", lambda: "☕ Short rest" in dm.inner_text("#sheetBody .seg") and "Hit Dice" in dm.inner_text("#sheetBody .rest-what") and dm.locator("#sheetBody .rest-who input:checked").count() == 4)  # Ollie, the owner, plays too
dm.click("#sheetBody .seg button[data-kind='long']")
T("…tap Long rest to see what that does", lambda: "Exhaustion −1" in dm.inner_text("#sheetBody .rest-what") and "Long rest" in dm.inner_text("#restGo"))
dm.click("#sheetClose")

# short rest
rest(dm, "short")
T("short rest: trackers back after any rest refill (Focus Points), one Rage back (2024)", lambda: left(dm, TH) == {"rage": 1, "ki": 4, "hd": 1, "s1": 1, "insp": 0})
T("…Thorin and Pip are asked for their part", asked(dm, TH) == "short" and asked(dm, PIP) == "short")
T("…not Gale, at 0 HP (the DM is told)", asked(dm, GA) is None and "Gale is at 0 HP: no rest" in dm.inner_text("#toast"))
T("…one line in the log: %s" % logs(dm)[-1], logs(dm)[-1] == "☕ Short rest: Ollie, Thorin, Pip")
T("…one Undo step", dm.inner_text("#dUndoBtn") == "↶ Undo: Short rest")
T("Thorin gets a card: HP back, and Hit Dice to spend (1 left)", lambda: th.is_visible("#pRest") and "short rest" in th.inner_text("#pRest").lower() and "Hit Dice spent (1 left)" in th.inner_text("#pRest"))
T("Pip too, without Hit Dice (none tracked)", lambda: pip.is_visible("#pRest") and "Hit Dice spent" not in pip.inner_text("#pRest"))
T("Gale doesn't", not ga.is_visible("#pRest"))
dm.click("#dUndoBtn"); sync()
T("Undo puts the trackers back and takes the cards away", lambda: left(dm, TH)["ki"] == 0 and not th.is_visible("#pRest") and asked(dm, TH) is None)
rest(dm, "short")
until(lambda: th.is_visible("#pRest"))
th.fill("#pRest input[data-field='hp']", "8"); th.fill("#pRest input[data-field='hd']", "2"); th.click("#restDone")
T("can't spend more Hit Dice than are left", lambda: "from 0 to 1" in th.inner_text("#toast") and th.is_visible("#pRest"))
th.fill("#pRest input[data-field='hd']", "1"); th.click("#restDone"); sync()
T("Done: HP up (temp kept), a Hit Die used, card gone", lambda: hp(th, TH) == {"cur": 18, "max": 30, "temp": 5} and left(th, TH)["hd"] == 0 and not th.is_visible("#pRest") and asked(dm, TH) is None)
T("…in the log: %s" % logs(dm)[-1], lambda: logs(dm)[-1] == "☕ Thorin: +8 HP (1 Hit Dice)")
pip.click("#restSkip"); sync()
T("Skip: the card goes, nothing changes", lambda: not pip.is_visible("#pRest") and asked(dm, PIP) is None and hp(dm, PIP) is None)

# the rules for rest/<uid>
R_ = "rooms/" + code
T("a player can't start a rest", tryw(th, R_, {"rest/" + TH: "long"}) == "denied")
seed({R_ + "/rest/" + PIP: "short"}); sync()
T("…or clear someone else's", tryw(th, R_, {"rest/" + PIP: None}) == "denied")
T("…but can clear their own", tryw(pip, R_, {"rest/" + PIP: None}) == "ALLOWED")
T("the DM can start one: short or long only", tryw(dm, R_, {"rest/" + PIP: "nap"}) == "denied" and tryw(dm, R_, {"rest/" + PIP: "long"}) == "ALLOWED")
tryw(dm, R_, {"rest/" + PIP: None}); sync()

# long rest
setup()
rest(dm, "long")
T("long rest: full HP, temp HP gone", lambda: hp(dm, TH) == {"cur": 30, "max": 30})
T("…Exhaustion −1", conds(dm, TH).get("exhaustion") == 1)
T("…every tracker back but the by-hand one (Hit Dice all back, 2024)", lambda: left(dm, TH) == {"rage": 3, "ki": 4, "hd": 5, "s1": 4, "insp": 0})
T("…nothing to ask (no cards)", asked(dm, TH) is None and not th.is_visible("#pRest"))
T("…Gale at 0 HP doesn't rest: still 0 HP and making death saves", hp(dm, GA)["cur"] == 0 and dm.evaluate("u => deathOf(u)", GA) == {"s": 1, "f": 2})
T("…the log: %s" % logs(dm)[-1], logs(dm)[-1] == "🌙 Long rest: Ollie, Thorin, Pip")
dm.click("#dUndoBtn"); sync()
T("Undo: HP, Exhaustion and trackers as they were", lambda: hp(dm, TH) == {"cur": 10, "max": 30, "temp": 5} and conds(dm, TH).get("exhaustion") == 2 and left(dm, TH)["hd"] == 1)
seed({"rooms/%s/meta/edition" % code: "2014"}); sync()
rest(dm, "long", skip=(PIP, own.uid))
T("2014 rules: half the Hit Dice back (1 + 2 of 5)", lambda: left(dm, TH)["hd"] == 3)
T("…only those ticked rest: %s" % logs(dm)[-1], logs(dm)[-1] == "🌙 Long rest: Thorin")
seed({"rooms/%s/meta/edition" % code: None, "rooms/%s/conds/p_%s/exhaustion" % (code, TH): 1}); sync()
rest(dm, "long", skip=(PIP, own.uid))
T("Exhaustion 1 → gone", lambda: "exhaustion" not in conds(dm, TH))
seed({"rooms/%s/members/%s/status" % (code, PIP): "left"}); sync()

# ---------- Pathfinder ----------
code2, P2 = make_room("pf2e", gm="GM", players=("Kyra",))
gm2, ky = P2["GM"], P2["Kyra"]
KY = ky.uid
seed({"rooms/%s/php/%s" % (code2, KY): {"cur": 5, "max": 40},
      "rooms/%s/stats/%s/level" % (code2, KY): 4,
      "rooms/%s/conds/p_%s" % (code2, KY): {"fatigued": True, "drained": 2, "doomed": 1, "frightened": 1},
      "private/%s/%s/trk" % (code2, KY): {"focus": tracker("Focus Points", 2, 0, "short1"), "s1": tracker("Rank 1", 3, 0, "long", g="slots", o=1)}})
sync()
gm2.click("#dRest"); until(lambda: gm2.is_visible("#restGo"))
T("Pathfinder: a 10-minute rest and a night's rest", gm2.locator("#sheetBody .seg button").all_inner_texts() == ["☕ 10-minute rest", "🌙 Night's rest"])
gm2.click("#sheetClose")
rest(gm2, "short")
T("10-minute rest: Refocus (1 Focus Point), nothing to ask", lambda: left(gm2, KY) == {"focus": 1, "s1": 0} and asked(gm2, KY) is None)
rest(gm2, "long")
T("night's rest: fatigued ends, drained and doomed −1, other conditions stay", lambda: conds(gm2, KY) == {"drained": 1, "frightened": 1})
T("…spell slots and Focus Points refill", left(gm2, KY) == {"focus": 2, "s1": 3})
T("…Kyra's card asks for HP: CON modifier × level (4)", lambda: ky.is_visible("#pRest") and "× your level (4)" in ky.inner_text("#pRest") and ky.input_value("#pRest input[data-field='hp']") == "4")
ky.fill("#pRest input[data-field='hp']", "12"); ky.click("#restDone"); sync()
T("…+12 HP", lambda: hp(gm2, KY)["cur"] == 17 and logs(gm2)[-1] == "🌙 Kyra: +12 HP")

# ---------- Daggerheart ----------
code3, P3 = make_room("daggerheart", gm="Ollie", players=("Wren", "Ash"))  # the owner runs the game
gm3, wr, ash = P3["Ollie"], P3["Wren"], P3["Ash"]
WR_, ASH = wr.uid, ash.uid
def dh(uid, **kw):
    return {"rooms/%s/stats/%s/%s" % (code3, uid, k): v for k, v in kw.items()}
seed({**dh(WR_, level=1, hpSlots=6, hpMarked=4, stressSlots=6, stressMarked=3, armorSlots=3, armorMarked=2, hope=1, hopeMax=6),
      **dh(ASH, level=1, hope=2, hopeMax=6), "rooms/%s/pools/fear" % code3: 2})
sync()
load(gm3, 3)
rest(gm3, "short")
T("Daggerheart short rest: the GM gains 1d4 Fear (3: 2 → 5)", lambda: gm3.evaluate("fearPool()") == 5)
T("…the GM is told", "gains 3 Fear (5 now)" in gm3.inner_text("#toast"))
T("…each player picks two downtime moves", lambda: wr.is_visible("#pRest") and wr.locator("#pRest select").count() == 2 and "Tend to Wounds" in wr.inner_text("#pRest select[data-field='m1']"))
wr.select_option("#pRest select[data-field='m1']", "tend"); wr.select_option("#pRest select[data-field='m2']", "stress")
load(wr, 2, 4)
wr.click("#restDone"); sync()
T("Tend to Wounds 1d4 + tier (2 + 1 = 3 of 4 marked), Clear Stress (4 + 1, all 3)", lambda: stats(gm3, WR_, "hpMarked", "stressMarked", "armorMarked") == [1, 0, 2])
T("…the log: %s" % logs(gm3)[-1], logs(gm3)[-1] == "☕ Wren: HP cleared (3), Stress cleared (3)")
ash.select_option("#pRest select[data-field='m1']", "prep"); ash.select_option("#pRest select[data-field='m2']", "prep2"); ash.click("#restDone"); sync()
T("Prepare (+1 Hope) and Prepare with others (+2)", lambda: stats(gm3, ASH, "hope") == [5])
load(gm3, 2)
rest(gm3, "long")
T("long rest: the GM gains 1d4 + the number of PCs (2 + 2: 5 → 9)", lambda: gm3.evaluate("fearPool()") == 9)
T("…long rest moves clear everything", lambda: "Tend to All Wounds" in wr.inner_text("#pRest select[data-field='m1']") and "Work on a Project" in wr.inner_text("#pRest"))
wr.select_option("#pRest select[data-field='m1']", "tend"); wr.select_option("#pRest select[data-field='m2']", "armor"); wr.click("#restDone"); sync()
T("…Tend to All Wounds and Repair All Armor", lambda: stats(gm3, WR_, "hpMarked", "armorMarked") == [0, 0])
ash.click("#restSkip"); sync()
seed({"rooms/%s/pools/fear" % code3: 11}); sync()
load(gm3, 4)
rest(gm3, "long")
T("Fear stops at 12", lambda: gm3.evaluate("fearPool()") == 12)

# ---------- Cosmere ----------
code4, P4 = make_room("cosmere", gm="GM", players=("Kal",))
gm4, kal = P4["GM"], P4["Kal"]
KAL = kal.uid
seed({"rooms/%s/php/%s" % (code4, KAL): {"cur": 0, "max": 20},
      "rooms/%s/death/%s" % (code4, KAL): {"down": True},
      "rooms/%s/conds/p_%s" % (code4, KAL): {"unconscious": True, "exhausted": 2, "x_inj_fle_ab12": "Flesh wound", "x_inj_sha_cd34": "Shallow injury"},
      "rooms/%s/stats/%s" % (code4, KAL): {"focus": 1, "focusMax": 5}})
sync()
rest(gm4, "long")
T("Cosmere long rest: all health back, awake again", lambda: hp(gm4, KAL) == {"cur": 20, "max": 20} and gm4.evaluate("u => deathOf(u)", KAL) is None)
T("…all focus back", stats(gm4, KAL, "focus") == [5])
T("…Exhausted −1, flesh wounds healed, other injuries stay", conds(gm4, KAL) == {"exhausted": 1, "x_inj_sha_cd34": "Shallow injury"})
seed({"rooms/%s/php/%s" % (code4, KAL): {"cur": 5, "max": 20}, "rooms/%s/stats/%s/focus" % (code4, KAL): 1}); sync()
rest(gm4, "short")
T("short rest: Kal's card asks how the recovery die is split", lambda: kal.is_visible("#pRest") and "recovery die" in kal.inner_text("#pRest"))
kal.fill("#pRest input[data-field='hp']", "4"); kal.fill("#pRest input[data-field='focus']", "9"); kal.click("#restDone"); sync()
T("…+4 health, focus up to its most (5)", lambda: hp(gm4, KAL)["cur"] == 9 and stats(gm4, KAL, "focus") == [5])

# ---------- games without rests ----------
code5, P5 = make_room("coc7", gm="Keeper", players=("Ada",))
T("Call of Cthulhu: no Rest button", lambda: P5["Keeper"].is_visible("#dPlayers") and not P5["Keeper"].is_visible("#dRest"))
