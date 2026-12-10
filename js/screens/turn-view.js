/* How the turn list is laid out on this phone, so the current turn is always easy to see:
   - the list is rotated so the current turn comes first, with a "Round N" line where the next round starts
   - "bottom up" (the default) shows it reversed, so the current turn sits at the bottom, by the buttons
   - "top down" puts the current turn and the buttons at the top
   The choice is per phone (localStorage), not per room. */
import { $, toast } from "../core/dom.js";
import { store } from "../core/util.js";
import { route } from "./router.js";

export const listOrder = () =>
  store.get("pq.listOrder", "up") === "down" ? "down" : "up";
export const setListOrder = (v) => store.set("pq.listOrder", v);

// The rows to show, in screen order: entries, plus { roundLine: n } where round n starts.
// Styles without rounds (Daggerheart's spotlight) aren't rotated.
export function turnSequence(list, I, st) {
  let seq = list.slice();
  const ci = list.findIndex((e) => e.id === I.currentId);
  if (I.active && st.rounds !== false && ci >= 0) {
    seq = [
      ...list.slice(ci),
      { roundLine: (I.round || 1) + 1 },
      ...list.slice(0, ci),
    ];
  }
  return listOrder() === "up" ? seq.reverse() : seq;
}

// Who's acting now and who's next (for the Now/Next bar).
export function nowAndNext(list, I, st) {
  const ci = list.findIndex((e) =>
    st.isCurrent ? st.isCurrent(e, I) : I.currentId === e.id,
  );
  if (ci < 0) return { now: null, next: null };
  return {
    now: list[ci],
    next:
      st.rounds === false || list.length < 2
        ? null
        : list[(ci + 1) % list.length],
    wraps: ci === list.length - 1,
  };
}

// Put the turn buttons next to the current turn: above the list (top down) or below it (bottom up).
// pinned: keep them on screen while the list scrolls (the DM's Next/Back buttons).
export function placeControls(listId, controlsId, pinned) {
  const list = $("#" + listId),
    ctl = $("#" + controlsId),
    down = listOrder() === "down";
  if (down && ctl.nextElementSibling !== list) list.before(ctl);
  if (!down && list.nextElementSibling !== ctl) list.after(ctl);
  ctl.classList.toggle("dock-top", !!pinned && down);
  ctl.classList.toggle("dock-bottom", !!pinned && !down);
}

// ⇅ on either screen: current turn at the bottom (default) or the top, on this phone
export function wireListOrder() {
  document.querySelectorAll("[data-flip]").forEach((b) => {
    b.onclick = () => {
      setListOrder(listOrder() === "up" ? "down" : "up");
      toast(
        listOrder() === "up"
          ? "Current turn at the bottom"
          : "Current turn at the top",
      );
      route();
    };
  });
}
