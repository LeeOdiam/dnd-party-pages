import os, sys, time, re, collections, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE
import harness
can_read=lambda p, path: p.evaluate("p => B.get(p).then(() => 'read').catch(() => 'denied')", path)
member=lambda name, status="in": {"name": name, "emoji": "🧙", "color": "#7c5cff", "photo": False, "status": status, "joined": 1}
photo=lambda n: "data:image/jpeg;base64," + "A" * (n - 23)
def hook_toasts(p):
    p.evaluate("""() => { window._toasts = []; const t = document.querySelector('#toast');
      new MutationObserver(() => _toasts.push(t.textContent)).observe(t, {childList: true, characterData: true, subtree: true}); }""")

# ---------- the owner removes the DM: no DM rights left ----------
code, P = make_room("dnd5e", gm="Mira", players=("Thorin",), phase="lobby")
own, mi = P["Ollie"], P["Mira"]
seed({"secrets/%s/notes/n1" % code: {"round": 1, "text": "Ambush"}, "rooms/%s/meta/locked" % code: True}); sync()
T("DM reads the DM-only data", can_read(mi, "secrets/" + code) == "read")
btn = own.locator("#lMembers .item", has_text="Mira").locator("button[title=Remove]")
btn.click(); btn.click(); sync()
T("removing the DM clears meta/dm", own.evaluate("S.meta.dm") is None)
T("removed DM is sent home", mi.is_visible("#home"))
T("removed DM can't read the DM-only data", can_read(mi, "secrets/" + code) == "denied")
T("removed DM can't put herself back in the locked room", tryw(mi, "rooms/" + code, {"members/" + mi.uid: member("Mira")}) == "denied")
T("removed DM can still ask to join (pending)", tryw(mi, "rooms/" + code, {"members/" + mi.uid: member("Mira", "pending")}) == "ALLOWED")
close_pages()

# ---------- the DM leaves: meta/dm still names her, but it gives her nothing ----------
code, P = make_room("dnd5e", gm="Mira", players=("Thorin",))
own, mi, th = P["Ollie"], P["Mira"], P["Thorin"]
seed({"secrets/%s/notes/n1" % code: {"round": 1, "text": "Ambush"}}); sync()
mi.evaluate("leaveVoluntarily()"); sync()
T("the DM left the campaign", not own.evaluate("members()['%s']" % mi.uid))
T("departed DM can't read the DM-only data", can_read(mi, "secrets/" + code) == "denied")
T("departed DM can't remove a player", tryw(mi, "rooms/" + code, {"members/" + th.uid: None}) == "denied")
T("owner is told to choose a new DM", "Choose a new DM" in own.inner_text("#player [data-ownercard]"))

# ---------- photos and presence: only for people in the room ----------
st = page("stranger", storage={"fake.auth": {"uid": "STRANGER1", "anon": True}})
T("stranger can't add a photo to the room", tryw(st, "rooms/" + code, {"photos/STRANGER1": photo(500)}) == "denied")
T("stranger can't mark themselves present", tryw(st, "rooms/" + code, {"presence/STRANGER1": True}) == "denied")
T("stranger can't write someone else's presence", tryw(st, "rooms/" + code, {"presence/" + th.uid: True}) == "denied")
T("member can set their photo", tryw(th, "rooms/" + code, {"photos/" + th.uid: photo(15000)}) == "ALLOWED")
T("photos over 20,000 characters are refused", tryw(th, "rooms/" + code, {"photos/" + th.uid: photo(25000)}) == "denied")
T("member can mark themselves present", tryw(th, "rooms/" + code, {"presence/" + th.uid: True}) == "ALLOWED")
T("anyone can remove their own presence", tryw(st, "rooms/" + code, {"presence/STRANGER1": None}) == "ALLOWED")
# joining with a photo writes the member and the photo together: still allowed (locked room: as pending)
own.evaluate("W({'meta/locked': true})"); sync()
st.evaluate("app.draftAvatar = {type: 'photo', data: 'data:image/jpeg;base64,' + 'A'.repeat(4000)}")
st.click("#btnJoin"); st.fill("#joinCode", code); st.fill("#joinName", "Stray"); st.click("#btnDoJoin"); sync()
T("joining with a photo still works", st.is_visible("#lobby") and own.evaluate("!!(R().photos||{})['STRANGER1']"))
T("…and the newcomer's presence shows", own.evaluate("!!(R().presence||{})['STRANGER1']"))
# leaving deletes the member and the photo together: still allowed
own.evaluate("W({'meta/locked': false})"); sync()
tryw(th, "rooms/" + code, {"photos/" + th.uid: photo(3000), "members/" + th.uid + "/photo": True}); sync()
th.evaluate("leaveVoluntarily()"); sync()
T("leaving with a photo removes member and photo", own.evaluate("!members()['%s'] && !(R().photos||{})['%s']" % (th.uid, th.uid)))
close_pages()

# ---------- deleting a room ----------
code, P = make_room("dnd5e", gm="Mira", players=("Thorin",), phase="lobby")
own, th = P["Ollie"], P["Thorin"]
# a refused delete (here: not the owner) says so and stays in the room
hook_toasts(th)
th.evaluate("closeRoom()"); sync()
T("refused delete shows the error", any("Not allowed" in t for t in th.evaluate("_toasts")))
T("…and stays in the room", th.is_visible("#lobby") and "was deleted" not in th.inner_text("#homeMsg"))
T("…which still exists", own.evaluate("c => B.get('rooms/'+c+'/meta').then(v => !!v)", code))
# an owner who is no longer a host (or admin) can still delete their room
seed({"admins/OWNER1": None}); sync()
b = own.locator("#lobby [data-close]"); b.click(); b.click()
until(lambda: own.is_visible("#home")); sync()
T("ex-host's delete works: " + own.inner_text("#homeMsg"), "was deleted" in own.inner_text("#homeMsg"))
T("the room is really gone", own.evaluate("c => B.get('rooms/'+c+'/meta').then(v => v === null)", code))
T("…for everyone", th.is_visible("#home") and "deleted" in th.inner_text("#homeMsg"))
