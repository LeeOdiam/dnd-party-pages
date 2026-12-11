import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from games_common import *  # page, sync, T, make_room, setup, track, dmg, ev, st, uid, order…

# ================= Vampire =================
own, dm, th, ga, code = setup("vtm5", "Storyteller")
T("vtm: DM screen says Storyteller", "STORYTELLER" in dm.inner_text("#dm .topbar").upper())
uid_t=uid(th)
ev(th, "setStats(user.uid,{hpMax:7})")
th.fill("#pStatus input[data-keep='amt2-%shp']"%uid_t, "6"); th.click("#pStatus button:has-text('/ Superficial') >> nth=0"); sync()
T("vtm: 6 superficial halved to 3", th.evaluate("[stat(user.uid,'hpSup',0),stat(user.uid,'hpAgg',0)]")==[3,0])
th.fill("#pStatus input[data-keep='amt2-%shp']"%uid_t, "2"); th.click("#pStatus button:has-text('X Aggravated') >> nth=0"); sync()
th.fill("#pStatus input[data-keep='amt2-%shp']"%uid_t, "4"); th.click("#pStatus button:has-text('/ Superficial') >> nth=0"); sync()
T("vtm: tracker full (5 / + 2 X) -> Impaired", "Impaired" in st(th) and th.evaluate("[stat(user.uid,'hpSup',0),stat(user.uid,'hpAgg',0)]")==[5,2])
th.fill("#pStatus input[data-keep='amt2-%shp']"%uid_t, "2"); th.click("#pStatus button:has-text('X Aggravated') >> nth=0"); sync()
T("vtm: when full, new damage turns / into X", th.evaluate("[stat(user.uid,'hpSup',0),stat(user.uid,'hpAgg',0)]")==[3,4])
ev(th, "vtmDamage(user.uid,'hp',3,'agg')")
T("vtm: full of aggravated -> torpor", "Torpor" in st(th))
# declared actions
gid=uid(ga)
th.click("#pTurnPick button:has-text('Ranged')"); sync()
ga.click("#pTurnPick button:has-text('Close combat')"); sync()
dm.fill("#eName","Ghoul"); dm.click("#eAdd"); sync()
o=order(dm)
T("vtm: close combat, then ranged, then the rest: %s"%o, o[:2]==["Gale","Thorin"])
# an enemy's Dex + Wits is its tie-break as it is: no die added
dm.fill("#eName","Ghast"); dm.fill("#eBonus","7"); dm.click("#eAdd"); sync()
rolls=dm.evaluate("Object.fromEntries(Object.values(R().init.enemies).map(e=>[e.name,e.roll]))")
T("vtm: enemy tie-breaks are Dex+Wits with no die: %s"%rolls, rolls.get("Ghast")==7 and rolls.get("Ghoul")==0)
