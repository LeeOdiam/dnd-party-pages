/* The waiting room. */
import { W, quiet } from "../core/db.js";
import { $, $$, avatar, confirmTap, h, toast } from "../core/dom.js";
import { S, inUids, isOwner, meUid, members, prof } from "../core/state.js";
import { kick, setDM } from "../rooms/admin.js";
import { renderLock, renderPendingCards } from "./owner.js";
import { renderConn } from "./router.js";
import {
  choiceValue,
  gameChoices,
  gameLabel,
  gm,
  parseGameChoice,
} from "../systems/index.js";

export function renderLobby() {
  $("#lCode").textContent = S.code;
  $("#lName").textContent = S.meta.name || "";
  const pending = S.member && S.member.status === "pending";
  const owner = isOwner();
  const msg = $("#lMsg");
  if (pending)
    msg.textContent =
      "🔒 The room is locked. Waiting for the DM or owner to let you in…";
  else if (owner)
    msg.textContent = S.meta.dm
      ? "Ready when you are. Press Start to begin."
      : "Choose who will be the " + gm() + ", then press Start.";
  else msg.textContent = "Waiting for the room owner to choose a DM and start…";
  renderPendingCards($("#lPending"));
  const sysBox = $("#lSystem");
  sysBox.replaceChildren();
  if (owner && !pending) {
    const sel = h("select", {
      id: "lGame",
      onchange: (e) => {
        const pick = parseGameChoice(e.target.value);
        W({
          "meta/system": pick.system === "dnd5e" ? null : pick.system,
          "meta/edition": pick.edition,
        })
          .then(() => toast("Game: " + gameLabel(pick)))
          .catch(quiet);
      },
    });
    const now = choiceValue(S.meta);
    gameChoices().forEach((c) => {
      const o = h("option", { value: c.value }, c.label);
      if (c.value === now) o.selected = true;
      sel.append(o);
    });
    sysBox.append(h("label", {}, "Game"), sel);
  } else
    sysBox.append(
      h(
        "div",
        { class: "muted", style: "font-size:13px" },
        "🎲 Game: " + gameLabel(),
      ),
    );
  const list = $("#lMembers");
  list.replaceChildren();
  const uids = S.room ? inUids() : [];
  $("#lCount").textContent = S.room ? uids.length + " here" : "";
  if (!S.room)
    list.append(
      h("div", { class: "empty" }, "You’ll see everyone once you’re let in."),
    );
  uids.forEach((u) => {
    const p = prof(u),
      dm = S.meta.dm === u,
      own = S.meta.owner === u;
    const row = h(
      "div",
      {
        class:
          "item" + (p.online ? "" : " offline") + (u === meUid() ? " me" : ""),
      },
      h("span", { class: "dot" + (p.online ? " on" : "") }),
      avatar(p.av, 40),
      h(
        "div",
        { class: "name" },
        p.name,
        own ? h("span", { class: "tag" }, "owner") : null,
        dm
          ? h(
              "span",
              { class: "tag", style: "background:var(--gold);color:#1b1408" },
              "👑 " + gm(),
            )
          : null,
      ),
    );
    if (owner) {
      row.append(
        dm
          ? h(
              "button",
              { class: "btn-small btn-ghost", onclick: () => setDM(null) },
              "Unset",
            )
          : h(
              "button",
              { class: "btn-small btn-gold", onclick: () => setDM(u) },
              "Make " + gm(),
            ),
      );
      if (u !== meUid())
        row.append(
          h(
            "button",
            {
              class: "iconbtn",
              title: "Remove",
              onclick: (ev) =>
                confirmTap(ev.currentTarget, "Sure?", () => kick(u)),
            },
            "✕",
          ),
        );
    }
    list.append(row);
  });
  $("#lOwner").classList.toggle("hide", !owner);
  $("#lStart").disabled = !(S.meta.dm && members()[S.meta.dm]);
  $$("#lobby [data-leavecampaign]").forEach((b) =>
    b.classList.toggle("hide", owner || !S.member || S.member.status !== "in"),
  );
  renderLock();
  renderConn();
}

// the lobby's buttons
export function wireLobby() {
  $("#lStart").onclick = () => {
    if (S.meta.dm) W({ "meta/phase": "game" });
  };
}
