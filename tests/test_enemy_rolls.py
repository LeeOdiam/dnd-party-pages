import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]
def T(l,c): print(("PASS " if c else "FAIL ")+l)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    c=b.new_context(viewport={"width":390,"height":844}); c.add_init_script(FAKE); p=c.new_page(); p.on("pageerror",lambda e: errs.append(str(e))); p.goto(URL); time.sleep(.5)
    p.click("#btnHost"); p.fill("#loginEmail","owner@test.com"); p.fill("#loginPw","secret1"); p.click("#btnLogin"); time.sleep(1)
    p.fill("#joinName","Ollie"); p.click("#btnDoJoin"); time.sleep(1.5)
    p.locator("#lMembers button", has_text="Make DM").click(); time.sleep(.5); p.click("#lStart"); time.sleep(1)
    p.fill("#eName","Goblin"); p.fill("#eBonus","2"); p.fill("#eCount","6"); p.click("#eAdd"); time.sleep(1)
    rolls=[int(x) for x in p.locator("#dInit .roll").all_inner_texts()]
    print("blank init, 6 goblins +2:", rolls, "| toast:", p.inner_text("#toast"))
    T("6 goblins all rolled differently", len(set(rolls))==6); T("rolls in range 3-22", all(3<=r<=22 for r in rolls)); T("listed high to low", rolls==sorted(rolls,reverse=True))
    p.fill("#eName","Orc"); p.fill("#eRoll","10"); p.fill("#eCount","2"); p.click("#eAdd"); time.sleep(1)
    T("typed init gives numbered names", [t for t in p.inner_text("#dInit").split("\n") if "Orc" in t]==["Orc 1","Orc 2"])
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
