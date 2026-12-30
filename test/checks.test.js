// OwnFix v4 checks (12/17, Tom): odometer/VIN photo reading rules, miles can't go down, tool links.
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../checks.js");

test("odometer: typed miles found in the photo = match", () => {
  assert.equal(C.odometerCheck("ODO 87,412 mi\nTRIP A 312.4", 87412, true).result, "match");
  assert.equal(C.odometerCheck("087412", "87412", true).result, "match");
});
test("odometer: a laptop picture (no numbers) is kicked back", () => {
  assert.equal(C.odometerCheck("", 87412, true).result, "nodigits");
  assert.equal(C.odometerCheck("Dell  ESC  F2", 87412, true).result, "nodigits");
});
test("odometer: numbers that don't match what was typed", () => {
  const r = C.odometerCheck("ODO 87412", 78412, true);
  assert.equal(r.result, "nomatch");
  assert.deepEqual(r.seen, ["87412"]);
});
test("odometer: reader couldn't run = unread, never blocks", () => {
  assert.equal(C.odometerCheck("", 87412, false).result, "unread");
});
test("miles can't go down: last known miles for the same vehicle only", () => {
  const jobs = [
    { id: "a", vin: "5J8YD7H52LL000001", vehicle: "2020 Acura MDX", startMiles: 80000, endMiles: 80012 },
    { id: "b", vin: "", vehicle: "2012 GMC Sierra", startMiles: 150000, endMiles: 150010 },
    { id: "c", vin: "5J8YD7H52LL000001", vehicle: "2020 Acura MDX", startMiles: 87400, endMiles: null },
  ];
  assert.equal(C.lastKnownMiles(jobs, C.keyOf({ vin: "5J8YD7H52LL000001" }), "zzz"), 87400);
  assert.equal(C.lastKnownMiles(jobs, C.keyOf({ vin: "5J8YD7H52LL000001" }), "c"), 80012);
  assert.equal(C.lastKnownMiles(jobs, C.keyOf({ vehicle: "2012 GMC Sierra" }), "x"), 150010);
  assert.equal(C.lastKnownMiles([], "vin:X", "x"), null);
});
test("VIN check digit", () => {
  assert.equal(C.vinCheckDigitOk("1M8GDM9AXKP042788"), true);  // standard textbook example
  assert.equal(C.vinCheckDigitOk("1M8GDM9A1KP042788"), false);
  assert.equal(C.vinCheckDigitOk("1M8GDM9AXKP04278"), false);  // 16 characters
});
test("VIN: found in messy reader text (O for 0, spaces) and matched to the car on file", () => {
  const text = "VEHICLE IDENT NO\n1M8GDM9AXKP O42788\nMFD BY";
  assert.ok(C.findVins(text).includes("1M8GDM9AXKP042788"));
  assert.equal(C.vinCheck(text, "1M8GDM9AXKP042788", true).result, "match");
});
test("VIN: a different car's VIN is flagged; nothing readable = noread; no signal = unread", () => {
  assert.equal(C.vinCheck("1M8GDM9AXKP042788", "5YJSA1E26HF000001", true).result, "other");
  assert.equal(C.vinCheck("glare glare", "1M8GDM9AXKP042788", true).result, "noread");
  assert.equal(C.vinCheck("", "1M8GDM9AXKP042788", false).result, "unread");
});
test("tools: Amazon search link per tool, and tools used before on the same job", () => {
  assert.match(C.amazonLink("10mm socket"), /^https:\/\/www\.amazon\.com\/s\?k=10mm%20socket/);
  if (!C.AMAZON_TAG) assert.doesNotMatch(C.amazonLink("x"), /tag=/);
  const jobs = [
    { id: "1", title: "Transmission fluid change", tools: ["fluid pump", "drain pan"] },
    { id: "2", title: "transmission  fluid change!", tools: ["drain pan", "3/8 ratchet"] },
    { id: "3", title: "Oil change", tools: ["oil filter wrench"] },
  ];
  assert.deepEqual(C.toolsUsedBefore(jobs, "Transmission fluid change", "9"), ["drain pan", "fluid pump", "3/8 ratchet"]);
});
test("safety reminder covers the five things Tom listed", () => {
  const all = C.SAFETY.join(" ").toLowerCase();
  for (const w of ["cool", "jack stands", "chocks", "battery", "glasses"]) assert.ok(all.includes(w), w);
});

test("badges (Tom 12/24): photos being there isn't enough, the miles and VIN have to match", () => {
  const has = (...kinds) => k => kinds.includes(k) ? 1 : 0, all = { closedAt: 5, vin: "1M8GDM9AXKP042788", startCheck: "verified", endCheck: "verified", vinCheck: "verified" };
  const g = (over, kinds = ["receipt", "during"], missing = []) => C.grade({ ...all, ...over }, has(...kinds), missing).grade;
  assert.equal(g({}), "gold");
  assert.equal(g({}, ["receipt", "video"]), "gold");
  assert.equal(g({}, ["during"]), "solid"); // no receipt
  assert.equal(g({}, ["receipt"]), "solid"); // nothing from during the work
  for (const bad of [{ startCheck: "notverified" }, { endCheck: "notverified" }, { vinCheck: "notverified" }, { vinCheck: undefined }, { vin: "" }, { startCheck: undefined }]) assert.equal(g(bad), "notverified");
  assert.equal(g({ endCheck: "unread" }), "waiting");
  assert.equal(g({ endCheck: "unread", vinCheck: "notverified" }), "notverified");
  assert.equal(g({}, [], ["After photos"]), "incomplete");
  assert.equal(g({ closedAt: null }), "open");
});
test("miles that jump too far get a question", () => {
  assert.equal(C.bigJump(1000, 100000, true), true);
  assert.equal(C.bigJump(98500, 98503, true), false);
  assert.equal(C.bigJump(98500, 120000, false), false);
  assert.equal(C.bigJump(null, 98500, false), false);
});

test("odometer: split digits on one line still match; a photo full of specks never does (Tom 12/24)", () => {
  assert.equal(C.odometerCheck("ODO 98-702 mi\nTRIP 312.4", 98702, true).result, "match");
  assert.equal(C.odometerCheck("9 8 7 0 2", 98702, true).result, "match");
  assert.notEqual(C.odometerCheck("3 53 5 98 7 02 21 5 2 7 5 0 07 4 2 2 24", 98702, true).result, "match");
  assert.notEqual(C.odometerCheck("80 1000 0\n5 3 1", 5310, true).result, "match");
});
test("odometer: a digit left off is never a match, and Tom's MDX dash reads (12/24)", () => {
  const mdx = "2\n\n7\n\n40\n\n20\n\n62\n\n112348\n";
  assert.equal(C.odometerCheck(mdx, 112348, true).result, "match");
  for (const wrong of [12348, 11234, 112349, 112384, 212348, 1123]) {
    assert.equal(C.odometerCheck(mdx, wrong, true).result, "nomatch", String(wrong));
    assert.equal(C.odometerCheck("8 1 12348", wrong, true).result, "nomatch", String(wrong));
  }
  assert.equal(C.odometerCheck("8 1 12348", 112348, true).result, "match");
  assert.equal(C.odometerCheck("62 112348", 112348, true).result, "match");
  assert.equal(C.odometerCheck("112,348 miles", 112348, true).result, "match");
});
test("odometer: a later look that skips the first digit can't pass a wrong number (12/24)", () => {
  const good = C.milesMatcher(12348);
  assert.equal(good("62 112348"), false);
  assert.equal(good("12348"), false);
  assert.equal(C.milesMatcher(12348)("12,348"), true);
  assert.equal(C.milesMatcher(112348)("62 112348"), true);
});
test("the camera shows an aiming box for the miles and the VIN, and the reader looks inside it (12/24)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /odo_start: "Put the miles in this box", odo_end: "Put the miles in this box"/); // 12/26 (Tom): no box for the VIN, the whole screen
  assert.match(app, /await this\.zoomIn\(blob, area, wide, crisp, whole, turn\)/);
});

test("every job needs the VIN and a receipt or 'No parts bought'; jobs finished before keep their old rules (Tom 12/25)", () => {
  const order = ["odo_start", "vin", "before", "during", "video", "receipt", "after", "odo_end"], all = k => order.includes(k), none = () => 0;
  const open = { ver: 5, closedAt: null, vin: "" };
  assert.deepEqual(C.missingKinds(open, order, none), ["odo_start", "vin", "before", "receipt", "after", "odo_end"]);
  assert.deepEqual(C.missingKinds(open, order, all), ["vin"], "a VIN photo with no VIN isn't enough");
  assert.deepEqual(C.missingKinds({ ...open, vin: "X" }, order, all), []);
  assert.equal(C.needs({ ...open, noParts: true }, "receipt"), false);
  const old = { ver: 5, closedAt: 9, vin: "" };
  assert.equal(C.needs(old, "vin"), false); assert.equal(C.needs(old, "receipt"), false);
  assert.equal(C.needs({ ...old, vin: "X" }, "vin"), true);
  assert.equal(C.needs({ ...old, ver: 6 }, "vin"), true); assert.equal(C.needs({ ...old, ver: 6 }, "receipt"), true);
  const ok = { closedAt: 5, vin: "V", startCheck: "verified", endCheck: "verified", vinCheck: "verified", noParts: true };
  assert.equal(C.grade(ok, k => k === "during", []).grade, "gold");
});
test("adding the VIN later keeps the jobs and miles from before it (12/25)", () => {
  const jobs = [{ id: "a", vin: "", vehicle: "2020 Acura MDX", startMiles: 100, endMiles: 900 }, { id: "b", vin: "OTHER", vehicle: "2020 Acura MDX", startMiles: 5000 }];
  assert.equal(C.lastKnownMiles(jobs, { name: "2020 Acura MDX", vin: "MINE" }), 900);
  assert.equal(C.sameCar(jobs[1], { name: "2020 Acura MDX", vin: "MINE" }), false);
});
test("equipment (Tom 12/26): before and after, the number and hours if it has them, never a receipt; no number can't be Gold", () => {
  const order = ["odo_start", "vin", "before", "oldpart", "during", "newpart", "video", "receipt", "after", "odo_end"], none = () => 0, all = () => 1;
  const g = over => ({ ver: 6, closedAt: null, gear: true, vin: "", ...over });
  assert.deepEqual(C.missingKinds(g(), order, none), ["odo_start", "vin", "before", "after"]);
  assert.deepEqual(C.missingKinds(g({ noVin: true, noMeter: true }), order, none), ["before", "after"]);
  assert.deepEqual(C.missingKinds(g(), order, all), ["vin"], "a sticker photo with no number isn't enough");
  const done = { closedAt: 5, vin: "1B123H40567", vinCheck: "verified", startCheck: "verified" };
  assert.equal(C.grade(g(done), none, []).grade, "gold");
  assert.equal(C.grade(g({ ...done, startCheck: undefined, noMeter: true }), none, []).grade, "gold");
  assert.equal(C.grade(g({ closedAt: 5, noVin: true, noMeter: true }), none, []).grade, "photo");
  assert.equal(C.grade(g({ ...done, vinCheck: "notverified" }), none, []).grade, "notverified");
  assert.equal(C.grade(g({ ...done, startCheck: "notverified" }), none, []).grade, "notverified");
});
test("serial numbers: found on the sticker, matched with letters the reader mixes up, never a short accident (12/26)", () => {
  assert.equal(C.findSerial("CRAFTSMAN\nMODEL 247.288820\nSERIAL NO: 1B123H40567"), "1B123H40567");
  assert.equal(C.findSerial("JOHN DEERE S/N 1M0X350AKLM123456"), "1M0X350AKLM123456");
  assert.equal(C.findSerial("glare"), "");
  assert.equal(C.serialCheck("SER 1BI23H4O567", "1B123H40567", true).result, "match");
  assert.equal(C.serialCheck("SER 1B123H40568", "1B123H40567", true).result, "noread");
  assert.equal(C.serialCheck("12345", "12", true).result, "noread");
  assert.equal(C.serialCheck("", "1B123H40567", false).result, "unread");
  assert.equal(C.odometerCheck("45.2", 45, true, 2).result, "match");
});
test("a car with old and new part photos counts as photos of the work (12/26)", () => {
  const car = { closedAt: 5, ver: 6, vin: "V", startCheck: "verified", endCheck: "verified", vinCheck: "verified", noParts: true };
  assert.equal(C.grade(car, k => k === "oldpart" || k === "newpart", []).grade, "gold");
  assert.equal(C.grade(car, k => k === "newpart", []).grade, "solid");
});
test("equipment: a number the app can't read but a person can still counts as Solid; a car's VIN has to be read by the app (Tom 12/26)", () => {
  const car = { closedAt: 5, ver: 6, vin: "V", startCheck: "verified", endCheck: "verified", vinCheck: "photo", noParts: true };
  assert.equal(C.grade(car, () => 1, []).grade, "notverified");
  assert.equal(C.grade({ closedAt: 5, ver: 6, gear: true, noMeter: true, vin: "1B123H40567", vinCheck: "photo" }, () => 1, []).grade, "solid");
  assert.equal(C.grade({ ...car, vinCheck: "verified" }, () => 1, []).grade, "gold");
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /p\.kind === "vin" \? 1600 : 640/, "the shared report keeps the number big enough to zoom in on");
});
test("the house or anything else: just before and after photos, a Photo record, and its own job list (Tom 12/26)", () => {
  const order = ["odo_start", "vin", "before", "oldpart", "during", "newpart", "video", "receipt", "after", "odo_end"], J = require("../joblist.js");
  const house = { ver: 6, closedAt: null, gear: true, any: true, noVin: true, noMeter: true, vin: "" };
  assert.deepEqual(C.missingKinds(house, order, () => 0), ["before", "after"]);
  assert.deepEqual(C.grade({ ...house, closedAt: 5 }, () => 1, []), { grade: "photo", why: [] });
  assert.ok(J.search("furnace", "any").length); assert.equal(J.search("furnace").length, 0); assert.equal(J.search("furnace", true).length, 0);
});
test("focus check: sharp writing goes green, blurry, dark or grainy stays red, and it never blocks the photo (Tom 12/26)", () => {
  const W = 400, H = 120; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bars = (soft, lo, hi, grain) => { // printed bars, with edges `soft` pixels wide
    const g = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = x % 40, t = Math.max(0, Math.min(1, 0.5 + (10 - Math.abs(p - 20)) / Math.max(1, soft))); g[y * W + x] = Math.max(0, Math.min(255, lo + (hi - lo) * t + (rnd() - 0.5) * grain)); }
    return g;
  };
  const ok = g => C.sharpness(g, W, H) >= C.SHARP;
  assert.equal(ok(bars(1, 20, 220, 8)), true);
  assert.equal(ok(bars(1, 100, 170, 8)), true, "a faded sticker in focus");
  assert.equal(ok(bars(14, 20, 220, 8)), false);
  assert.equal(ok(bars(14, 100, 170, 8)), false, "a faded sticker out of focus");
  assert.equal(ok(bars(1, 10, 14, 10)), false, "too dark");
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.doesNotMatch(app, /if \(!this\.sharp\)/, "red never stops anybody from taking the picture");
});
test("focus check on a real photo: green when sharp, red when blurry (12/26: it only knew printed numbers, so real photos stayed red)", () => {
  const W = 420, H = 300, sharp = new Uint8Array(require("node:fs").readFileSync(require("node:path").join(__dirname, "focus-photo.raw")));
  assert.equal(sharp.length, W * H);
  const blur = (g, times) => { for (; times--;) { const o = Uint8Array.from(g); for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { let s = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) s += g[(y + j) * W + x + i]; o[y * W + x] = s / 25; } g = o; } return g; };
  assert.ok(C.sharpness(sharp, W, H) >= C.SHARP);
  assert.ok(C.sharpness(blur(sharp, 3), W, H) < C.SHARP);
});
test("the address stamp: clean when the phone was there, with the numbers when it wasn't (Tom 12/26)", () => {
  const job = { any: true, spot: true, place: "12 Main St, Sanford, ME", found: "14 Main St, Sanford, ME", at: "43.43900, -70.77400" };
  const here = { latitude: 43.4391, longitude: -70.7741, accuracy: 8 }, far = { latitude: 43.45, longitude: -70.77, accuracy: 8 };
  assert.equal(C.placeStamp(job, here), "12 Main St, Sanford, ME (GPS)", "fixing the house number is fine");
  assert.equal(C.placeStamp(job, far), "12 Main St, Sanford, ME · GPS 43.45000, -70.77000 (within 26 ft)");
  assert.match(C.placeStamp({ ...job, place: "9 Ocean Ave, Miami, FL" }, here), /Miami, FL · GPS 43\.43910/);
  assert.match(C.placeStamp({ ...job, place: "", found: "" }, here), /^GPS 43\.43910/);
  assert.equal(C.placeStamp(job, null), job.place);
  assert.equal(C.placeStamp({ ...job, spot: false }, far), job.place);
  assert.equal(C.placeStamp({ place: "x", spot: true }, here), "", "only a house");
});
test("odometer goes green: a few bright numbers on a black dash, even a little soft from zooming (Tom 12/26, his never went green)", () => {
  const W = 800, H = 390, digits = (tall, soft) => { // six upright strokes with a bar, about like numbers
    const g = new Uint8Array(W * H).fill(14), t = Math.round(tall * 0.16), gap = Math.round(tall * 0.75), x0 = Math.round(W / 2 - gap * 3), y0 = (H - tall) >> 1;
    for (let n = 0; n < 6; n++) for (let y = 0; y < tall; y++) for (let x = 0; x < gap * 0.7; x++) if (x < t || y < t) g[(y0 + y) * W + x0 + n * gap + x] = 220;
    let a = Float32Array.from(g);
    for (let k = 0; k < soft; k++) { const o = Float32Array.from(a); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; o[i] = (a[i - W - 1] + a[i - W] + a[i - W + 1] + a[i - 1] + a[i] + a[i + 1] + a[i + W - 1] + a[i + W] + a[i + W + 1]) / 9; } a = o; }
    return Uint8Array.from(a);
  };
  assert.ok(C.sharpness(digits(40, 0), W, H) < C.SHARP, "the old check missed these");
  assert.ok(C.numbersSharp(digits(40, 0), W, H)); assert.ok(C.numbersSharp(digits(70, 3), W, H));
  assert.equal(C.numbersSharp(digits(70, 60), W, H), false, "really blurry stays red");
  assert.equal(C.numbersSharp(new Uint8Array(W * H).fill(14), W, H), false, "nothing there stays red");
  const word = (text, confidence) => [{ text, confidence }];
  assert.ok(C.readable(word("112348", 90), "miles")); assert.ok(!C.readable(word("112348", 30), "miles")); assert.ok(!C.readable(word("72", 95), "miles")); assert.ok(!C.readable(null, "miles"));
  assert.ok(C.readable(word("5J8YD7H50", 80), "vin")); assert.ok(!C.readable(word("ACURA", 95), "vin"));
});

test("nobody has to type a VIN: it's read off the picture, and only a VIN whose check digit works is trusted (Tom 12/26)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /!!C\.bestVin\(t\)/); assert.match(app, /got\.sure\s+\? await pop/); assert.match(app, /"code_39"/);
  assert.equal(C.bestVin("I1M8GDM9AXKP042788"), "1M8GDM9AXKP042788", "door sticker barcodes start with an extra I");
});

test("Retake on the VIN always opens the camera, and a new version isn't held back by the phone (Tom 12/26)", () => {
  const read = f => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", f), "utf8"), app = read("app.js");
  assert.match(app, /else await takeVin\(j, true\)/); assert.match(app, /const waiting = !again &&/); assert.doesNotMatch(app, /Enter<br>the VIN/);
  assert.match(read("sw.js"), /mode === "navigate" \? fetch\(e\.request, \{ cache: "no-cache" \}\)/);
});

test("Tom's real MDX sticker: two L's stay L's, and a piece of the wrong thing is never offered as the VIN (12/26)", () => {
  const vin = "5J8YD7H52LL001543";
  for (const seen of [`VIN.: ${vin} TYPE: MPV`, `VIN${vin}TYPEMPV E`, `VEN ${vin}TYPEMPV`, `I${vin}`, vin, "V.I.N. 5J8YD7H52 LL001543"]) assert.equal(C.bestVin(seen), vin);
  for (const junk of ["H52L1001543PEMPVB", "VIN 5J8YD7H52L1001543 TYPE MPV B", "GAWRF 1350KG 2976 1852455", ""]) assert.equal(C.bestVin(junk), "");
  assert.equal(C.bestVin("VIN 1M8GDM9AXKPO42788"), "1M8GDM9AXKP042788"); assert.equal(C.bestVin("VIN 1M8GDM9AXKP0427BB"), "1M8GDM9AXKP042788");
  assert.equal(C.vinCheck(`VIN${vin}TYPEMPV`, vin, true).result, "match");
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "../index.html"), "utf8"); assert.doesNotMatch(html, /\n  \.bar \{/, "the camera has a .bar too");
});

test("a dark dash doesn't make the camera refocus over and over (Tom 12/26)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /this\.tries >= 2/); assert.match(app, /this\.lastTry = 0; this\.tries = 0;/);
});

test("a verified car needs the old part and the new part, unless nothing was replaced; finished jobs and other kinds don't (Tom 12/29)", () => {
  const order = ["oldpart", "newpart"], none = () => 0, car = { ver: 7, closedAt: null, vin: "V" };
  assert.deepEqual(C.missingKinds(car, order, none), order);
  assert.deepEqual(C.missingKinds({ ...car, noSwap: true }, order, none), []);
  assert.deepEqual(C.missingKinds({ ...car, ver: 6, closedAt: 5 }, order, none), []);
  assert.deepEqual(C.missingKinds({ ...car, closedAt: 5 }, order, none), order);
  assert.deepEqual(C.missingKinds({ ...car, gear: true }, order, none), []);
});
test("a car job that's just a record needs only before and after, and can't be Gold or Silver (Tom 12/29)", () => {
  const order = ["odo_start", "vin", "before", "oldpart", "during", "newpart", "video", "receipt", "after", "odo_end"];
  const quick = { ver: 7, closedAt: null, vin: "", quick: true, gear: true, noVin: true, noMeter: true };
  assert.deepEqual(C.missingKinds(quick, order, () => 0), ["before", "after"]);
  const g = C.grade({ ...quick, closedAt: 5 }, () => 1, []);
  assert.equal(g.grade, "photo"); assert.match(g.why[0], /VIN and miles weren't checked/);
});
test("adding something: four kinds, house and anything else apart (Tom 12/29)", () => {
  const app = require("node:fs").readFileSync(require("node:path").join(__dirname, "../app.js"), "utf8");
  assert.match(app, /\["any", "My house"\], \["other", "Anything else"\]/);
  assert.doesNotMatch(app, /"My house or anything else"/);
});
