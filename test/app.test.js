// OwnFix v5 + v6 (12/24, Tom): job list, work time off the photo stamps, backup, and the red, white and blue skin.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const J = require("../joblist.js");
const B = require("../backup.js");
const dir = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n"); // Windows ends its lines differently (12/26: a test failed on the desktop only)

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
test("the location is only stamped on a house that turned it on, and never kept anywhere else (Tom 12/24, 12/26)", () => {
  const app = read("app.js");
  assert.match(app, /if \(!job\.any \|\| !job\.spot \|\| !navigator\.geolocation\) return;/);
  assert.equal((app.match(/watchPosition/g) || []).length, 1);
  assert.equal((app.match(/getCurrentPosition/g) || []).length, 2, "the house address, and Shops near me (1/1/27)");
  assert.match(app, /\$\("shopNear"\)\.onclick = async[\s\S]{0,900}toFixed\(3\)/, "only when they tap it, and only about the block they're on");
  assert.match(app, /if \(open && j\.any && !j\.other\) h \+= this\.whereCard\(j\)/, "it only shows on a house job");
  assert.equal((app.match(/\blat:/g) || []).length, 2, "only the address lookup and Shops near me send it");
  assert.doesNotMatch(app, /geo: /);
  assert.match(read("sync.js"), /const \{ away = \[\], place, spot, at, found, \.\.\.rest \}/, "it stays on this phone");
  assert.equal((app.match(/clean: true, hash/g) || []).length, 2, "every new photo and video is marked clean");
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
  assert.equal((app.match(/this\.paint\(/g) || []).length, 4, "photos, videos, the VIN scan and the walk-around all go through the zoom");
  assert.match(app, /Date\.now\(\) - this\.pinchedAt < 500/);
});
test("a photo can always be taken again until the job is finished (Tom 12/24, stuck after the odometer photo)", () => {
  const app = read("app.js"), html = read("index.html");
  assert.match(html, /id="shotAgain">Retake<[\s\S]*id="shotUse">Use this photo</);
  assert.match(app, /if \(!\(await this\.review\(photo\)\)\) return;\s*await DB\.put\("photos", photo\)/, "nothing is saved until he says use it");
  assert.match(app, /"Save miles"[^\n]*"Retake the photo"/);
  assert.match(app, /!job\.closedAt \? `<button[^`]*App\.redo/, "finished jobs stay locked");
});
test("the pages Google Play needs are there, and privacy tells about the GPS stamp (12/24, 12/26)", () => {
  const privacy = read("privacy.html"), del = read("delete.html"), app = read("app.js");
  for (const who of ["Cloudflare", "Render", "Resend", "GitHub", "jsDelivr", "NHTSA", "ownfixapp@gmail.com"]) assert.ok(privacy.includes(who), who);
  assert.match(privacy, /don't keep it on our server/);
  assert.match(del, /\/delete-account/);
  assert.match(app, /href="privacy\.html"[\s\S]*href="delete\.html"/);
});
test("it's called the OwnFix Report everywhere (Tom 12/24)", () => assert.doesNotMatch(read("app.js").replace(/^\s*\/\/.*$/gm, ""), /service record/i));
test("two vehicles: each has its own picture, and jobs, miles and the report go by the picked one (Tom 12/24)", () => {
  const app = read("app.js"), sync = read("sync.js");
  const [keys, pics] = new Function(app.match(/const CAR_MAX = .*/)[0] + "; return [CAR_KEYS, CAR_PHOTOS]")(); // the first two stay where they always were
  assert.deepEqual([keys.slice(0, 3), pics.slice(0, 3), keys.length], [["tw_vehicle", "tw_vehicle2", "tw_vehicle3"], ["vehicle-photo", "vehicle-photo-2", "vehicle-photo-3"], 10]);
  assert.match(app, /function vehicle\(\) \{ return cars\(\)\[carOn\(\)\]; \}/);
  const cars = new Function(sync.match(/const CARS = .*/)[0] + "\nreturn CARS")();
  assert.deepEqual(cars.map(c => c.pic), pics); assert.deepEqual(cars.slice(0, 3).map(c => [c.field, c.path]), [["vehicle", "/vehicle"], ["vehicle2", "/vehicle/2"], ["vehicle3", "/vehicle/3"]]);
});
test("Google's proof that Tom owns the site stays put (12/24)", () => assert.equal(read("google9faed1327c75dd05.html").trim(), "google-site-verification: google9faed1327c75dd05.html"));

test("every box on an open job can be tapped, and a finished job stays locked (Tom 12/25, stuck on the after photo)", () => {
  const app = read("app.js");
  assert.match(app, /open \? ` onclick="App\.tapBox\(event,'\$\{id\}','\$\{k\}'\)"`/);
  assert.match(app, /App\.tapBox\(event,'\$\{id\}','tools'\)/);
  assert.match(app, /async tap\(id, kind\) \{\s*const j = await DB\.get\("jobs", id\);\s*if \(!j \|\| j\.closedAt\) return;/);
  assert.doesNotMatch(app, /Finish without one/);
});
test("nothing closes the door on VIN reports or Auto Advocate, and the VIN lookup is spelled out (Tom 12/26)", () => {
  const privacy = read("privacy.html"), app = read("app.js");
  assert.doesNotMatch(privacy + app, /don't sell|never sell|don't show you ads|No ads/i);
  assert.match(app, /A scanned VIN goes to the U\.S\. government/);
  assert.match(app, /text: "Skip for now"/);
  assert.ok(J.search("blade", true).length && !J.search("blade").some(x => /sharpened/.test(x.title)));
});
test("anything you drive on the road goes by its VIN; trailers and things you haul aren't offered there (Tom 12/26)", () => {
  const app = read("app.js");
  assert.match(app, /"Car, truck, motorcycle or motorhome"/);
  assert.doesNotMatch(app.replace(/Bring a Trailer/g, ""), /\bRVs?\b|trailer/i); // that one is a website
});
test("a house gets a house number photo (Tom 12/26)", () => {
  const app = read("app.js");
  assert.match(app, /kind === "vin" && "House number"/);
  assert.match(app, /if \(j\.any\) await retake\(j, "vin"\); else await takeVin\(j, true\);/);
});
test("the front picture comes from the camera, the front page is only the picked thing, and a job fills the screen (Tom 12/26)", () => {
  const app = read("app.js"), at = app.indexOf("async carPhoto()"), photo = app.slice(at, app.indexOf("async install()", at));
  assert.ok(at > 0); assert.match(photo, /Cam\.grab\(/); assert.doesNotMatch(photo, /type = "file"/);
  assert.match(app, /every\.filter\(j => C\.sameCar\(j, v\)\)/);
  assert.match(app, /See all my jobs/); assert.match(app, /Other things you worked on/, "jobs on something taken off can still be found");
  assert.match(app, /const v = vehicle\(\);\s*this\.atWork\(v, picked\);/);
});
test("on a job, the photos to take come before the extra buttons and the videos (Tom 12/26)", () => {
  const app = read("app.js"), job = app.slice(app.indexOf("async job(id)")), boxes = job.indexOf("for (const k of ORDER)");
  for (const later of ["Watch how-to videos", "<h3>Tools used"]) assert.ok(job.indexOf(later) > boxes, later);
  assert.doesNotMatch(app, /\+ Receipt<|\+ During photo|\+ More before photos/, "each of those has its own box");
  assert.match(app, /class="opt">Optional</); assert.match(app, /class="need">Needed</);
});
test("every job is one tap from the front page, and the top of a job has check boxes (Tom 12/26)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /onclick="App\.jobs\(\)">See all my jobs/);
  assert.match(app, /class="ticks">\$\{confirmed\(j, s, photos, span\)\}/);
});
test("every photo box has a big check box, and receipts are just Receipts (Tom 12/26)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /<i class="bigck \$\{done \? "done"/);
  assert.match(app, /receipt:\s+\{ name: "Receipts" \}/);
});
test("nothing restyles the pop-up box by accident (12/26: the photo check box shared its class name and squashed every pop-up)", () => {
  const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "../index.html"), "utf8");
  assert.doesNotMatch(css.replace(/#pop \.box/g, ""), /(^|[\s,}])\.box\s*[{.]/m);
});
test("every camera setting keeps the lens focusing (Tom 12/26: zooming wiped out the focus setting, so photos stayed blurry)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  const calls = app.match(/\.applyConstraints\([^\n]{0,14}/g);
  assert.ok(calls.length >= 5);
  const alone = calls.filter(c => !/applyConstraints\(this\.keep\(/.test(c));
  assert.deepEqual(alone, [".applyConstraints({ advanced: [{"], "only the light may ask by itself, after asking with everything else failed");
  assert.match(app, /\.catch\(\(\) => t\.applyConstraints\(\{ advanced: \[\{ torch: on \}\] \}\)\)/);
  assert.match(app, /if \(!audio\) await this\.focusingLens\(video\)/);
  assert.match(app, /if \(bad >= 5\) this\.refocus\(\)/);
});
test("GPS is a switch on the job, and a saved photo says so in big letters with two buttons (Tom 12/26)", () => {
  const app = read("app.js");
  assert.match(app, /role="switch" aria-checked="\$\{on\}"/);
  assert.match(app, /class="map"/); assert.match(app, /output=embed/); assert.match(app, /Open this spot in Google Maps/);
  assert.match(app, /title: "✓ Photo saved"/); assert.match(app, /Take another photo/); assert.match(app, /Done, go to the next step/);
  assert.match(read("privacy.html"), /the little map comes from Google, so they get that spot/);
});
test("a finished house job still shows the address, and it's only confirmed by photos taken there (Tom 12/26)", () => {
  const app = read("app.js"), at = app.indexOf("function placeInfo("), src = app.slice(at, app.indexOf("\n}\n", at) + 2);
  const placeInfo = new Function(src + "; return placeInfo;")(), job = { any: true, place: "12 Main St", spot: true };
  assert.deepEqual([placeInfo(job, [{ kind: "before", here: true }, { kind: "after" }]).ok, placeInfo(job, [{ kind: "before", here: true }, { kind: "after" }]).word], [true, "Confirmed by the GPS on 1 of 2 photos"]);
  assert.equal(placeInfo(job, [{ kind: "before" }]).ok, false);
  assert.match(placeInfo({ ...job, spot: false }, [{ kind: "before" }]).word, /Typed in/);
  assert.equal(placeInfo({ place: "x" }, []), null);
  assert.match(app, /where\.endsWith\(" \(GPS\)"\) \? \{ here: true \}/);
  assert.match(app, /Done at: <b>/, "it's on the shared report too");
});
test("picking a job opens the job card, never the camera, and the work photos wait for the before photos (Tom 12/26)", () => {
  const app = read("app.js"), at = app.indexOf("async startJob("), start = app.slice(at, app.indexOf("\n  },", at));
  assert.doesNotMatch(start, /Cam\.|takeVin|beforeWork/); assert.match(start, /return this\.job\(job\.id\)/);
  const n = app.indexOf("async notYet("), src = app.slice(n, app.indexOf("\n  },", n) + 4);
  const run = (missing, kind, j = { startMiles: 5 }) => new Function("status", "DB", `return ({ ${src} }).notYet`)(() => ({ missing }), { photosFor: async () => [] })(j, kind);
  return Promise.all([run(["odo_start", "before", "after"], "after"), run(["before", "after"], "during"), run(["after"], "after"), run(["odo_start", "before"], "before"), run(["after"], "odo_end", {})])
    .then(got => assert.deepEqual(got, ["odo_start", "before", "", "", "odo_start"]));
});

test("the record says if there was enough time to do the job, and never judges one it doesn't know (Tom 12/26)", () => {
  const T = require("../joblist.js"), min = n => n * 60000;
  assert.equal(T.timeCheck("Engine air filter", min(4)).ok, true, "an air filter in under 5 minutes is fine");
  assert.equal(T.timeCheck("Front brake pads and rotors", min(3)).ok, false); assert.equal(T.timeCheck("Oil and filter change, plus wipers", min(40)).ok, true);
  assert.equal(T.timeCheck("Kitchen counters", min(1)), null); assert.equal(T.timeCheck("Oil and filter change", null), null);
  assert.equal(T.timeCheck("Spark plugs", min(3)).least, 10); assert.equal(T.timeCheck("Spark plug", min(3)).least, 1);
  const all = T.ALL.concat(T.GEAR_ALL, T.HOUSE_ALL).map(x => x.title); for (const k of Object.keys(T.LEAST)) assert.ok(all.includes(k), k);
});

test("a new job starts with what you're working on, and adding one there goes right on to the job (Tom 12/26)", () => {
  const fs = require("node:fs"), path = require("node:path"), app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8"), html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  assert.equal(app.split('onclick="App.newJob()"').length, 1); assert.match(app, /What are you working on\?/); assert.match(app, /if \(second && isFull\(\)\) return/);
  assert.equal((html.match(/^  \.pick \{/gm) || []).length, 1, "the job list and the photo boxes on a report have their own looks");
});

test("the first open says Google Play or the website, and a reload or a retry can't change it", async () => {
  const app = read("app.js"), start = app.indexOf('  if (matchMedia("(display-mode: standalone)")'), code = app.slice(start, app.indexOf("\n})();", start));
  const phone = () => {
    const kept = new Map(), sent = [];
    const open = async (referrer, { online = true, standalone = true } = {}) => {
      const run = new Function("matchMedia", "navigator", "localStorage", "document", "Sync", "crypto", code);
      run(() => ({ matches: standalone }), {}, { getItem: k => kept.has(k) ? kept.get(k) : null, setItem: (k, v) => kept.set(k, v) }, { referrer },
        { call: (url, o) => { sent.push(o.body); return online ? Promise.resolve() : Promise.reject(new Error("offline")); } }, require("node:crypto").webcrypto);
      await new Promise(r => setTimeout(r));
    };
    return { open, sent };
  };
  const play = phone();
  await play.open("android-app://com.ownfixapp.app/", { online: false });
  await play.open(""); // the retry, after a reload
  await play.open(""); // counted already: nothing more is sent
  assert.deepEqual(play.sent.map(b => b.from), ["play", "play"]);
  assert.equal(play.sent[0].id, play.sent[1].id);
  assert.deepEqual(Object.keys(play.sent[0]).sort(), ["from", "id"], "nothing about the person");
  for (const r of ["", "https://ownfixapp.com/", "android-app://com.ownfixapp.apple/", "android-app://com.google.android.gm/", "https://x.com/?android-app://com.ownfixapp.app"]) {
    const web = phone(); await web.open(r); assert.deepEqual(web.sent.map(b => b.from), ["web"], r);
  }
  const tab = phone(); await tab.open("", { standalone: false }); assert.equal(tab.sent.length, 0, "just looking at the website isn't an install");
});

test("he picks which jobs go on the report, and only those go (Tom 12/28)", () => {
  const app = read("app.js"), rec = app.slice(app.indexOf("async record(keep)"), app.indexOf("async shareRecord()"));
  assert.match(rec, /Add to report/); assert.match(rec, /App\.report\(App\.pickedIds\(\), true\)/);
  assert.match(rec, /jobs\.length === 1 \|\| \(keep && this\.picked\.has\(id\)\)/, "nothing is checked for him unless there's only one job");
  assert.match(app, /jobs = every\.filter\(j => want\.includes\(j\.id\)\)/, "the file has the same picks");
});

test("two things never share a name, so their jobs can't mix (Tom 12/28)", async () => {
  const app = read("app.js"), at = app.indexOf("async ownName("), code = app.slice(at, app.indexOf("  async saveCar(", at)).trim().replace(/,$/, ""), C = require("../checks.js");
  const run = (jobs, answers) => { const asked = []; const o = new Function("DB", "C", "esc", "pop", `return { ${code} }`)({ all: async () => jobs }, C, x => x, async q => { asked.push(q.title); return answers.shift(); }); return { o, asked }; };
  const mower = { name: "Red Toro", vin: "", gear: true };
  let t = run([], [{ value: true, input: "red toro " }, { value: true, input: "Mom's Toro" }]);
  assert.equal((await t.o.ownName({}, mower, { ...mower })).name, "Mom's Toro"); assert.equal(t.asked.length, 2, "the same name again gets asked again");
  t = run([], [{ value: true, input: "Mom's Toro" }]);
  assert.equal((await t.o.ownName({}, { ...mower, vin: "SER123456" }, { ...mower })).name, "Mom's Toro", "a serial number on one doesn't let the name through");
  t = run([{ vehicle: "Red Toro", vin: "" }], [{ value: "new" }, { value: true, input: "New Toro" }]);
  assert.equal((await t.o.ownName({}, null, { ...mower })).name, "New Toro", "one he took off keeps its own jobs");
  t = run([{ vehicle: "Red Toro", vin: "" }], [{ value: "same" }]); assert.equal((await t.o.ownName({}, null, { ...mower })).name, "Red Toro");
  t = run([{ vehicle: "Red Toro", vin: "" }], []); assert.equal((await t.o.ownName(mower, null, { ...mower, noMeter: true })).name, "Red Toro", "changing something else doesn't ask");
  const V = "5J8YD7H52LL001543"; t = run([{ vehicle: "2020 Acura MDX", vin: V }], []); assert.ok(await t.o.ownName({}, null, { name: "2020 Acura MDX", vin: V }), "the same VIN is the same car"); assert.equal(t.asked.length, 0);
});

test("a house number picture stays private even when the job has no address on it (Tom 12/28)", () => {
  const app = read("app.js");
  assert.match(app, /homes = jobs\.filter\(x => x\.at \|\| this\.houseNumber\(x\)\)/, "the address switch shows up");
  assert.match(app, /!\(p\.kind === "vin" && x\.j\.any && !address\)/, "and off leaves the picture out");
});

test("a picture in the wrong box can be moved or taken out until the job is finished (Tom 12/28)", () => {
  const app = read("app.js");
  assert.match(app, /const MOVES = \["before", "oldpart", "during", "newpart", "receipt", "after"\]/, "not the VIN, the miles or a video");
  assert.match(app, /return p && j && !j\.closedAt && MOVES\.includes\(p\.kind\)/, "finished = locked");
  assert.match(app, /k === "before" && work\.some\(x => x\.takenAt < p\.takenAt\)/, "one from after the work started can't become a before");
  assert.match(app, /\{ \.\.\.p, kind: r\.value \}/, "nothing on the picture changes but its box");
});

test("a shared report shows the owner's time, not the buyer's (12/28)", () => {
  const was = process.env.TZ; process.env.TZ = "UTC";
  try {
    const L = require("../lookup.js"), at = Date.parse("2026-12-27T03:21:00Z"), job = { gear: true, any: true, vehicle: "House", title: "Filter", startedAt: at, closedAt: at, has: {}, times: [], files: [], pictures: 0, clips: 0 };
    assert.match(L.shareReport({ thing: "House", madeAt: at, zone: "America/New_York", jobs: [job] }, "ABCDEFGH"), /December 26, 2026[\s\S]*Dec 26, 2026, 10:21/);
    assert.match(L.shareReport({ thing: "House", madeAt: at, zone: "Not/AZone", jobs: [job] }, "ABCDEFGH"), /December 27, 2026/, "a bad one still opens");
  } finally { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; }
});

test("after photos and ending miles say after the work is done (a tester caught it 12/29)", () => {
  const app = read("app.js");
  assert.match(app, /Take these once the work is done, before you tap Finish job\./);
  assert.match(app, /Take this once the work is done, before you tap Finish job\./);
  assert.doesNotMatch(app, /any time before you finish the job/);
});

test("a new name asks: same one, or a different one? Either way the jobs keep a home (a tester, 12/29)", async () => {
  const app = read("app.js"), at = app.indexOf("async ownName("), code = app.slice(at, app.indexOf("  async saveCar(", at)).trim().replace(/,$/, ""), C = require("../checks.js");
  const run = (jobs, answers) => { const asked = []; const o = new Function("DB", "C", "esc", "pop", `return { ${code} }`)({ all: async () => jobs }, C, x => x, async q => { asked.push(q.title); return answers.shift(); }); return { o, asked }; };
  const down = { name: "Downstairs purifier", vin: "", gear: true, any: true, place: "12 Main St" }, up = { ...down, name: "Upstairs purifier" }, job = { vehicle: "Downstairs purifier", vin: "" };
  let t = run([job], [{ value: "same" }]), got = await t.o.ownName(down, null, { ...up });
  assert.deepEqual(got.was, ["Downstairs purifier"]); assert.ok(C.sameCar(job, got), "its old job comes with it"); assert.equal(t.asked.length, 1);
  t = run([job], [{ value: "new" }]); got = await t.o.ownName(down, null, { ...up });
  assert.deepEqual([got.fresh, got.was, got.place], [true, undefined, undefined]); assert.ok(!C.sameCar(job, got));
  t = run([job], [{ value: "" }]); assert.equal(await t.o.ownName(down, null, { ...up }), null, "Cancel changes nothing");
  t = run([], []); assert.equal((await t.o.ownName(down, null, { ...up })).name, "Upstairs purifier"); assert.equal(t.asked.length, 0, "no jobs yet = nothing to ask");
  const renamed = { ...up, was: ["Downstairs purifier"] };
  t = run([job], []); assert.deepEqual((await t.o.ownName(renamed, null, { ...up, noMeter: true })).was, ["Downstairs purifier"], "changing something else keeps it");
  t = run([job], [{ value: true, input: "Cellar purifier" }]); assert.equal((await t.o.ownName({}, renamed, { ...down })).name, "Cellar purifier", "a name something had before can't be used by another thing");
});

test("the phone's back button closes what's on top, and only the front screen leaves the app (a tester, 12/29)", () => {
  const app = read("app.js"), code = app.slice(app.indexOf("const PhoneBack = {"), app.indexOf("const App = {")), did = [];
  const el = {}, $ = id => el[id] || (el[id] = { style: { display: "none" }, querySelector: () => null, click() { did.push(id); this.style.display = "none"; } });
  const App = { screen: "job", back() { did.push("back"); this.screen = "home"; } }, pop = { no: () => { did.push("cancel"); $("pop").style.display = "none"; } }, made = [];
  class CloseWatcher { constructor() { made.push(this); } destroy() { this.gone = true; } }
  const P = new Function("$", "App", "pop", "navigator", "window", "CloseWatcher", `${code}; return PhoneBack;`)($, App, pop, { userAgent: "Mozilla/5.0 (Linux; Android 15)" }, { CloseWatcher }, CloseWatcher);
  $("view").style.display = "flex"; $("pop").style.display = "flex"; P.watch();
  while (P.on) P.on.onclose();
  assert.deepEqual(did, ["cancel", "back"]); assert.equal($("view").style.display, "none"); assert.equal(made.length, 3); assert.equal(P.on, null);
});
test("adding a car or truck goes straight to year, make and model, and the VIN is on the next page (Tom 12/29)", () => {
  const app = read("app.js"), at = app.indexOf("async editVehicle("), edit = app.slice(at, app.indexOf("async ownName(", at));
  assert.ok(edit.indexOf("askYearMakeModel(") > 0 && edit.indexOf("askYearMakeModel(") < edit.indexOf('"Add the VIN?"'));
  assert.match(edit, /"Skip the VIN"/); assert.doesNotMatch(edit, /"Year, make and model"/);
  assert.match(read("index.html"), /\.ymm select \{[^}]*font-size:16px/, "smaller than 16 zooms the page on an iPhone");
});
test("the trim goes with the year, make and model, and it's never required (Tom 12/29)", () => {
  const app = read("app.js");
  assert.match(app, /\["ymYear", "ymMake", "ymModel", "ymTrim"\]\.map\(boxVal\)/);
  assert.doesNotMatch(app, /\["ymTrim", "Pick/);
});
test("the same car isn't added twice, and any car can be deleted (Tom 12/29)", () => {
  const app = read("app.js"), from = app.indexOf("const CAR_MAKES"), code = app.slice(from, app.indexOf("const GEAR_KINDS")) + app.slice(app.indexOf("function splitName("), app.indexOf("// Marks the first box"));
  const { alike, splitTrim } = new Function(code + "; return { alike, splitTrim };")(), car = (name, vin = "") => ({ name, vin });
  assert.ok(alike(car("2020 Acura MDX"), car("2020 Acura MDX Sport Hybrid", "V1"))); assert.ok(alike(car("2020 acura mdx"), car("2020 Acura MDX")));
  for (const [a, b] of [["2020 Acura MDX", "2019 Acura MDX"], ["2020 Acura MDX", "2020 Acura RDX"], ["2020 Ford F-150 XLT", "2020 Ford F-150 Lariat"], ["2020 Acura MDX", "Tom's truck"]]) assert.ok(!alike(car(a), car(b)), a + " / " + b);
  assert.ok(!alike(car("2020 Acura MDX", "V1"), car("2020 Acura MDX", "V2")), "two VINs = two cars");
  assert.deepEqual(splitTrim("MDX Sport Hybrid", ["MDX", "RDX"]), { model: "MDX", trim: "Sport Hybrid" });
  assert.match(app, /App\.dropCar\(carOn\(\)\)">Delete</); assert.doesNotMatch(app, /v\.name && other \? \[\{ text/);
});
test("picking jobs says Add to report, then On the report (12/30, a tester: \"Check it\" was confusing)", () => {
  const app = read("app.js");
  for (const old of [/>Check it</, /Check the jobs you want/, /Put it on the report/]) assert.ok(!old.test(app), `the old words are gone: ${old}`);
  assert.equal(app.match(/class="pickword">Add to report</g).length, 2, "the same words on My jobs and on the report page");
  const body = app.match(/pickWord\(box\) \{(.*)\},/)[1], word = { textContent: "" };
  const say = on => { new Function("box", body)({ checked: on, parentElement: { querySelector: () => word } }); return word.textContent; };
  assert.equal(say(true), "On the report");
  assert.equal(say(false), "Add to report");
});
