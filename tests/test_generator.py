import os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # page, sync, until, T, tryw, make_room, seed, ans, URL

# ================= the encounter generator (📋 Encounters): difficulty, theme, party → preview, swap, add, save =================
def set_levels(code, P, lvl):
    seed({"rooms/%s/stats/%s/level" % (code, p.uid): lvl for n, p in P.items() if n != "Mira"})
    sync()

def open_gen(dm):
    dm.click("#dEnc")
    return until(lambda: dm.is_visible("#genGo"), timeout=8)

def make(dm, diff=None, theme=None):
    if diff: dm.select_option("#genDiff", diff)
    if theme: dm.select_option("#genTheme", theme)
    dm.click("#genGo")
    return until(lambda: dm.is_visible("#genRes") or dm.is_visible("#genNone"))

# the preview's lines: [monster id, how many]
lines = lambda dm: dm.evaluate("[...document.querySelectorAll('#genRes .item')].map(r => [r.dataset.id, +r.querySelector('b').textContent.split('×')[0]])")
rating = lambda dm: dm.inner_text("#genRes .difficulty b").replace("⚖️ ", "")
options = lambda dm, sel: dm.evaluate("s => [...document.querySelectorAll(s + ' option')].map(o => o.textContent)", sel)

# many fights for one game: each lands inside its difficulty (the same maths as the ⚖️ line), with at most 3 kinds
# and 12 monsters, all right for the party and the theme
BULK = """async ([game, levels, labels]) => {
  const { data } = await loadBestiary(game);
  const prof = systems()[game], gen = prof.encounter.gen, ths = themes(gen, data);
  const r = { n: 0, made: 0, mid: 0, midN: 0, bad: [], off: [], theme: 0, sea: 0 };
  for (const level of levels) for (const size of [1, 2, 3, 4, 5, 6]) {
    const p = { size, level };
    for (const c of gen.choices(p)) for (let k = 0; k < 4; k++) {
      const t = k < 2 ? ths[0] : ths[1 + ((level + size + k) % (ths.length - 1))];
      const m = makeEncounter({ data, gen, p, choice: c, theme: t });
      r.n++;
      if (t === ths[0] && size >= 3 && size <= 5) { r.midN++; if (m.groups) r.mid++; }
      if (!m.groups) continue;
      r.made++;
      const foes = expand(m.groups), v = gen.value(foes, p), label = prof.encounter.rate(foes, p).label;
      if (!(v >= c.lo - 1e-9 && v <= c.hi + 1e-9) || m.groups.length > 3 || foes.length > 12 || !foes.every(e => gen.fits(e, p)))
        r.bad.push([level, size, c.id, v]);
      if (!labels[c.id].includes(label)) r.off.push([c.id, label]);
      if (!foes.every(t.test)) r.theme++;
      if (t.id !== "place:sea" && gen.onlyAt && foes.some(e => gen.onlyAt(e))) r.sea++;
    }
  }
  r.bad = r.bad.slice(0, 5); r.off = r.off.slice(0, 5);
  return r;
}"""
def bulk(p, game, levels, labels, name):
    r = p.evaluate(BULK, [game, levels, labels])
    T("%s: %d fights made out of %d tries, every one inside its difficulty, ≤3 kinds and ≤12 monsters %s" % (name, r["made"], r["n"], r["bad"]), r["made"] > 0 and not r["bad"])
    T("%s: the preview's rating is the chosen difficulty %s" % (name, r["off"]), not r["off"])
    T("%s: every monster is on theme, and sea creatures stay at sea" % name, r["theme"] == 0 and r["sea"] == 0)
    T("%s: parties of 3–5 with any theme nearly always get a fight (%d/%d)" % (name, r["mid"], r["midN"]), r["mid"] >= 0.95 * r["midN"])

# ---------- D&D (2024 rules) ----------
code, P = make_room("dnd5e", gm="Mira", players=("Thorin", "Gale"))
dm, th = P["Mira"], P["Thorin"]
set_levels(code, P, 4)
T("the generator is at the top of Encounters", open_gen(dm) and dm.locator("#sheetBody > div > *").first.get_attribute("id") == "genCard")
T("the party comes from the room: 3 players at level 4", dm.input_value("#genSize") == "3" and dm.input_value("#genLevel") == "4" and "3 players in the room, level 4" in dm.inner_text("#genCard"))
T("the 2024 rules' difficulties, plus Deadly above High: %s" % options(dm, "#genDiff"), options(dm, "#genDiff") == ["Low", "Moderate", "High", "Deadly (above High)"] and dm.input_value("#genDiff") == "moderate")
ths = options(dm, "#genTheme")
T("themes: Any, places, then creature types", ths[0] == "Any" and "🪦 Crypt & graveyard" in ths and "🌊 Sea & coast" in ths and "Undead" in ths and ths.index("🪦 Crypt & graveyard") < ths.index("Undead"))
# a fight where 🎲 on the first line finds another monster (nearly always the first one)
for _ in range(6):
    make(dm, "high", "kind:undead")
    L = lines(dm)
    first = L[0][0]
    dm.locator("#genRes .gen-swap").first.click()
    L2 = until(lambda: lines(dm)[0][0] != first and lines(dm), timeout=1.5)
    if L2: break
T("a High fight of undead: %s" % L, rating(dm) == "High" and 1 <= len(L) <= 3 and sum(n for _, n in L) <= 12)
T("…all of them undead, from the 2024 list", dm.evaluate("ids => ids.every(id => { const e = genList(bestiaryReady('dnd5e').data).find(x => x.id === id); return e && e.ed === '2024' && /undead/.test(e.stats.type); })", [i for i, _ in L]))
T("🎲 on a line swaps that monster and keeps the difficulty: %s → %s" % (first, L2[0][0] if L2 else None), L2 and rating(dm) == "High" and L2[1:] == L[1:])
dm.click("#genSave")
T("💾 Save keeps it with the saved encounters", lambda: dm.evaluate("encStore.all().map(e => e.name)") == ["Undead · High"] and "Undead · High" in dm.inner_text("#sheetBody"))
saved = dm.evaluate("encStore.all()[0].groups")
T("…with each monster's id, HP dice and AC, like a pick from the list", all(g["ref"].startswith("dnd5e:2024/") and g["hp"] and g["ac"] >= 1 for g in saved))
total = sum(n for _, n in lines(dm))
dm.click("#genAdd"); sync()
T("Add to fight: %d enemies in the turn list, the sheet closes" % total, lambda: dm.evaluate("Object.keys((R().init||{}).enemies||{}).length") == total and not dm.is_visible("#sheet"))
T("…players see them", lambda: th.evaluate("Object.keys((R().init||{}).enemies||{}).length") == total)
T("…with HP and which monster they are (for the ⚖️ line)", dm.evaluate("Object.keys((R().init||{}).enemies||{}).every(k => S.hp && S.hp[k] && sec('refs')[k])"))
T("the DM's ⚖️ line says High too: %s" % dm.inner_text("#dDiff").split("\n")[0], lambda: dm.inner_text("#dDiff").startswith("⚖️ High"))
dm.click("#dUndoBtn"); sync()
T("Undo takes them away again", lambda: dm.evaluate("Object.keys((R().init||{}).enemies||{}).length") == 0)

open_gen(dm)
T("the difficulty and theme are remembered", dm.input_value("#genDiff") == "high" and dm.input_value("#genTheme") == "kind:undead")
make(dm, "moderate", "place:crypt")
n = sum(n for _, n in lines(dm))
dm.click("#genHidden"); sync()
T("🫥 Add hidden: %d hidden enemies, none in the players' list" % n, lambda: len(dm.evaluate("Object.keys(S.secrets||{})")) == n and th.evaluate("Object.keys((R().init||{}).enemies||{}).length") == 0)

# 🎭 Unknown, line by line, with the name players see instead
open_gen(dm)
for _ in range(10):
    make(dm, "moderate", "any")
    if len(lines(dm)) >= 2: break
L = lines(dm)
T("🎭 is off at first", dm.locator("#genRes .gen-alias").count() == 0)
dm.locator("#genRes .gen-mask").nth(0).click()
until(lambda: dm.is_visible("#genRes .gen-alias"))
dm.fill("#genRes .gen-alias", "Hooded figure")
dm.locator("#genRes .gen-mask").nth(1).click()
T("🎭 on two lines: each gets a box for what players see", lambda: dm.locator("#genRes .gen-alias").count() == 2 and dm.input_value("#genRes .gen-alias >> nth=0") == "Hooded figure")
first = L[0][0]
dm.locator("#genRes .gen-swap").first.click()
if until(lambda: lines(dm)[0][0] != first, timeout=1.5):
    T("a swapped line stays Unknown, with its name", dm.locator("#genRes .gen-mask").nth(0).get_attribute("aria-pressed") == "true" and dm.input_value("#genRes .gen-alias >> nth=0") == "Hooded figure")
L = lines(dm)
real = dm.evaluate("ids => ids.map(id => { const e = genList(bestiaryReady('dnd5e').data).find(x => x.id === id); return e.short || e.name; })", [i for i, _ in L])
dm.click("#genSave")
g = until(lambda: dm.evaluate("encStore.all().slice(-1)[0].groups"))
T("Save keeps 🎭 and the name: %s" % [(x.get("mask"), x.get("alias")) for x in g], g[0].get("mask") and g[0]["alias"] == "Hooded figure" and g[1].get("mask") and g[1]["alias"] == "" and not any(x.get("mask") for x in g[2:]))
dm.click("#genAdd"); sync()
seen = until(lambda: th.evaluate("Object.values((R().init||{}).enemies||{}).map(e => [e.name, e.emoji])"))
T("players see “Hooded figure” and “Unknown” (❓) instead: %s" % seen,
  sum(1 for n, e in seen if n.startswith("Hooded figure") and e == "❓") == L[0][1] and sum(1 for n, e in seen if re.match(r"^Unknown( \d+)?$", n) and e == "❓") == L[1][1] and not any(n.startswith(real[0][:13]) or n.startswith(real[1][:13]) for n, _ in seen))
T("…while the DM knows what they really are", lambda: sorted(set(re.sub(r" \d+$", "", m) for m in dm.evaluate("Object.values(S.masks||{}).map(m => m.name)"))) == sorted(set(x[:13] if L[i][1] > 1 else x for i, x in enumerate(real[:2]))))
dm.click("#dUndoBtn"); sync()

open_gen(dm)
dm.fill("#genSize", "6"); dm.press("#genSize", "Tab")
until(lambda: dm.is_visible("#genRoom"))
dm.fill("#genLevel", "12"); dm.press("#genLevel", "Tab")
until(lambda: dm.input_value("#genLevel") == "12")
make(dm, "deadly", "any")
T("the DM can plan for another party (6 at level 12); Deadly rates above High: %s" % dm.inner_text("#genRes .difficulty"), rating(dm) == "Above High" and "6 × level 12" in dm.inner_text("#genRes .difficulty"))
dm.fill("#genLevel", "40"); dm.press("#genLevel", "Tab")
T("levels are checked (40 refused)", lambda: "from 1 to 20" in dm.inner_text("#toast") and dm.input_value("#genLevel") == "12")
dm.click("#genRoom")
T("Use the room's party goes back to 3 at level 4", lambda: dm.input_value("#genSize") == "3" and dm.input_value("#genLevel") == "4" and not dm.is_visible("#genRes"))
dm.click("#sheetClose")

# the 2014 rules (chosen in the monster lookup) have their own words and monsters
dm.evaluate("store.set('pq.bestiaryEd.dnd5e', '2014')")
open_gen(dm)
T("2014 rules: Easy, Medium, Hard, Deadly: %s" % options(dm, "#genDiff"), options(dm, "#genDiff") == ["Easy", "Medium", "Hard", "Deadly"] and "2014 rules" in dm.inner_text("#genCard"))
make(dm, "deadly", "any")
T("a 2014 Deadly fight, from 2014 monsters: %s" % dm.inner_text("#genRes .difficulty").split("\n")[0], rating(dm) == "Deadly" and "2014 rules" in dm.inner_text("#genRes .difficulty") and all(i.startswith("2014/") for i, _ in lines(dm)))
dm.click("#sheetClose")
L5 = {"easy": ["Easy"], "medium": ["Medium"], "hard": ["Hard"], "deadly": ["Deadly"]}
bulk(dm, "dnd5e", [1, 3, 6, 10, 15, 20], L5, "D&D 2014")
dm.evaluate("store.set('pq.bestiaryEd.dnd5e', '2024')")
bulk(dm, "dnd5e", [1, 3, 6, 10, 15, 20], {"low": ["Low"], "moderate": ["Moderate"], "high": ["High"], "deadly": ["Above High"]}, "D&D 2024")
T("D&D: shapechangers count once (one Werewolf, its hybrid form); no Troll Limb or commoners", dm.evaluate("""(() => { const d = bestiaryReady('dnd5e').data, g = systems().dnd5e.encounter.gen, any = { id: 'any', test: () => true };
  const were = genList(d).filter(e => /^Werewolf/.test(e.name)), pool = [1, 4, 8].flatMap(level => genPool(d, g, { size: 4, level }, any));
  return were.length === 1 && /Hybrid/.test(were[0].name) && pool.length > 100 && !pool.some(e => /Commoner|Troll Limb/.test(e.name)); })()"""))
T("D&D: whales and sharks only in Sea & coast", dm.evaluate("""(() => { const d = bestiaryReady('dnd5e').data, g = systems().dnd5e.encounter.gen, ts = themes(g, d), p = { size: 4, level: 5 };
  const sea = ts.find(t => t.id === 'place:sea'), beasts = ts.find(t => t.id === 'kind:beast');
  return genPool(d, g, p, sea).some(e => /Shark|Whale/.test(e.name)) && !genPool(d, g, p, beasts).some(e => /Shark|Whale/.test(e.name)); })()"""))
close_pages()

# ---------- Pathfinder ----------
code, P = make_room("pf2e", gm="Mira", players=("Thorin", "Gale"))
dm = P["Mira"]
set_levels(code, P, 3)
open_gen(dm)
T("Pathfinder: its threats: %s" % options(dm, "#genDiff"), options(dm, "#genDiff") == ["Trivial", "Low", "Moderate", "Severe", "Extreme"])
make(dm, "severe", "place:forest")
T("a Severe threat in the forest: %s" % [l[0] for l in lines(dm)], rating(dm) == "Severe threat")
dm.click("#genAdd"); sync()
T("…added, and the ⚖️ line agrees", lambda: dm.inner_text("#dDiff").startswith("⚖️ Severe threat"))
bulk(dm, "pf2e", [1, 4, 8, 12, 16, 20], {k: [k.capitalize() + " threat"] for k in ("trivial", "low", "moderate", "severe", "extreme")}, "Pathfinder")
T("Pathfinder: no townsfolk (tax collectors, torchbearers) or one-of-a-kind characters", dm.evaluate("""(() => { const d = bestiaryReady('pf2e').data, g = systems().pf2e.encounter.gen;
  const pool = [1, 5, 10].flatMap(level => genPool(d, g, { size: 4, level }, { id: 'any', test: () => true }));
  return pool.length > 100 && !pool.some(e => /^(Tax Collector|Torchbearer|Commoner|Librarian)$/.test(e.name) || e.stats.rarity === 'unique'); })()"""))
close_pages()

# ---------- Daggerheart ----------
code, P = make_room("daggerheart", gm="Mira", players=("Thorin", "Gale"))
dm = P["Mira"]
set_levels(code, P, 3)
open_gen(dm)
T("Daggerheart: Easier, Standard, Harder, for tier 2 at level 3: %s" % options(dm, "#genDiff"), options(dm, "#genDiff") == ["Easier", "Standard", "Harder"] and "Level (tier 2)" in dm.inner_text("#genCard") and "11 Battle Points" in dm.inner_text("#genCard"))
make(dm, "harder", "any")
T("Harder: a little over budget: %s" % dm.inner_text("#genRes .difficulty"), rating(dm) == "A little over budget")
T("…tier 2 adversaries only", dm.evaluate("ids => ids.every(id => bestiaryReady('daggerheart').data.list.find(e => e.id === id).stats.tier === 2)", [i for i, _ in lines(dm)]))
bulk(dm, "daggerheart", [1, 3, 6, 9], {"easier": ["Under budget", "On budget"], "standard": ["On budget"], "harder": ["A little over budget"]}, "Daggerheart")
T("Daggerheart: minions come in groups as big as the party; no Social adversaries; a dragon's later phases aren't foes of their own", dm.evaluate("""(() => { const d = bestiaryReady('daggerheart').data, g = systems().daggerheart.encounter.gen, any = { id: 'any', test: () => true };
  let ok = true;
  for (let i = 0; i < 60; i++) { const p = { size: 2 + (i % 4), level: [1, 3, 6, 9][i % 4] }, c = g.choices(p)[i % 3], m = makeEncounter({ data: d, gen: g, p, choice: c, theme: any });
    if (m.groups) for (const x of m.groups) { if (/^Minion/.test(x.e.stats.type) && x.n % p.size) ok = false; if (/^Social/.test(x.e.stats.type)) ok = false; } }
  const l = genList(d);
  return ok && l.some(e => /Obsidian Predator/.test(e.name)) && !l.some(e => /Molten Scourge|Ashen Tyrant|Undefeated Champion/.test(e.name)); })()"""))
T("every Daggerheart adversary has a creature type for the themes", dm.evaluate("(() => { const g = systems().daggerheart.encounter.gen; return genList(bestiaryReady('daggerheart').data).every(e => g.kinds(e).length === 1); })()"))
T("a Horde counts as a Horde in the Battle Points (a budget of 14 for 4, not 15)", dm.evaluate("(() => { const h = bestiaryReady('daggerheart').data.list.find(e => /^Horde/.test(e.stats.type)); return systems().daggerheart.encounter.rate([h], { size: 4 }).detail.startsWith('2 of 14'); })()"))
dm.fill("#genLevel", "1"); dm.press("#genLevel", "Tab"); until(lambda: dm.input_value("#genLevel") == "1")
make(dm, "standard", "kind:aberration")
T("nothing fits: it says so (Aberrations are all tier 4): %s" % dm.inner_text("#genNone"), "Nothing in “Aberrations” suits level 1" in dm.inner_text("#genNone"))
close_pages()

# ---------- Cosmere: threat for the ⚖️ line and the generator ----------
code, P = make_room("cosmere", gm="Mira", players=("Thorin", "Gale"))
dm = P["Mira"]
set_levels(code, P, 2)
open_gen(dm)
T("Cosmere: Easy, Average, Hard, Above Hard, tier 1: %s" % options(dm, "#genDiff"), options(dm, "#genDiff") == ["Easy", "Average", "Hard", "Above Hard"] and "Level (tier 1)" in dm.inner_text("#genCard"))
T("…with Roshar's own places", "⚔️ Army & warcamp" in options(dm, "#genTheme") and "⚡ Singers & Fused" in options(dm, "#genTheme"))
make(dm, "average", "place:warcamp")
T("an Average fight at the warcamp: %s" % dm.inner_text("#genRes .difficulty"), rating(dm) == "Average" and "threat per player" in dm.inner_text("#genRes .difficulty"))
dm.click("#genAdd"); sync()
T("the ⚖️ line rates Cosmere fights now: %s" % dm.inner_text("#dDiff").split("\n")[0], lambda: dm.inner_text("#dDiff").startswith("⚖️ Average") and "3 × tier 1 (level 2)" in dm.inner_text("#dDiff"))
T("threat maths: 4 tier-1 minions for 2 players is 1.0 (Average); a tier-2 rival for tier 1 counts double", dm.evaluate("""(() => { const l = bestiaryReady('cosmere').data.list, r = systems().cosmere.encounter.rate;
  const sol = l.find(e => e.name === 'Alethi Soldier'), duel = l.find(e => e.name === 'Duelist');
  return r([sol, sol, sol, sol], { size: 2, level: 1 }).label === 'Average' && r([duel], { size: 2, level: 3 }).detail.startsWith('1 threat') && r([duel], { size: 2, level: 7 }).detail.startsWith('0.5 threat'); })()"""))
ans["Mira"] = ["25"]; dm.click("#dDiff"); sync()
T("the party level can go above 20 in Cosmere (25 → tier 5)", lambda: "tier 5 (level 25)" in dm.inner_text("#dDiff"))
bulk(dm, "cosmere", [1, 3, 6, 8, 11], {"easy": ["Easy"], "average": ["Average"], "hard": ["Hard"], "abovehard": ["Above Hard"]}, "Cosmere")
close_pages()

# ---------- games without one ----------
code, P = make_room("coc7", gm="Mira", players=("Thorin",))
dm = P["Mira"]
dm.click("#dEnc"); until(lambda: dm.is_visible("#sheetBody"))
T("Call of Cthulhu: Encounters has no generator", lambda: "Saved encounters live on this device" in dm.inner_text("#sheetBody") and not dm.locator("#genCard").count())
