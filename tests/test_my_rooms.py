import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys, re
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=open(HERE+"/logs/t_rooms.log","w"),stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]; ans={}
def page(b,n):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2); c.add_init_script(FAKE)
    p=c.new_page(); p.on("pageerror",lambda e: errs.append(n+": "+str(e))); p.on("dialog", lambda d: d.accept(ans[n].pop(0) if ans.get(n) else ""))
    p.goto(URL); time.sleep(.5); return p
def T(l,c): print(("PASS " if c else "FAIL ")+l)
vis=lambda p: [s for s in ["home","login","join","wait","lobby","player","dm"] if p.is_visible("#"+s)]
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    own=page(b,"own"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); time.sleep(1)
    T("host sees room-name field", own.is_visible("#roomName"))
    own.fill("#roomName","Curse of Strahd"); own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5)
    c1=own.inner_text("#lCode"); T("lobby shows the room name", own.inner_text("#lName")=="Curse of Strahd")
    th=page(b,"th"); th.click("#btnJoin"); th.fill("#joinCode",c1); th.fill("#joinName","Thorin"); th.click("#btnDoJoin"); time.sleep(1.2)
    own.locator("#lMembers .item", has_text="Ollie").locator("button", has_text="Make DM").click(); time.sleep(.4); own.click("#lStart"); time.sleep(1.2)
    T("player screen shows room name", th.inner_text("#pName")=="Curse of Strahd")
    ans["th"]=["30","30"]; th.click("#pStatus button:has-text('Track HP')"); time.sleep(.5)
    th.fill("#pBonus","2"); th.dispatch_event("#pBonus","change")
    th.click("#pStatus button.chip.add"); time.sleep(.3); th.click("#sheetBody .cond:has-text('Poisoned')"); time.sleep(.4); th.click("#sheetClose")
    th.click("#player [data-leave]"); time.sleep(1)
    T("Exit goes home and keeps the room in My rooms", vis(th)==["home"] and "Curse of Strahd" in th.inner_text("#myRooms") and "as Thorin" in th.inner_text("#myRooms"))
    T("Exit keeps the character in the room", "Thorin" in own.inner_text("#dPlayers"))
    # second campaign
    own.click("#dm [data-leave]"); time.sleep(.8)
    T("rooms persist: owner's list shows Curse of Strahd", "Curse of Strahd" in own.inner_text("#myRooms") and "creator" in own.inner_text("#myRooms"))
    own.click("#btnHost"); time.sleep(.8); own.fill("#roomName","Tomb of Annihilation"); own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5); c2=own.inner_text("#lCode")
    th.click("#btnJoin"); th.fill("#joinCode",c2); th.fill("#joinName","Bree"); th.click("#btnDoJoin"); time.sleep(1.2)
    own.locator("#lMembers .item", has_text="Ollie").locator("button", has_text="Make DM").click(); time.sleep(.4); own.click("#lStart"); time.sleep(1.2)
    T("different character in the second campaign", "Bree" in th.inner_text("#pMe") and "HP not tracked" in th.inner_text("#pStatus") and th.input_value("#pBonus")=="")
    th.click("#player [data-leave]"); time.sleep(1.2)
    T("My rooms lists both campaigns", "Curse of Strahd" in th.inner_text("#myRooms") and "Tomb of Annihilation" in th.inner_text("#myRooms"))
    th.click("#myRooms .myroom:has-text('Curse of Strahd')"); time.sleep(1.8)
    T("reopen campaign 1: Thorin, 30 HP, Poisoned, bonus +2", vis(th)==["player"] and "Thorin" in th.inner_text("#pMe") and "30 / 30" in th.inner_text("#pStatus") and "Poisoned" in th.inner_text("#pStatus") and th.input_value("#pBonus")=="2")
    # joining by code again keeps the character
    th.click("#player [data-leave]"); time.sleep(.8)
    th.click("#btnJoin"); th.fill("#joinCode",c1); th.fill("#joinName","Someone Else"); th.click("#btnDoJoin"); time.sleep(1.5)
    T("joining again by code keeps Thorin (welcome back)", "Thorin" in th.inner_text("#pMe"))
    # death -> new character
    th.fill("#pStatus input[placeholder=Amount]","80"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.8)
    T("Thorin died", "died" in th.inner_text("#pStatus"))
    th.click("#pStatus button:has-text('Create a new character')"); time.sleep(.4)
    th.fill("#sheetBody input[placeholder='Character name']","Kael"); th.click("#sheetBody .picker button >> nth=4"); th.click("#sheetBody button:has-text('Create character')"); time.sleep(1)
    st=th.inner_text("#pStatus")
    T("new character Kael: fresh (no HP, not dead, no conditions)", "Kael" in th.inner_text("#pMe") and "died" not in st and "HP not tracked" in st and "Poisoned" not in st)
    T("bonus reset for the new character", th.input_value("#pBonus")=="")
    lg=th.evaluate("Object.values(R().log||{}).map(x=>x.m).join(' | ')")
    T("log: Thorin leaves, Kael joins", "Thorin leaves the party. Kael joins!" in lg)
    th.click("#pEditChar"); time.sleep(.4); th.fill("#sheetBody input[placeholder='Character name']","Kael the Bold"); th.click("#sheetBody button:has-text('Save')"); time.sleep(.8)
    T("edit character name", "Kael the Bold" in th.inner_text("#pMe"))
    # rename room
    own.click("#dm [data-leave]"); time.sleep(.6); own.click("#myRooms .myroom:has-text('Curse of Strahd')"); time.sleep(1.5)
    ans["own"]=["Curse of Strahd (Book 2)"]; own.click("#dm [data-ownercard] button:has-text('Rename room')"); time.sleep(.8)
    T("rename shows for players", th.inner_text("#pName")=="Curse of Strahd (Book 2)")
    # leave campaign 2 from list
    th.click("#player [data-leave]"); time.sleep(.6); th.click("#myRooms .myroom:has-text('Tomb')"); time.sleep(1.5)
    th.click("#player [data-leavecampaign]"); th.click("#player [data-leavecampaign]"); time.sleep(1.2)
    T("Leave campaign removes the room from My rooms", vis(th)==["home"] and "Tomb" not in th.inner_text("#myRooms") and "Curse" in th.inner_text("#myRooms"))
    T("creator can't 'leave campaign' (button hidden)", not own.is_visible("#dm [data-leavecampaign]") and own.locator("#player [data-leavecampaign]").count()==1)
    # delete room while Thorin is inside
    th.click("#myRooms .myroom:has-text('Curse')"); time.sleep(1.5)
    own.click("#dm [data-ownercard] button:has-text('Delete room')"); own.click("#dm [data-ownercard] button:has-text('delete forever')"); time.sleep(1.5)
    T("creator deletes room: player sent home with message", vis(th)==["home"] and "deleted" in th.inner_text("#homeMsg"))
    time.sleep(.8)
    T("deleted room gone from player's list", "Curse" not in th.inner_text("#myRooms"))
    T("Tomb still exists (no automatic cleanup)", own.evaluate("B.get('rooms/%s/meta').then(v=>!!v)"%c2)==True)
    th.screenshot(path=HERE+"/logs/s_myrooms_before.png")
    own.click("#btnHost") if vis(own)==["home"] else None
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
print("DENIED:", [l.strip() for l in open("fakedb10.log") if "DENIED" in l])
