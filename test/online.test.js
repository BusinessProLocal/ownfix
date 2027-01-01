// OwnFix online records (Tom 12/24): what goes online, what never does, and what happens when two phones disagree.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../sync.js");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const geo = { lat: 43.4, lng: -70.7 };
const photo = (id, over = {}) => ({ id, jobId: "a", kind: "before", takenAt: 5, hash: "h" + id, clean: true, geo, blob: {}, ...over });

test("videos, locations and older photos with the location printed on them never go online", () => {
  const out = S.pack({ id: "a", title: "Oil" }, [photo("p1"), photo("v1", { kind: "video", secs: 9 }), photo("p2", { clean: false }), photo("p3", { clean: false, geo: null })]);
  assert.deepEqual(out.photos.map(p => p.id), ["p1", "p3"]);
  assert.deepEqual(out.away.map(p => p.id), ["p2", "v1"]);
  assert.ok(!/geo|43\.4|blob/.test(JSON.stringify(out)));
});
test("the same job always gets the same mark, and any change gives a new one", () => {
  const a = S.pack({ id: "a", title: "Oil", tools: ["Socket"] }, [photo("p1"), photo("p2")]);
  const b = S.pack({ tools: ["Socket"], title: "Oil", id: "a" }, [photo("p2"), photo("p1")]);
  assert.equal(S.mark(a), S.mark(b));
  assert.notEqual(S.mark(a), S.mark(S.pack({ id: "a", title: "Oil", tools: ["Socket"] }, [photo("p1")])));
});
test("what to do with a job", () => {
  const known = { rev: 1, mark: "m" }, online = { rev: 1 };
  assert.equal(S.plan({ local: "m", known, online }), "nothing");
  assert.equal(S.plan({ local: "new", known, online }), "send");
  assert.equal(S.plan({ local: "m", known, online: { rev: 2 } }), "bring");
  assert.equal(S.plan({ local: "new", known, online: { rev: 2 } }), "join");
  assert.equal(S.plan({ local: null, online }), "bring");
  assert.equal(S.plan({ local: "m" }), "send");
  assert.equal(S.plan({ local: "m", known, gone: true }), "forget");
  assert.equal(S.plan({ local: null, gone: true }), "nothing");
});
test("private records are never kept in the offline cache, and every file the page loads is in it", () => {
  const sw = read("sw.js"), page = read("index.html");
  assert.match(sw, /startsWith\("\/api\/"\)\) return;/);
  for (const [, src] of page.matchAll(/<script src="([^"]+)"/g)) assert.ok(sw.includes(`"${src}"`), src);
});
test("a job that's canceled or deleted is taken off online too, and the account can be erased from the app", () => {
  const app = read("app.js");
  assert.match(app, /async wipe\(id\) \{\s*Sync\.deleted\(id\);/);
  assert.match(app, /Delete my online records/);
});

test("logging in is a button at the top, with an email and a password (1/1/27, Tom)", () => {
  const app = read("app.js"), home = app.slice(app.indexOf("async home()"), app.indexOf("  hello() {")), hello = app.slice(app.indexOf("  hello() {"), app.lastIndexOf("  start() {"));
  assert.ok(home.indexOf(">Log in</button>") > 0 && home.indexOf(">Log in</button>") < home.indexOf("App.install()"), "first thing on the front screen");
  assert.ok(hello.indexOf(">Get started</button>") < hello.indexOf(">Log in</button>"), "under Get started for new people");
  assert.match(app, /autocomplete="username"[\s\S]*type="password" autocomplete="\$\{w\.fill\}"/);
  assert.doesNotMatch(app, />Sign (in|out)</);
});
test("an underline never leaves a piece behind that looks like a period (1/1/27, a tester)", () => {
  assert.match(read("index.html"), /\.foot a \{[^}]*text-decoration-skip-ink:none/);
  assert.match(read("page.css"), /a \{ text-decoration-skip-ink:none/);
});
