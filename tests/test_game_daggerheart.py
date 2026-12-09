import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from games_common import *  # page, sync, T, make_room, setup, track, dmg, ev, st, uid, order…

# ================= Daggerheart =================
own, dm, th, ga, code = setup("daggerheart", "GM")
ev(th, "setStats(user.uid,{hpSlots:6,major:7,severe:14,armorSlots:3,stressSlots:6,hope:2})")
dmg(th, 10)
T("dh: 10 (>= Major 7) marks 2 HP", th.evaluate("stat(user.uid,'hpMarked',0)")==2)
dmg(th, 15, 'Damage + armor')
T("dh: 15 severe (3) with armor -> 2, total 4; armor 1 used", th.evaluate("[stat(user.uid,'hpMarked',0),stat(user.uid,'armorMarked',0)]")==[4,1])
dmg(th, 3)
T("dh: 3 (minor) marks 1", th.evaluate("stat(user.uid,'hpMarked',0)")==5)
for _ in range(6): th.click("#pStatus button:text-is('+1 Stress')"); sync()
sync()
T("dh: full Stress -> Vulnerable", "Vulnerable" in st(th))
dmg(th, 20)
T("dh: last HP marked -> death move choice", "death move" in st(th))
ev(th, "(()=>{const q=[8,3]; PQ_TEST_ROLL=()=>q.shift(); dhDeathMove(user.uid,'risk')})()")
T("dh: Risk It All (Hope 8 > Fear 3) clears 6 HP + 2 Stress", th.evaluate("[stat(user.uid,'hpMarked',0),stat(user.uid,'stressMarked',0)]")==[0,4])
ev(ga, "setStats(user.uid,{hpSlots:5,hpMarked:5,level:3,hopeMax:6})")
ev(ga, "PQ_TEST_ROLL=()=>2; dhDeathMove(user.uid,'avoid')")
T("dh: Avoid Death -> unconscious with a scar (Hope slots 5)", "Unconscious" in st(ga) and ga.evaluate("stat(user.uid,'hopeMax',0)")==5)
