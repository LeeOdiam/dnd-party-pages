import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ================= saved characters: My characters, joining with one, one room each, levels =================
def num(p, game, fid, v):
    p.fill("#sheetBody input[data-keep='ce-%s-%s']" % (game, fid), str(v))
def exact(p, sel, name):
    return p.locator(sel + " .item", has=p.locator(".name b", has_text=re.compile("^" + re.escape(name) + "$")))
char = lambda p, name: p.evaluate("n => chars().find(c => c.name === n) || null", name)
def typed(p, text):
    p.fill("#eName", text)
    until(lambda: p.is_visible("#eLookup") and p.locator("#eLookup .lookup-item, #eLookup .lookup-empty").count())

code, P = make_room("dnd5e", gm="Mira", players=("Thorin",), name="Curse of Strahd")
own, dm, th = P["Ollie"], P["Mira"], P["Thorin"]
T("a player already in a room gets a saved character made from it", th.evaluate("chars().map(c => [c.name, c.room, c.game])") == [["Thorin", code, "dnd5e"]])
T("the DM doesn't", dm.evaluate("chars().length") == 0)

# ---------- My characters on the home screen ----------
pat = page("Pat", storage={"fake.auth": {"uid": "PAT1", "anon": True}})
pat.click("#btnChars"); sync()
T("My characters starts empty", "No characters yet" in pat.inner_text("#charList"))
pat.click("#charNew")
pat.fill("#sheetBody input[placeholder='Character name']", "Vex")
for fid, v in [("level", 5), ("hp", 38), ("bonus", 3), ("def", 15), ("perception", 14), ("insight", 11), ("investigation", 12)]:
    num(pat, "dnd5e", fid, v)
T("the sheet says where to find each number on D&D Beyond", "D&D Beyond: Armor Class" in pat.inner_text("#sheetBody") and "D&D Beyond: Senses" in pat.inner_text("#sheetBody"))
pat.click("#sheetBody button:has-text('Create character')"); sync()
row = exact(pat, "#charList", "Vex").inner_text()
T("saved and listed: game, level, free", "D&D 5e · Level 5" in row and "Free to join a game" in row)
pat.click("#charNew"); pat.fill("#sheetBody input[placeholder='Character name']", "Briar")
pat.select_option("#sheetBody select", "daggerheart")
T("each game asks for its own numbers (Daggerheart: Evasion, HP slots)", "Evasion" in pat.inner_text("#sheetBody") and "HP slots" in pat.inner_text("#sheetBody") and "Initiative bonus" not in pat.inner_text("#sheetBody"))
num(pat, "daggerheart", "level", 2); num(pat, "daggerheart", "def", 11)
pat.click("#sheetBody button:has-text('Create character')"); sync()
pat.click("#charNew"); pat.fill("#sheetBody input[placeholder='Character name']", "Bad")
num(pat, "dnd5e", "level", 40); pat.click("#sheetBody button:has-text('Create character')")
T("numbers are checked (level 40 refused)", "from 1 to 20" in pat.inner_text("#toast") and char(pat, "Bad") is None)
pat.click("#sheetClose")
exact(pat, "#charList", "Vex").locator("button[title=Duplicate]").click()
T("duplicate: a free copy, Vex 2", char(pat, "Vex 2") and char(pat, "Vex 2")["nums"]["level"] == 5 and char(pat, "Vex 2")["room"] is None)

# ---------- joining a room as one of them ----------
pat.click("#mychars [data-home]"); pat.click("#btnJoin"); pat.fill("#joinCode", code)
until(lambda: "Vex" in pat.inner_text("#joinChars"))
T("joining offers only characters for the room's game", "Vex" in pat.inner_text("#joinChars") and "Briar" not in pat.inner_text("#joinChars"))
exact(pat, "#joinChars", "Vex").locator("button", has_text="Choose").click()
T("choosing one hides the name and picture boxes", not pat.is_visible("#joinName") and "Chosen" in pat.inner_text("#joinChars"))
pat.click("#btnDoJoin"); sync()
T("joined as Vex", "Vex" in pat.inner_text("#pMe"))
T("…with its HP, level and AC", dm.evaluate("[phpOf('PAT1'), stat('PAT1','level',null), stat('PAT1','ac',null)]") == [{"cur": 38, "max": 38}, 5, 15])
T("…its passives (privately)", dm.evaluate("passiveOf('PAT1','perception')") == 14)
T("…and its initiative bonus", pat.input_value("#pBonus") == "3")
T("the list says where Vex is", char(pat, "Vex")["room"] == code and char(pat, "Vex")["roomName"] == "Curse of Strahd")
T("the DM sees Pat's level", "Level 5" in dm.inner_text("#dPlayers"))
# changes in the room are saved back to the character
pat.fill("#pStatus input[placeholder=Amount]", "10"); pat.click("#pStatus button:has-text('Damage')"); sync()
pat.locator("#pStatus .counter", has_text="Level").locator("button", has_text="+").click(); sync()
T("HP and level changes are saved to the character", lambda: [char(pat, "Vex").get("cur"), char(pat, "Vex")["nums"]["level"]] == [28, 6])
pat.click("#player [data-leave]"); sync(); pat.click("#btnChars"); sync()
T("a character in a game is changed in the game (Open, no ✎)", "Open" in exact(pat, "#charList", "Vex").inner_text() and exact(pat, "#charList", "Vex").locator("button", has_text="✎").count() == 0)
pat.click("#mychars [data-home]"); pat.click("#myRooms .myroom"); sync()

# ---------- the DM's difficulty uses the players' levels ----------
typed(dm, "goblin w"); dm.locator("#eLookup .lookup-item").first.click(); dm.click("#eAdd"); sync()
T("difficulty at the players' level (6): " + dm.inner_text("#dDiff"), lambda: "level 6" in dm.inner_text("#dDiff") and "from the players" in dm.inner_text("#dDiff"))
ans["Mira"] = ["3"]; dm.click("#dDiff"); sync()
T("the DM can set it: " + dm.inner_text("#dDiff"), "level 3" in dm.inner_text("#dDiff"))
ans["Mira"] = [""]; dm.click("#dDiff"); sync()
T("…and clear it back to the players'", "level 6" in dm.inner_text("#dDiff"))

# ---------- one room per character ----------
code2, P2 = make_room("dnd5e", gm="Mira", players=(), name="Tomb")
pat.click("#player [data-leave]"); sync()
pat.click("#btnJoin"); pat.fill("#joinCode", code2)
until(lambda: "Vex" in pat.inner_text("#joinChars"))
exact(pat, "#joinChars", "Vex").locator("button", has_text="Choose").click()
T("a character already in a room can't join another", "Vex is already in Curse of Strahd" in pat.inner_text("#sheetBody") and "one room at a time" in pat.inner_text("#sheetBody"))
pat.click("#sheetBody button:has-text('Duplicate')"); sync()
T("…but a copy can: Vex 3 is chosen", "Chosen" in exact(pat, "#joinChars", "Vex 3").inner_text())
pat.click("#btnDoJoin"); sync()
T("joined the second room as Vex 3, at Vex's level", "Vex 3" in pat.inner_text("#pMe") and P2["Mira"].evaluate("stat('PAT1','level',null)") == 6)
T("Vex is still in the first room", char(pat, "Vex")["room"] == code and char(pat, "Vex 3")["room"] == code2)

# ---------- dying: choose another ----------
pat.fill("#pStatus input[placeholder=Amount]", "200"); pat.click("#pStatus button:has-text('Damage')"); sync()
T("Vex 3 died", "died" in pat.inner_text("#pStatus"))
pat.click("#pStatus button:has-text('Choose another character')"); sync()
T("the choice offers a new one and your others", "Make a new character" in pat.inner_text("#sheetBody") and "Vex 2" in pat.inner_text("#sheetBody") and "Briar" not in pat.inner_text("#sheetBody"))
exact(pat, "#sheetBody", "Vex 2").locator("button", has_text="Choose").click(); sync()
T("now playing Vex 2, with its own HP", "Vex 2" in pat.inner_text("#pMe") and "38 / 38" in pat.inner_text("#pStatus") and "died" not in pat.inner_text("#pStatus"))
T("Vex 3 stays in the list, freed and marked dead", char(pat, "Vex 3")["room"] is None and char(pat, "Vex 3")["dead"] is True and char(pat, "Vex 2")["room"] == code2)

# ---------- leaving, removal and deleting a room free the character ----------
pat.evaluate("leaveVoluntarily()"); sync()
T("leaving frees Vex 2", char(pat, "Vex 2")["room"] is None)
dm.evaluate("kick('PAT1')"); sync()
pat.evaluate("showHome()"); sync()
T("being removed frees Vex", lambda: char(pat, "Vex")["room"] is None)
own.evaluate("closeRoom()"); sync()
T("the room being deleted frees Thorin", lambda: char(th, "Thorin")["room"] is None)

# ---------- just a name and picture ----------
dee = page("Dee", storage={"fake.auth": {"uid": "DEE1", "anon": True}})
dee.click("#btnJoin"); dee.fill("#joinCode", code2); dee.fill("#joinName", "Dee"); dee.click("#btnDoJoin"); sync()
T("joining as just a name and picture makes no character", "Dee" in dee.inner_text("#pMe") and dee.evaluate("chars().length") == 0)
dee.reload(); dee.wait_for_function("window.PQ_FAKE && PQ_FAKE.connected() && document.querySelector('#player').offsetParent"); sync()
T("…not even later", dee.evaluate("chars().length") == 0)
