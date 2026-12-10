import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ================= the monster lookup on the DM's add-enemy form =================
names = lambda p: p.locator("#eLookup .lookup-name").all_inner_texts()
def typed(p, text):
    p.fill("#eName", text)
    until(lambda: p.is_visible("#eLookup") and p.locator("#eLookup .lookup-item, #eLookup .lookup-empty").count())
def choose(p, name):
    p.locator("#eLookup .lookup-item", has=p.locator(".lookup-name", has_text=re.compile("^" + re.escape(name) + "( |$)"))).first.click()
val = lambda p, sel: p.input_value(sel)

# ---- D&D 5e ----
code, P = make_room(gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
typed(dm, "skel")
T("5e: typing 'skel' lists the skeletons: %s" % names(dm)[:4], names(dm)[:3] == ["Skeleton", "Minotaur Skeleton", "Warhorse Skeleton"])
T("5e: each row says what it is and what it fills in", "CR ¼" in dm.inner_text("#eLookup") and "HP 2d8+4" in dm.inner_text("#eLookup") and "Init +3" in dm.inner_text("#eLookup"))
T("5e: the list doesn't cover the rest of the form (it opens upwards)", dm.evaluate("$('#eLookup').getBoundingClientRect().bottom <= $('#eName').getBoundingClientRect().top"))
choose(dm, "Warhorse Skeleton")
T("5e: picking fills a name that fits the box", val(dm, "#eName") == "Warhorse Skel.")
T("5e: ... the HP dice, initiative bonus and picture", val(dm, "#eHP") == "3d10+6" and val(dm, "#eBonus") == "1" and val(dm, "#eEmoji") == "💀")
T("5e: the list closes and 'how many' is next", not dm.is_visible("#eLookup") and dm.evaluate("document.activeElement.id") == "eCount")
dm.fill("#eCount", "2"); dm.click("#eAdd"); sync()
hps = [int(m) for m in re.findall(r"(\d+) / \d+", dm.inner_text("#dInit"))]
T("5e: two warhorse skeletons with rolled HP 9-36: %s" % hps, len(hps) == 2 and all(9 <= x <= 36 for x in hps))
T("5e: players see them but not their HP", "Warhorse" in th.inner_text("#pInit") and "/" not in th.inner_text("#pInit"))
T("5e: the form is cleared after adding, picture too", val(dm, "#eName") == "" and val(dm, "#eHP") == "" and val(dm, "#eBonus") == "" and val(dm, "#eEmoji") == "👹")

typed(dm, "skelton")
T("5e: a typo still finds it: %s" % names(dm)[:3], "Skeleton" in names(dm)[:3])
typed(dm, "skeleton horse")
T("5e: words in any order: %s" % names(dm)[:2], names(dm)[:1] == ["Warhorse Skeleton"])
typed(dm, "gobl")
dm.press("#eName", "ArrowDown"); dm.press("#eName", "Enter")
T("5e: arrow keys and Enter pick from the keyboard: %s" % val(dm, "#eName"), val(dm, "#eName") == "Goblin" and val(dm, "#eHP") == "2d6")
typed(dm, "goblin")
T("5e: Goblin (only in the 2014 rules) says so", "2014" in dm.locator("#eLookup .lookup-item").first.inner_text())
dm.press("#eName", "Escape")
T("5e: Escape closes the list", not dm.is_visible("#eLookup"))

# rule set switch: the 2024 skeleton has DEX 16 (+3), the 2014 one DEX 14 (+2)
typed(dm, "skeleton")
T("5e: the 2024 rules by default", "Init +3" in dm.locator("#eLookup .lookup-item").first.inner_text())
dm.click("#eLookup .lookup-foot button:text-is('2014')")
T("5e: switching to the 2014 rules", lambda: "Init +2" in dm.locator("#eLookup .lookup-item").first.inner_text())
choose(dm, "Skeleton")
T("5e: picks the 2014 skeleton", val(dm, "#eBonus") == "2")
T("5e: the choice is remembered on this device", dm.evaluate("store.get('pq.bestiaryEd.dnd5e')") == "2014")
dm.fill("#eName", ""); dm.fill("#eHP", ""); dm.fill("#eBonus", "")

typed(dm, "zzzzqq")
T("5e: no match says so", "No match" in dm.inner_text("#eLookup"))
dm.fill("#eName", "Bob the Ogre"); dm.fill("#eHP", "30"); dm.click("#eAdd"); sync()
T("5e: a name that isn't in the list still works", "Bob the Ogre" in dm.inner_text("#dInit") and "30 / 30" in dm.inner_text("#dInit"))
T("5e: players never get the list", th.locator("#eLookup .lookup-item").count() == 0)
close_pages()

# ---- Daggerheart: HP, damage thresholds and Relentless ----
code, P = make_room("daggerheart", gm="Mira", players=("Thorin",))
dm = P["Mira"]
typed(dm, "acid burr")
T("dh: Acid Burrower is offered: %s" % names(dm)[:1], names(dm)[:1] == ["Acid Burrower"])
T("dh: its row shows tier, thresholds and Relentless", "Tier 1 Solo" in dm.inner_text("#eLookup") and "8/15" in dm.inner_text("#eLookup") and "Relentless 3" in dm.inner_text("#eLookup"))
choose(dm, "Acid Burrower")
T("dh: fills HP 8 and Relentless 3", val(dm, "#eHP") == "8" and val(dm, "#eRel") == "3")
dm.click("#eAdd"); sync()
hp = dm.evaluate("Object.values(S.hp||{})[0]")
T("dh: the enemy gets its damage thresholds: %s" % hp, hp == {"cur": 8, "max": 8, "major": 8, "severe": 15})
T("dh: and Relentless", dm.evaluate("Object.values(R().init.enemies)[0].rel") == 3)
ans["Mira"] = ["9"]; dm.locator("#dInit .item", has_text="Acid Burrower").locator("button.hp").click(); sync()
T("dh: 9 damage (Major) marks 2 HP", "6 / 8" in dm.inner_text("#dInit"))
typed(dm, "skeleton war")
choose(dm, "Skeleton Warrior")
dm.fill("#eHP", "5"); dm.click("#eAdd"); sync()
hp = dm.evaluate("Object.values(S.hp||{}).find(h=>h.max===5)")
T("dh: changing the HP by hand drops the monster's thresholds: %s" % hp, hp == {"cur": 5, "max": 5})
typed(dm, "skeleton dredge")
choose(dm, "Skeleton Dredge")
T("dh: picking another monster clears Relentless it doesn't have", val(dm, "#eRel") == "")
close_pages()

# ---- Call of Cthulhu: DEX goes in the turn-order box ----
code, P = make_room("coc7", gm="Mira", players=("Thorin",))
dm = P["Mira"]
typed(dm, "deep one")
choose(dm, "Deep One")
T("coc: fills DEX 55 and HP 14", val(dm, "#eRoll") == "55" and val(dm, "#eHP") == "14")
dm.click("#eAdd"); sync()
T("coc: the Deep One acts on DEX 55", dm.evaluate("Object.values(R().init.enemies)[0].roll") == 55)
typed(dm, "ghoul")
T("coc: the list says its stats aren't official", "not official" in dm.inner_text("#eLookup .lookup-foot"))
close_pages()

# ---- Cosmere: bosses tick the Boss box ----
code, P = make_room("cosmere", gm="Mira", players=("Thorin",))
dm = P["Mira"]
typed(dm, "shardb")
choose(dm, "Shardbearer")
T("cosmere: a boss ticks Boss", dm.is_checked("#eBoss") and val(dm, "#eHP") == "80")
typed(dm, "bandit")
choose(dm, "Bandit")
T("cosmere: a minion unticks it again", not dm.is_checked("#eBoss") and val(dm, "#eHP") == "6")
close_pages()

# ---- every game has a list, and every entry fills in something usable ----
code, P = make_room(gm="Mira", players=())
dm = P["Mira"]
for g in ["dnd5e", "pf2e", "daggerheart", "coc7", "cpred", "vtm5", "cosmere"]:
    bad = dm.evaluate("""g => loadBestiary(g).then(({data}) => data.list.filter(e =>
        !e.name || !e.fill || (e.short || e.name).length > 16 || !rollHP(String(e.fill.hp)) ||
        (e.fill.bonus != null && cleanRoll(e.fill.bonus) === null) ||
        (e.fill.roll != null && cleanRoll(e.fill.roll) === null) || !ENEMY_EMOJIS.includes(e.fill.emoji) ||
        !e.stats || !Object.keys(e.stats).length
      ).map(e => e.name).concat(data.list.length ? [] : ['(empty)']))""", g)
    T("%s: every entry fits the form (bad: %s)" % (g, bad[:5]), bad == [])
