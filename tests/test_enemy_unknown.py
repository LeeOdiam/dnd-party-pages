import os, sys, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, ans, errs, URL, FAKE

# ================= "Unknown" enemies: players don't learn what they are =================
row = lambda p, sel, n: p.locator(sel + " .item", has_text=n)
log = lambda p: [l["m"] for l in p.evaluate("Object.values(R().log||{})")]
room_json = lambda p: json.dumps(p.evaluate("R()"), ensure_ascii=False)

code, P = make_room(gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]
dm.fill("#eName", "werewolf human")
until(lambda: dm.locator("#eLookup .lookup-item").count())
dm.locator("#eLookup .lookup-item").first.click()
dm.fill("#eCount", "2"); dm.check("#eMask"); dm.click("#eAdd"); sync()
T("players see Unknown 1 and Unknown 2 with a ❓", lambda: "Unknown 1" in th.inner_text("#pInit") and "Unknown 2" in th.inner_text("#pInit") and "Werewolf" not in th.inner_text("#pInit") and "❓" in th.inner_text("#pInit"))
T("the DM sees the real names, tagged with what players see", "Werewolf Huma 1" in dm.inner_text("#dInit") and "Players see “Unknown 1”" in dm.inner_text("#dInit"))
T("the DM sees the real picture", "🐺" in row(dm, "#dInit", "Werewolf Huma 1").inner_text())
T("nothing players can read says what it is", "Werewolf" not in room_json(th))
T("players can't read the real names", th.evaluate("B.get('secrets/%s/masks').then(()=>'read').catch(()=>'denied')" % code) == "denied")
T("or write them", tryw(th, "secrets/" + code + "/masks", {"x": {"name": "X", "emoji": "❓"}}) == "denied")
T("the form is reset after adding", not dm.is_checked("#eMask"))

dm.click("#dStart"); sync()
dm.fill("#eName", "Goblin"); dm.check("#eMask"); dm.click("#eAdd"); sync()
T("added mid-fight, the log names it Unknown 3: %s" % log(dm)[-1:], any("Unknown 3 joins" in m for m in log(dm)) and not any("Goblin" in m for m in log(dm)))
T("numbering: the DM's goblin is plain Goblin, players' is Unknown 3", "Goblin" in dm.inner_text("#dInit") and "Unknown 3" in th.inner_text("#pInit"))
dm.locator("#dInit .item", has_text="Werewolf Huma 1").locator("button.chip.add").click(); sync()
dm.click("#sheetBody .cond:has-text('Prone')"); sync(); dm.click("#sheetClose"); sync()
T("conditions in the log say Unknown too", any("Unknown 1 is now Prone" in m for m in log(dm)))
ans["Mira"] = ["=0"]; row(dm, "#dInit", "Werewolf Huma 2").locator("button.hp").click(); sync()
T("going down in the log says Unknown: %s" % [m for m in log(dm) if "down" in m], any("Unknown 2 is down" in m for m in log(dm)) and not any("Werewolf" in m for m in log(dm)))
T("the Now/Next bar: DM sees real names, players Unknown", "Werewolf" not in th.text_content("#pNowBar"))

# change form behind the mask
row(dm, "#dInit", "Werewolf Huma 1").locator("button.formbtn").click(); sync()
T("the enemy's sheet says what players see", lambda: "Players see “Unknown 1”" in dm.inner_text("#sheetBody"))
dm.locator("#sheetBody .lookup-item", has_text="Werewolf, Wolf Form").click(); sync()
T("changing form behind the mask: DM sees the new form", "Werewolf Wolf 1" in dm.inner_text("#dInit"))
T("players still see Unknown 1, and nothing in the log", "Unknown 1" in th.inner_text("#pInit") and "Werewolf" not in room_json(th))

# reveal
row(dm, "#dInit", "Werewolf Wolf 1").locator(".av").click(); sync()
dm.click("#sheetBody button:has-text('Reveal what it is')"); sync()
T("revealed: players see its real name and picture", lambda: "Werewolf Wolf 1" in th.inner_text("#pInit") and "🐺" in th.inner_text("#pInit"))
T("the log says who it was: %s" % log(dm)[-1:], any("Unknown 1 turns out to be Werewolf Wolf 1" in m for m in log(dm)))
T("its secret is gone", dm.evaluate("Object.keys(S.masks||{}).length") == 2)
T("the sheet now offers to hide it again", "Make it Unknown" in dm.inner_text("#sheetBody"))
dm.click("#sheetBody button:has-text('Make it Unknown')"); sync()
T("made Unknown again after the fact", lambda: "Werewolf" not in th.inner_text("#pInit") and dm.evaluate("Object.keys(S.masks||{}).length") == 3)
dm.click("#sheetClose"); sync()

# removing an Unknown enemy removes its secret too
row(dm, "#dInit", "Goblin").locator("button[title=Remove]").click(); sync()
T("removed: its real name goes too", dm.evaluate("Object.keys(S.masks||{}).length") == 2)
T("the removal log says Unknown", any("Unknown 3 removed" in m for m in log(dm)))

# hidden and Unknown together
dm.fill("#eName", "Ogre"); dm.check("#eHidden"); dm.check("#eMask"); dm.click("#eAdd"); sync()
T("hidden list: the DM sees Ogre", "Ogre" in dm.inner_text("#dHidden") and "🎭" in dm.inner_text("#dHidden"))
dm.locator("#dHidden button", has_text="Reveal").first.click(); sync()
T("revealing a hidden Unknown enemy shows players Unknown, not Ogre", lambda: "Unknown" in th.inner_text("#pInit") and "Ogre" not in room_json(th))

# saved encounters keep the choice
dm.click("#dEnc"); sync()
T("saved encounters show 🎭 for Unknown groups", "🎭" in dm.inner_text("#sheetBody"))
dm.click("#sheetClose"); sync()
dm.click("#dEnd"); dm.click("#dEnd"); sync()
T("ending combat clears the secrets", dm.evaluate("Object.keys(S.masks||{}).length") == 0)
