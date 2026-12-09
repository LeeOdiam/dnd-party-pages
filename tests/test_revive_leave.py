import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys, re
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=open(HERE+"/logs/t_revive.log","w"),stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]; ans={}
def page(b,n):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2); c.add_init_script(FAKE)
    p=c.new_page(); p.on("pageerror",lambda e: errs.append(n+": "+str(e))); p.on("dialog", lambda d: d.accept(ans[n].pop(0) if ans.get(n) else ""))
    p.goto(URL); time.sleep(.5); return p
def T(l,c): print(("PASS " if c else "FAIL ")+l)
vis=lambda p: [s for s in ["home","lobby","player","dm","wait"] if p.is_visible("#"+s)]
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    own=page(b,"own"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); time.sleep(1)
    own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5); code=own.inner_text("#lCode")
    def joiner(n):
        p=page(b,n); p.click("#btnJoin"); p.fill("#joinCode",code); p.fill("#joinName",n); p.click("#btnDoJoin"); return p
    dm=joiner("Mira"); th=joiner("Thorin"); ga=joiner("Gale"); time.sleep(1.5)
    own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make DM").click(); time.sleep(.5); own.click("#lStart"); time.sleep(1.2)
    st=lambda p: p.inner_text("#pStatus")
    # --- revival: Thorin tracks HP, dies, gets Resurrection (full HP) ---
    ans["Thorin"]=["30","30"]; th.click("#pStatus button:has-text('Track HP')"); time.sleep(.6)
    th.fill("#pStatus input[placeholder=Amount]","7"); th.click("#pStatus button:has-text('Set temp HP')"); time.sleep(.5)
    th.fill("#pStatus input[placeholder=Amount]","80"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.7)
    T("massive damage kills Thorin", "died" in st(th))
    th.click("#pStatus button:has-text('Revive')"); time.sleep(.5)
    T("revive options list the 4 spells", all(x in th.inner_text("#sheetBody") for x in ["Revivify","Raise Dead","Resurrection","True Resurrection"]))
    th.click("#sheetBody .cond:has-text('Resurrection'):not(:has-text('True'))"); time.sleep(.8)
    T("Resurrection -> back with all HP (30/30), temp gone", "30 / 30" in st(th) and "🛡️" not in st(th).split("\n")[0] and not th.is_visible("#sheet"))
    T("toast: "+th.inner_text("#toast"), "Resurrection" in th.inner_text("#toast"))
    th.fill("#pStatus input[placeholder=Amount]","80"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.6)
    dm.locator("#dPlayers .item", has_text="Thorin").locator("button[title^='HP']").click(); time.sleep(.4)
    dm.click("#sheetBody button:has-text('Revive')"); time.sleep(.4)
    dm.fill("#sheetBody input[placeholder=HP]","12"); dm.click("#sheetBody button:has-text('Revive')"); time.sleep(.8)
    T("DM custom revive (12 HP)", "12 / 30" in st(th))
    # --- revival without HP tracking + exhaustion 6 ---
    ga.click("#pStatus button.chip.add"); time.sleep(.3)
    for _ in range(6): ga.click("#sheetBody button:has-text('+')"); time.sleep(.25)
    time.sleep(.5); ga.click("#sheetClose"); time.sleep(.3)
    T("Gale dies of exhaustion 6", "died" in st(ga))
    ga.click("#pStatus button:has-text('Revive')"); time.sleep(.4); ga.click("#sheetBody .cond:has-text('Raise Dead')"); time.sleep(.8)
    T("Gale revived (no HP), exhaustion lowered to 5", "died" not in st(ga) and "Exhaustion 5" in st(ga))
    # --- death save display + double-tap guard ---
    ga.click("#pStatus button:has-text(\"I’m down\")"); time.sleep(.6)
    ga.evaluate("lifeSave(user.uid, 12); lifeSave(user.uid, 4)"); time.sleep(1)
    d=ga.evaluate("deathOf(user.uid)")
    T("second tap ignored while first saves (1 success, 0 fails): %s"%d, d.get("s")==1 and d.get("f",0)==0)
    T("last roll shown in box: "+[l for l in st(ga).split("\n") if "Last roll" in l][0], "Last roll 🎲 12: success" in st(ga))
    T("DM sees last roll", "last 🎲12" in dm.inner_text("#dPlayers"))
    vals=ga.evaluate("Array.from({length:20000},()=>rollDie(20))")
    from collections import Counter; c=Counter(vals)
    T("rollDie(20): only 1-20, all faces within 15%% of expected (min %d max %d per face)"%(min(c.values()),max(c.values())), set(c)==set(range(1,21)) and all(850<=v<=1150 for v in c.values()))
    # --- leaving ---
    dm.click("#dm [data-leavecampaign]"); dm.click("#dm [data-leavecampaign]"); time.sleep(1.2)
    T("DM can leave", vis(dm)==["home"] and "new DM" in dm.inner_text("#homeMsg"))
    T("players told the DM left", th.is_visible("#player [data-nodm]"))
    T("owner warned to pick a new DM", "DM has left" in own.inner_text("#player [data-ownercard]"))
    own.select_option("#player [data-ownercard] select", label="Thorin"); time.sleep(1.2)
    T("owner picks Thorin as new DM", vis(th)==["dm"] and not ga.is_visible("#player [data-nodm]"))
    T("owner sees an Exit button", own.is_visible("#player [data-leave]"))
    own.click("#player [data-leave]"); time.sleep(1.2)
    T("owner exits, room stays open", vis(own)==["home"] and vis(ga)==["player"])
    own.click("#myRooms .myroom"); time.sleep(1.5)
    T("owner comes back from My rooms (with owner powers)", vis(own)==["player"] and own.is_visible("#player [data-ownercard] select"))
    ga.click("#player [data-leavecampaign]"); ga.click("#player [data-leavecampaign]"); time.sleep(1)
    T("player can leave", vis(ga)==["home"] and "Gale" not in th.inner_text("#dPlayers"))
    th.screenshot(path=HERE+"/logs/s_dmleave.png")
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
print([l for l in open("fakedb6.log") if "DENIED" in l])
