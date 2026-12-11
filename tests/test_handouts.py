import os, sys, re, json, time, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed

# ================= 📜 handouts: text and a picture, for everyone or some players, kept to open again =================
from PIL import Image
TMP = tempfile.mkdtemp(prefix="pq-ho-")
PIC = os.path.join(TMP, "map.png")
Image.new("RGB", (2000, 1500), (180, 140, 90)).save(PIC)

read = lambda p, path: p.evaluate("p => B.get(p).then(v => JSON.stringify(v)).catch(() => 'denied')", path)
def dump(p):
    return p.evaluate("""() => new Promise(res => { const ws = new WebSocket('ws://127.0.0.1:' + PQ_FAKE_PORT);
      ws.onopen = () => ws.send(JSON.stringify({op: 'dump', id: 1}));
      ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id === 1) { res(m.value); ws.close(); } }; })""")
def new_handout(dm, title, text="", pic=False, to="all", pick=()):
    dm.click("#dHandouts"); until(lambda: dm.is_visible("#hoNew"))
    dm.click("#hoNew"); until(lambda: dm.is_visible("#hoSave"))
    dm.fill("#hoTitle", title)
    if text: dm.fill("#hoText", text)
    if pic:
        dm.set_input_files("#hoFile", PIC); until(lambda: dm.is_visible("#sheetBody .ho-pic img"), timeout=8)
    dm.click("#sheetBody .seg button[data-to='%s']" % to)
    for u in pick: dm.check("#sheetBody input[data-uid='%s']" % u)
    dm.click("#hoSave"); sync()
    dm.click("#sheetClose")
ids = lambda p: p.evaluate("handoutList().map(x => x.v.t)")
idOf = lambda dm, t: dm.evaluate("t => handoutList().find(x => x.v.t === t).id", t)
banner = lambda p: p.inner_text("#pHandout") if p.is_visible("#pHandout") else ""

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
own, dm, th, ga = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"]
T("the DM has 📜 Handouts under the players (every game)", lambda: dm.is_visible("#dHandouts"))
T("players see nothing until there's one", not th.is_visible("#pHandouts") and not th.is_visible("#pHandout"))

# ---------- for everyone, with a picture ----------
th.evaluate("() => { window.__buzz = []; navigator.vibrate = (p) => (window.__buzz.push(p), true); }")
new_handout(dm, "The innkeeper's letter", "Meet me at midnight.\nCome alone.", pic=True)
L = idOf(dm, "The innkeeper's letter")
db = dump(dm)
T("saved outside the room: title, text, a picture, for everyone", db["handouts"][code][L]["t"] == "The innkeeper's letter" and db["handouts"][code][L]["x"] == "Meet me at midnight.\nCome alone." and db["handouts"][code][L]["img"] is True and db["handouts"][code][L]["to"] == "all" and "handouts" not in db["rooms"][code])
T("…the picture shrunk to a JPEG (2000 px wide → 1280)", db["handoutImg"][code][L].startswith("data:image/jpeg;base64,") and dm.evaluate("""d => new Promise(r => { const i = new Image(); i.onload = () => r(i.naturalWidth); i.src = d; })""", db["handoutImg"][code][L]) == 1280)
T("every player gets a banner: %s" % banner(th).split("\n")[0], lambda: banner(th).startswith("📜 New handout: “The innkeeper's letter”") and banner(ga) and banner(own))
T("…and a buzz", lambda: th.evaluate("window.__buzz.length") == 1)
th.click("#pHandoutOpen")
T("Open: the text", lambda: "Meet me at midnight.\nCome alone." in th.inner_text("#sheetBody .ho-text"))
T("…and the picture, fetched when opened", lambda: th.is_visible("#sheetBody .ho-view img.ho-img"), )
th.click("#sheetClose"); sync()
T("opened: the banner goes, the Handouts card keeps it", lambda: not th.is_visible("#pHandout") and th.is_visible("#pHandouts") and "The innkeeper's letter" in th.inner_text("#pHandouts") and "new" not in th.inner_text("#pHandouts .ho-item"))
T("Gale hasn't opened it: marked new", lambda: "new" in ga.inner_text("#pHandouts .ho-item"))
T("the DM's button counts them", lambda: dm.inner_text("#dHandouts") == "📜 Handouts (1)")

# ---------- for some players only ----------
new_handout(dm, "A note for Gale", "The rogue is lying.", to="some", pick=(ga.uid,))
N = idOf(dm, "A note for Gale")
T("only Gale gets it", lambda: "A note for Gale" in banner(ga) and "A note for Gale" not in th.inner_text("#pHandouts") and not th.is_visible("#pHandout"))
T("Thorin can't read it, or its list", read(th, "handouts/%s/%s" % (code, N)) == "denied" and read(th, "hidx/%s/%s" % (code, ga.uid)) == "denied" and read(th, "handouts/" + code) == "denied")
T("Gale can", json.loads(read(ga, "handouts/%s/%s" % (code, N)))["x"] == "The rogue is lying.")
T("the DM's list says who has it", lambda: (dm.click("#dHandouts"), until(lambda: dm.is_visible("#hoNew")), "Shared with Gale" in dm.inner_text("#sheetBody .ho-dm[data-ho='%s']" % N))[-1])
dm.click("#sheetClose")

# ---------- kept for later, then shared ----------
new_handout(dm, "Map of the crypt", to="none")
M = idOf(dm, "Map of the crypt")
T("Not yet: no one sees it", lambda: "Map of the crypt" not in th.inner_text("#pHandouts") and read(th, "handouts/%s/%s" % (code, M)) == "denied")
dm.click("#dHandouts"); until(lambda: dm.is_visible("#hoNew"))
T("…the DM's list says so", "Not shared yet" in dm.inner_text("#sheetBody .ho-dm[data-ho='%s']" % M))
dm.click("#sheetBody .ho-dm[data-ho='%s'] button[title='Change']" % M); until(lambda: dm.is_visible("#hoSave"))
T("✎ opens it with what was there", dm.input_value("#hoTitle") == "Map of the crypt" and dm.inner_text("#hoSave") == "💾 Keep it for later")
dm.click("#sheetBody .seg button[data-to='all']"); dm.click("#hoSave"); sync(); dm.click("#sheetClose")
T("…shared: now everyone has it", lambda: "Map of the crypt" in banner(th) and "Map of the crypt" in th.inner_text("#pHandouts"))

# ---------- changing who has it ----------
dm.click("#dHandouts"); until(lambda: dm.is_visible("#hoNew"))
dm.click("#sheetBody .ho-dm[data-ho='%s'] button[title='Change']" % N); until(lambda: dm.is_visible("#hoSave"))
T("…with its text", dm.input_value("#hoText") == "The rogue is lying.")
dm.uncheck("#sheetBody input[data-uid='%s']" % ga.uid); dm.check("#sheetBody input[data-uid='%s']" % th.uid)
dm.click("#hoSave"); sync(); dm.click("#sheetClose")
T("Gale → Thorin: Gale loses it, Thorin gets it", lambda: "A note for Gale" not in ga.inner_text("#pHandouts") and read(ga, "handouts/%s/%s" % (code, N)) == "denied" and "A note for Gale" in th.inner_text("#pHandouts"))

# ---------- show again, delete ----------
th.click("#pHandouts .ho-item[data-ho='%s']" % L); th.click("#sheetClose")
for x in (M, N):
    th.click("#pHandouts .ho-item[data-ho='%s']" % x); th.click("#sheetClose")
sync()
T("Thorin has read them all", lambda: not th.is_visible("#pHandout"))
dm.click("#dHandouts"); until(lambda: dm.is_visible("#hoNew"))
dm.click("#sheetBody .ho-dm[data-ho='%s'] button[title='Show it to them again']" % L); sync()
T("🔔 Show again: the banner comes back", lambda: "The innkeeper's letter" in banner(th))
dm.click("#sheetBody .ho-dm[data-ho='%s'] button[title='Delete']" % L)
dm.click("#sheetBody .ho-dm[data-ho='%s'] button[title='Delete']" % L); sync()
T("Delete (tap twice): gone for everyone, picture too", lambda: "The innkeeper's letter" not in th.inner_text("#pHandouts") and L not in (dump(dm).get("handoutImg", {}).get(code) or {}))
T("…and from the DM's open list", lambda: dm.locator("#sheetBody .ho-dm[data-ho='%s']" % L).count() == 0)
dm.click("#sheetClose")

# ---------- someone joining later gets the ones for everyone ----------
now = int(time.time() * 1000)
seed({"rooms/%s/members/PIP1" % code: {"name": "Pip", "emoji": "🧙", "color": "#7c5cff", "photo": False, "status": "in", "joined": now}})
pip = page("Pip", storage={"fake.auth": {"uid": "PIP1", "anon": True}, "pq2.session": {"code": code}}); sync()
T("a player who joins later sees the ones for everyone, not the private one", lambda: "Map of the crypt" in pip.inner_text("#pHandouts") and "A note for Gale" not in pip.inner_text("#pHandouts"))

# ---------- the rules ----------
T("players can't write handouts", tryw(th, "handouts/" + code, {"x1": {"t": "Fake", "at": 1, "to": "all"}}) == "denied" and tryw(th, "hidx/" + code, {th.uid + "/" + N: 1}) == "denied")
T("…nor can the owner (not the DM)", tryw(own, "handouts/" + code, {"x1": {"t": "Fake", "at": 1, "to": "all"}}) == "denied")
T("the DM: a title of 1 to 60, text up to 4,000", tryw(dm, "handouts/" + code, {"x1": {"t": "", "at": 1, "to": "all"}}) == "denied" and tryw(dm, "handouts/" + code, {"x1": {"t": "T" * 61, "at": 1, "to": "all"}}) == "denied" and tryw(dm, "handouts/" + code, {"x1": {"t": "T", "x": "y" * 4001, "at": 1, "to": "all"}}) == "denied")
T("…nothing else in it, and 'to' is all, none or players", tryw(dm, "handouts/" + code, {"x1": {"t": "T", "at": 1, "to": "all", "z": 1}}) == "denied" and tryw(dm, "handouts/" + code, {"x1": {"t": "T", "at": 1, "to": "some"}}) == "denied")
T("…a picture is an image data URL", tryw(dm, "handoutImg/" + code, {"x1": "javascript:alert(1)"}) == "denied" and tryw(dm, "handoutImg/" + code, {"x1": "data:image/jpeg;base64,AAAA"}) == "ALLOWED")
tryw(dm, "handoutImg/" + code, {"x1": None})

# ---------- a new phone takes Thorin's spot: his own handouts follow ----------
seed({"rooms/%s/members/NEWPH" % code: {"name": "Thorin", "emoji": "🧙", "color": "#7c5cff", "photo": False, "status": "pending", "joined": now}}); sync()
dm.evaluate("u => approve('NEWPH', u)", th.uid); sync()
db = dump(dm)
T("“Is Thorin”: the note for him now goes to his new phone", db["handouts"][code][N]["to"] == {"NEWPH": True} and N in db["hidx"][code]["NEWPH"] and not (db["hidx"][code].get(th.uid) or {}).get(N))

# ---------- deleting the room deletes them ----------
own.evaluate("closeRoom()"); sync()
db = dump(dm)
T("deleting the room deletes its handouts, pictures and lists", not (db.get("handouts") or {}).get(code) and not (db.get("handoutImg") or {}).get(code) and not (db.get("hidx") or {}).get(code))
