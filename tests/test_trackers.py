import os, sys, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed, ans

# ================= trackers: spell slots and counters on My character, private to the player and the DM =================
trk = lambda p, uid: p.evaluate("u => JSON.parse(JSON.stringify(trackersOf(u)))", uid)
read = lambda p, path: p.evaluate("p => B.get(p).then(v => JSON.stringify(v)).catch(() => 'denied')", path)
line = lambda p, sel, tid: p.locator(sel + " .trk-line[data-id='%s']" % tid)
def pick(p, label):
    p.locator("#sheetBody .trk-picks button", has_text=label).click()
def add(p, sel):
    p.locator(sel + " .trk-head button", has_text="Add").click()
    until(lambda: p.is_visible("#trkSave"))

code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
own, dm, th, ga = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"]
T("My character has a Trackers section", lambda: "🎒 Trackers" in th.inner_text("#pStatus .trk"))
T("…empty, with a hint of what's ready-made", "Spell slots, Heroic Inspiration, Hit Dice" in th.inner_text("#pStatus .trk-empty"))
T("other players don't see someone else's trackers", ga.locator("#pStatus .trk").count() == 1 and ga.evaluate("u => trackersRow(u)", th.uid) is None)

# ---------- ready-made: Rage ----------
add(th, "#pStatus")
T("the Add sheet lists the game's ready-made ones (2024 names in a room with both rules)", lambda: [b for b in th.locator("#sheetBody .trk-picks button").all_inner_texts()] == ["✨ Spell slots", "Heroic Inspiration", "Hit Dice", "Rage", "Focus Points", "Channel Divinity", "Bardic Inspiration", "Wild Shape"])
pick(th, "Rage")
T("picking one fills the form: name, and when it comes back (2024: one after a short rest)", th.input_value("#trkName") == "Rage" and th.input_value("#trkRefill") == "short1")
T("…the refill choices are this game's rests", th.locator("#trkRefill option").all_inner_texts() == ["All back after a long rest", "All back after any rest", "One back after a short rest, all after a long rest", "Hit Dice: back after a long rest (2014: half)", "By hand"])
th.click("#trkSave")
T("how many is needed", lambda: "1 to 99" in th.inner_text("#toast") and trk(th, th.uid) == {})
th.fill("#trkMax", "3"); th.click("#trkSave"); sync()
T("added: full to start", lambda: trk(th, th.uid).get("rage") == {"n": "Rage", "max": 3, "left": 3, "r": "short1", "o": 100})
T("…shown as 3 pips, all filled, tagged ☕1 🌙", lambda: line(th, "#pStatus", "rage").locator(".pip.on").count() == 3 and "☕1 🌙" in line(th, "#pStatus", "rage").inner_text())
line(th, "#pStatus", "rage").locator(".pip").nth(2).click(); sync()
T("tapping a filled pip uses it: 2 left", lambda: trk(th, th.uid)["rage"]["left"] == 2)
line(th, "#pStatus", "rage").locator(".pip").nth(0).click(); sync()
T("tapping the first one uses down to 0", lambda: trk(th, th.uid)["rage"]["left"] == 0)
line(th, "#pStatus", "rage").locator(".pip").nth(1).click(); sync()
T("tapping an empty one fills up to it: 2", lambda: trk(th, th.uid)["rage"]["left"] == 2)

# ---------- Hit Dice: the level by default ----------
for _ in range(4): th.locator("#pStatus .counter", has_text="Level").locator("button", has_text="+").click(); sync()
add(th, "#pStatus"); pick(th, "Hit Dice")
T("Hit Dice: as many as the level (5)", lambda: th.input_value("#trkMax") == "5" and th.input_value("#trkRefill") == "hd")
th.click("#trkSave"); sync()

# ---------- a custom one, over 10: a counter ----------
add(th, "#pStatus")
th.fill("#trkName", "Sorcery Points"); th.fill("#trkMax", "12"); th.select_option("#trkRefill", "long")
th.click("#trkSave"); sync()
sp = [k for k, t in trk(th, th.uid).items() if t["n"] == "Sorcery Points"][0]
T("a tracker of your own: " + sp, re.match(r"^c[a-z0-9]{6}$", sp) and trk(th, th.uid)[sp]["max"] == 12)
T("over 10: a −/+ counter, not pips", lambda: "12 / 12" in line(th, "#pStatus", sp).inner_text() and line(th, "#pStatus", sp).locator(".pip").count() == 0)
line(th, "#pStatus", sp).locator("button", has_text="−").click(); sync()
line(th, "#pStatus", sp).locator("button", has_text="−").click(); sync()
T("− uses one", lambda: trk(th, th.uid)[sp]["left"] == 10)
line(th, "#pStatus", sp).locator("button", has_text="+").click(); line(th, "#pStatus", sp).locator("button", has_text="+").click(); line(th, "#pStatus", sp).locator("button", has_text="+").click(); sync()
T("+ stops at the most", lambda: trk(th, th.uid)[sp]["left"] == 12)

# ---------- changing and deleting ----------
line(th, "#pStatus", sp).locator("button[title^='Change']").click()
until(lambda: th.is_visible("#trkDelete"))
th.fill("#trkName", "Sorcery"); th.fill("#trkMax", "4"); th.click("#trkSave"); sync()
T("✎ renames and resizes (left can't be more than the new most)", lambda: {k: trk(th, th.uid)[sp][k] for k in ("n", "max", "left")} == {"n": "Sorcery", "max": 4, "left": 4})
line(th, "#pStatus", sp).locator("button[title^='Change']").click()
until(lambda: th.is_visible("#trkDelete"))
th.click("#trkDelete"); sync()
T("…and deletes", lambda: sp not in trk(th, th.uid))

# ---------- spell slots ----------
add(th, "#pStatus"); pick(th, "Spell slots")
T("spell slots: how many of each level, 1 to 9", lambda: th.locator("#sheetBody .trk-slotform input").count() == 9)
th.fill("#sheetBody input[data-level='1']", "4"); th.fill("#sheetBody input[data-level='2']", "2")
th.click("#slotsSave"); sync()
T("saved as one tracker per level", lambda: {k: [t["max"], t["left"], t["r"], t.get("g")] for k, t in trk(th, th.uid).items() if k.startswith("s")} == {"s1": [4, 4, "long", "slots"], "s2": [2, 2, "long", "slots"]})
T("shown together as pips, level by level", lambda: "✨ Spell slots" in th.inner_text("#pStatus .trk-slots") and th.locator("#pStatus .trk-slots .pip").count() == 6)
line(th, "#pStatus", "s1").locator(".pip").nth(3).click(); sync()
th.locator("#pStatus .trk-slots button[title='Change spell slots']").click()
until(lambda: th.is_visible("#slotsSave"))
T("✎ shows the counts", th.input_value("#sheetBody input[data-level='1']") == "4")
th.fill("#sheetBody input[data-level='2']", "0"); th.fill("#sheetBody input[data-level='3']", "2"); th.click("#slotsSave"); sync()
T("0 takes a level away; a used slot stays used", lambda: sorted(k for k in trk(th, th.uid) if k.startswith("s")) == ["s1", "s3"] and trk(th, th.uid)["s1"]["left"] == 3)

# ---------- the DM sees and changes them ----------
T("the DM reads every player's trackers", lambda: trk(dm, th.uid).get("rage", {}).get("left") == 2)
dm.locator("#dPlayers .item", has_text="Thorin").locator("button[title^='HP']").click(); sync()
T("…in the player's sheet", lambda: "🎒 Trackers" in dm.inner_text("#sheetBody") and "Rage" in dm.inner_text("#sheetBody"))
line(dm, "#sheetBody", "rage").locator(".pip").nth(2).click(); sync()
T("…and can change them", lambda: trk(th, th.uid)["rage"]["left"] == 3)
dm.click("#sheetClose")

# ---------- private: the security rules ----------
mine = "private/%s/%s" % (code, th.uid)
T("another player can't read them", read(ga, mine + "/trk") == "denied")
T("…or change them", tryw(ga, mine, {"trk/rage/left": 0}) == "denied")
T("the owner (not the DM) can't read them", read(own, mine + "/trk") == "denied")
T("the player can", tryw(th, mine, {"trk/rage/left": 1}) == "ALLOWED")
T("no more left than the most", tryw(th, mine, {"trk/rage/left": 4}) == "denied")
T("1 to 99", tryw(th, mine, {"trk/x1": {"n": "X", "max": 100, "left": 1, "r": "long"}}) == "denied" and tryw(th, mine, {"trk/x1": {"n": "X", "max": 0, "left": 0, "r": "long"}}) == "denied")
T("a name of 1 to 24 letters", tryw(th, mine, {"trk/x1": {"n": "", "max": 1, "left": 1, "r": "long"}}) == "denied" and tryw(th, mine, {"trk/x1": {"n": "x" * 25, "max": 1, "left": 1, "r": "long"}}) == "denied")
T("only the known refills", tryw(th, mine, {"trk/x1": {"n": "X", "max": 1, "left": 1, "r": "weekly"}}) == "denied")
T("nothing else in it", tryw(th, mine, {"trk/x1": {"n": "X", "max": 1, "left": 1, "r": "long", "z": 1}}) == "denied")
T("ids are short lowercase", tryw(th, mine, {"trk/Bad-Id": {"n": "X", "max": 1, "left": 1, "r": "long"}}) == "denied")
T("a good one is fine", tryw(th, mine, {"trk/x1": {"n": "X", "max": 1, "left": 1, "r": "long", "o": 5}}) == "ALLOWED")
tryw(th, mine, {"trk/x1": None}); sync()

# ---------- the 2014 rules: their names ----------
seed({"rooms/%s/meta/edition" % code: "2014"}); sync()
add(th, "#pStatus")
T("2014 rules: Inspiration and Ki; Rage back after a long rest", lambda: "Ki" in th.locator("#sheetBody .trk-picks").inner_text() and "Heroic" not in th.locator("#sheetBody .trk-picks").inner_text())
pick(th, "Rage")
T("…(Rage is already there: its own name, count and refill are kept)", th.input_value("#trkMax") == "3" and th.input_value("#trkRefill") == "short1")
th.click("#sheetClose")

# ---------- trackers go with a saved character ----------
char = lambda p: p.evaluate("u => chars().find(c => c.room === S.code) || null", th.uid)
T("saved to the character", lambda: sorted((char(th) or {}).get("trk", {}).keys()) == ["hd", "rage", "s1", "s3"])
th.click("#pNewChar"); sync()
th.locator("#sheetBody button", has_text="Make a new character").first.click(); sync()
th.fill("#sheetBody input[placeholder='Character name']", "Brom")
th.click("#sheetBody button:has-text('Create character')"); sync()
T("a new character starts with none", lambda: "Brom" in th.inner_text("#pMe") and trk(th, th.uid) == {} and "Spell slots" in th.inner_text("#pStatus .trk-empty"))
th.click("#pNewChar"); sync()
th.locator("#sheetBody .item", has_text="Thorin").locator("button", has_text="Choose").click(); sync()
T("switching back to Thorin brings his trackers back, as they were", lambda: sorted(trk(th, th.uid).keys()) == ["hd", "rage", "s1", "s3"] and trk(th, th.uid)["s1"]["left"] == 3)

# ---------- other games ----------
code2, P2 = make_room("coc7", gm="Keeper", players=("Ada",))
ada = P2["Ada"]
T("every game has trackers (Call of Cthulhu)", lambda: "🎒 Trackers" in ada.inner_text("#pStatus"))
add(ada, "#pStatus")
T("…no ready-made ones, and no rests: by hand only", ada.locator("#sheetBody .trk-picks").count() == 0 and ada.locator("#trkRefill option").all_inner_texts() == ["By hand"])
ada.fill("#trkName", "Sanity checks"); ada.fill("#trkMax", "3"); ada.click("#trkSave"); sync()
T("…added", lambda: list(t["n"] for t in trk(ada, ada.uid).values()) == ["Sanity checks"])

code3, P3 = make_room("pf2e", gm="GM", players=("Kyra",))
ky = P3["Kyra"]
add(ky, "#pStatus")
T("Pathfinder: spell slots by rank (1 to 10) and Focus Points", lambda: ky.locator("#sheetBody .trk-picks button").all_inner_texts() == ["✨ Spell slots", "Focus Points"])
pick(ky, "Spell slots")
T("…ranks", lambda: ky.locator("#sheetBody .trk-slotform input").count() == 10 and "Rank 10" in ky.inner_text("#sheetBody"))
ky.click("#sheetClose")

code4, P4 = make_room("daggerheart", gm="GM", players=("Wren",))
wr = P4["Wren"]
add(wr, "#pStatus")
T("Daggerheart: its own rests' names", lambda: "All back after a long rest" in wr.locator("#trkRefill").inner_text() and "Hit Dice" not in wr.locator("#trkRefill").inner_text())
wr.click("#sheetClose")
