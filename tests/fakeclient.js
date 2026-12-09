// Test-only backend with the same interface as the Firebase adapter in index.html.
window.PQ_BACKEND_FACTORY = function () {
  const url = "ws://127.0.0.1:" + (window.PQ_FAKE_PORT || 9200);
  let lastRev = -1;
  let ws,
    open = false,
    nextId = 1,
    user = null;
  const pending = new Map(),
    subs = new Map(),
    queue = [],
    authCbs = [],
    connCbs = [];
  try {
    user = JSON.parse(localStorage.getItem("fake.auth"));
  } catch {}
  function connect() {
    ws = new WebSocket(url);
    ws.onopen = () => {
      open = true;
      raw({ op: "auth", uid: user && user.uid });
      for (const [sid, s] of subs) raw({ op: "sub", sid, path: s.path });
      while (queue.length) ws.send(queue.shift());
      connCbs.forEach((cb) => cb(true));
    };
    ws.onclose = () => {
      open = false;
      connCbs.forEach((cb) => cb(false));
      setTimeout(connect, 500);
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.rev != null) {
        lastRev = m.rev;
        return;
      }
      if (m.sid) {
        const s = subs.get(m.sid);
        if (!s) return;
        if (m.error) {
          subs.delete(m.sid);
          s.err && s.err(new Error(m.error));
        } else s.cb(m.value);
        return;
      }
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      m.ok
        ? p.res(m)
        : p.rej(Object.assign(new Error(m.error), { code: m.error }));
    };
  }
  function raw(m) {
    const s = JSON.stringify(m);
    open ? ws.send(s) : queue.push(s);
  }
  function call(m) {
    return new Promise((res, rej) => {
      m.id = nextId++;
      pending.set(m.id, { res, rej });
      raw(m);
    });
  }
  function setUser(u) {
    user = u;
    localStorage.setItem("fake.auth", JSON.stringify(u));
    raw({ op: "auth", uid: u && u.uid });
    authCbs.forEach((cb) => cb(u));
  }
  connect();
  const flatten = (base, obj) =>
    Object.entries(obj).map(([k, v]) => [base + "/" + k, v]);
  // for the tests' sync(): latest revision seen, requests still waiting for a reply, connected?
  window.PQ_FAKE = {
    rev: () => lastRev,
    busy: () => pending.size + queue.length,
    connected: () => open,
  };
  return {
    TS: { ".sv": "timestamp" },
    onAuth(cb) {
      authCbs.push(cb);
      setTimeout(() => cb(user), 0);
      return () => {};
    },
    async signInAnon() {
      setUser({
        uid: "anon_" + Math.random().toString(36).slice(2, 10),
        email: null,
        anon: true,
      });
    },
    async signInEmail(email, pw) {
      const r = await call({ op: "login", email, pw });
      setUser({ uid: r.uid, email, anon: false });
    },
    async signUpEmail(email, pw) {
      const r = await call({ op: "signup", email, pw });
      setUser({ uid: r.uid, email, anon: false });
    },
    async resetPassword(email) {
      return true;
    },
    async signOut() {
      setUser(null);
    },
    watch(path, cb, err) {
      const sid = "s" + nextId++;
      subs.set(sid, { path, cb, err });
      raw({ op: "sub", sid, path });
      return () => {
        subs.delete(sid);
        raw({ op: "unsub", sid });
      };
    },
    async get(path) {
      return (await call({ op: "get", path })).value ?? null;
    },
    async set(path, v) {
      await call({ op: "write", changes: [[path, v]] });
    },
    async update(path, obj) {
      await call({ op: "write", changes: flatten(path, obj) });
    },
    async remove(path) {
      await call({ op: "write", changes: [[path, null]] });
    },
    async onDisconnectRemove(path) {
      await call({ op: "ondisc", path });
    },
    onConnected(cb) {
      connCbs.push(cb);
      setTimeout(() => cb(open), 0);
      return () => {};
    },
  };
};
