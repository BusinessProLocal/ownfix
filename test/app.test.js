// OwnFix v5 + v6 (12/24, Tom): job list, work time off the photo stamps, backup, and the red, white and blue skin.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const J = require("../joblist.js");
const B = require("../backup.js");
const dir = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(dir, f), "utf8");

test("jobs are found by any of their words, in any order", () => {
  assert.equal(J.search("").length, J.ALL.length);
  assert.ok(J.search("fluid trans").some(x => x.title === "Transmission fluid change"));
  assert.deepEqual(J.search("rear pads").map(x => x.title), ["Rear brake pads and rotors"]);
  assert.equal(J.search("flux capacitor").length, 0);
  assert.equal(new Set(J.ALL.map(x => x.title)).size, J.ALL.length, "no job is listed twice");
});
test("tool suggestions still show when front or rear is added", () => {
  assert.ok(J.toolsFor("Transmission fluid change, front and rear").includes("Fluid pump"));
  assert.deepEqual(J.toolsFor("Paint the garage"), []);
});
test("work time runs from the first before photo to the first after photo", () => {
  const at = m => 1e12 + m * 60000;
  const p = [{ kind: "before", takenAt: at(5) }, { kind: "before", takenAt: at(0) }, { kind: "after", takenAt: at(100) }, { kind: "after", takenAt: at(110) }];
  assert.equal(J.spanText(J.workSpan(p)), "1 hr 40 min");
  assert.equal(J.workSpan([p[0]]), null);
  assert.equal(J.spanText(45 * 60000), "45 min");
  assert.equal(J.spanText(26 * 3600000), "1 day 2 hr");
});
test("a gauge fills toward the next mark and never past the end", () => {
  assert.equal(J.gaugeFill(0), 0);
  assert.equal(J.gaugeFill(4), 0.8);
  assert.equal(J.gaugeFill(5), 0.5);
  for (const n of [1, 9, 10, 249, 4999, 5000, 90000]) assert.ok(J.gaugeFill(n) > 0 && J.gaugeFill(n) <= 1, String(n));
});
test("a backup comes back exactly the same", async () => {
  const photos = [{ id: "p1", jobId: "a", kind: "before", takenAt: 5, hash: "x", blob: new Blob([new Uint8Array([1, 2, 250])], { type: "image/jpeg" }) },
    { id: "p2", jobId: "a", kind: "video", takenAt: 6, hash: "y", blob: new Blob(["clip"], { type: "video/mp4" }) }];
  const file = B.pack({ vehicle: { name: "2020 Acura MDX é", vin: "V" }, jobs: [{ id: "a", title: "Oil" }], photos, madeAt: 9 });
  const back = await B.open(file);
  assert.equal(back.vehicle.name, "2020 Acura MDX é");
  const [one, two] = back.items.map(back.photo);
  assert.deepEqual([...new Uint8Array(await one.blob.arrayBuffer())], [1, 2, 250]);
  assert.equal(await two.blob.text(), "clip");
  assert.equal(two.blob.type, "video/mp4");
  assert.equal(one.kind, "before");
  await assert.rejects(B.open(file.slice(0, file.size - 2)), /cut short/);
  await assert.rejects(B.open(new Blob(["hello there, not a backup"])), /isn't an OwnFix backup/);
});
test("the offline copy holds every file the page loads, and every one is there", () => {
  const html = read("index.html"), sw = read("sw.js");
  const files = [...html.matchAll(/<(?:script|img)[^>]* src="([^"]+)"/g)].map(m => m[1]).concat([...html.matchAll(/url\(([^)]+)\)/g)].map(m => m[1]), html.match(/href="(manifest[^"]+)"/)[1]);
  assert.ok(files.length >= 9);
  for (const f of files) { assert.ok(sw.includes(`"${f}"`), f); assert.ok(fs.existsSync(path.join(dir, f.split("?")[0])), f); }
});
test("with no signal, only the page itself falls back to the app page (never a script or a photo reader file)", () => {
  assert.match(read("sw.js"), /mode === "navigate" \? caches\.match\("index\.html"\) : Response\.error\(\)/);
});
test("the location is never on a photo, a video, a screen or a shared record (12/24, Tom)", () => {
  const app = read("app.js");
  assert.doesNotMatch(app, /GPS/);
  assert.doesNotMatch(app.replace(/Cam\.geo = \{[^}]*\}/, ""), /\.lat|\.lng/);
  assert.equal((app.match(/geo: this\.geo, clean: true/g) || []).length, 2, "every new photo and video is marked clean");
  assert.match(app, /p\.clean \? img\.height/);
});
test("no black and gold left: gold is only the Gold record badge", () => {
  const all = read("index.html") + read("app.js") + read("manifest.json");
  assert.equal((all.match(/d4af37/gi) || []).length, 1);
  assert.doesNotMatch(all, /--gold|f3d77a|0b0b0b/i);
  assert.match(read("index.html"), /We fix our own/);
});

test("the app is OwnFix everywhere people can see (renamed 12/24), and nobody's saved records moved", () => {
  for (const f of fs.readdirSync(dir).filter(f => /\.(js|html|json)$/.test(f))) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /TrueWrench|TRUEWRENCH/, f);
  assert.match(fs.readFileSync(path.join(dir, "app.js"), "utf8"), /indexedDB\.open\("truewrench", 1\)/); // same storage as before the rename
});
test("the app lives at its own address with the white-circle icon (12/24)", () => {
  assert.equal(read("CNAME").trim(), "ownfixapp.com");
  const m = JSON.parse(read("manifest.json"));
  assert.equal(m.start_url, "./");
  assert.ok(m.icons.every(i => i.src.endsWith("?v=5") && fs.existsSync(path.join(dir, i.src.split("?")[0]))));
  for (const f of read("sw.js").match(/const FILES = (\[.*\]);/)[1].match(/"[^"]+"/g)) assert.ok(fs.existsSync(path.join(dir, JSON.parse(f).split("?")[0])), f);
});
test("the camera zooms with two fingers or - and +, and the photo is what the screen shows (Tom 12/24)", () => {
  const app = read("app.js"), html = read("index.html");
  assert.match(html, /id="zoomOut"[\s\S]*id="zoomTxt"[\s\S]*id="zoomIn"/);
  assert.match(html, /#cam \{ height:100dvh; overflow:hidden; touch-action:none; \}/);
  assert.equal((app.match(/this\.paint\(/g) || []).length, 3, "photos, videos and the VIN scan all go through the zoom");
  assert.match(app, /Date\.now\(\) - this\.pinchedAt < 500/);
});
test("a photo can always be taken again until the job is finished (Tom 12/24, stuck after the odometer photo)", () => {
  const app = read("app.js"), html = read("index.html");
  assert.match(html, /id="shotAgain">Retake<[\s\S]*id="shotUse">Use this photo</);
  assert.match(app, /if \(!\(await this\.review\(photo\)\)\) return;\s*await DB\.put\("photos", photo\)/, "nothing is saved until he says use it");
  assert.match(app, /"Save miles"[^\n]*"Retake the photo"/);
  assert.match(app, /!job\.closedAt \? `<button[^`]*App\.redo/, "finished jobs stay locked");
});
test("the privacy page and the delete-my-account page are there and linked, like Google Play asks (12/24)", () => {
  const app = read("app.js"), privacy = read("privacy.html"), del = read("delete-account.html");
  assert.equal((app.match(/href="privacy\.html"/g) || []).length, 2, "front screen and My account");
  assert.match(privacy, /href="delete-account\.html"/);
  for (const page of [privacy, del]) { assert.match(page, /ownfixapp@gmail\.com/); assert.doesNotMatch(page, /noindex/); }
  for (const step of ["/code", "/verify", "/delete-account"]) assert.ok(del.includes(`"${step}"`), step);
  // every outside service the app talks to is named on the privacy page
  const known = { "cdn.jsdelivr.net": /jsDelivr/, "business-pro-local.onrender.com": /Render/, "vpic.nhtsa.dot.gov": /NHTSA/, "www.youtube.com": /YouTube/, "www.amazon.com": /Amazon/ };
  for (const [, host] of (app + read("checks.js") + read("sync.js")).matchAll(/https:\/\/([a-z0-9.-]+)/g)) { assert.ok(known[host], `${host} isn't on the privacy page`); assert.match(privacy, known[host]); }
});
