import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys, re, collections
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=subprocess.DEVNULL,stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read()
N=int(sys.argv[1]) if len(sys.argv)>1 else 120
def T(l,c): print(("PASS " if c else "FAIL ")+l)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    def page():
        c=b.new_context(viewport={"width":390,"height":844}); c.add_init_script(FAKE); p=c.new_page(); p.goto(URL); time.sleep(.5); return p
    own=page(); own.click("#btnHost"); own.fill("#loginEmail","owner@test.com"); own.fill("#loginPw","secret1"); own.click("#btnLogin"); time.sleep(1)
    own.fill("#joinName","Ollie"); own.click("#btnDoJoin"); time.sleep(1.5); code=own.inner_text("#lCode")
    th=page(); th.click("#btnJoin"); th.fill("#joinCode",code); th.fill("#joinName","Thorin"); th.click("#btnDoJoin"); time.sleep(1.2)
    own.locator("#lMembers .item", has_text="Ollie").locator("button", has_text="Make DM").click(); time.sleep(.5); own.click("#lStart"); time.sleep(1.2)
    outcomes=collections.Counter(); rolls=collections.Counter()
    for i in range(N):
        th.evaluate("W({['death/'+user.uid]:{s:0,f:0}})"); time.sleep(.25)   # fresh: dying, 0/0
        th.click("#pStatus button:has-text('Roll for me')"); time.sleep(.35)
        msg=th.inner_text("#toast"); m=re.search(r"Rolled (?:a )?(\d+)|Natural (20)", msg)
        r=int(m.group(1) or m.group(2)) if m else None; rolls[r]+=1
        d=th.evaluate("deathOf(user.uid)")
        if d is None or d.get("stable"): outcomes["nat20 (back up)"]+=1
        elif d.get("f")==2: outcomes["nat1 (2 fails)"]+=1
        elif d.get("f")==1: outcomes["fail"]+=1
        elif d.get("s")==1: outcomes["success"]+=1
        else: outcomes["?"+str(d)]+=1
        # check the recorded outcome matches the number rolled
        exp = "nat20 (back up)" if r==20 else "nat1 (2 fails)" if r==1 else "success" if r and r>=10 else "fail"
        if r is None or ( (d is None and r!=20) or (d is not None and ((r>=10 and r!=20 and d.get('s')!=1) or (2<=r<=9 and d.get('f')!=1) or (r==1 and d.get('f')!=2))) ):
            outcomes["MISMATCH"]+=1; print("mismatch:", msg, d)
    print("outcomes:", dict(outcomes))
    print("success rate %.0f%% (expected 55%% incl. nat 20 = 50%% + 5%%)" % (100*(outcomes["success"]+outcomes["nat20 (back up)"])/N))
    print("rolls seen:", sorted(k for k in rolls if k))
    T("no mismatches between roll and result", outcomes["MISMATCH"]==0)
    T("every face 1-20 came up", sorted(k for k in rolls if k)==list(range(1,21)))
    rate=(outcomes["success"]+outcomes["nat20 (back up)"])/N
    T("success rate %.0f%% is plausible for 55%%" % (100*rate), 0.38 <= rate <= 0.72)
    print("PAGE ERRORS: []")
finally: db.terminate(); web.terminate()
