import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ================= the DM's HP box for an enemy: buttons, not typing =================
def add(p, query, name, ed=None):
    p.fill("#eName", query)
    until(lambda: p.locator("#eLookup .lookup-item").count())
    if ed: p.click("#eLookup .lookup-foot button:text-is('%s')" % ed); until(lambda: p.locator("#eLookup .lookup-item").count())
    p.locator("#eLookup .lookup-item", has=p.locator(".lookup-name", has_text=re.compile("^" + re.escape(name) + "( |$)"))).first.click()
    p.click("#eAdd"); sync()
row = lambda p, n: p.locator("#dInit .item", has_text=n).first
hp = lambda p, n: tuple(map(int, re.search(r"(-?\d+) / (\d+)", row(p, n).inner_text()).groups()))
def open_hp(p, n):
    row(p, n).locator("button.hp").click(); sync()
    try: p.wait_for_function("document.activeElement && document.activeElement.matches('#sheetBody .hpamt')", timeout=2000)
    except Exception: pass
def press(p, amount, button):
    p.fill("#sheetBody .hpamt", str(amount)); p.click("#sheetBody button:has-text('%s')" % button); sync()

code, P = make_room(gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]

# no HP yet: set it
dm.fill("#eName", "Ogre"); dm.fill("#eRoll", "8"); dm.click("#eAdd"); sync()
open_hp(dm, "Ogre")
T("an enemy without HP: the box says so and offers to set it", lambda: "No HP set yet" in dm.inner_text("#sheetBody") and dm.is_visible("#sheetBody button:has-text('Set HP')"))
press(dm, 40, "Set HP")
T("Set HP: 40 / 40, and the box closes", hp(dm, "Ogre") == (40, 40) and not dm.is_visible("#sheet"))

# the buttons
open_hp(dm, "Ogre")
T("the box shows where it stands", lambda: "40 / 40 HP" in dm.inner_text("#sheetBody") and "Ogre" in dm.text_content("#sheetTitle"))
press(dm, 7, "Damage")
T("💥 Damage 7: 33", hp(dm, "Ogre") == (33, 40))
open_hp(dm, "Ogre"); press(dm, 5, "Heal")
T("💚 Heal 5: 38", hp(dm, "Ogre") == (38, 40))
open_hp(dm, "Ogre"); press(dm, 99, "Heal")
T("healing stops at max", hp(dm, "Ogre") == (40, 40))
open_hp(dm, "Ogre"); press(dm, 6, "Temp")
T("🛡️ Temp 6", "+6" in row(dm, "Ogre").inner_text())
open_hp(dm, "Ogre"); press(dm, 10, "Damage")
T("damage takes temp HP first: 36", hp(dm, "Ogre") == (36, 40) and "🛡️" not in row(dm, "Ogre").inner_text())
open_hp(dm, "Ogre"); press(dm, 50, "Max HP")
T("Max HP 50", hp(dm, "Ogre") == (36, 50))
open_hp(dm, "Ogre"); press(dm, 20, "Set to")
T("= Set to 20", hp(dm, "Ogre") == (20, 50))
open_hp(dm, "Ogre")
dm.click("#sheetBody button:has-text('Damage')"); sync()
T("no amount: it asks for one and stays open", "Enter an amount" in dm.inner_text("#toast") and dm.is_visible("#sheet"))
dm.fill("#sheetBody .hpamt", "3"); dm.press("#sheetBody .hpamt", "Enter"); sync()
T("Enter in the amount box is damage", hp(dm, "Ogre") == (17, 50))
open_hp(dm, "Ogre"); dm.fill("#sheetBody input.hpcmd", "+3"); dm.press("#sheetBody input.hpcmd", "Enter"); sync()
T("the typed commands still work too", hp(dm, "Ogre") == (20, 50))
open_hp(dm, "Ogre"); press(dm, 20, "Damage")
T("down at 0: the log says so", lambda: any("Ogre is down" in l["m"] for l in dm.evaluate("Object.values(R().log||{})")))
dm.click("#dUndoBtn"); sync()
T("and Undo puts it back", hp(dm, "Ogre") == (20, 50))
T("players never see the box or the numbers", th.locator("#pInit button.hp").count() == 0 and "/ 50" not in th.inner_text("#pInit"))

# damage types: the monster's defenses, a preview, magic weapons
add(dm, "skeleton", "Skeleton", ed="2014")
enemy_hp(dm, row(dm, "Skeleton"), "=20")
open_hp(dm, "Skeleton")
T("the box lists its defenses", lambda: "Immune: poison" in dm.inner_text("#sheetBody") and "Vulnerable: bludgeoning" in dm.inner_text("#sheetBody"))
dm.select_option("#sheetBody select", "bludgeoning"); dm.fill("#sheetBody .hpamt", "4")
T("picking a type shows what will happen", lambda: "Vulnerable to bludgeoning: 4 → 8" in dm.inner_text("#sheetBody .hppreview"))
dm.click("#sheetBody button:has-text('Damage')"); sync()
T("4 bludgeoning: 8 damage", hp(dm, "Skeleton")[0] == 12)
open_hp(dm, "Skeleton")
T("the type is remembered for this enemy", dm.input_value("#sheetBody select") == "bludgeoning")
dm.select_option("#sheetBody select", "poison"); press(dm, 9, "Damage")
T("poison: immune, no damage", hp(dm, "Skeleton")[0] == 12)
add(dm, "lich", "Lich", ed="2014")
enemy_hp(dm, row(dm, "Lich"), "=100")
open_hp(dm, "Lich")
dm.select_option("#sheetBody select", "slashing"); press(dm, 10, "Damage")
T("a lich ignores ordinary slashing", hp(dm, "Lich")[0] == 100)
open_hp(dm, "Lich")
T("the box offers a 'magic weapon' tick", dm.is_visible("#sheetBody label:has-text('magic weapon')"))
dm.select_option("#sheetBody select", "slashing"); dm.check("#sheetBody label:has-text('magic weapon') input"); press(dm, 10, "Damage")
T("with a magic weapon it gets through", hp(dm, "Lich")[0] == 90)
close_pages()

# Daggerheart: thresholds in the box
code, P = make_room("daggerheart", gm="Mira", players=("Thorin",))
dm = P["Mira"]
dm.fill("#eName", "Bandit"); dm.fill("#eHP", "6"); dm.click("#eAdd"); sync()
open_hp(dm, "Bandit")
dm.fill("#sheetBody input[placeholder^=Major]", "7"); dm.fill("#sheetBody input[placeholder^=Severe]", "14"); dm.click("#sheetBody button:text-is('Set')"); sync()
T("dh: thresholds set from the box", dm.evaluate("Object.values(S.hp)[0]") == {"cur": 6, "max": 6, "major": 7, "severe": 14})
open_hp(dm, "Bandit")
T("dh: the box shows them", lambda: "Thresholds 7 / 14" in dm.inner_text("#sheetBody"))
T("dh: threshold boxes come filled in", dm.input_value("#sheetBody input[placeholder^=Major]") == "7" and dm.input_value("#sheetBody input[placeholder^=Severe]") == "14")
dm.fill("#sheetBody .hpamt", "9")
T("dh: typing 9 previews the marks", lambda: "9 damage: marks 2 HP" in dm.inner_text("#sheetBody .hppreview"))
press(dm, 15, "Damage")
T("dh: 15 damage (Severe) marks 3 HP", hp(dm, "Bandit") == (3, 6))
close_pages()

# Vampire: superficial damage, halved
code, P = make_room("vtm5", gm="Mira", players=("Thorin",))
dm = P["Mira"]
dm.fill("#eName", "Thug"); dm.fill("#eHP", "6"); dm.click("#eAdd"); sync()
open_hp(dm, "Thug")
T("vtm: the box says Health", lambda: "6 / 6 Health" in dm.inner_text("#sheetBody"))
press(dm, 5, "Superficial")
T("vtm: 5 superficial is halved to 3", hp(dm, "Thug") == (3, 6))
