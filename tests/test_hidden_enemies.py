import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=open(HERE+"/logs/t_hidden.log","w"),stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]
def page(b,n):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2); c.add_init_script(FAKE)
    p=c.new_page(); p.on("pageerror",lambda e: errs.append(n+": "+str(e))); p.goto(URL); time.sleep(.5); return p
def T(l,c): print(("PASS " if c else "FAIL ")+l)
cur=lambda p,sel: p.inner_text(sel+" .current .name") if p.locator(sel+" .current").count() else ""
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    own=page(b,"owner"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); time.sleep(1)
    own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5); code=own.inner_text("#lCode")
    mi=page(b,"mira"); mi.click("#btnJoin"); mi.fill("#joinCode",code); mi.fill("#joinName","Mira"); mi.click("#btnDoJoin")
    th=page(b,"thorin"); th.click("#btnJoin"); th.fill("#joinCode",code); th.fill("#joinName","Thorin"); th.click("#btnDoJoin"); time.sleep(1.5)
    own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make DM").click(); time.sleep(.5); own.click("#lStart"); time.sleep(1.2)
    # before combat: hidden ambush prepared
    mi.fill("#eName","Orc"); mi.fill("#eBonus","1"); mi.fill("#eCount","3"); mi.check("#eHidden"); mi.click("#eAdd"); time.sleep(1)
    T("3 hidden orcs on DM screen", mi.locator("#dHidden .item").count()==3 and "Orc 1" in mi.inner_text("#dHidden"))
    T("hidden orcs not in DM turn order", "Orc" not in mi.inner_text("#dInit"))
    T("player can't see orcs", "Orc" not in th.inner_text("#pInit"))
    T("player can't read hidden data", th.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
    T("owner (not DM) can't read hidden data", own.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
    T("player can't write hidden data", th.evaluate("B.update('',{'secrets/%s/enemies/x':{name:'a',emoji:'b',roll:1}}).then(()=>'ok').catch(()=>'denied')"%code)=="denied")
    mi.fill("#eName","Goblin"); mi.fill("#eRoll","14"); mi.fill("#eCount","2"); mi.click("#eAdd")
    th.fill("#pRollInput","15"); th.click("#pRollBtn"); time.sleep(1)
    mi.click("#dStart"); time.sleep(.8)
    seen=[]
    for i in range(7):
        seen.append(cur(mi,"#dInit")); mi.click("#dTurn"); time.sleep(.5)
    T("turns never land on hidden orcs: "+", ".join(seen), not any("Orc" in s for s in seen))
    before=cur(mi,"#dInit")
    mi.locator("#dHidden .item", has_text="Orc 2").locator("button", has_text="Reveal").click(); time.sleep(1)
    T("revealed orc appears for player", "Orc 2" in th.inner_text("#pInit") and "Orc 1" not in th.inner_text("#pInit"))
    T("player gets 'new enemies' alert", th.is_visible("#pNew"))
    T("current turn unchanged by reveal ("+before+")", cur(mi,"#dInit")==before)
    T("DM toast: "+mi.inner_text("#toast"), "Orc 2 joins" in mi.inner_text("#toast"))
    mi.fill("#eName","Goblin"); mi.click("#eAdd"); time.sleep(1)
    T("mid-combat add continues numbering (Goblin 3)", "Goblin 3" in th.inner_text("#pInit"))
    T("current turn unchanged by mid-combat add", cur(mi,"#dInit")==before)
    mi.click("#dHidden button:has-text('Reveal all')"); time.sleep(1)
    T("reveal all empties hidden list", mi.locator("#dHidden .item").count()==0 and "Orc 1" in th.inner_text("#pInit") and "Orc 3" in th.inner_text("#pInit"))
    mi.fill("#eName","Bandit"); mi.check("#eHidden"); mi.click("#eAdd"); time.sleep(.8)
    mi.screenshot(path=HERE+"/logs/s_hidden.png", full_page=True)
    th.screenshot(path=HERE+"/logs/s_alert.png")
    # hand DM to Thorin: he should now see the hidden bandit; Mira should not
    own.select_option("#player [data-ownercard] select", label="Thorin"); time.sleep(1.5)
    T("new DM inherits hidden enemies", "Bandit" in th.inner_text("#dHidden"))
    T("old DM can no longer read them", mi.evaluate("B.get('secrets/%s').then(()=>'read').catch(()=>'denied')"%code)=="denied")
    th.click("#dEnd"); th.click("#dEnd"); time.sleep(1)
    T("end combat clears hidden too", th.locator("#dHidden .item").count()==0)
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
print([l for l in open("fakedb2.log") if "DENIED" in l])
