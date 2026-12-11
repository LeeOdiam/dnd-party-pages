/* 🧘 Minimal view, per phone (pq.minimal): the player and DM screens keep the essentials, and the rest waits
   behind a More button. Anything marked data-extra is tucked away:
     players: level, XP, AC, passives and trackers in My character; the question queue card (the ✋ button
              stays); handouts (the banner for a new one stays); the log
     the DM:  adding enemies and the tools under it (one "＋ Add enemies & tools" button opens them); how hard
              the fight is; Rest / Give XP / Handouts; the log
   What stays: the turn order (with an enemy's attacks on its turn), your turn and the turn controls, HP,
   conditions, banners, the players and the question queue for the DM, the dice button.
   [data-more] buttons open everything for now (body.show-extra) and close it again; [data-minimal] switches the
   view. Both live in the screens' markup (index.html). */
import { store } from "../core/util.js";

export const isMinimal = () => !!store.get("pq.minimal", false);

export function applyMinimal() {
  const on = isMinimal(),
    open = document.body.classList.contains("show-extra");
  document.body.classList.toggle("minimal", on);
  if (!on) document.body.classList.remove("show-extra");
  document.querySelectorAll("[data-minimal]").forEach((b) => {
    b.textContent = on ? "Full view" : "🧘 Minimal view";
    b.title = on
      ? "Show everything again"
      : "Only the essentials: the rest waits behind More";
  });
  document.querySelectorAll("[data-more]").forEach((b) => {
    b.textContent = on && open ? "▴ Less" : b.dataset.more || "▾ More";
    b.setAttribute("aria-expanded", String(on && open));
  });
}

export function setMinimal(on) {
  store.set("pq.minimal", !!on);
  document.body.classList.remove("show-extra");
  applyMinimal();
}

export function wireMinimal() {
  document.addEventListener("click", (ev) => {
    const t =
      ev.target.closest && ev.target.closest("[data-minimal], [data-more]");
    if (!t) return;
    if (t.hasAttribute("data-minimal")) setMinimal(!isMinimal());
    else {
      document.body.classList.toggle("show-extra");
      applyMinimal();
    }
  });
  applyMinimal();
}

// marks a piece of a screen as extra (tucked away in minimal view); returns it
export const extra = (el) => (el && el.setAttribute("data-extra", ""), el);
