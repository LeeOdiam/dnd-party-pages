// Minimal stand-in for Firebase Realtime Database + auth, for local testing only.
// Enforces database.rules.json with the same cascade/validate semantics as RTDB.
const { WebSocketServer } = require("ws");
const fs = require("fs");
const RULES = JSON.parse(fs.readFileSync(process.argv[2], "utf8")).rules;
const SEED = process.argv[3]
  ? JSON.parse(fs.readFileSync(process.argv[3], "utf8"))
  : {};
const ACCOUNTS = {
  "owner@test.com": { pw: "secret1", uid: "OWNER1" },
  "notadmin@test.com": { pw: "secret2", uid: "NOTADMIN" },
};
let ROOT = SEED;
const log = [];

const split = (p) =>
  String(p || "")
    .split("/")
    .filter(Boolean);
const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
function getAt(obj, parts) {
  let o = obj;
  for (const k of parts) {
    if (o == null || typeof o !== "object") return null;
    o = o[k];
  }
  return o === undefined ? null : o;
}
function prune(v) {
  if (v === null || typeof v !== "object") return v;
  const out = {};
  let any = false;
  for (const [k, c] of Object.entries(v)) {
    const p = prune(c);
    if (p !== null && p !== undefined) {
      out[k] = p;
      any = true;
    }
  }
  return any ? out : null;
}
function setAt(obj, parts, val) {
  if (!parts.length) return prune(clone(val));
  const root = obj && typeof obj === "object" ? clone(obj) : {};
  let o = root;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] == null || typeof o[parts[i]] !== "object")
      o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = clone(val);
  return prune(root) || {};
}
function resolveTS(v, now) {
  if (v && typeof v === "object") {
    if (v[".sv"] === "timestamp") return now;
    if (Array.isArray(v)) return v.map((x) => resolveTS(x, now));
    const o = {};
    for (const [k, c] of Object.entries(v)) o[k] = resolveTS(c, now);
    return o;
  }
  return v;
}

class Snap {
  constructor(tree, parts) {
    this.tree = tree;
    this.parts = parts;
  }
  child(p) {
    return new Snap(this.tree, this.parts.concat(split(p)));
  }
  parent() {
    return new Snap(this.tree, this.parts.slice(0, -1));
  }
  val() {
    const v = getAt(this.tree, this.parts);
    return v === null ? null : typeof v === "object" ? clone(v) : v;
  }
  exists() {
    return getAt(this.tree, this.parts) !== null;
  }
  hasChild(p) {
    return this.child(p).exists();
  }
  hasChildren(arr) {
    const v = getAt(this.tree, this.parts);
    if (!v || typeof v !== "object") return false;
    return (arr || Object.keys(v)).every((k) => v[k] != null);
  }
  isString() {
    return typeof getAt(this.tree, this.parts) === "string";
  }
  isNumber() {
    return typeof getAt(this.tree, this.parts) === "number";
  }
  isBoolean() {
    return typeof getAt(this.tree, this.parts) === "boolean";
  }
}
String.prototype.beginsWith = function (s) {
  return this.startsWith(s);
};
String.prototype.matches = function (re) {
  return re.test(this);
};

function evalRule(expr, ctx) {
  if (expr === true || expr === "true") return true;
  if (expr === false || expr === "false" || expr == null) return false;
  const names = Object.keys(ctx);
  try {
    return !!new Function(...names, "return (" + expr + ");")(
      ...names.map((n) => ctx[n]),
    );
  } catch (e) {
    return false;
  }
}
// walk rule tree along parts, returning [{rules, vars}] per depth (0..parts.length)
function ruleChain(parts) {
  const chain = [{ rules: RULES, vars: {} }];
  let node = RULES,
    vars = {};
  for (const k of parts) {
    if (!node) {
      chain.push({ rules: null, vars });
      continue;
    }
    let next = node[k];
    if (next === undefined) {
      const w = Object.keys(node).find((x) => x.startsWith("$"));
      if (w) {
        next = node[w];
        vars = { ...vars, [w]: k };
      }
    }
    node = next || null;
    chain.push({ rules: node, vars });
  }
  return chain;
}
function canRead(auth, parts) {
  const chain = ruleChain(parts);
  for (let d = 0; d < chain.length; d++) {
    const r = chain[d].rules;
    if (!r || r[".read"] === undefined) continue;
    const ctx = {
      auth,
      root: new Snap(ROOT, []),
      data: new Snap(ROOT, parts.slice(0, d)),
      now: Date.now(),
      ...chain[d].vars,
    };
    if (evalRule(r[".read"], ctx)) return true;
  }
  return false;
}
function canWrite(auth, parts, newRoot) {
  const chain = ruleChain(parts);
  for (let d = 0; d < chain.length; d++) {
    const r = chain[d].rules;
    if (!r || r[".write"] === undefined) continue;
    const p = parts.slice(0, d);
    const ctx = {
      auth,
      root: new Snap(ROOT, []),
      data: new Snap(ROOT, p),
      newData: new Snap(newRoot, p),
      now: Date.now(),
      ...chain[d].vars,
    };
    if (evalRule(r[".write"], ctx)) return true;
  }
  return false;
}
// validate: ancestors of the written path, and every non-null node in the new subtree
function validate(auth, parts, newRoot) {
  const now = Date.now();
  const check = (rules, p, vars) => {
    if (!rules || rules[".validate"] === undefined) return true;
    if (getAt(newRoot, p) === null) return true;
    const ctx = {
      auth,
      root: new Snap(ROOT, []),
      data: new Snap(ROOT, p),
      newData: new Snap(newRoot, p),
      now,
      ...vars,
    };
    return evalRule(rules[".validate"], ctx);
  };
  const chain = ruleChain(parts);
  for (let d = 0; d < chain.length; d++)
    if (!check(chain[d].rules, parts.slice(0, d), chain[d].vars))
      return "validate failed at /" + parts.slice(0, d).join("/");
  const walk = (rules, p, vars) => {
    const v = getAt(newRoot, p);
    if (v === null || typeof v !== "object" || !rules) return null;
    for (const k of Object.keys(v)) {
      let cr = rules[k],
        cv = vars;
      if (cr === undefined) {
        const w = Object.keys(rules).find((x) => x.startsWith("$"));
        if (w) {
          cr = rules[w];
          cv = { ...vars, [w]: k };
        }
      }
      if (!cr) continue;
      if (!check(cr, p.concat(k), cv))
        return "validate failed at /" + p.concat(k).join("/");
      const e = walk(cr, p.concat(k), cv);
      if (e) return e;
    }
    return null;
  };
  const last = chain[chain.length - 1];
  return walk(last.rules, parts, last.vars);
}
function applyWrite(auth, changes) {
  // changes: [[parts, value]]
  const now = Date.now();
  let newRoot = ROOT;
  changes = changes.map(([p, v]) => [p, resolveTS(v, now)]);
  for (const [p, v] of changes) newRoot = setAt(newRoot, p, v);
  for (const [p] of changes) {
    if (!canWrite(auth, p, newRoot))
      return "permission_denied: write /" + p.join("/");
    const e = validate(auth, p, newRoot);
    if (e) return "permission_denied: " + e;
  }
  ROOT = newRoot;
  return null;
}

const clients = new Set();
// Every change to the data (or to who can see it) gets a new revision number, sent to every client
// after its updates. Tests wait until every page has seen the latest one (see harness.py: sync).
let REV = 0;
function pushAll() {
  REV++;
  for (const c of clients) {
    for (const [sid, s] of c.subs) {
      if (!canRead(c.auth, s.parts)) {
        if (!s.cancelled) {
          s.cancelled = true;
          c.send({ sid, error: "permission_denied" });
        }
        c.subs.delete(sid);
        continue;
      }
      const v = JSON.stringify(getAt(ROOT, s.parts));
      if (v !== s.last) {
        s.last = v;
        c.send({ sid, value: JSON.parse(v) });
      }
    }
    c.send({ rev: REV });
  }
}
// One port: WebSocket for the app, plus POST /seed for test setup (writes without the rules).
const server = require("http").createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/seed") {
    res.writeHead(404);
    return res.end();
  }
  let body = "";
  req.on("data", (d) => (body += d));
  req.on("end", () => {
    for (const [p, v] of JSON.parse(body)) ROOT = setAt(ROOT, split(p), v);
    pushAll();
    res.end("ok");
  });
});
const wss = new WebSocketServer({ server });
server.listen(+(process.env.PORT || 9200), "127.0.0.1");
wss.on("connection", (ws) => {
  const c = {
    auth: null,
    subs: new Map(),
    ondisc: [],
    send: (m) => {
      try {
        ws.send(JSON.stringify(m));
      } catch {}
    },
  };
  clients.add(c);
  c.send({ rev: REV });
  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    const reply = (ok, extra) => c.send({ id: m.id, ok, ...extra });
    if (m.op === "auth") {
      c.auth = m.uid ? { uid: m.uid } : null;
      for (const s of c.subs.values()) s.last = undefined;
      pushAll();
      return reply(true);
    }
    if (m.op === "signup") {
      if (ACCOUNTS[m.email])
        return reply(false, { error: "auth/email-already-in-use" });
      if (!m.pw || m.pw.length < 6)
        return reply(false, { error: "auth/weak-password" });
      ACCOUNTS[m.email] = {
        pw: m.pw,
        uid: "U_" + Math.random().toString(36).slice(2, 10),
      };
      return reply(true, { uid: ACCOUNTS[m.email].uid });
    }
    if (m.op === "login") {
      const a = ACCOUNTS[m.email];
      return a && a.pw === m.pw
        ? reply(true, { uid: a.uid })
        : reply(false, { error: "auth/invalid-credential" });
    }
    if (m.op === "sub") {
      const parts = split(m.path);
      if (!canRead(c.auth, parts))
        return c.send({ sid: m.sid, error: "permission_denied" });
      const v = getAt(ROOT, parts);
      c.subs.set(m.sid, { parts, last: JSON.stringify(v) });
      return c.send({ sid: m.sid, value: v });
    }
    if (m.op === "unsub") {
      c.subs.delete(m.sid);
      return;
    }
    if (m.op === "get") {
      const parts = split(m.path);
      return canRead(c.auth, parts)
        ? reply(true, { value: getAt(ROOT, parts) })
        : reply(false, { error: "permission_denied" });
    }
    if (m.op === "write") {
      const err = applyWrite(
        c.auth,
        m.changes.map(([p, v]) => [split(p), v]),
      );
      if (err) {
        log.push(err);
        console.log("DENIED", c.auth && c.auth.uid, err);
        return reply(false, { error: err });
      }
      reply(true);
      pushAll();
      return;
    }
    if (m.op === "ondisc") {
      c.ondisc.push(split(m.path));
      return reply(true);
    }
    if (m.op === "dump") return reply(true, { value: ROOT });
  });
  ws.on("close", () => {
    clients.delete(c);
    if (c.ondisc.length) {
      for (const p of c.ondisc) ROOT = setAt(ROOT, p, null);
      pushAll();
    }
  });
});
console.log("fakedb up");
