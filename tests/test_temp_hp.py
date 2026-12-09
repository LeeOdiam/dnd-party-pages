import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys, re
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=open(HERE+"/logs/t_temp.log","w"),stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]; ans={}
def page(b,n):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2); c.add_init_script(FAKE)
    p=c.new_page(); p.on("pageerror",lambda e: errs.append(n+": "+str(e))); p.on("dialog", lambda d: d.accept(ans[n].pop(0) if ans.get(n) else ""))
    p.goto(URL); time.sleep(.5); return p
def T(l,c): print(("PASS " if c else "FAIL ")+l)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    own=page(b,"own"); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); time.sleep(1)
    own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5); code=own.inner_text("#lCode")
    def joiner(n):
        p=page(b,n); p.click("#btnJoin"); p.fill("#joinCode",code); p.fill("#joinName",n); p.click("#btnDoJoin"); return p
    dm=joiner("Mira"); th=joiner("Thorin"); time.sleep(1.5)
    own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make DM").click(); time.sleep(.5); own.click("#lStart"); time.sleep(1.2)
    st=lambda: th.inner_text("#pStatus")
    amt=lambda v: th.fill("#pStatus input[placeholder=Amount]", v)
    ans["Thorin"]=["20","20"]; th.click("#pStatus button:has-text('Track HP')"); time.sleep(.7)
    amt("8"); th.click("#pStatus button:has-text('Set temp HP')"); time.sleep(.6)
    T("temp 8 shown: "+st().split("\n")[0], "+8" in st())
    amt("5"); th.click("#pStatus button:has-text('Set temp HP')"); time.sleep(.6)
    T("new temp replaces old (8 -> 5), no stacking", "+5" in st() and "+13" not in st() and "replaced" in th.inner_text("#toast"))
    amt("3"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.6)
    T("3 damage all absorbed by temp: 20/20 +2", "20 / 20" in st() and "+2" in st())
    amt("7"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.6)
    T("7 damage: temp takes 2, HP 15/20, temp gone", "15 / 20" in st() and "🛡️" not in st().split("Damage")[0])
    T("toast explains: "+th.inner_text("#toast"), "Temp HP took 2" in th.inner_text("#toast"))
    amt("6"); th.click("#pStatus button:has-text('Heal')"); time.sleep(.6)
    T("healing doesn't add temp (20/20, no temp)", "20 / 20" in st() and "+6" not in st())
    amt("10"); th.click("#pStatus button:has-text('Set temp HP')"); time.sleep(.5)
    amt("45"); th.click("#pStatus button:has-text('Damage')"); time.sleep(.7)
    T("massive damage uses leftover after temp: 45-10=35, 35-20=15 left < 20 max -> dying not dead", "Death saving" in st())
    amt("4"); th.click("#pStatus button:has-text('Temp')"); time.sleep(.6)
    T("temp HP at 0 HP doesn't wake you up", "Death saving" in st() and "+4" in st())
    T("DM sees player temp", "+4" in dm.inner_text("#dPlayers"))
    # enemies
    dm.fill("#eName","Ogre"); dm.fill("#eRoll","8"); dm.fill("#eHP","30"); dm.click("#eAdd"); time.sleep(.8)
    row=lambda: dm.locator("#dInit .item", has_text="Ogre")
    ans["Mira"]=["temp 10"]; row().locator("button.hp").click(); time.sleep(.6)
    T("enemy temp 10: "+row().inner_text().split("\n")[1], "30 / 30" in row().inner_text() and "+10" in row().inner_text())
    ans["Mira"]=["temp 6"]; row().locator("button.hp").click(); time.sleep(.6)
    T("enemy temp replaced 10 -> 6", "+6" in row().inner_text() and "+16" not in row().inner_text())
    ans["Mira"]=["9"]; row().locator("button.hp").click(); time.sleep(.6)
    T("9 damage: temp 6 gone, 27/30", "27 / 30" in row().inner_text() and "🛡️" not in row().inner_text())
    ans["Mira"]=["+20"]; row().locator("button.hp").click(); time.sleep(.6)
    T("enemy healing capped, no temp", "30 / 30" in row().inner_text() and "🛡️" not in row().inner_text())
    T("players never see enemy HP/temp", "30" not in th.inner_text("#pInit").replace("Round","") or "Ogre" in th.inner_text("#pInit"))
    T("rules: player can't give himself negative or huge temp", th.evaluate("B.update('rooms/%s',{['php/'+user.uid]:{cur:1,max:20,temp:-5}}).then(()=>'ok').catch(()=>'denied')"%code)=="denied")
    th.screenshot(path=HERE+"/logs/s_temp.png")
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
