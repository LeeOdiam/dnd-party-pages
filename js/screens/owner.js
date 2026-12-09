/* Room-owner card, lock button and people waiting to be let in. */
import { W } from "../core/db.js";
import { $$, avatar, confirmTap, h } from "../core/dom.js";
import {
  S,
  inUids,
  isDM,
  isOwner,
  meUid,
  members,
  pendingUids,
  prof,
} from "../core/state.js";
import {
  approve,
  closeRoom,
  deny,
  renameRoom,
  setDM,
  toggleLock,
} from "../rooms/admin.js";

export function renderPendingCards(container) {
  container.replaceChildren();
  if (!(isOwner() || isDM())) return;
  const offline = inUids().filter((u) => !prof(u).online && u !== meUid());
  pendingUids().forEach((uid) => {
    const p = prof(uid);
    const card = h(
      "div",
      { class: "card pending" },
      h(
        "div",
        { class: "row", style: "gap:10px" },
        avatar(p.av, 40),
        h(
          "div",
          { class: "grow" },
          h("b", {}, p.name),
          h(
            "div",
            { class: "muted", style: "font-size:13px" },
            "wants to join (room is locked)",
          ),
        ),
      ),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn-green", onclick: () => approve(uid) },
          "Let in",
        ),
        h("button", { class: "btn-ghost", onclick: () => deny(uid) }, "Deny"),
      ),
    );
    if (offline.length) {
      card.append(
        h(
          "div",
          { class: "muted", style: "font-size:13px;margin-top:8px" },
          "New phone? Give them an existing spot:",
        ),
      );
      card.append(
        h(
          "div",
          { class: "actions" },
          offline.map((o) =>
            h(
              "button",
              { class: "btn-small", onclick: () => approve(uid, o) },
              "Is " + prof(o).name,
            ),
          ),
        ),
      );
    }
    container.append(card);
  });
}

export function renderLock() {
  const locked = !!(S.meta && S.meta.locked);
  $$("[data-lock]").forEach((b) => {
    b.textContent = locked ? "🔒 Locked" : "🔓 Open";
    b.classList.toggle("btn-red", locked);
  });
}

export function renderOwnerCard() {
  $$("[data-ownercard]").forEach((box) => {
    box.replaceChildren();
    if (!isOwner()) return;
    const sel = h("select", { onchange: (e) => setDM(e.target.value) });
    const dmHere = S.meta.dm && members()[S.meta.dm];
    if (!dmHere)
      sel.append(
        h(
          "option",
          { value: "", selected: true, disabled: true },
          "— choose a DM —",
        ),
      );
    inUids().forEach((u) => {
      const o = h(
        "option",
        { value: u },
        prof(u).name + (u === meUid() ? " (you)" : ""),
      );
      if (S.meta.dm === u) o.selected = true;
      sel.append(o);
    });
    const card = h(
      "div",
      { class: "card" },
      h("div", { class: "card-head" }, h("h2", {}, "Room owner")),
      !dmHere
        ? h(
            "div",
            { class: "banner warn on", style: "margin:0 0 8px" },
            "⚠️ The DM has left. Choose a new DM.",
          )
        : null,
      h("label", {}, "Who is the DM?"),
      sel,
    );
    if (!isDM())
      card.append(
        h(
          "div",
          { class: "actions" },
          h("button", { "data-lock": true, onclick: toggleLock }),
        ),
      );
    card.append(
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { onclick: () => W({ "meta/phase": "lobby" }) },
          "↩ Back to waiting room",
        ),
      ),
    );
    card.append(
      h(
        "div",
        { class: "actions" },
        h("button", { onclick: renameRoom }, "✎ Rename room"),
        h(
          "button",
          {
            class: "btn-red",
            onclick: (ev) =>
              confirmTap(
                ev.currentTarget,
                "Tap again: delete forever",
                closeRoom,
              ),
          },
          "Delete room",
        ),
      ),
    );
    if (!isDM()) {
      const pend = h("div");
      renderPendingCards(pend);
      card.prepend(pend);
    }
    box.append(card);
  });
  renderLock();
}
