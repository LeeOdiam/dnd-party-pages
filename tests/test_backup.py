import os, sys, re, json, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, make_room, ans

# ================= 💾 Backup: everything kept on the phone, to a file and back (adding, never overwriting) =================
TMP = tempfile.mkdtemp(prefix="pq-backup-")
def put(p, items):
    p.evaluate("o => { for (const [k, v] of Object.entries(o)) localStorage.setItem(k, JSON.stringify(v)); }", items)
get = lambda p, k: p.evaluate("k => JSON.parse(localStorage.getItem(k))", k)
def open_backup(p):
    p.click("#btnBackup"); until(lambda: p.is_visible("#backupSave"))
def save(p):
    with p.expect_download() as d:
        p.click("#backupSave")
    path = os.path.join(TMP, d.value.suggested_filename)
    d.value.save_as(path)
    return path, json.load(open(path))
def restore_file(p, path):
    p.set_input_files("#backupFile", path); until(lambda: p.is_visible("#backupRestore") or "backup" in p.inner_text("#toast").lower())
def write(name, obj):
    path = os.path.join(TMP, name)
    with open(path, "w") as f: f.write(obj if isinstance(obj, str) else json.dumps(obj))
    return path

vex = {"id": "cvex123", "name": "Vex", "emoji": "🧝", "color": "#7c5cff", "photo": None, "game": "dnd5e",
       "nums": {"level": 5, "hp": 38, "xp": 6500}, "passives": {"perception": 14}, "cur": 30, "room": "123456", "roomName": "Strahd",
       "seeded": "123456", "dead": False, "trk": {"rage": {"n": "Rage", "max": 3, "left": 1, "r": "short1", "o": 100}}}
briar = {"id": "cbriar1", "name": "Briar", "emoji": "🧙", "color": "#7c5cff", "photo": None, "game": "daggerheart", "nums": {"level": 2}, "passives": {}, "room": None, "dead": False}
goblin = {"id": "mine:goblin-chief", "name": "Goblin Chief", "meta": "⭐ My monster · HP 3d6+2", "tags": "mine my", "fill": {"hp": "3d6+2", "bonus": 3}}
enc = {"name": "Crypt", "groups": [{"name": "Skeleton", "count": 4, "hp": "13", "bonus": 2}]}

# ---------- saving ----------
pat = page("Pat", storage={"fake.auth": {"uid": "PAT1", "anon": True}})
put(pat, {"pq.chars": [vex, briar], "pq.myMonsters.dnd5e": [goblin], "pq.encounters": [enc], "pq.listOrder": "down",
          "pq.diceFab": {"x": 0.5, "y": 0.5}, "pq.char.123456": {"bonus": 3}, "pq.partyLevel.123456": 4})
pat.reload(); sync()
open_backup(pat)
T("💾 Backup on the home screen says what's on this phone", "On this phone: 2 characters, 1 of your monsters and 1 saved encounter" in pat.inner_text("#sheetBody"))
path, data = save(pat)
T("Save downloads party-queue-backup-<date>.json: " + os.path.basename(path), re.match(r"^party-queue-backup-\d{4}-\d{2}-\d{2}\.json$", os.path.basename(path)))
T("…with the characters (trackers and XP too), monsters and encounters", data["app"] == "party-queue" and data["backup"] == 1 and [c["name"] for c in data["chars"]] == ["Vex", "Briar"] and data["chars"][0]["trk"]["rage"]["left"] == 1 and data["chars"][0]["nums"]["xp"] == 6500 and data["monsters"] == {"dnd5e": [goblin]} and data["encounters"] == [enc])
T("…and settings worth moving, not ones about one room or where the dice button sits", data["settings"] == {"pq.listOrder": "down"})
T("the sheet now says when the last backup was", lambda: "Last backup:" in pat.inner_text("#sheetBody"))

# ---------- restoring on another phone ----------
new = page("New", storage={"fake.auth": {"uid": "NEW1", "anon": True}})
mine_vex = {**vex, "name": "Vex (mine)", "room": None, "seeded": None}
put(new, {"pq.chars": [mine_vex], "pq.myMonsters.dnd5e": [goblin], "pq.listOrder": "up"})
new.reload(); sync()
open_backup(new)
restore_file(new, path)
T("choosing the file shows what's in it", lambda: "2 characters, 1 of your monsters and 1 saved encounter" in new.inner_text("#sheetBody .backup-found"))
T("…and that nothing here is changed", "Nothing here is changed or deleted" in new.inner_text("#sheetBody .backup-found"))
new.click("#backupRestore"); sync()
T("Add: what this phone didn't have: %s" % new.inner_text("#toast"), lambda: new.inner_text("#toast") == "📂 Added 1 character and 1 saved encounter (2 already here)")
cs = {c["id"]: c for c in get(new, "pq.chars")}
T("a character already here (same id) is kept as it is", cs["cvex123"]["name"] == "Vex (mine)")
T("Briar is added", cs["cbriar1"]["name"] == "Briar" and cs["cbriar1"]["game"] == "daggerheart")
T("the monster with the same name isn't doubled; the encounter is added", len(get(new, "pq.myMonsters.dnd5e")) == 1 and get(new, "pq.encounters") == [enc])
T("a setting this phone already has stays (list order up)", get(new, "pq.listOrder") == "up")
open_backup(new); restore_file(new, path); new.click("#backupRestore"); sync()
T("restoring again adds nothing", lambda: new.inner_text("#toast") == "Nothing new to add (4 already here)")
new.click("#btnChars"); sync()
T("My characters lists Briar", lambda: "Briar" in new.inner_text("#charList"))
new.click("#mychars [data-home]")

# a character in a room this phone isn't in comes back free
fresh = page("Fresh", storage={"fake.auth": {"uid": "FRESH1", "anon": True}})
open_backup(fresh); restore_file(fresh, path); fresh.click("#backupRestore"); sync()
v = [c for c in get(fresh, "pq.chars") if c["id"] == "cvex123"][0]
T("Vex was in room 123456, which this phone isn't in: free to join a game", v["room"] is None and v["roomName"] is None and v["trk"]["rage"]["left"] == 1)
T("…settings fill in what this phone hasn't set (list order down)", get(fresh, "pq.listOrder") == "down")

# the same phone, after its storage was cleared: the character goes back into its room
code, P = make_room("dnd5e", gm="Mira", players=("Thorin",))
th = P["Thorin"]
until(lambda: th.evaluate("chars().length") == 1)
th.evaluate("showHome()"); sync()
open_backup(th)
path2, d2 = save(th)
th.evaluate("localStorage.removeItem('pq.chars')")
th.click("#sheetClose")
open_backup(th); restore_file(th, path2); th.click("#backupRestore"); sync()
T("restored on the phone that's in its room: still in it", lambda: [(c["name"], c["room"]) for c in get(th, "pq.chars")] == [("Thorin", code)])

# ---------- files that aren't backups ----------
open_backup(fresh)
restore_file(fresh, write("notes.json", {"hello": 1}))
T("a JSON file that isn't a backup is refused", lambda: "isn’t a Party Queue backup file" in fresh.inner_text("#toast") and not fresh.is_visible("#backupRestore"))
restore_file(fresh, write("broken.json", "{not json"))
T("…so is one that isn't JSON", lambda: "isn’t a Party Queue backup" in fresh.inner_text("#toast"))
restore_file(fresh, write("future.json", {"app": "party-queue", "backup": 2}))
T("…and one from a newer app", lambda: "newer version" in fresh.inner_text("#toast"))
bad = {"app": "party-queue", "backup": 1, "chars": [
    {**briar, "id": "cbad1", "game": "chess"},
    {**briar, "id": "../x"},
    {**briar, "id": "cok12", "name": "Odd", "photo": "javascript:alert(1)", "color": "red", "nums": {"level": "5", "hp": 20},
     "trk": {"a": {"n": "A", "max": 2, "left": 5, "r": "long"}, "b": {"n": "B", "max": 2, "left": 1, "r": "weekly"}, "c": {"n": "C", "max": 2, "left": 1, "r": "long"}}, "extra": "x"}],
    "monsters": {"chess": [goblin], "dnd5e": [{"no": "name"}]}, "encounters": [{"name": "x"}], "settings": {"pq2.session": {"code": "1"}, "pq.listOrder": "down"}}
restore_file(fresh, write("odd.json", bad))
T("only what the app itself would make: one character of three", lambda: "This backup" in fresh.inner_text("#sheetBody .backup-found") and fresh.inner_text("#sheetBody .backup-found").split("\n")[1] == "1 character" and "null" not in fresh.inner_text("#sheetBody .backup-found"))
fresh.click("#backupRestore"); sync()
odd = [c for c in get(fresh, "pq.chars") if c["id"] == "cok12"][0]
T("…its bad bits dropped (photo, colour, a text number, bad trackers, unknown fields)", odd["photo"] is None and odd["color"] == "#5b4b8a" and odd["nums"] == {"hp": 20} and list(odd["trk"]) == ["c"] and "extra" not in odd)
T("…and a session isn't restored", get(fresh, "pq2.session") is None)
