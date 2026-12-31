// The VIN lookup page (Tom 12/27)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { results } = require("../lookup.js");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const vin = "1M8GDM9AXKP042788";
const job = over => ({ title: "Oil change", on: "2026-12-24", ver: 6, startMiles: 98702, endMiles: 98704, startCheck: "verified", endCheck: "verified", vinCheck: "verified", noParts: false, has: { odo_start: 1, vin: 1, before: 2, during: 1, receipt: 1, after: 1, odo_end: 1 }, ...over });

test("a finished job shows its name, day, miles and check marks, with the same grade the app gives", () => {
  const html = results({ vin, jobs: [job()] }, { car: { year: "2020", make: "Acura", model: "MDX" }, recalls: [] });
  for (const word of ["2020 Acura MDX", vin, "Oil change", "December 24, 2026", "98,702 to 98,704 miles", "GOLD RECORD", "1 finished job,"]) assert.ok(html.includes(word), word);
  assert.ok(!html.includes("(no)"));
  assert.match(results({ vin, jobs: [job({ endCheck: "notverified" })] }), /NOT VERIFIED[\s\S]*Ending miles matched the photo \(no\)/);
  assert.match(results({ vin, jobs: [job({ noParts: true, has: { odo_start: 1, vin: 1, before: 1, after: 1, odo_end: 1 } })] }), /SOLID RECORD[\s\S]*No parts bought</);
});
test("a job name can't put code on the page, and nothing found says the same thing either way", () => {
  assert.doesNotMatch(results({ vin, jobs: [job({ title: "<img src=x onerror=alert(1)>" })] }), /<img/);
  assert.match(results({ vin, jobs: [] }), /isn't in OwnFix, or the owner hasn't turned on/);
});
test("the lookup is off until the owner says yes, and privacy says what shows", () => {
  const app = read("app.js"), privacy = read("privacy.html");
  assert.match(app, /Turn on the VIN lookup\?/);
  assert.match(app, /never see:<\/b> your name, email, address, notes, photos or receipts/);
  assert.match(privacy, /It's off until you turn it on, one vehicle at a time/);
  for (const f of ["lookup.html", "lookup.js?v=8"]) assert.ok(read("sw.js").includes(`"${f}"`));
});

// ---- share codes (Tom 12/28) ----
const { shareReport } = require("../lookup.js");
const house = over => ({ title: "New water heater", vehicle: "My house", vin: "", gear: true, any: true, noVin: true, noMeter: true, ver: 7, startedAt: 1.79e12, closedAt: 1.7901e12, startMiles: null, endMiles: null, notes: "Shut the water off first", tools: ["Torch"], parts: ["P-1"],
  has: { before: 2, after: 1, video: 1 }, times: [{ kind: "before", takenAt: 1.79e12 }, { kind: "after", takenAt: 1.79e12 + 18e5 }], pictures: 3, clips: 1,
  files: [{ n: 0, kind: "before", takenAt: 1.79e12, type: "image/jpeg", hash: "a".repeat(64) }, { n: 1, kind: "after", takenAt: 1.79e12, type: "image/jpeg", hash: "b".repeat(64) }, { n: 2, kind: "video", takenAt: 1.79e12, type: "video/mp4", hash: "c".repeat(64) }], ...over });
test("a share code shows the whole report, with the photos, the video, and how many were left out", () => {
  const html = shareReport({ thing: "My house", madeAt: 1.79e12, jobs: [house()] }, "ABCD2345");
  for (const word of ["My house", "New water heater", "Shut the water off first", "Torch", "P-1", "30 min", "shared/ABCD2345/0", "shared/ABCD2345/1", "<video controls", "The owner left out 1 picture."]) assert.ok(html.includes(word), word);
  assert.ok(!/Address|House number/.test(html), "no address unless it was sent");
  assert.match(shareReport({ thing: "x", madeAt: 1, jobs: [house({ place: "60 Main St", word: "Confirmed by the GPS" })] }, "ABCD2345"), /60 Main St \(Confirmed by the GPS\)/);
  assert.doesNotMatch(shareReport({ thing: "<img src=x>", madeAt: 1, jobs: [house({ notes: "<script>x</script>", tools: ["<img src=x onerror=1>"] })] }, "ABCD2345"), /<script|<img src=x/);
});
test("the owner's side: the address starts off, off means off the photos too, and every code can be turned off", () => {
  const app = read("app.js"), page = read("lookup.html"), privacy = read("privacy.html");
  assert.match(app, /sharing: !!sharing, address: false/);
  assert.match(app, /const hide = !!x\.at && !address;/);
  assert.match(app, /!\(p\.kind === "vin" && x\.j\.any && !address\)\)\) files\.push\(\{ id: p\.id, type: "image\/jpeg", blob: await this\.buyerCopy\(p, hide \|\| !p\.clean\) \}\)/);
  assert.match(app, /App\.endCode\('\$\{c\.code\}'\)">Turn it off/);
  for (const [, src] of page.matchAll(/<script src="([^"]+)"/g)) assert.ok(read("sw.js").includes(`"${src}"`), src);
  assert.match(privacy, /Share codes:[\s\S]*address and GPS stay off a share code unless you turn them on/);
});

test("the owner sends a link that opens the report with one tap (Tom 12/29)", () => {
  const app = read("app.js"), page = read("lookup.html"), js = read("lookup.js");
  assert.match(app, /text: "Send the report"/); assert.match(app, /text: "Copy the link"/);
  assert.match(app, /clipboard\.writeText\(link\)/);
  assert.match(app, /https:\/\/ownfixapp\.com\/lookup\.html#\$\{code\}/);
  assert.match(page, /og:title" content="See the OwnFix Report"/); assert.match(page, /\.from-link #form/);
  assert.match(js, /classList\.remove\("from-link"\)/, "a code that's turned off brings the box back");
});

// ---- every VIN has something (Tom 12/31) ----
const car = { year: "2003", make: "Honda", model: "Accord", trim: "EX-V6", body: "Coupe", engine: "3.0L V6, 240 hp", fuel: "Gasoline", drive: "", trans: "5-speed automatic", built: "Marysville, Ohio, United States", typo: false };
const recall = { id: "26V365000", on: "2026-06-04", part: "Structure", what: "The rear subframe may corrode.", full: "Honda is recalling. The rear subframe may corrode.", risk: "Crash.", fix: "Free.", parkIt: true, parkOutside: false };
test("a VIN with no jobs still shows the vehicle and its recalls, and never says whether it's in OwnFix", () => {
  const html = results({ vin, jobs: [] }, { car, recalls: [recall] });
  for (const word of ["2003 Honda Accord", vin, "No OwnFix jobs to show", "isn't in OwnFix, or the owner hasn't turned on", "3.0L V6, 240 hp", "Marysville, Ohio", "1 listed for this year and model", "Jun 4, 2026", "The rear subframe may corrode.", "Don't drive it until this is fixed.", "nhtsa.gov/recalls?vymm=" + vin]) assert.ok(html.includes(word), word);
  assert.ok(!html.includes("<dt>Drive<"), "nothing blank");
  assert.match(results({ vin, jobs: [job()] }, { car, recalls: [] }), /Oil change[\s\S]*How it was built[\s\S]*None listed for this year and model/);
});
test("we never say no recalls when the list didn't answer, and a typo or a strange VIN says so", () => {
  const down = results({ vin, jobs: [] }, { car, recalls: null });
  assert.match(down, /can't say if there are any/); assert.doesNotMatch(down, /None listed/);
  assert.match(results({ vin, jobs: [] }, { car: { ...car, typo: true }, recalls: [] }), /don't add up/);
  assert.match(results({ vin, jobs: [] }, { car: null, recalls: null }), /We couldn't find this vehicle/);
  assert.doesNotMatch(results({ vin, jobs: [] }, { car: { ...car, model: "<img src=x>" }, recalls: [{ ...recall, what: "<script>x</script>" }] }), /<img|<script/);
});
test("the new words are in Spanish and French", () => {
  const { es } = require("../lang.js").WORDS, js = read("lookup.js");
  for (const w of ["No OwnFix jobs to show", "How it was built", "Safety recalls", "The risk", "The fix", "Which vehicles", "Check this exact VIN for free", "{0} listed for this year and model."]) { assert.ok(w in es, w); assert.ok(js.includes(w.replace("{0} ", "")), w); }
});

test("one tap pastes, and only the VIN or the code goes in the box (Tom 12/31)", () => {
  const { pasted } = require("../lookup.js"), V = "5J8YD7H52LL001543";
  for (const t of [V, V.toLowerCase(), `VIN: ${V}\n`, "```\n" + V + "\n```"]) assert.equal(pasted(t), V);
  assert.equal(pasted("https://ownfixapp.com/lookup.html#ABCD2345"), "ABCD2345"); assert.equal(pasted("Code ABCD-2345."), "ABCD-2345"); assert.equal(pasted(" "), "");
  assert.match(read("lookup.html"), /id="paste">Paste it</); assert.match(read("lookup.js"), /clipboard\.readText\(\)/);
});

test("a recall shows its name and the day it came out; the rest waits for a tap (Tom 12/31)", () => {
  const html = results({ vin, jobs: [] }, { car, recalls: [recall] }), top = html.match(/<details class="recall"><summary>([\s\S]*?)<\/summary>/)[1];
  assert.match(top, /Structure[\s\S]*Issued Jun 4, 2026/); assert.doesNotMatch(top, /corrode/); assert.doesNotMatch(html, /<details[^>]* open/);
});
