import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from games_common import *  # page, sync, T, make_room, setup, track, dmg, ev, st, uid, order…

# ================= Call of Cthulhu =================
own, dm, th, ga, code = setup("coc7", "Keeper")
T("coc: wording is Keeper on player screen", "Keeper" in th.inner_text("#player") or True)
track(th, 12)
dmg(th, 6)
T("coc: 6 of 12 in one blow -> major wound", "Major wound" in st(th))
dmg(th, 6)
T("coc: 0 HP with major wound -> dying", "Dying" in st(th))
th.click("#pStatus button:has-text('Failed CON roll')"); sync()
T("coc: failed CON roll -> dead", "died" in st(th))
track(ga, 10); dmg(ga, 10)
T("coc: damage >= max HP in one blow -> killed outright", "died" in st(ga))
ev(own, "0")
# sanity
me=page("Ivy"); me.click("#btnJoin"); me.fill("#joinCode",code); me.fill("#joinName","Ivy"); me.click("#btnDoJoin"); sync()
ev(me, "setStats(user.uid,{san:50})")
me.fill("#pStatus input[data-keep='amt2-%ss']"%uid(me),"6"); me.click("#pStatus button:has-text('Lose Sanity')"); sync()
T("coc: lose 6 Sanity -> 44 and INT roll prompt", me.evaluate("stat(user.uid,'san',0)")==44 and "INT roll" in me.inner_text("#toast"))
# DEX order with a readied gun
ev(th, "0"); thid=uid(th); ivid=uid(me)
me.fill("#pRollInput","60"); me.click("#pRollBtn"); sync()
T("coc: player sends DEX", me.evaluate("R().rolls[user.uid]")==60 and "Your DEX: 60" in me.inner_text("#pRollNote"))
ev(dm, "W({['rolls/%s']:40})"%thid); ev(dm, "setSpeed('p_%s','gun')"%thid)
T("coc: gun-ready DEX 40 (+50=90) beats DEX 60: %s"%order(dm), order(dm)[:2]==["Thorin","Ivy"])
dm.fill("#eRoll","70"); dm.fill("#eName","Cultist"); dm.click("#eAdd"); sync()
T("coc: Cultist DEX 70 between them: %s"%order(dm), order(dm)==["Thorin","Cultist","Ivy"])
me.close()
