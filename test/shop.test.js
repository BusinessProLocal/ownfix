// OwnFix Shop Verified (Tom 1/1/27): a shop did it, the invoice gets read in, and the seal only comes from the shop saying yes.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const C = require("../checks.js"), J = require("../joblist.js"), S4 = require("../sell.js"), L = require("../lookup.js"), { WORDS } = require("../lang.js");
const app = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), now = Date.parse("2027-01-01T17:00:00Z"), vin = "5J8YD7H52LL001543";
const seal = { state: "yes", name: "Smith's Garage", town: "Sanford, ME", kind: "Auto repair shop", at: now };
const shop = (over = {}) => ({ id: "s1", ver: 7, shop: true, title: "Front brakes", vehicle: "2020 Acura MDX", vin, vinCheck: "verified", doneOn: "2026-12-14", closedAt: now, startMiles: 98702, endMiles: null, ...over });

test("a shop's job needs the invoice and nothing else", () => {
  for (const kind of ["odo_start", "vin", "before", "oldpart", "newpart", "after", "odo_end"]) assert.equal(C.needs(shop(), kind), false, kind);
  assert.equal(C.needs(shop(), "receipt"), true);
  const grade = (j, missing = []) => C.grade(j, () => 1, missing).grade;
  assert.equal(grade(shop({ closedAt: null })), "open"); assert.equal(grade(shop(), ["Invoice"]), "incomplete"); assert.equal(grade(shop()), "shop");
  for (const state of ["sent", "queued", "no", "noanswer", "failed"]) assert.equal(grade(shop({ seal: { ...seal, state } })), "shop", state);
  assert.equal(grade(shop({ seal })), "shopyes");
});
test("it reads the date, miles, number, VIN and jobs off an invoice, and leaves out what's due next", () => {
  const text = `SMITH'S GARAGE 207-555-0100\nInvoice # 10482  Date: 12/14/2026\nVIN ${vin}\nOdometer: 98,702\nReplace front brake pads and rotors\nOil & filter change\nRecommend rear brake pads and rotors\nBattery test OK\nNext service due 103,702 miles or 06/14/2027`;
  assert.deepEqual(C.readInvoice(text, { vin, now }), { on: "2026-12-14", miles: 98702, invoice: "10482", vin: "match" });
  assert.deepEqual(J.fromInvoice(text), ["Front brake pads and rotors", "Oil and filter change"]);
  assert.deepEqual(C.readInvoice("just a wall", { vin, now }), { on: "", miles: null, invoice: "", vin: "" }, "no guessing");
  assert.equal(C.readInvoice("Date: 12/14/2031", { now }).on, "", "not in the future");
  assert.equal(C.readInvoice("VIN 1HGCM82633A004352", { vin, now }).vin, "other");
  for (const blurry of ["5J8YD7H52L1L001543", "538YD7H52LL001543", "5)8YD7H52LL001543"]) assert.equal(C.readInvoice(`VIN: ${blurry}`, { vin, now }).vin, "match", blurry);
  assert.notEqual(C.readInvoice("VIN: 5J8YD7H52LL001548", { vin, now }).vin, "match", "the next MDX off the line isn't this one");
});
test("a seal never comes from the phone's own record", () => {
  assert.match(app, /C\.grade\(job\.shop \? \{ \.\.\.job, seal: Sync\.seal\(job\.id\) \} : job/);
  assert.doesNotMatch(app, /j\.seal\s*=|job\.seal\s*=/);
});
test("the number comes from Google and there's no box to type one in", () => {
  const find = app.slice(app.indexOf("async findShop(id)"), app.indexOf("async finishShop(id)"));
  assert.doesNotMatch(find, /type="tel"|inputmode="tel"/); assert.match(find, /j\.shopPick = \{ name: r\.input\.slice\(0, 80\) \}/, "one they typed has no number, so nobody gets asked");
});
test("an ad or a report never says the owner did a shop's work", () => {
  const mine = { title: "Spark plugs", closedAt: now, endMiles: 98000, startMiles: 98000 }, site = { size: "long", link: "yes" }, car = { name: "2020 Acura MDX" }, sale = { price: 21500 };
  const both = S4.ad(site, { car, sale, jobs: [mine, shop({ seal })], link: "x" });
  assert.match(both, /I did the work myself and kept a record of it:\n- Spark plugs[^\n]*\n\nA shop did this work, and I have the invoices:\n- Front brakes, Dec 14, 2026, 98,702 miles, verified by Smith's Garage/);
  assert.doesNotMatch(S4.ad({ ...site, size: "short" }, { car, sale, jobs: [shop()], link: "x" }), /myself|verified/);
  const page = L.results({ vin, jobs: [{ title: "Front brakes", on: "2026-12-14", ver: 7, shop: true, startMiles: 98702, endMiles: null, vinCheck: "verified", has: { receipt: 1 }, seal }] });
  assert.match(page, /Shop Verified<\/b><span translate="no">Smith&#39;s Garage/); assert.match(page, /1 finished job, done by a shop/); assert.doesNotMatch(page, /The owner did this work/);
  const waiting = L.shareReport({ thing: "2020 Acura MDX", madeAt: now, jobs: [{ ...shop(), has: { receipt: 1 }, times: [], files: [], pictures: 1, clips: 0 }] }, "ABCDEFGH");
  assert.match(waiting, /The shop hasn't confirmed this one/); assert.doesNotMatch(waiting, /class="seal"/);
});
test("the shop's page: a yes takes a real tap, and every word of the app part is in Spanish and French", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "s.html"), "utf8");
  assert.match(page, /\$\("yes"\)\.onclick = \(\) => answer\("yes"\)/); assert.equal((page.match(/shop\/answer/g) || []).length, 1); assert.doesNotMatch(page, /innerHTML/);
  for (const w of ["Who did the work?", "A shop did it", "Shop Verified", "You used your free check", "Ask {0}?"]) for (const l of ["es", "fr"]) assert.ok(WORDS[l][w], w);
});
