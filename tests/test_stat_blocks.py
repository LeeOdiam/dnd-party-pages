import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, make_room, seed, ans

# ================= monster stat blocks (DM): in the HP sheet, from the lookup (ⓘ), under a generator line =================
def load(p, *rolls):
    p.evaluate("q => { window.PQ_Q = q.slice(); window.PQ_TEST_ROLL = (s) => window.PQ_Q.length ? window.PQ_Q.shift() : 1; }", list(rolls))
logs = lambda p: p.evaluate("Object.values(R().log||{}).map(x=>x.m)")
def typed(p, text):
    p.fill("#eName", text)
    until(lambda: p.is_visible("#eLookup") and p.locator("#eLookup .lookup-item").count())

code, P = make_room("dnd5e", gm="Mira", players=("Thorin",))
dm, th = P["Mira"], P["Thorin"]

# every monster in every game's list makes a stat block, and every roll button in it can roll
BULK = """async (game) => {
  const { data } = await loadBestiary(game), sb = systems()[game].statBlock, dice = systems()[game].dice || [];
  let n = 0, rolls = 0; const bad = [];
  for (const m of data.list) {
    try {
      const b = sb(m);
      if (!Array.isArray(b.chips) || !b.chips.length || !Array.isArray(b.sections)) bad.push(m.name + ": shape");
      for (const sec of b.sections) for (const it of sec.items || []) for (const r of it.rolls || []) {
        rolls++;
        if (r.expr ? !parseDice(r.expr) : !dice.find(d => d.id === r.game)) bad.push(m.name + ": " + r.label);
      }
      n++;
    } catch (e) { bad.push(m.name + ": " + e.message); }
  }
  return { n, rolls, bad: bad.slice(0, 5), all: data.list.length };
}"""
for game in ["dnd5e", "pf2e", "daggerheart", "cosmere", "coc7", "vtm5", "cpred"]:
    r = dm.evaluate(BULK, game)
    T("%s: all %d monsters make a stat block, %d roll buttons that roll %s" % (game, r["all"], r["rolls"], r["bad"]), r["n"] == r["all"] and not r["bad"] and r["rolls"] > 0)

# ---------- from the monster lookup: ⓘ, then use it ----------
typed(dm, "aboleth")
T("ⓘ beside monsters from the list", dm.locator("#eLookup .lookup-item .lookup-info").count() >= 1)
dm.locator("#eLookup .lookup-item", has_text="Aboleth").first.locator(".lookup-info").click()
until(lambda: dm.is_visible("#sheetBody .statblock"))
T("it opens the stat block: %s" % dm.inner_text("#sheetTitle"), dm.inner_text("#sheetTitle").lower() == "📖 aboleth" and "AC17" in dm.inner_text("#sheetBody .sb-chips").replace("\n", "").replace(" ", ""))
dm.click("#sbUse")
T("✔ Use this monster fills in the form", lambda: dm.input_value("#eName") == "Aboleth" and dm.input_value("#eHP") == "20d10+40" and dm.input_value("#eAC") == "17" and not dm.is_visible("#sheet"))
dm.click("#eAdd"); sync()

# ---------- in the HP sheet ----------
row = dm.locator("#dInit .item", has_text="Aboleth")
row.locator("button.hp").click(); until(lambda: dm.is_visible("#sheetBody .sbwrap"))
T("📖 Stat block is in the HP sheet, folded", not dm.evaluate("document.querySelector('#sheetBody .sbwrap').open"))
dm.locator("#sheetBody .sbwrap > summary").click()
sb = lambda: dm.inner_text("#sheetBody .statblock")
tentacle = lambda: dm.locator("#sheetBody .sb-item:has(> b:text-is('Tentacle'))")
T("the combat card: AC, HP, speed, initiative, CR", all(x in sb() for x in ["17", "150 (20d10+40)", "10 ft., swim 40 ft.", "−1", "10 · 5,900 XP"]))
T("…traits by name only, actions in full, legendary actions", "Amphibious · Eldritch Restoration" in sb() and "Tentacle" in sb() and "LEGENDARY ACTIONS (3)" in sb().upper() and "can breathe air and water" not in sb())
T("…no ability scores until Show all", dm.locator("#sheetBody .sb-grid").count() == 0)
load(dm, 12)
tentacle().locator(".sb-roll button", has_text="to hit").click()
T("🎲 +9 to hit rolls for the DM: 12 + 9 = 21", lambda: "→ 21 (12 + 9)" in tentacle().inner_text())
load(dm, 3, 4)
tentacle().locator(".sb-roll button", has_text="bludgeoning").click()
T("🎲 2d6+5 bludgeoning: 3 + 4 + 5 = 12", lambda: "→ 12 (3, 4 + 5)" in tentacle().inner_text())
T("rolls here aren't logged or shown to players", logs(dm) == [] and logs(th) == [])
dm.locator("#sheetBody .sb-more").click()
T("Show all: abilities, saves, senses and the traits' text", lambda: dm.locator("#sheetBody .sb-grid").count() == 1 and "STR" in sb() and "Int +8" in sb() and "passive Perception 20" in sb() and "can breathe air and water" in sb())
dm.click("#sheetClose"); row.locator("button.hp").click(); until(lambda: dm.is_visible("#sheetBody .sbwrap"))
T("it stays open, in full, the next time", dm.evaluate("document.querySelector('#sheetBody .sbwrap').open") and dm.locator("#sheetBody .sb-grid").count() == 1)
dm.click("#sheetClose")
T("enemies typed by hand have none", dm.evaluate("hasStatBlock({ name: 'Bob', fill: {} })") is False)

# ---------- under a generator line ----------
seed({"rooms/%s/stats/%s/level" % (code, P[n].uid): 5 for n in ("Thorin", "Ollie")}); sync()
dm.click("#dEnc"); until(lambda: dm.is_visible("#genGo"))
dm.click("#genGo"); until(lambda: dm.is_visible("#genRes"))
first = dm.locator("#genRes .gen-line").first
first.locator(".name").click()
T("tapping a generated monster's name shows its stat block under the line", lambda: first.locator(".statblock").count() == 1)
first.locator(".name").click()
T("…and tapping again hides it", lambda: first.locator(".statblock").count() == 0)
dm.click("#sheetClose")
close_pages()

# ---------- a game with its own dice: Call of Cthulhu's d100 from the stat block ----------
code, P = make_room("coc7", gm="Mira", players=("Thorin",))
dm = P["Mira"]
typed(dm, "cultist"); dm.locator("#eLookup .lookup-item").first.click()
if not dm.input_value("#eRoll"): dm.fill("#eRoll", "50")
dm.click("#eAdd"); sync()
dm.locator("#dInit .item button.hp").first.click(); until(lambda: dm.is_visible("#sheetBody .sbwrap"))
dm.locator("#sheetBody .sbwrap > summary").click()
load(dm, 6, 2)  # units 5, tens 1: 15
dm.locator("#sheetBody .sb-roll button").first.click()
T("Call of Cthulhu: an attack's skill rolls a d100 with its success level: %s" % dm.inner_text("#sheetBody .sb-roll").split("\n")[0], lambda: re.search(r"→ 15 · (Hard|Extreme|Regular) success", dm.inner_text("#sheetBody .sb-item")))
T("…its characteristics and HP on the card", "HP" in dm.inner_text("#sheetBody .sb-chips") and "Damage bonus" in dm.inner_text("#sheetBody .sb-chips"))
