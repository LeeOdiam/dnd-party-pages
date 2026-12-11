/* The turn order list shown on both screens. */
import { abilityChips } from "../combat/abilities.js";
import { canEditConds, condChips } from "../combat/conditions.js";
import { defBadge } from "../combat/defense.js";
import { unknownTag } from "../combat/enemies.js";
import { LOOKS, addHP, enemyLookOn } from "../combat/enemy-hp.js";
import { formButton, openForms } from "../combat/forms.js";
import { initList } from "../combat/order.js";
import { enemyTurnView } from "../combat/statblock.js";
import { entOf } from "../combat/styles/common.js";
import { style } from "../combat/styles/index.js";
import { surpriseTag } from "../combat/surprise.js";
import { timerChip } from "../combat/timer.js";
import { dmEditRoll, dmMove, dmRemoveEntry } from "../combat/turns.js";
import { avatar, h, openSheet } from "../core/dom.js";
import { R, app, dmView, meUid, prof } from "../core/state.js";
import { turnSequence } from "./turn-view.js";
import { lifeState, lifeSummary, statusPanel } from "../systems/life.js";

/* =========================================================
   RENDERING
   ========================================================= */

export function renderInitList(container, opts) {
  container.replaceChildren();
  const I = R().init || {},
    st = style();
  const list = initList();
  const top = st.listTop && st.listTop(opts.dm);
  if (top) container.append(top);
  if (!list.length) {
    container.append(
      h(
        "div",
        { class: "empty" },
        opts.dm
          ? st.usesRolls
            ? "No one in initiative yet. Ask for rolls or add enemies below."
            : "No one here yet. Players appear as they join; add enemies below."
          : st.usesRolls
            ? "No initiative yet."
            : "Nobody here yet.",
      ),
    );
    return;
  }
  // rotated and ordered for this phone (see turn-view.js), with a line where each new round starts
  turnSequence(list, I, st).forEach((e) => {
    if (e.roundLine) {
      container.append(
        h(
          "div",
          { class: "round-line" },
          h("span", {}, "Round " + e.roundLine),
        ),
      );
      return;
    }
    const current = st.isCurrent
      ? st.isCurrent(e, I)
      : !!(I.active && I.currentId === e.id);
    const eid = entOf(e.id);
    const enemy = e.kind === "enemy";
    // the DM sees an Unknown enemy's real name and picture (players see "Unknown 1")
    const v = enemy && opts.dm ? dmView(e) : e;
    const p = enemy
      ? { name: v.name, av: { type: "emoji", emoji: v.emoji }, online: true }
      : prof(e.uid);
    const mine = !enemy && e.uid === meUid();
    const row = h("div", {
      class:
        "item init-item" +
        (current ? " current" : "") +
        (mine ? " me" : "") +
        (p.online ? "" : " offline"),
    });
    const av = avatar(p.av, current ? (opts.dm ? 54 : 76) : 42, enemy);
    row.append(av);
    // the DM taps an enemy's picture to change its form (polymorph, a werewolf turning…)
    if (opts.dm && enemy && !e.lair && !e.bossSlow) {
      av.classList.add("tap");
      av.title = "Change form, or hide what it is";
      av.onclick = () => openForms(v);
    }
    if (opts.dm && current) row.classList.add("dm-current");
    const nameEl = h(
      "div",
      { class: "name" },
      p.name,
      mine ? h("span", { class: "tag" }, "you") : null,
      v.shownAs ? unknownTag(v) : null,
      surpriseTag(e.id),
      current ? timerChip() : null, // ⏱ the turn timer, when the DM has one on
      e.boss
        ? h(
            "span",
            { class: "tag" },
            e.bossSlow ? "👑 slow turn" : "👑 fast turn",
          )
        : null,
    );
    row.append(nameEl);
    if (opts.dm && enemy && !e.lair && !e.bossSlow) {
      addHP(row, nameEl, e.key, v.name);
      const fb = formButton(v); // when the monster list knows its other forms
      if (fb) nameEl.append(fb);
      const ab = abilityChips(v); // Recharge and 3/Day abilities
      if (ab) nameEl.append(ab);
    }
    // players: how hurt it looks, if the DM shares that
    if (!opts.dm && enemy && e.look != null && enemyLookOn())
      nameEl.append(h("span", { class: "looks look" + e.look }, LOOKS[e.look]));
    if (!enemy) {
      const sum = lifeSummary(e.uid, opts.dm || !!(R().settings || {}).partyHP);
      if (sum) nameEl.append(sum);
      if (lifeState(e.uid) === "dead") row.classList.add("dead");
      if (opts.dm) {
        nameEl.style.cursor = "pointer";
        nameEl.onclick = () => openSheet(p.name, () => statusPanel(e.uid));
      }
    }
    const chips = e.bossSlow
      ? null
      : condChips(eid, canEditConds(eid) && !e.lair, p.name);
    if (chips) nameEl.append(chips);
    // the turn style's own controls (fast/slow, declared action, spotlight, readied gun…)
    const ctl = st.row
      ? st.row(Object.assign({}, e, { id: eid }), {
          dm: !!opts.dm,
          mine,
          enemy,
          current,
          I,
        })
      : null;
    if (ctl && ctl.name) nameEl.append(...ctl.name.filter(Boolean));
    const removeBtn = () =>
      h(
        "button",
        { class: "iconbtn", title: "Remove", onclick: () => dmRemoveEntry(e) },
        "✕",
      );
    // AC beside the initiative number: players' for everyone, enemies' for the DM (and players once shown)
    const ac = defBadge(e, !!opts.dm);
    if (!st.usesRolls) {
      if (ac) row.append(ac);
      if (ctl && ctl.control) row.append(ctl.control);
      if (opts.dm) row.append(removeBtn());
    } else if (opts.dm) {
      if (ctl && ctl.control) row.append(ctl.control);
      row.append(
        ...[
          ac,
          h(
            "button",
            { class: "roll", title: "Edit roll", onclick: () => dmEditRoll(e) },
            String(e.roll),
          ),
          app.reordering
            ? h(
                "button",
                {
                  class: "iconbtn",
                  title: "Move up",
                  onclick: () => dmMove(e.id, -1),
                },
                "▲",
              )
            : null,
          app.reordering
            ? h(
                "button",
                {
                  class: "iconbtn",
                  title: "Move down",
                  onclick: () => dmMove(e.id, 1),
                },
                "▼",
              )
            : null,
          removeBtn(),
        ].filter(Boolean),
      );
    } else {
      if (ctl && ctl.control) nameEl.append(ctl.control);
      if (ac) row.append(ac);
      if (!enemy) row.append(h("div", { class: "roll" }, String(e.roll)));
    }
    container.append(row);
    // the DM: an enemy's turn opens its row to what it can do (its stat block's attacks and actions)
    if (opts.dm && enemy && current && !e.lair && !e.bossSlow) {
      const ta = enemyTurnView(e.key, v.name);
      if (ta) container.append(ta);
    }
  });
}
