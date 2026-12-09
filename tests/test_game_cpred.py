import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from games_common import *  # page, sync, T, make_room, setup, track, dmg, ev, st, uid, order…

# ================= Cyberpunk RED =================
own, dm, th, ga, code = setup("cpred", "GM")
T("cpred: d10 initiative", th.evaluate("SYS().initDie")==10)
rolls=[ev(th,"(()=>{rollMyInitiative(); return 0})()") for _ in range(1)]
r=th.evaluate("R().rolls[user.uid]"); T("cpred: my roll in 1..10 (got %s)"%r, 1<=r<=10)
dm.fill("#eName","Booster"); dm.fill("#eCount","3"); dm.click("#eAdd"); sync()
ers=dm.evaluate("Object.values(R().init.enemies).map(e=>e.roll)")
T("cpred: enemies roll d10, all different: %s"%ers, all(1<=x<=10 for x in ers) and len(set(ers))==3)
track(th, 30)
ev(th, "setStats(user.uid,{body:6})")
dmg(th, 20)
T("cpred: 10/30 -> seriously wounded", "Seriously wounded" in st(th))
dmg(th, 15)
T("cpred: 0 HP -> mortally wounded", "Mortally wounded" in st(th))
ev(th, "PQ_TEST_ROLL=()=>3; cpDeathSave(user.uid)"); sync()
T("cpred: save 3 < BODY 6 survives, penalty +1", th.evaluate("deathOf(user.uid).pen")==1 and "died" not in st(th))
dmg(th, 4)
T("cpred: hit while mortally wounded -> penalty +2", th.evaluate("deathOf(user.uid).pen")==2)
ev(th, "PQ_TEST_ROLL=()=>4; cpDeathSave(user.uid)"); sync()
T("cpred: 4 + 2 = 6, not under BODY 6 -> flatlined", "died" in st(th))
ev(ga, "setStats(user.uid,{body:8})"); track(ga, 20); dmg(ga, 25)
ev(ga, "PQ_TEST_ROLL=()=>10; cpDeathSave(user.uid)"); sync()
T("cpred: a natural 10 always fails", "died" in st(ga))
