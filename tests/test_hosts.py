import os
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.dirname(HERE)
import subprocess, time, sys, re
from playwright.sync_api import sync_playwright
db = subprocess.Popen(["node",HERE+"/fakedb.js",ROOT+"/database.rules.json",HERE+"/seed.json"],stdout=open(HERE+"/logs/t_hosts.log","w"),stderr=subprocess.STDOUT)
web = subprocess.Popen([sys.executable,"-m","http.server","8081","--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(2); URL="http://127.0.0.1:8081/index.html"; FAKE=open(HERE+"/fakeclient.js").read(); errs=[]
def page(b,n):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=2); c.add_init_script(FAKE)
    c.grant_permissions(["clipboard-read","clipboard-write"])
    p=c.new_page(); p.on("pageerror",lambda e: errs.append(n+": "+str(e))); p.goto(URL); time.sleep(.6); return p
def T(l,c): print(("PASS " if c else "FAIL ")+l)
vis=lambda p: [s for s in ["home","login","join","lobby","hosts","player","dm"] if p.is_visible("#"+s)]
def signup(p, email, pw="secret9"):
    p.click("#btnHost"); time.sleep(.3); p.click("#btnLoginMode"); p.fill("#loginEmail",email); p.fill("#loginPw",pw); p.click("#btnLogin"); time.sleep(1)
def tryw(p, path, upd): return p.evaluate("([p,u])=>B.update(p,u).then(()=>'ALLOWED').catch(()=>'denied')", [path, upd])
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path="/usr/bin/google-chrome",args=["--no-sandbox","--no-proxy-server"])
    adm=page(b,"admin")
    adm.click("#btnHost"); adm.fill("#loginEmail","owner@test.com"); adm.fill("#loginPw","secret1"); adm.click("#btnLogin"); time.sleep(1.2)
    T("admin goes straight to room setup", vis(adm)==["join"])
    adm.click("#join [data-home]"); time.sleep(.6)
    T("home shows 'Signed in as admin' + Manage hosts", "as admin" in adm.inner_text("#ownerLine") and adm.is_visible("#btnHosts"))
    adm.click("#btnHosts"); time.sleep(.6)
    adm.fill("#invLabel","Sam"); adm.click("#btnInvite"); time.sleep(1)
    code=adm.inner_text("#invNew .roomcode").strip()
    T("invite code created: "+code, re.fullmatch(r"[A-Z2-9]{8}", code) is not None and "Sam" in adm.inner_text("#invList"))
    adm.click("#invNew button:has-text('Send invite')"); time.sleep(.5)
    clip=adm.evaluate("navigator.clipboard.readText()")
    T("invite message includes code + steps", code in clip and "Create an account" in clip)
    # --- Sam signs up and redeems ---
    sam=page(b,"sam"); signup(sam,"sam@test.com")
    T("new account without invite sees code box", sam.is_visible("#redeemCard"))
    T("new account can't create a room via rules", tryw(sam,"rooms/123456/meta",{"owner":sam.evaluate("user.uid"),"phase":"lobby","locked":False,"created":1})=="denied")
    sam.fill("#inviteCode","WRONG234"); sam.click("#btnRedeem"); time.sleep(.8)
    T("wrong code rejected", "isn’t valid" in sam.inner_text("#loginStatus"))
    sam.fill("#inviteCode",code.lower()); sam.click("#btnRedeem"); time.sleep(1.2)
    T("Sam redeems (lowercase ok) -> room setup", vis(sam)==["join"])
    T("invite used up (gone from admin list)", code not in adm.inner_text("#invList"))
    T("admin sees Sam as host", "sam@test.com" in adm.inner_text("#hostList"))
    sam.fill("#joinName","Sam"); sam.click("#btnDoJoin"); time.sleep(1.5)
    T("Sam (host) creates a room", vis(sam)==["lobby"] and re.fullmatch(r"\d{6}", sam.inner_text("#lCode")) is not None)
    # --- Sam can't grant ---
    sam.click("#lobby [data-leave]"); time.sleep(1)
    T("host has no Manage hosts button", not sam.is_visible("#btnHosts") and "as host" in sam.inner_text("#ownerLine"))
    T("host can't create invites (rules)", tryw(sam,"",{"invites/ABCDEFGH":{"by":sam.evaluate("user.uid"),"created":1}})=="denied")
    T("host can't read invite list", sam.evaluate("B.get('invites').then(()=>'read').catch(()=>'denied')")=="denied")
    # --- reuse + other cheats ---
    eve=page(b,"eve"); signup(eve,"eve@test.com")
    eve.fill("#inviteCode",code); eve.click("#btnRedeem"); time.sleep(.8)
    T("used code can't be reused", "isn’t valid" in eve.inner_text("#loginStatus"))
    eve_uid=eve.evaluate("user.uid")
    T("can't add yourself as host without an invite", tryw(eve,"",{"hosts/"+eve_uid:{"email":"x","at":1}})=="denied")
    T("can't make someone else a host", tryw(sam,"",{"hosts/"+eve_uid:{"email":"x","at":1}})=="denied")
    adm.fill("#invLabel","Jo"); adm.click("#btnInvite"); time.sleep(.8); code2=adm.inner_text("#invNew .roomcode").strip()
    T("can't delete someone's invite without redeeming it", tryw(eve,"",{"invites/"+code2:None})=="denied")
    T("can't redeem an invite for another account", tryw(eve,"",{"hosts/OTHERUID":{"email":"x","invite":code2,"at":{".sv":"timestamp"}},"invites/"+code2:None})=="denied")
    T("can't redeem without using up the invite", tryw(eve,"",{"hosts/"+eve_uid:{"email":"x","invite":code2,"at":{".sv":"timestamp"}}})=="denied")
    # expired invite: plant an 8-day-old invite as admin
    adm.evaluate("B.set('invites/OLDCODE2',{by:user.uid,created:Date.now()-8*86400000})"); time.sleep(.3)
    T("expired invites can't be used", tryw(eve,"",{"hosts/"+eve_uid:{"email":"x","invite":"OLDCODE2","at":{".sv":"timestamp"}},"invites/OLDCODE2":None})=="denied")
    time.sleep(.8); T("expired invite auto-deleted from admin list", "OLDCODE2" not in adm.inner_text("#invList"))
    # cancel + remove
    adm.locator("#invList .item", has_text=code2).locator("button[title='Cancel invite']").click(); adm.locator("#invList .item", has_text=code2).locator("button[title='Cancel invite']").click(); time.sleep(.8)
    T("admin cancels invite", code2 not in adm.inner_text("#invList"))
    adm.locator("#hostList .item", has_text="sam@test.com").locator("button").click(); adm.locator("#hostList .item", has_text="sam@test.com").locator("button").click(); time.sleep(.8)
    T("admin removes Sam as host", "sam@test.com" not in adm.inner_text("#hostList"))
    T("Sam can no longer create rooms", tryw(sam,"rooms/654321/meta",{"owner":sam.evaluate("user.uid"),"phase":"lobby","locked":False,"created":1})=="denied")
    # forgot password + duplicate account
    x=page(b,"x"); x.click("#btnHost"); x.click("#btnForgot"); time.sleep(.3)
    T("forgot password asks for email first", "Type your email" in x.inner_text("#loginStatus"))
    x.click("#btnLoginMode"); x.fill("#loginEmail","sam@test.com"); x.fill("#loginPw","whatever1"); x.click("#btnLogin"); time.sleep(.8)
    T("duplicate sign-up explained: "+x.inner_text("#loginStatus")[:50], "already has an account" in x.inner_text("#loginStatus"))
    adm.fill("#invLabel","Kim"); adm.click("#btnInvite"); time.sleep(.8)
    adm.screenshot(path=HERE+"/logs/s_hosts.png", full_page=True)
    print("PAGE ERRORS:", errs)
finally: db.terminate(); web.terminate()
