/* Admin/host sign-in and inviting hosts. */
import { B } from "../core/backend.js";
import { quiet } from "../core/db.js";
import { $, confirmTap, errText, h, show, toast } from "../core/dom.js";
import { app, meUid } from "../core/state.js";
import { rollDie } from "../core/util.js";
import { openProfile } from "../screens/profile.js";

/* =========================================================
   OWNER SIGN-IN
   ========================================================= */
// 'admin' (set in the Firebase console), 'host' (invited by the admin) or null
export async function getRole() {
  const uid = meUid();
  if (!uid || !app.user || app.user.anon) return null;
  if (await B.get("admins/" + uid).catch(() => null)) return "admin";
  if (await B.get("hosts/" + uid).catch(() => null)) return "host";
  return null;
}

export let myRole = null;

export async function renderOwnerLine() {
  const line = $("#ownerLine");
  if (!line) return;
  const signedIn = app.user && !app.user.anon && app.user.email;
  myRole = signedIn ? await getRole() : null;
  line.replaceChildren();
  line.classList.toggle("hide", !signedIn);
  $("#btnHosts").classList.toggle("hide", myRole !== "admin");
  if (signedIn)
    line.append(
      "Signed in" +
        (myRole ? " as " + myRole : "") +
        ": " +
        app.user.email +
        " · ",
      h(
        "a",
        {
          href: "#",
          style: "color:var(--gold2)",
          onclick: (e) => {
            e.preventDefault();
            B.signOut();
          },
        },
        "Sign out",
      ),
    );
}

export async function checkAdminAndContinue() {
  const st = $("#loginStatus");
  const role = await getRole();
  renderOwnerLine();
  if (role) {
    st.textContent = "";
    openProfile("host");
    return;
  }
  $("#myUid").value = meUid();
  $("#loginForm").classList.add("hide");
  $("#redeemCard").classList.remove("hide");
  st.textContent = "";
  setTimeout(() => $("#inviteCode").focus(), 50);
}

export let signUpMode = false;

export function setLoginMode(up) {
  signUpMode = up;
  $("#loginTitle").textContent = up ? "Create a host account" : "Host sign-in";
  $("#btnLogin").textContent = up ? "Create account" : "Sign in";
  $("#btnLoginMode").textContent = up
    ? "I already have an account"
    : "New here? Create an account";
  $("#loginPw").setAttribute(
    "autocomplete",
    up ? "new-password" : "current-password",
  );
  $("#btnForgot").classList.toggle("hide", up);
}

export function resetLoginScreen() {
  $("#loginForm").classList.remove("hide");
  $("#redeemCard").classList.add("hide");
  $("#loginStatus").textContent = "";
  $("#loginStatus").classList.remove("err");
}

export async function redeemInvite() {
  const st = $("#loginStatus");
  st.classList.remove("err");
  const code = $("#inviteCode")
    .value.toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z2-9]{8}$/.test(code)) {
    st.textContent = "Invite codes are 8 letters and numbers.";
    st.classList.add("err");
    return;
  }
  st.textContent = "Checking code…";
  try {
    // one write: become a host AND use up the invite (the rules only allow both together)
    await B.update("", {
      ["hosts/" + meUid()]: {
        email: (app.user && app.user.email) || "",
        invite: code,
        at: B.TS,
      },
      ["invites/" + code]: null,
    });
    st.textContent = "";
    toast("🎉 You’re a host now. You can create rooms.");
    renderOwnerLine();
    openProfile("host");
  } catch (e) {
    st.textContent =
      "That code isn’t valid, was already used, or has expired. Ask the admin for a new one.";
    st.classList.add("err");
  }
}

/* ---------- manage hosts (admin) ---------- */
export const INVITE_DAYS = 7;

export const HS = { unsubs: [], invites: {}, hosts: {}, fresh: null };

export function inviteCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I to avoid mix-ups
  let c = "";
  for (let i = 0; i < 8; i++) c += A[rollDie(A.length) - 1];
  return c;
}

export const fmtDate = (t) => {
  try {
    return new Date(t).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "";
  }
};

export function openHosts() {
  closeHosts();
  HS.fresh = null;
  HS.unsubs.push(
    B.watch(
      "invites",
      (v) => {
        HS.invites = v || {};
        tidyInvites();
        renderHosts();
      },
      () => toast("Only the admin can manage hosts."),
    ),
  );
  HS.unsubs.push(
    B.watch(
      "hosts",
      (v) => {
        HS.hosts = v || {};
        renderHosts();
      },
      () => {},
    ),
  );
  renderHosts();
  show("hosts");
}

export function closeHosts() {
  HS.unsubs.forEach((u) => {
    try {
      u();
    } catch {}
  });
  HS.unsubs = [];
}

export function tidyInvites() {
  // expired invites are deleted automatically
  const old = Object.entries(HS.invites).filter(
    ([, i]) =>
      typeof i.created === "number" &&
      Date.now() - i.created > INVITE_DAYS * 86400000,
  );
  if (old.length)
    B.update(
      "",
      Object.fromEntries(old.map(([c]) => ["invites/" + c, null])),
    ).catch(quiet);
}

export async function createInvite() {
  // who it's for (required): it's how the admin tells the codes apart, and it greets them in the invite
  const inp = $("#invLabel"),
    label = String(inp.value || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 30);
  if (!label) {
    toast("Type who the code is for first (e.g. Sam).");
    inp.focus();
    return;
  }
  let code = inviteCode();
  for (let i = 0; i < 5 && code in HS.invites; i++) code = inviteCode();
  try {
    await B.set("invites/" + code, { by: meUid(), created: B.TS, label });
    HS.fresh = { code, label };
    $("#invLabel").value = "";
    renderHosts();
  } catch (e) {
    toast(errText(e));
  }
}

export async function shareInvite(code, label) {
  const u = new URL(location.href);
  u.hash = "";
  u.search = "";
  const text =
    (label ? label + ", y" : "Y") +
    "ou’re invited to host games on Party Queue.\n1. Open " +
    u.toString() +
    "\n2. Tap “Create a room (host)”, then “New here? Create an account”\n3. Enter invite code: " +
    code +
    "\n(The code works once and expires in " +
    INVITE_DAYS +
    " days.)";
  try {
    if (navigator.share) {
      await navigator.share({ title: "Party Queue host invite", text });
      return;
    }
  } catch {
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast("Invite copied. Paste it in a message.");
  } catch {
    toast("Code: " + code);
  }
}

export function renderHosts() {
  const nw = $("#invNew");
  nw.replaceChildren();
  if (HS.fresh && HS.invites[HS.fresh.code]) {
    const { code, label } = HS.fresh;
    nw.append(
      h(
        "div",
        { class: "deathbox stable", style: "text-align:center" },
        h(
          "div",
          { class: "muted", style: "font-size:13px" },
          "Invite code" + (label ? " for " + label : ""),
        ),
        h(
          "div",
          { class: "roomcode", style: "font-size:32px;margin:6px 0" },
          code,
        ),
        h(
          "div",
          { class: "muted", style: "font-size:12px" },
          "Works once. Expires in " + INVITE_DAYS + " days.",
        ),
        h(
          "div",
          { class: "actions" },
          h(
            "button",
            { class: "btn-gold", onclick: () => shareInvite(code, label) },
            "Send invite",
          ),
        ),
      ),
    );
  }
  const inv = Object.entries(HS.invites).sort(
    (a, b) => (b[1].created || 0) - (a[1].created || 0),
  );
  $("#invCount").textContent = String(inv.length);
  const il = $("#invList");
  il.replaceChildren();
  if (!inv.length)
    il.append(h("div", { class: "empty" }, "No unused invites."));
  inv.forEach(([code, i]) =>
    il.append(
      h(
        "div",
        { class: "item" },
        h(
          "div",
          { class: "name" },
          h("b", { style: "letter-spacing:.1em" }, code),
          i.label ? " · " + i.label : "",
          h(
            "span",
            { class: "life" },
            "Expires " + fmtDate((i.created || 0) + INVITE_DAYS * 86400000),
          ),
        ),
        h(
          "button",
          { class: "btn-small", onclick: () => shareInvite(code, i.label) },
          "Send",
        ),
        h(
          "button",
          {
            class: "iconbtn",
            title: "Cancel invite",
            onclick: (ev) =>
              confirmTap(ev.currentTarget, "Cancel?", () =>
                B.remove("invites/" + code).catch((e) => toast(errText(e))),
              ),
          },
          "✕",
        ),
      ),
    ),
  );
  const hs = Object.entries(HS.hosts).sort(
    (a, b) => (a[1].at || 0) - (b[1].at || 0),
  );
  $("#hostCount").textContent = String(hs.length);
  const hl = $("#hostList");
  hl.replaceChildren();
  if (!hs.length)
    hl.append(
      h(
        "div",
        { class: "empty" },
        "No hosts yet. Create an invite code above.",
      ),
    );
  hs.forEach(([uid, x]) =>
    hl.append(
      h(
        "div",
        { class: "item" },
        h(
          "div",
          { class: "name" },
          x.email || "Host",
          h("span", { class: "life" }, "Host since " + fmtDate(x.at)),
        ),
        h(
          "button",
          {
            class: "btn-small btn-ghost",
            onclick: (ev) =>
              confirmTap(ev.currentTarget, "Tap to remove", () =>
                B.remove("hosts/" + uid)
                  .then(() =>
                    toast((x.email || "Host") + " can no longer create rooms."),
                  )
                  .catch((e) => toast(errText(e))),
              ),
          },
          "Remove",
        ),
      ),
    ),
  );
}

// the sign-in screen and the host accounts screen
export function wireAccounts() {
  $("#btnHosts").onclick = () => openHosts();

  $("#btnInvite").onclick = () => createInvite();

  $("#btnLoginMode").onclick = () => setLoginMode(!signUpMode);

  $("#btnRedeem").onclick = () => redeemInvite();

  $("#inviteCode").addEventListener("keydown", (e) => {
    if (e.key === "Enter") redeemInvite();
  });

  $("#btnSignOut2").onclick = async () => {
    await B.signOut();
    resetLoginScreen();
    setLoginMode(false);
  };

  $("#btnForgot").onclick = async () => {
    const st = $("#loginStatus");
    st.classList.remove("err");
    const email = $("#loginEmail").value.trim();
    if (!email) {
      st.textContent = "Type your email above, then tap Forgot password.";
      st.classList.add("err");
      return;
    }
    try {
      await B.resetPassword(email);
      st.textContent =
        "If that email has an account, a reset link is on its way.";
    } catch (e) {
      st.textContent = errText(e);
      st.classList.add("err");
    }
  };

  $("#btnLogin").onclick = async () => {
    const st = $("#loginStatus");
    st.classList.remove("err");
    const email = $("#loginEmail").value.trim(),
      pw = $("#loginPw").value;
    if (app.user && !app.user.anon) {
      st.textContent = "Checking…";
      return checkAdminAndContinue();
    }
    if (!email || !pw) {
      st.textContent = "Enter your email and password.";
      st.classList.add("err");
      return;
    }
    st.textContent = signUpMode ? "Creating your account…" : "Signing in…";
    try {
      if (signUpMode) await B.signUpEmail(email, pw);
      else await B.signInEmail(email, pw);
      app.user = B.current() || app.user;
      $("#loginPw").value = "";
      await checkAdminAndContinue();
    } catch (e) {
      st.textContent = errText(e);
      st.classList.add("err");
    }
  };

  $("#copyUid").onclick = async () => {
    try {
      await navigator.clipboard.writeText($("#myUid").value);
      toast("Copied");
    } catch {
      $("#myUid").select();
    }
  };
}
