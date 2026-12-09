"""Helpers shared by the per-game tests (test_game_*.py)."""
from harness import *  # noqa: F401,F403

st=lambda p: p.inner_text("#pStatus")
uid=lambda p: p.evaluate("user.uid")
order=lambda p: p.evaluate("initList().map(e=>(e.kind==='enemy'?e.name:prof(e.uid).name)+(e.bossSlow?'~s':''))")
def ev(p, js, arg=None): r=p.evaluate(js, arg); sync(); return r
def setup(system, gmword):
    code, P = make_room(system, gm=None, players=("Mira", "Thorin", "Gale"), phase="lobby")
    own, dm, th, ga = P["Ollie"], P["Mira"], P["Thorin"], P["Gale"]
    T(system+": lobby shows the game to players", "Game: " in th.inner_text("#lSystem"))
    own.locator("#lMembers .item", has_text="Mira").locator("button", has_text="Make "+gmword).click(); sync()
    T(system+": lobby says "+gmword, ("👑 "+gmword) in th.inner_text("#lMembers"))
    own.click("#lStart"); sync()
    return own, dm, th, ga, code
def track(p, mx):
    ans[p.evaluate("prof(user.uid).name")]=[str(mx),str(mx)]; p.click("#pStatus button:has-text('Track')"); sync()
def dmg(p, n, label='Damage'):
    p.fill("#pStatus input[placeholder=Amount]", str(n)); p.click("#pStatus button:text-is('%s')"%label); sync()

