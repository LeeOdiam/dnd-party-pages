/* Building the page: h() element builder, screens, toasts, the pop-up sheet. */
import { S } from "./state.js";
import { safeColor } from "./util.js";

/* ---------- utils ---------- */
export const $ = (s) => document.querySelector(s);

export const $$ = (s) => [...document.querySelectorAll(s)];

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function")
      el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export function avatar(av, size, enemy) {
  const el = h("div", { class: "av" + (enemy ? " enemy" : "") });
  el.style.width = el.style.height = size + "px";
  el.style.fontSize = Math.round(size * 0.55) + "px";
  if (
    av &&
    av.type === "photo" &&
    typeof av.data === "string" &&
    av.data.startsWith("data:image/jpeg;base64,")
  ) {
    const img = h("img", { alt: "" });
    img.src = av.data;
    el.append(img);
  } else {
    if (!enemy) el.style.background = safeColor(av && av.color);
    el.textContent = (av && av.emoji) || "🙂";
  }
  return el;
}

export function buzz(p) {
  try {
    navigator.vibrate && navigator.vibrate(p);
  } catch {}
}

export let currentScreen = null;

export function show(id) {
  if (currentScreen !== id) window.scrollTo(0, 0);
  currentScreen = id;
  $$(".screen").forEach((s) => s.classList.toggle("on", s.id === id));
  $("#handbar").classList.toggle("on", id === "player");
  // the floating dice button, inside a room
  const fab = $("#diceFab");
  if (fab) fab.classList.toggle("on", id === "player" || id === "dm");
}

export function confirmTap(btn, label, fn) {
  if (btn.dataset.armed) {
    clearTimeout(+btn.dataset.armed);
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.orig;
    fn();
    return;
  }
  btn.dataset.orig = btn.textContent;
  btn.textContent = label;
  btn.dataset.armed = setTimeout(() => {
    delete btn.dataset.armed;
    btn.textContent = btn.dataset.orig;
  }, 2500);
}

export let toastTimer;

// a moment without toasts: several changes made at once say so in one toast of their own (loud)
let hushUntil = 0;
export function hushToasts(ms) {
  hushUntil = Date.now() + ms;
}

export function toast(msg, loud) {
  if (!loud && Date.now() < hushUntil) return;
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 4000);
}

export function errText(e) {
  const s = String((e && (e.code || e.message)) || e || "");
  if (/permission/i.test(s)) return "Not allowed (permission denied).";
  if (/network|offline|unavailable/i.test(s))
    return "No connection. Check your internet.";
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/i.test(s))
    return "Wrong email or password.";
  if (/too-many-requests/i.test(s))
    return "Too many tries. Wait a minute and try again.";
  if (/email-already-in-use/i.test(s))
    return "That email already has an account. Tap \u201cI already have an account\u201d and sign in.";
  if (/weak-password/i.test(s))
    return "Use a password of at least 6 characters.";
  if (/missing-email/i.test(s)) return "Enter your email first.";
  if (/admin-restricted|operation-not-allowed/i.test(s))
    return "This sign-in method isn’t turned on in Firebase (setup guide, step 3).";
  return "Something went wrong. " + s;
}

export let wakeLock = null;

export async function keepAwake() {
  try {
    if ("wakeLock" in navigator && document.visibilityState === "visible")
      wakeLock = await navigator.wakeLock.request("screen");
  } catch {}
}

export function joinLink(code) {
  const u = new URL(location.href);
  u.hash = "";
  u.search = "";
  u.searchParams.set("code", code);
  return u.toString();
}

/* ---------- sheet (pop-up panel) ---------- */
export function keepRebuild(container, el) {
  const keep = {};
  let focus = null;
  container.querySelectorAll("input[data-keep]").forEach((i) => {
    keep[i.dataset.keep] = i.value;
    if (document.activeElement === i) focus = i.dataset.keep;
  });
  container.replaceChildren(el);
  container.querySelectorAll("input[data-keep]").forEach((i) => {
    if (keep[i.dataset.keep] != null) i.value = keep[i.dataset.keep];
    if (focus === i.dataset.keep) i.focus();
  });
}

export function openSheet(title, render) {
  S.sheet = { title, render };
  $("#sheet").classList.add("on");
  refreshSheet();
}

export function refreshSheet() {
  if (!S.sheet) return;
  $("#sheetTitle").textContent = S.sheet.title;
  try {
    keepRebuild($("#sheetBody"), S.sheet.render());
  } catch (e) {
    console.error(e);
    closeSheet();
  }
}

export function closeSheet() {
  S.sheet = null;
  $("#sheet").classList.remove("on");
  $("#sheetBody").replaceChildren();
}

// the pop-up sheet: Done, or a tap outside it, closes it
export function wireSheet() {
  $("#sheetClose").onclick = closeSheet;

  $("#sheet").addEventListener("click", (e) => {
    if (e.target.id === "sheet") closeSheet();
  });
}
