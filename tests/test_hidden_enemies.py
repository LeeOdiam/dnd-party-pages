import os, sys, time, re, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE
cur=lambda p,sel: p.inner_text(sel+" .current .name") if p.locator(sel+" .current").count() else ""
own=page("owner"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); sync()
own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); sync(); code=own.inner_text("#lCode")
mi=page("mira"); mi.click("#btnJoin"); mi.fill("#joinCode",code); mi.fill("#joinName","Mira"); mi.click("#btnDoJoin")
th=page("thorin"); th.click("#btnJoin"); th.fill("#joinCode",code); th.fill("#joinName","Thorin"); th.click("#btnDoJoin"); sync()
own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make DM").click(); sync(); own.click("#lStart"); sync()
# before combat: hidden ambush prepared
mi.fill("#eName","Orc"); mi.fill("#eBonus","1"); mi.fill("#eCount","3"); mi.check("#eHidden"); mi.click("#eAdd"); sync()
T("3 hidden orcs on DM screen", mi.locator("#dHidden .item").count()==3 and "Orc 1" in mi.inner_text("#dHidden"))
T("hidden orcs not in DM turn order", "Orc" not in mi.inner_text("#dInit"))
T("player can't see orcs", "Orc" not in th.inner_text("#pInit"))
T("player can't read hidden data", th.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
T("owner (not DM) can't read hidden data", own.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
T("player can't write hidden data", th.evaluate("B.update('',{'secrets/%s/enemies/x':{name:'a',emoji:'b',roll:1}}).then(()=>'ok').catch(()=>'denied')"%code)=="denied")
mi.fill("#eName","Goblin"); mi.fill("#eRoll","14"); mi.fill("#eCount","2"); mi.click("#eAdd")
th.fill("#pRollInput","15"); th.click("#pRollBtn"); sync()
mi.click("#dStart"); sync()
seen=[]
for i in range(7):
    seen.append(cur(mi,"#dInit")); mi.click("#dTurn"); sync()
T("turns never land on hidden orcs: "+", ".join(seen), not any("Orc" in s for s in seen))
before=cur(mi,"#dInit")
mi.locator("#dHidden .item", has_text="Orc 2").locator("button", has_text="Reveal").click(); sync()
T("revealed orc appears for player", "Orc 2" in th.inner_text("#pInit") and "Orc 1" not in th.inner_text("#pInit"))
T("player gets 'new enemies' alert", th.is_visible("#pNew"))
T("current turn unchanged by reveal ("+before+")", cur(mi,"#dInit")==before)
T("DM toast: "+mi.inner_text("#toast"), "Orc 2 joins" in mi.inner_text("#toast"))
mi.fill("#eName","Goblin"); mi.click("#eAdd"); sync()
T("mid-combat add continues numbering (Goblin 3)", "Goblin 3" in th.inner_text("#pInit"))
T("current turn unchanged by mid-combat add", cur(mi,"#dInit")==before)
mi.click("#dHidden button:has-text('Reveal all')"); sync()
T("reveal all empties hidden list", mi.locator("#dHidden .item").count()==0 and "Orc 1" in th.inner_text("#pInit") and "Orc 3" in th.inner_text("#pInit"))
mi.fill("#eName","Bandit"); mi.check("#eHidden"); mi.click("#eAdd"); sync()
mi.screenshot(path=HERE+"/logs/s_hidden.png", full_page=True)
th.screenshot(path=HERE+"/logs/s_alert.png")
# hand DM to Thorin: he should now see the hidden bandit; Mira should not
own.select_option("#player [data-ownercard] select", label="Thorin"); sync()
T("new DM inherits hidden enemies", "Bandit" in th.inner_text("#dHidden"))
T("old DM can no longer read them", mi.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
th.click("#dEnd"); th.click("#dEnd"); sync()
T("end combat clears hidden too", th.locator("#dHidden .item").count()==0)
# ---------- a hidden legendary monster leaves no trace players can read ----------
# Thorin is the DM now; Mira and Ollie are players
add_hidden = """n => { const upd = {}; addGroup({name: n, emoji: '🐉', count: 1, fixed: 18, hidden: true, legend: 3}, upd); return WR(upd); }"""
th.evaluate(add_hidden, "Wyrm"); sync()
k = th.evaluate("Object.keys(S.secrets).find(k => S.secrets[k].name === 'Wyrm')")
T("hidden legendary: DM's record keeps the legendary actions", th.evaluate("S.secrets['%s'].legend" % k) == 3)
T("hidden legendary: players see no legendary actions", mi.evaluate("Object.keys(R().legend||{}).length") == 0)
th.locator("#dHidden .item", has_text="Wyrm").locator("button", has_text="Reveal").click(); sync()
T("revealed: players see Legendary 3/3", mi.evaluate("R().legend && R().legend['%s']" % k) == {"max": 3, "left": 3} and "Legendary 3/3" in mi.inner_text("#pInit"))
T("revealed: the record players see has no legend field", "legend" not in mi.evaluate("R().init.enemies['%s']" % k))
# removing a hidden enemy removes everything stored about it
th.evaluate(add_hidden, "Drake"); sync()
k2 = th.evaluate("Object.keys(S.secrets).find(k => S.secrets[k].name === 'Drake')")
seed({"secrets/%s/refs/%s" % (code, k2): "dnd5e:2014/young-red-dragon", "secrets/%s/abil/%s/0" % (code, k2): 1,
      "secrets/%s/hp/%s" % (code, k2): {"cur": 9, "max": 9}, "rooms/%s/legend/%s" % (code, k2): {"max": 2, "left": 2}}); sync()  # older rooms kept it public
th.locator("#dHidden .item", has_text="Drake").locator("button[title=Remove]").click(); sync()
left = th.evaluate("k => ['enemies','hp','masks','refs','abil'].filter(n => (S.secretRaw[n]||{})[k]).concat((R().legend||{})[k] ? ['legend'] : [])", k2)
T("removing a hidden enemy leaves nothing behind: %s" % left, left == [])
