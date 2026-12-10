import os, sys, time, re, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE
list_order("down")  # these checks read the turn list top to bottom, in turn order
code, P = make_room(gm="Ollie", players=())   # the owner is the DM
p = P["Ollie"]
p.fill("#eName","Goblin"); p.fill("#eBonus","2"); p.fill("#eCount","6"); p.click("#eAdd"); sync()
rolls=[int(x) for x in p.locator("#dInit .roll").all_inner_texts()]
print("blank init, 6 goblins +2:", rolls, "| toast:", p.inner_text("#toast"))
T("6 goblins all rolled differently", len(set(rolls))==6); T("rolls in range 3-22", all(3<=r<=22 for r in rolls)); T("listed high to low", rolls==sorted(rolls,reverse=True))
p.fill("#eName","Orc"); p.fill("#eRoll","10"); p.fill("#eCount","2"); p.click("#eAdd"); sync()
T("typed init gives numbered names", [t for t in p.inner_text("#dInit").split("\n") if "Orc" in t]==["Orc 1","Orc 2"])