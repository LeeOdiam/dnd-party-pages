/* 📜 Handouts: a letter, a map, a wanted poster. The DM writes one (title, text, a picture), and shares it with
   everyone or with chosen players, or keeps it for later (prepared before the session). Players get a banner
   when one arrives, and a Handouts card to open them again.
   Where they live, outside rooms/ so only the players they're for can read them (database.rules.json):
     handouts/<code>/<id>    { t title, x text, img (has a picture), at (last saved), to: 'all' | 'none' | {uid: true} }
     handoutImg/<code>/<id>  the picture, a JPEG data URL (fetched when opened)
     hidx/<code>/<all|uid>/<id>  time it was shared: what each player may read. A player watches 'all' and their
                             own; the rules let them read a handout only when one of those lists it.
   The DM reads handouts/<code> whole. Saving again (an edit, or 🔔 Show again) re-shares it: players see it as
   new. Deleting the room deletes them (rooms/admin.js). */
import { B } from "../core/backend.js";
import { WR, quiet } from "../core/db.js";
import {
  $,
  buzz,
  confirmTap,
  h,
  openSheet,
  refreshSheet,
  toast,
} from "../core/dom.js";
import { S, inUids, isDM, meUid, prof } from "../core/state.js";
import { randKey, store } from "../core/util.js";
import { route } from "./router.js";

const H = {
  key: null,
  unsubs: [],
  dm: null,
  all: {},
  me: {},
  got: {},
  loading: {},
  img: {},
};
const MAX_TEXT = 4000;

/* ---------- watching ---------- */
export function maybeWatchHandouts() {
  const uid = meUid(),
    dm = isDM(),
    want =
      !S.code || !S.meta || !uid
        ? null
        : dm
          ? "dm:" + S.code + ":" + uid
          : S.member && S.member.status === "in"
            ? "p:" + S.code + ":" + uid
            : null;
  if (want === H.key) return;
  stopWatchingHandouts();
  if (!want) return;
  H.key = want;
  const code = S.code,
    refused = () => (H.key = null); // not allowed (any more): look again at the next change
  if (dm)
    H.unsubs.push(
      B.watch(
        "handouts/" + code,
        (v) => {
          H.dm = v || {};
          route();
          if ($("#sheetBody #hoNew")) refreshSheet(); // the DM's list is open: keep it current
        },
        refused,
      ),
    );
  else
    for (const who of ["all", uid])
      H.unsubs.push(
        B.watch(
          "hidx/" + code + "/" + who,
          (v) => {
            H[who === "all" ? "all" : "me"] = v || {};
            fetchNew(code);
            route();
          },
          refused,
        ),
      );
}

export function stopWatchingHandouts() {
  H.unsubs.forEach((u) => {
    try {
      u();
    } catch {}
  });
  Object.assign(H, {
    key: null,
    unsubs: [],
    dm: null,
    all: {},
    me: {},
    got: {},
    loading: {},
    img: {},
  });
}

// whether the open sheet is this handout
const showing = (id) =>
  !!document.querySelector('#sheetBody [data-ho-view="' + id + '"]');

// a player's handouts: id -> when it was shared with them
const idx = () => ({ ...H.all, ...H.me });

function fetchNew(code) {
  const ix = idx();
  for (const id of Object.keys(H.got)) if (!(id in ix)) delete H.got[id];
  for (const [id, at] of Object.entries(ix)) {
    if ((H.got[id] && H.got[id].at === at) || H.loading[id] === at) continue;
    H.loading[id] = at;
    B.get("handouts/" + code + "/" + id)
      .then((v) => {
        if (S.code !== code) return;
        delete H.loading[id];
        if (v) H.got[id] = { at, v };
        route();
        if (showing(id)) refreshSheet();
      })
      .catch(() => delete H.loading[id]);
  }
}

// what this phone can see, newest first: [{ id, v (the handout), at (when shared or saved) }]
export function handoutList() {
  if (isDM())
    return Object.entries(H.dm || {})
      .map(([id, v]) => ({ id, v, at: v.at }))
      .sort((a, b) => b.at - a.at);
  const ix = idx();
  return Object.entries(H.got)
    .filter(([id]) => id in ix)
    .map(([id, g]) => ({ id, v: g.v, at: ix[id] }))
    .sort((a, b) => b.at - a.at);
}

/* ---------- seen (per phone) ---------- */
const seenKey = () => "pq.hoSeen." + S.code;
const seen = () => store.get(seenKey(), {});
const markSeen = (id, at) => store.set(seenKey(), { ...seen(), [id]: at });
const unseen = () => {
  const s = seen();
  return handoutList().filter((x) => s[x.id] !== x.at);
};

/* ---------- reading one ---------- */
function picture(id, v) {
  const c = H.img[id];
  if (c && c.at === v.at)
    return h("img", {
      class: "ho-img",
      src: c.data,
      alt: v.t,
      title: "Tap to see it full size",
      onclick: (ev) => ev.currentTarget.classList.toggle("zoom"),
    });
  if (!H.img[id] || H.img[id].at !== v.at) {
    const code = S.code;
    H.img[id] = { at: v.at, data: null };
    B.get("handoutImg/" + code + "/" + id)
      .then((d) => {
        if (S.code !== code || !d) return;
        H.img[id] = { at: v.at, data: d };
        if (showing(id)) refreshSheet();
      })
      .catch(quiet);
  }
  return h("div", { class: "muted ho-loading" }, "Loading the picture…");
}

export function openHandout(id) {
  const find = () => handoutList().find((x) => x.id === id);
  const x = find();
  if (!x) return;
  markSeen(id, x.at);
  openSheet("📜 " + x.v.t, () => {
    const y = find(),
      wrap = h("div", { class: "ho-view", "data-ho-view": id });
    if (!y) return h("div", { class: "muted" }, "This handout was taken back.");
    if (y.v.img) wrap.append(picture(id, y.v));
    if (y.v.x) wrap.append(h("div", { class: "ho-text" }, y.v.x));
    if (isDM())
      wrap.append(h("div", { class: "muted ho-who" }, whoText(y.v.to)));
    return wrap;
  });
  route();
}

/* ---------- the player's screen: a banner for a new one, and the Handouts card ---------- */
let lastNew = null;
export function renderPlayerHandouts() {
  const banner = $("#pHandout"),
    card = $("#pHandouts");
  if (!banner || !card) return;
  const list = handoutList(),
    fresh = unseen(),
    n = fresh[0];
  banner.classList.toggle("on", !!n);
  banner.replaceChildren();
  if (n) {
    banner.append(
      h("span", { style: "flex:1" }, "📜 New handout: “" + n.v.t + "”"),
      h(
        "button",
        {
          class: "btn-small",
          id: "pHandoutOpen",
          onclick: () => openHandout(n.id),
        },
        "Open",
      ),
    );
    const key = n.id + "@" + n.at;
    if (lastNew !== key) {
      lastNew = key;
      buzz([120, 60, 120]);
    }
  }
  card.classList.toggle("hide", !list.length);
  const s = seen();
  card.replaceChildren(
    h(
      "div",
      { class: "card-head" },
      h("h2", {}, "📜 Handouts"),
      h("span", { class: "pill" }, String(list.length)),
    ),
    h(
      "div",
      { class: "list" },
      list.map((x) =>
        h(
          "button",
          {
            type: "button",
            class: "item ho-item",
            "data-ho": x.id,
            onclick: () => openHandout(x.id),
          },
          h(
            "span",
            { class: "name" },
            h("b", {}, x.v.t),
            s[x.id] !== x.at ? h("span", { class: "tag" }, "new") : null,
          ),
          h(
            "span",
            { class: "muted ho-when" },
            (x.v.img ? "🖼 " : "") + when(x.at),
          ),
        ),
      ),
    ),
  );
}
const when = (t) => {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString();
};

/* ---------- the DM: 📜 Handouts ---------- */
const players = () => inUids().filter((u) => u !== (S.meta && S.meta.dm));
const whoKeys = (to) =>
  to === "all" ? ["all"] : to && typeof to === "object" ? Object.keys(to) : [];
function whoText(to) {
  if (to === "all") return "Shared with everyone";
  const k = whoKeys(to);
  return k.length
    ? "Shared with " + k.map((u) => prof(u).name).join(", ")
    : "Not shared yet";
}

export function openHandouts() {
  openSheet("📜 Handouts", () => {
    const wrap = h("div"),
      list = handoutList();
    wrap.append(
      h(
        "p",
        { class: "muted", style: "margin-top:0;font-size:13px" },
        "A letter, a map, a picture of a door. Share it with everyone or only some players, or keep it ready " +
          "for later. Players can open their handouts again any time.",
      ),
      h(
        "button",
        {
          class: "btn-gold btn-big",
          id: "hoNew",
          onclick: () => openEditor(null),
        },
        "＋ New handout",
      ),
    );
    if (!list.length)
      wrap.append(h("div", { class: "empty" }, "No handouts yet."));
    for (const x of list) {
      const shared = whoKeys(x.v.to).length > 0;
      wrap.append(
        h(
          "div",
          { class: "item ho-dm", "data-ho": x.id },
          h(
            "div",
            {
              class: "name",
              style: "cursor:pointer",
              onclick: () => openHandout(x.id),
            },
            h("b", {}, (x.v.img ? "🖼 " : "") + x.v.t),
            h("span", { class: "life" }, whoText(x.v.to)),
          ),
          shared
            ? h(
                "button",
                {
                  class: "iconbtn",
                  title: "Show it to them again",
                  onclick: () => showAgain(x.id),
                },
                "🔔",
              )
            : null,
          h(
            "button",
            {
              class: "iconbtn",
              title: "Change",
              onclick: () => openEditor(x.id),
            },
            "✎",
          ),
          h(
            "button",
            {
              class: "iconbtn",
              title: "Delete",
              onclick: (ev) =>
                confirmTap(ev.currentTarget, "Delete?", () =>
                  removeHandout(x.id),
                ),
            },
            "✕",
          ),
        ),
      );
    }
    return wrap;
  });
}

/* ---------- writing and changing one ---------- */
let draft = null; // { id, t, x, img (data URL | null), imgChanged, to: 'all' | 'some' | 'none', pick: {uid: true} }

function openEditor(id) {
  const old = id && (H.dm || {})[id];
  draft = old
    ? {
        id,
        t: old.t,
        x: old.x || "",
        img: null,
        hadImg: !!old.img,
        imgChanged: false,
        to: old.to === "all" ? "all" : old.to === "none" ? "none" : "some",
        pick: old.to && typeof old.to === "object" ? { ...old.to } : {},
      }
    : {
        id: null,
        t: "",
        x: "",
        img: null,
        hadImg: false,
        imgChanged: false,
        to: "all",
        pick: {},
      };
  if (old && old.img) {
    const code = S.code;
    B.get("handoutImg/" + code + "/" + id)
      .then((d) => {
        if (draft && draft.id === id && !draft.imgChanged && d) {
          draft.img = d;
          if ($("#sheetBody .ho-form")) refreshSheet();
        }
      })
      .catch(quiet);
  }
  openSheet(old ? "📜 Change handout" : "📜 New handout", editorSheet);
}

function editorSheet() {
  const d = draft,
    wrap = h("div", { class: "ho-form" });
  if (!d) return wrap;
  const file = h("input", {
    type: "file",
    id: "hoFile",
    accept: "image/*",
    style: "display:none",
    onchange: (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      shrinkPicture(f)
        .then((data) => {
          d.img = data;
          d.imgChanged = true;
          refreshSheet();
        })
        .catch(() => toast("Couldn’t read that picture.", true));
    },
  });
  wrap.append(
    h("label", { for: "hoTitle" }, "Title"),
    h("input", {
      id: "hoTitle",
      maxlength: "60",
      placeholder: "e.g. The innkeeper’s letter",
      value: d.t,
      oninput: (ev) => (d.t = ev.target.value),
    }),
    h("label", { for: "hoText" }, "Text (optional)"),
    h("textarea", {
      id: "hoText",
      rows: "6",
      maxlength: String(MAX_TEXT),
      placeholder: "What it says",
      oninput: (ev) => (d.x = ev.target.value),
    }),
    h("label", {}, "Picture (optional)"),
    d.img
      ? h(
          "div",
          { class: "ho-pic" },
          h("img", { class: "ho-img", src: d.img, alt: "" }),
          h(
            "button",
            {
              class: "btn-small btn-ghost",
              id: "hoNoPic",
              onclick: () => {
                d.img = null;
                d.imgChanged = true;
                refreshSheet();
              },
            },
            "Remove picture",
          ),
        )
      : d.hadImg && !d.imgChanged
        ? h("div", { class: "muted ho-loading" }, "Loading the picture…")
        : h(
            "button",
            { class: "btn-ghost", id: "hoPic", onclick: () => file.click() },
            "📷 Add a picture",
          ),
    file,
    h("label", {}, "Who sees it"),
    h(
      "div",
      { class: "seg", role: "group", "aria-label": "Who sees it" },
      [
        ["all", "Everyone"],
        ["some", "Some players"],
        ["none", "Not yet"],
      ].map(([v, l]) =>
        h(
          "button",
          {
            type: "button",
            class: d.to === v ? "on" : "",
            "data-to": v,
            "aria-pressed": String(d.to === v),
            onclick: () => {
              d.to = v;
              refreshSheet();
            },
          },
          l,
        ),
      ),
    ),
  );
  // (a textarea's text isn't an attribute: set it once it's made)
  wrap.querySelector("#hoText").value = d.x;
  if (d.to === "some")
    wrap.append(
      h(
        "div",
        { class: "rest-who" },
        players().map((u) =>
          h(
            "label",
            { class: "check ho-who-pick" },
            h("input", {
              type: "checkbox",
              "data-uid": u,
              checked: !!d.pick[u],
              onchange: (ev) => {
                if (ev.target.checked) d.pick[u] = true;
                else delete d.pick[u];
              },
            }),
            " " + prof(u).name,
          ),
        ),
      ),
    );
  wrap.append(
    h(
      "button",
      { class: "btn-gold btn-big", id: "hoSave", onclick: saveDraft },
      d.to === "none" ? "💾 Keep it for later" : "📜 Share",
    ),
  );
  return wrap;
}

function saveDraft() {
  const d = draft,
    code = S.code;
  const t = String(d.t || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60),
    x = String(d.x || "")
      .slice(0, MAX_TEXT)
      .trim();
  if (!t) return toast("Give it a title.");
  const pick = Object.keys(d.pick).filter((u) => players().includes(u));
  if (d.to === "some" && !pick.length) return toast("Tick who sees it.");
  const to =
    d.to === "all"
      ? "all"
      : d.to === "none"
        ? "none"
        : Object.fromEntries(pick.map((u) => [u, true]));
  const id = d.id || "h" + randKey().slice(1),
    old = (H.dm || {})[id],
    img = d.imgChanged ? !!d.img : !!(old && old.img);
  const v = { t, at: B.TS, to };
  if (x) v.x = x;
  if (img) v.img = true;
  const upd = { ["handouts/" + code + "/" + id]: v };
  if (d.imgChanged) upd["handoutImg/" + code + "/" + id] = d.img || null;
  // who may read it: take it from those no longer listed, (re)share with the rest (they see it as new)
  const now = whoKeys(to);
  for (const k of whoKeys(old && old.to))
    if (!now.includes(k)) upd["hidx/" + code + "/" + k + "/" + id] = null;
  for (const k of now) upd["hidx/" + code + "/" + k + "/" + id] = B.TS;
  WR(upd)
    .then(() => {
      draft = null;
      toast(
        now.length ? "📜 Shared “" + t + "”" : "💾 “" + t + "” kept for later",
      );
      openHandouts();
    })
    .catch(quiet);
}

function showAgain(id) {
  const v = (H.dm || {})[id];
  if (!v) return;
  const upd = {};
  for (const k of whoKeys(v.to))
    upd["hidx/" + S.code + "/" + k + "/" + id] = B.TS;
  WR(upd)
    .then(() => toast("🔔 Shown again: “" + v.t + "”"))
    .catch(quiet);
}

function removeHandout(id) {
  const v = (H.dm || {})[id],
    code = S.code;
  if (!v) return;
  const upd = {
    ["handouts/" + code + "/" + id]: null,
    ["handoutImg/" + code + "/" + id]: null,
  };
  for (const k of whoKeys(v.to))
    upd["hidx/" + code + "/" + k + "/" + id] = null;
  WR(upd)
    .then(() => toast("Deleted “" + v.t + "”"))
    .catch(quiet);
}

// a player's spot goes to a new phone (rooms/admin.js): handouts for that player follow (root paths into upd)
export function moveHandouts(from, to, upd) {
  for (const [id, v] of Object.entries(H.dm || {}))
    if (v.to && typeof v.to === "object" && v.to[from]) {
      upd["handouts/" + S.code + "/" + id + "/to/" + from] = null;
      upd["handouts/" + S.code + "/" + id + "/to/" + to] = true;
      upd["hidx/" + S.code + "/" + from + "/" + id] = null;
      upd["hidx/" + S.code + "/" + to + "/" + id] = B.TS;
    }
  return upd;
}

// a picture small enough for the database: at most 1280 px on its longest side, as a JPEG
export async function shrinkPicture(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = url;
    });
    for (const [side, q] of [
      [1280, 0.82],
      [1024, 0.7],
      [800, 0.6],
    ]) {
      const k = Math.min(
          1,
          side / Math.max(img.naturalWidth, img.naturalHeight),
        ),
        c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; // a transparent PNG gets a white page, not black
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", q);
      if (data.length <= 1400000) return data;
    }
    throw new Error("too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}
