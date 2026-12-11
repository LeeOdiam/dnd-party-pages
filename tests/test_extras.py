import os, sys, time, re, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE
list_order("down")  # these checks read the turn list top to bottom, in turn order
cur=lambda p,sel: p.inner_text(sel+" .current .name").split("\n")[0] if p.locator(sel+" .current").count() else ""
own=page("own"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); sync()
own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); sync(); code=own.inner_text("#lCode")
def joiner(n, c=None):
    p=page(n); p.click("#btnJoin"); p.fill("#joinCode",c or code); p.fill("#joinName",n); p.click("#btnDoJoin"); return p
dm=joiner("Mira"); th=joiner("Thorin"); ga=joiner("Gale"); sync()
own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make DM").click(); sync(); own.click("#lStart"); sync()
log=lambda p: p.evaluate("Object.values(R().log||{}).sort((a,b)=>a.t-b.t).map(x=>x.m).join(' | ')")
# ---------- 9 question types ----------
th.click("#handBtn"); th.click("#sheetBody button:has-text('Rules question')"); sync()
ga.click("#handBtn"); ga.click("#sheetBody button:has-text('Just raise')"); sync()
T("DM sees question type", "📖 Rules question" in dm.inner_text("#dQueue"))
dm.click("#dNext"); sync()
T("Next question clears the type", "Rules" not in dm.inner_text("#dQueue") and dm.evaluate("Object.keys(R().qtype||{}).length")==0)
T("player can't set someone else's question type", tryw(ga,"rooms/"+code,{"qtype/"+th.evaluate("user.uid"):"quick"})=="denied")
# ---------- 6 saved character: bonus roll ----------
th.fill("#pBonus","3"); th.click("#pRollMe"); sync()
r=th.evaluate("R().rolls[user.uid]"); T("roll-for-me with +3 bonus: %s"%r, 4<=r<=23 and "🎲" in th.inner_text("#toast"))
T("bonus remembered on device", th.evaluate("JSON.parse(localStorage.getItem('pq.char.'+S.code)).bonus")==3)
ga.fill("#pRollInput","8"); ga.click("#pRollBtn")
# ---------- 8 lair action ----------
dm.click("#dLair"); sync()
dm.fill("#eName","Dragon"); dm.fill("#eRoll","20"); dm.click("#eAdd"); sync()
order=[l.split("\n")[0] for l in dm.locator("#dInit .item .name").all_inner_texts()]
T("lair action loses the tie at 20: "+", ".join(order[:3]), order.index("Dragon") < order.index("Lair action"))
T("no HP button on the lair action", "HP" not in dm.locator("#dInit .item", has_text="Lair action").inner_text())
dm.click("#dLair"); sync(); T("only one lair action", "already" in dm.inner_text("#toast"))
# ---------- 7 legendary actions ----------
dm.click("#dInit .item:has-text('Dragon') button.chip.add"); sync()
for _ in range(3): dm.click("#sheetBody .cond:has-text('Legendary') button:has-text('+')"); sync()
dm.click("#sheetClose"); sync()
T("legendary 3/3 shown to DM and players", "⚜ 3/3" in dm.inner_text("#dInit") and "Legendary 3/3" in th.inner_text("#pInit"))
dm.click("#dInit button.chip.legend"); sync()
T("DM taps badge: 2/3", "⚜ 2/3" in dm.inner_text("#dInit"))
T("player can't change legendary actions", tryw(th,"rooms/"+code,{"legend/x":{"max":3,"left":3}})=="denied")
# ---------- start combat; 1 on-deck; 7 reactions ----------
dm.click("#dStart"); sync()
names=[l.split("\n")[0] for l in dm.locator("#dInit .item .name").all_inner_texts()]
print("   order:", names)
th.click("#pStatus button:has-text('Use my reaction')"); sync()
T("player marks reaction used, everyone sees it", "Reaction used" in dm.inner_text("#dInit"))
T("player can't touch someone else's reaction", tryw(th,"rooms/"+code,{"react/p_"+ga.evaluate("user.uid"):True})=="denied")
# step until Thorin is next
for _ in range(8):
    if th.is_visible("#pNext"): break
    dm.click("#dTurn"); sync()
T("'You're up next' banner on deck", th.is_visible("#pNext") and not th.is_visible("#pTurn"))
dm.click("#dTurn"); sync()
T("Thorin's turn: on-deck banner gone, reaction refreshed", th.is_visible("#pTurn") and not th.is_visible("#pNext") and "Reaction used" not in dm.inner_text("#dInit"))
# ---------- 2 condition timers ----------
dm.click("#dInit .item:has-text('Dragon') button.chip.add"); sync()
dm.click("#sheetBody .cond:has-text('Stunned')"); sync()
dm.select_option("#sheetBody select.timer", label="1 round"); sync(); dm.click("#sheetClose"); sync()
T("Stunned ⏱1 on the Dragon", "Stunned ⏱1" in th.inner_text("#pInit"))
th.click("#pStatus button.chip.add"); sync(); th.click("#sheetBody .cond:has-text('Prone')"); sync()
th.select_option("#sheetBody select.timer", label="Until the end of its next turn"); sync(); th.click("#sheetClose")
T("player sets own timed condition", "Prone ⏱1" in th.inner_text("#pStatus"))
start=cur(dm,"#dInit"); seen=[]
for _ in range(len(names)+1):
    dm.click("#dTurn"); sync(); seen.append(cur(dm,"#dInit"))
    if "Stunned" not in dm.inner_text("#dInit"): break
T("Stunned (1 round) ends at the start of Thorin's next turn: %s"%seen[-1], "Stunned" not in dm.inner_text("#dInit") and seen[-1]=="Thorin")
T("log says it ended", "no longer Stunned" in log(dm))
dm.click("#dTurn"); sync()
T("Prone (until end of its next turn) ends when Thorin's turn ends", "Prone" not in th.inner_text("#pStatus"))
# ---------- 3 concentration ----------
ans["Thorin"]=["40","40"]; th.click("#pStatus button:has-text('Track HP')"); sync()
th.click("#pStatus button.chip.add"); sync(); th.click("#sheetBody .cond:has-text('Concentrating')"); sync(); th.click("#sheetClose")
th.fill("#pStatus input[placeholder=Amount]","24"); th.click("#pStatus button:has-text('Damage')"); sync()
T("24 damage -> CON save DC 12 prompt", "DC 12" in th.inner_text("#pStatus") and "DC 12" in dm.inner_text("#dInit"))
th.click("#pStatus button:has-text('Kept it')"); sync()
T("kept it -> concentrating again", "Concentrating" in th.inner_text("#pStatus") and "DC" not in th.inner_text("#pStatus"))
th.fill("#pStatus input[placeholder=Amount]","5"); th.click("#pStatus button:has-text('Damage')"); sync()
T("small hit -> DC 10 (minimum)", "DC 10" in th.inner_text("#pStatus"))
th.click("#pStatus button:has-text('Lost it')"); sync()
T("lost it -> no longer concentrating + logged", "Concentrat" not in th.inner_text("#pStatus") and "lost concentration" in log(dm))
th.click("#pStatus button.chip.add"); sync(); th.click("#sheetBody .cond:has-text('Concentrating')"); sync(); th.click("#sheetClose")
th.fill("#pStatus input[placeholder=Amount]","50"); th.click("#pStatus button:has-text('Damage')"); sync()
T("dropping to 0 ends concentration", "Concentrat" not in th.inner_text("#pStatus") and "Death saving" in th.inner_text("#pStatus"))
ga.fill("#pStatus input[placeholder=d20]","15") if False else None
# enemy concentration via DM HP edit
dm.fill("#eName","Mage"); dm.fill("#eRoll","5"); dm.fill("#eHP","30"); dm.click("#eAdd"); sync()
dm.click("#dInit .item:has-text('Mage') button.chip.add"); sync(); dm.click("#sheetBody .cond:has-text('Concentrating')"); sync(); dm.click("#sheetClose")
enemy_hp(dm, dm.locator("#dInit .item:has-text('Mage')"), "26")
T("enemy takes 26 -> DC 13", "DC 13" in dm.inner_text("#dInit"))
# ---------- 10 party HP ----------
T("players don't see each other's HP by default", "40" not in ga.inner_text("#pInit"))
dm.click("#dPartyHP"); sync()
ga.evaluate("1"); T("party HP on: Gale sees Thorin is down", "Dying" in ga.inner_text("#pInit") or "0 / 40" in ga.inner_text("#pInit"))
T("player can't change party HP setting", tryw(ga,"rooms/"+code,{"settings/partyHP":False})=="denied")
# ---------- 4 undo ----------
before=cur(dm,"#dInit"); dm.click("#dTurn"); sync(); after=cur(dm,"#dInit")
T("undo button shows 'Next turn'", "Undo: Next turn" in dm.inner_text("#dUndo"))
dm.click("#dUndoBtn"); sync()
T("undo puts the turn back (%s -> %s -> %s)"%(before,after,cur(dm,"#dInit")), cur(dm,"#dInit")==before)
dm.fill("#eName","Bandit"); dm.fill("#eCount","2"); dm.fill("#eRoll","9"); dm.click("#eAdd"); sync()
T("bandits added", "Bandit 2" in dm.inner_text("#dInit"))
dm.click("#dUndoBtn"); sync()
T("undo removes them", "Bandit" not in dm.inner_text("#dInit"))
enemy_hp(dm, dm.locator("#dInit .item:has-text('Mage')"), "10"); hp1=dm.inner_text("#dInit .item:has-text('Mage')")
dm.click("#dUndoBtn"); sync()
T("undo enemy damage (4/30, hit for 10, undo -> 4/30)", "4 / 30" not in hp1 and "4 / 30" in dm.inner_text("#dInit .item:has-text('Mage')"))
# ---------- 5 encounters ----------
dm.fill("#eName","Skeleton"); dm.fill("#eCount","2"); dm.fill("#eHP","13"); dm.check("#eHidden"); dm.click("#eAdd"); sync()
dm.click("#dEnc"); sync(); dm.fill("#sheetBody input[placeholder^=Name]","Crypt"); dm.click("#sheetBody button:has-text('Save')"); sync()
T("encounter saved on device", "Crypt" in dm.inner_text("#sheetBody")); dm.click("#sheetClose")
hidden_before=dm.evaluate("Object.keys(S.secrets||{}).length")
# ---------- 12 log: hidden enemies never mentioned ----------
T("log never mentions hidden skeletons", "Skeleton" not in log(th))
T("player can't delete the log", tryw(th,"rooms/"+code,{"log":None})=="denied")
k=list(th.evaluate("Object.keys(R().log||{})"))[0]
T("player can't rewrite a log entry", tryw(th,"rooms/"+code,{"log/"+k:{"t":1,"m":"hacked"}})=="denied")
dm.click("#dEnd"); dm.click("#dEnd"); sync()
T("End combat clears enemies, timers, legendary, hidden", dm.evaluate("Object.keys((R().init||{}).enemies||{}).length + Object.keys(S.secrets||{}).length + Object.keys(R().legend||{}).length")==0)
dm.click("#dUndoBtn"); sync()
T("undo End combat brings back enemies AND hidden ones", "Dragon" in dm.inner_text("#dInit") and dm.evaluate("Object.keys(S.secrets||{}).length")==hidden_before)
dm.click("#dEnd"); dm.click("#dEnd"); sync()
dm.click("#dEnc"); sync(); dm.click("#sheetBody button:has-text('Add')"); sync()
vis=dm.evaluate("Object.values((R().init||{}).enemies||{}).map(e=>e.name).sort().join(',')"); hid=dm.evaluate("Object.values(S.secrets||{}).map(e=>e.name).sort().join(',')")
T("encounter re-added exactly: visible [%s] hidden [%s]"%(vis,hid), hid=="Skeleton 1,Skeleton 2" and vis=="Dragon,Lair action,Mage")
T("fresh HP rolled for encounter enemies", dm.evaluate("Object.keys(S.hp||{}).length")>=3)
print("   log:", log(dm)[:400])
T("log has round markers + combat start/end", "Round 2" in log(dm) and "Combat started" in log(dm) and "Combat ended" in log(dm))
print("   player log card:", repr(th.inner_text("#player [data-log]")[:80]))
T("players see the log card", "combat log" in th.inner_text("#player [data-log]").lower())
# ---------- 6 character restored in a new room ----------
ans["Thorin"]=["40","33"]
th.evaluate("deathOf(user.uid)") and th.evaluate("setLife(user.uid, hpObj(33,40,0), null, null)"); sync()
th.click("#player [data-leave]"); sync()
th.click("#myRooms .myroom"); sync()
T("HP kept after exiting and reopening the room: "+th.inner_text("#pStatus").split("\n")[0], "33 / 40" in th.inner_text("#pStatus"))
T("init bonus still there", th.input_value("#pBonus")=="3")
th.screenshot(path=HERE+"/logs/s_batch_player.png", full_page=True)
# ---------- the "Save the enemies you've added" list: per room, kept on the DM's phone until the fight ends ----------
close_pages()
code, P = make_room("dnd5e", gm="Mira", players=("Thorin",))
dm = P["Mira"]
groups = lambda: dm.evaluate("fightGroups().map(g => g.lair ? 'Lair' : g.name)")
dm.fill("#eName","Orc"); dm.fill("#eRoll","12"); dm.click("#eAdd"); sync()
T("list has the Orc: %s"%groups(), groups()==["Orc"])
dm.click("#dm [data-leave]"); sync(); dm.click("#myRooms .myroom"); sync()
T("still there after leaving and reopening the room: %s"%groups(), dm.is_visible("#dm") and groups()==["Orc"])
dm.reload(); dm.wait_for_function("window.PQ_FAKE && PQ_FAKE.connected() && document.querySelector('#dm').offsetParent"); sync()
T("still there after a reload: %s"%groups(), groups()==["Orc"])
dm.fill("#eName","Wolf"); dm.fill("#eRoll","9"); dm.click("#eAdd"); sync()
dm.click("#dUndoBtn"); sync()
T("undoing an add takes it off the list: %s"%groups(), groups()==["Orc"])
dm.click("#dStart"); sync(); dm.click("#dEnd"); dm.click("#dEnd"); sync()
T("ending the fight empties the list", groups()==[])
dm.click("#dUndoBtn"); sync()
T("undoing End combat brings it back: %s"%groups(), groups()==["Orc"])
T("the list belongs to this room only", dm.evaluate("c => store.get('pq.fightGroups.'+c, []).length", code)==1 and dm.evaluate("store.get('pq.fightGroups.000000', []).length")==0)
