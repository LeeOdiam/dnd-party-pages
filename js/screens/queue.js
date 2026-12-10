/* The question queue. */
import { B } from "../core/backend.js";
import { W, quiet } from "../core/db.js";
import {
  $,
  avatar,
  closeSheet,
  confirmTap,
  h,
  openSheet,
} from "../core/dom.js";
import { R, meUid, prof, queue } from "../core/state.js";
import { U } from "../core/undo.js";

export function renderQueueList(container) {
  container.replaceChildren();
  const q = queue();
  if (!q.length) {
    container.append(h("div", { class: "empty" }, "Nobody waiting"));
    return;
  }
  q.forEach((uid, i) => {
    const p = prof(uid),
      me = uid === meUid();
    const row = h(
      "div",
      {
        class:
          "item" +
          (i === 0 ? " top" : "") +
          (me ? " me" : "") +
          (p.online ? "" : " offline"),
      },
      h("div", { class: "num" }, String(i + 1)),
      avatar(p.av, i === 0 ? 52 : 36),
      h(
        "div",
        { class: "name" },
        p.name,
        me ? h("span", { class: "tag" }, "you") : null,
        QTYPES[(R().qtype || {})[uid]]
          ? h(
              "span",
              { class: "qtype" },
              QTYPES[(R().qtype || {})[uid]].icon +
                " " +
                QTYPES[(R().qtype || {})[uid]].label,
            )
          : null,
      ),
    );
    if (i === 0)
      row.append(
        h("div", { class: "muted", style: "font-size:13px" }, "speaking"),
      );
    container.append(row);
  });
}

// the DM's "Done, next": the person speaking is done (from the queue card or the question bar)
export const nextQuestion = U("Next question", () => {
  const q = queue();
  if (q.length) W({ ["hands/" + q[0]]: null, ["qtype/" + q[0]]: null });
});

/* ---------- question types ---------- */
export const QTYPES = {
  quick: { icon: "❓", label: "Quick question" },
  rules: { icon: "📖", label: "Rules question" },
  action: { icon: "⚔️", label: "Wants to do something" },
};

export function askQuestion() {
  const uid = meUid();
  if (queue().includes(uid)) {
    $("#handPos").textContent = "Leaving…";
    W({ ["hands/" + uid]: null, ["qtype/" + uid]: null }).catch(quiet);
    return;
  }
  openSheet("Raise your hand", () => {
    const wrap = h("div");
    const pick = (type) => {
      closeSheet();
      $("#handPos").textContent = "Joining…";
      W({ ["hands/" + uid]: B.TS, ["qtype/" + uid]: type || null }).catch(
        quiet,
      );
    };
    wrap.append(
      h(
        "button",
        {
          class: "cond",
          style: "width:100%;margin-bottom:6px",
          onclick: () => pick(null),
        },
        h("b", {}, "✋ Just raise my hand"),
      ),
    );
    Object.entries(QTYPES).forEach(([k, q]) =>
      wrap.append(
        h(
          "button",
          {
            class: "cond",
            style: "width:100%;margin-bottom:6px",
            onclick: () => pick(k),
          },
          h(
            "b",
            {},
            q.icon +
              " " +
              (k === "action" ? "I want to do something" : q.label),
          ),
        ),
      ),
    );
    return wrap;
  });
}

// the DM's "Clear all": asks for a second tap, then everyone's hand goes down
export function clearQuestions(e) {
  const q = queue();
  if (!q.length) return;
  confirmTap(
    e.currentTarget,
    "Tap again to clear",
    U("Clear questions", () => {
      const upd = {};
      Object.keys(R().hands || {}).forEach((u) => {
        upd["hands/" + u] = null;
      });
      if (R().qtype) upd.qtype = null;
      W(upd);
    }),
  );
}
