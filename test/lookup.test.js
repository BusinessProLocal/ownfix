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
  const html = results({ vin, jobs: [job()] }, "2020 Acura MDX");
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
  for (const f of ["lookup.html", "lookup.js?v=1"]) assert.ok(read("sw.js").includes(`"${f}"`));
});
