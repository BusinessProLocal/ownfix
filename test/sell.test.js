// The For Sale package and the extra vehicles (Tom 12/31)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../sell.js"), P = require("../package.js"), qrcode = require("../qr.js"), { shareReport } = require("../lookup.js");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/\r\n/g, "\n");
const day = n => new Date(2026, 10, n, 12).getTime(), car = { name: "2020 Acura MDX", vin: "5J8YD7H52LL001543" }, link = "https://ownfixapp.com/lookup.html#ABCD2345";
const jobs = ["Oil change", "Front brake pads and rotors", "Oil change", "Air filter", "Spark plugs", "Coolant flush", "Wiper blades"].map((title, i) => ({ id: "j" + i, title, closedAt: day(i + 1), startMiles: 90000 + i, endMiles: 90000 + i }));
const sale = { plan: "classic", price: 21500, miles: 98000, town: "Sanford, Maine", contact: "Call or text 207-555-0100", about: "Runs great", fix: "Small dent", story: "One owner", original: "Paint" };
const write = (key, over = {}) => S.ad(S.SITES.find(s => s.key === key), { car, sale, jobs, link, ...over });

test("only an ad that can hold a link gets one, and eBay's and OfferUp's follow their rules", () => {
  for (const s of S.SITES) { const words = write(s.key); assert.equal(/https?:|ownfixapp|lookup/i.test(words), s.link === "yes", s.key); assert.equal(words.includes("207-555-0100"), s.link === "yes", s.key); assert.match(words, /\$21,500/); assert.match(words, /98,000 miles/); assert.match(words, /What it needs: Small dent\./); assert.match(words, /OwnFix Report|every job: https/); }
  assert.doesNotMatch(write("ebay"), /ask me|send you/i); assert.doesNotMatch(write("offerup"), /in the pictures/); assert.match(S.SITES.find(s => s.key === "offerup").tip, /Leave the report picture out/);
});
test("short ads list a few jobs once each, long ones list them all with the date and miles", () => {
  const short = write("marketplace"), long = write("carscom");
  assert.match(short, /wiper blades, coolant flush, spark plugs, air filter, oil change \(2 times\) and 1 more\./);
  assert.match(long, /- Oil change, Nov 1, 2026, 90,000 miles/); assert.equal(long.match(/^- /gm).length, 7);
  assert.doesNotMatch(short, /One owner/); assert.match(write("bat"), /One owner\.[\s\S]*What's original: Paint\./);
  for (const s of S.SITES) assert.doesNotMatch(write(s.key, { sale: { price: 5 } }), /undefined|null|NaN/);
});
test("Everyday and Classic get their own sites, and a mower isn't sent to a car site", () => {
  assert.deepEqual(S.sitesFor("everyday").map(s => s.key), ["post", "marketplace", "craigslist", "offerup", "carscom", "autotrader"]);
  assert.equal(S.sitesFor("classic").length, 9); assert.deepEqual(S.sitesFor("classic", true).map(s => s.key), ["post", "marketplace", "craigslist", "offerup", "ebay"]);
});
test("the report picture has no web address or QR code on it, and the sign has both", () => {
  const src = read("sell.js"), card = src.slice(src.indexOf("function card("), src.indexOf("function bill(")), sign = src.slice(src.indexOf("function sign("), src.indexOf("function card("));
  assert.doesNotMatch(card, /ownfixapp|qrOn/); assert.match(sign, /qrOn/); assert.match(sign, /ownfixapp\.com/);
  const qr = qrcode(0, "M"); qr.addData(link); qr.make(); assert.ok(qr.getModuleCount() >= 25);
});
test("the printed page is a PDF with one letter page, and its map of itself is right", () => {
  const pdf = Buffer.from(P.sheet({ w: 10, h: 10, jpeg: new Uint8Array([255, 216, 1, 2]) })).toString("latin1"), at = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.equal(pdf.slice(at, at + 4), "xref"); pdf.slice(at).match(/^\d{10} 00000 n/gm).forEach((row, i) => assert.ok(pdf.slice(parseInt(row, 10)).startsWith(`${i + 1} 0 obj`)));
});
test("the for-sale page has the price, pictures and jobs, and nothing typed can put code on it", () => {
  const report = { thing: car.name, madeAt: day(9), sale: { ...sale, about: "<img src=x onerror=alert(1)>", pics: [0, 1] }, jobs: [{ title: "Oil change", vehicle: car.name, vin: car.vin, startedAt: day(1), closedAt: day(1), startMiles: 1, endMiles: 1, has: {}, times: [], files: [], pictures: 0, clips: 0, tools: [], notes: "" }] };
  const html = shareReport(report, "ABCD2345");
  assert.match(html, /\$21,500/); assert.match(html, /tel:2075550100/); assert.match(html, /shared\/ABCD2345\/1"/); assert.match(html, /OwnFix isn't part of the sale/); assert.ok(!html.includes("<img src=x"));
  assert.doesNotMatch(shareReport({ ...report, sale: undefined }, "ABCD2345"), /For sale|isn't part of the sale/);
});
test("nobody sees a price until sales are turned on, and the test version never charges", () => {
  const app = read("app.js");
  assert.match(app, /on: \(\) => localStorage\.getItem\("tw_try"\) === "1"/); assert.match(app, /Buy\.on\(\) && \(!v\.any \|\| v\.other\) \? `<button class="btn navy" onclick="App\.sell\(\)">For Sale Package</); assert.match(app, /if \(!this\.on\(\)\) return false;/);
  assert.match(read("privacy.html"), /For-sale pages/);
});
test("every site's note is in Spanish and French", () => {
  const { es, fr } = require("../lang.js").WORDS;
  for (const s of S.SITES) for (const w of [es, fr]) assert.ok(s.tip in w, s.tip);
});
test("ad pictures can come from the phone's photos, but a job's photos never can (Tom 12/31)", () => {
  const app = read("app.js"), add = app.slice(app.indexOf("async addSalePics("), app.indexOf("async dropSalePic("));
  assert.equal(app.split('accept = "image/').length, 2, "one place only"); assert.match(add, /kind: "sale"/); assert.match(add, /drawImage/); assert.doesNotMatch(add, /blob: f\b/, "never the file itself: its location would go along");
});
test("sites light up and turn off, and one button goes through the lit ones (Tom 12/31)", () => {
  const app = read("app.js"), code = app.slice(app.indexOf("  litSites() {"), app.indexOf("  showSites() {")).replace(/^  \/\/.*$/gm, "");
  let sale = { plan: "everyday", posted: { craigslist: 5 } };
  const o = new Function("vehicle", "Sales", "S4", `return { ${code} showSites() {} }`)(() => ({}), { get: () => sale, set: (v, x) => { sale = x; } }, S), lit = () => o.litSites().map(x => x.key);
  o.flipSite("craigslist"); o.flipSite("marketplace"); assert.deepEqual(lit(), ["marketplace", "craigslist"]); assert.deepEqual(sale.posted, {}, "lit again means post it again");
  o.flipSite("craigslist"); assert.deepEqual(lit(), ["marketplace"]); o.flipSite("ebay"); assert.deepEqual(lit(), ["marketplace"], "a Classic site doesn't count on Everyday");
  assert.match(read("index.html"), /\.site\[aria-pressed=true\] \{[^}]*box-shadow/);
});
test("the package opens as five names, and each one drops open when it's tapped (Tom 12/31)", () => {
  const app = read("app.js"), done = app.slice(app.indexOf("  async saleDone("), app.indexOf("  async sendSale() {"));
  assert.deepEqual([...done.matchAll(/<details class="card fold" name="pkg"><summary>([^<]+)/g)].map(m => m[1]), ["1. Your for-sale page", "2. Window sign", "3. Pictures for your ads", "4. Your ads", "5. Bill of sale"]);
  assert.equal(done.split("</details>").length, 6); assert.doesNotMatch(done, /<details[^>]* open/);
});
test("number 3 opens the camera or the phone's photos, the camera stays open, and new ones go on the page with the same link (Tom 12/31)", () => {
  const app = read("app.js"), done = app.slice(app.indexOf("  async saleDone("), app.indexOf("  async sendSale() {")), many = app.slice(app.indexOf("  many(label"), app.indexOf("  // Opens the camera; resolves with how many"));
  assert.ok(done.indexOf("3. Pictures for your ads") < done.indexOf("this.picsPanel(pics)") && done.indexOf("this.picsPanel(pics)") < done.indexOf("4. Your ads"));
  assert.match(app, /picsPanel\(pics\) \{[\s\S]{0,500}App\.salePic\(\)[\s\S]{0,120}App\.pickSalePics\(\)/); assert.match(many, /await save\(/); assert.doesNotMatch(many, /review\(/);
  assert.doesNotMatch(app.slice(app.indexOf("  async sendSalePics() {"), app.indexOf("  // 12/31 (Tom): \"It doesn't really matter")), /shareCode/);
});
test("the breakdown from the VIN is on the for-sale page, the sign and the long ads (Tom 12/31)", () => {
  const C = require("../checks.js"), { builtHtml } = require("../lookup.js"), mdx = { trim: "Sport Hybrid", body: "SUV", engine: "3.0L V6, 257 hp", drive: "AWD", trans: "7-speed dual clutch", built: "East Liberty, Ohio" }, specs = C.carRows(mdx);
  assert.deepEqual(specs.map(x => x[0]), ["Trim", "Body", "Engine", "Drive", "Transmission", "Built in"]); assert.deepEqual(C.carRows(null), []);
  for (const s of S.SITES) assert.equal(/Engine: 3\.0L V6, 257 hp/.test(write(s.key, { sale: { ...sale, specs } })), s.size !== "short", s.key);
  const html = builtHtml(mdx, car.vin); assert.match(html, /7-speed dual clutch/); assert.match(html, /doesn't list every option/); assert.equal(builtHtml({ ...mdx, typo: true }, car.vin), "", "a VIN that doesn't add up could be another car");
  assert.match(shareReport({ thing: "x", madeAt: 1, sale: { price: 5, pics: [] }, jobs: [] }, "ABCD2345"), /id="built"/);
});
test("the sign opens full screen, with copy, print and save up top (Tom 12/31)", () => {
  const app = read("app.js"), full = app.slice(app.indexOf("  async viewPaper("), app.indexOf("  closePaper()"));
  assert.match(app, /2\. Window sign[\s\S]{0,1100}viewPaper\('sign'\)">View the sign/); assert.match(full, />Close<[\s\S]*>Copy<[\s\S]*>Print<[\s\S]*>Save</);
  assert.match(read("index.html"), /\.fullpaper \{ position:absolute; inset:0;/);
});
test("a phone number always has its dashes, and the sign puts a phone in front of it (Tom 12/31)", () => {
  const { dashed } = require("../checks.js");
  for (const x of ["2075550100", "(207) 555-0100", "207 555 0100", "207.555.0100", "+1 207 555 0100", "1-207-555-0100", "12075550100", "207-555-0100"]) assert.equal(dashed("Call or text " + x), "Call or text 207-555-0100", x);
  for (const x of ["", "me@email.com", "Unit 12345678901234", "Ask for Dan at the shop"]) assert.equal(dashed(x), x); assert.equal(dashed("2075550100 or 2075550199"), "207-555-0100 or 207-555-0199");
  assert.match(write("post", { sale: { ...sale, contact: "Text 2075550100" } }), /Text 207-555-0100\./);
  assert.match(shareReport({ thing: "x", madeAt: 1, sale: { price: 5, pics: [], contact: "2075550100" }, jobs: [] }, "ABCD2345"), />207-555-0100<[\s\S]*tel:2075550100/);
  const src = read("sell.js"); assert.match(src.slice(src.indexOf("function sign("), src.indexOf("function card(")), /reach\(g, sale\.contact/);
});
test("the window sticker lists what the VIN says and what the owner tapped, and never passes for the factory's (Tom 12/31)", () => {
  const full = { ...sale, specs: [["Engine", "3.0L V6"]], safety: ["Backup camera"], equip: ["Leather seats", "Apple CarPlay", "Power windows", "LED headlights", "Snow tires"] };
  assert.deepEqual(S.stickerSections(full).map(x => x[0]), ["How it's built", "Safety", "Power", "Comfort", "Sound and tech", "Outside", "Other"]); assert.deepEqual(S.stickerSections({}), []);
  const src = read("sell.js"); assert.match(src.slice(src.indexOf("function sticker("), src.indexOf("function card(")), /not the original factory sticker/);
  assert.match(write("carscom", { sale: full }), /It has: leather seats, Apple CarPlay, power windows, LED headlights, Snow tires\./); assert.doesNotMatch(write("marketplace", { sale: full }), /It has/);
  const { es } = require("../lang.js").WORDS; for (const [t, list] of S.EQUIPMENT) for (const w of [t, ...list]) assert.ok(w in es || /^(Bluetooth|Apple CarPlay|Android Auto)$/.test(w), w);
  const html = shareReport({ thing: "x", madeAt: 1, sale: { price: 5, pics: [], equip: ["<b>x"], colorOut: "Black" }, jobs: [] }, "ABCD2345"); assert.match(html, /What it has[\s\S]*&lt;b&gt;x[\s\S]*Listed by the seller/); assert.match(html, /Black outside/);
});
test("a sign with no phone number on it says so, with a button right there (Tom 12/31)", () => {
  const app = read("app.js"); assert.match(app, /2\. Window sign<\/summary>\$\{sale\.contact \? "" :[\s\S]{0,160}App\.addPhone\(\)/); assert.match(app, /box\("contact", "Your phone number/);
});
test("he can add to or take off anything in every category, and the paper never says the VIN said something he typed (Tom 12/31)", () => {
  const vin = { specs: [["Engine", "3.0L V6"]], safety: ["Backup camera", "Front airbags"] }, mine = { ...vin, off: ["Backup camera"], built: [["Engine", "3.5L V6"], ["Towing capacity", "5,000 lbs"]], equip: ["Sunroof", "Heated mirrors", "Dash cam", "New tires"], cat: { "Heated mirrors": "Comfort", "Dash cam": "Safety", "New tires": "Other" } };
  const got = Object.fromEntries(S.stickerSections(mine).map(([t, list, rows]) => [t, rows || list]));
  assert.deepEqual(got, { "How it's built": mine.built, Safety: ["Front airbags", "Dash cam"], Comfort: ["Sunroof", "Heated mirrors"], Other: ["New tires"] });
  assert.match(S.madeOf(vin), /^How it's built and safety are read off the VIN/); assert.match(S.madeOf(mine), /The owner changed some of it/); assert.equal(S.madeOf({ equip: ["Sunroof"] }), "Everything on it was listed by the owner."); assert.equal(S.madeOf({}), "");
  const { builtHtml } = require("../lookup.js"), facts = { engine: "3.0L V6", safety: vin.safety }, html = builtHtml(facts, car.vin, mine);
  assert.match(html, /5,000 lbs/); assert.doesNotMatch(html, /Backup camera|3\.0L/); assert.match(html, /The seller changed some of it/); assert.match(builtHtml(null, "", mine), /Listed by the seller/); assert.ok(!builtHtml(null, "", { built: [["<b>", "<i>"]] }).includes("<b>"));
  const app = read("app.js"); assert.match(app, /"name", "built", "off"\]/); const draw = app.slice(app.indexOf("  drawPaper() {"), app.indexOf("  lockedSpot(k)")); assert.match(draw, /"input"/); assert.doesNotMatch(draw, /[^.]pop\(/, "typed right on the paper, no pop-up"); for (const k of ["price", "miles", "phone", "name", "colorOut"]) assert.ok(draw.includes(`id === "${k}"`), k + " can be typed on");
});
test("Quick is $4.99 for mowers and small stuff, and its ads never mention a report picture (Tom 12/31)", () => {
  const app = read("app.js"); assert.match(app, /quick: \{ name: "Quick For Sale Package", price: "\$4\.99" \}/); assert.match(app, /v\.gear \? box\("quick"/);
  const sites = S.sitesFor("quick", true); assert.deepEqual(sites.map(s => s.key), ["post", "marketplace", "craigslist", "offerup"]);
  for (const s of sites) { assert.doesNotMatch(S.ad(s, { car: { name: "Craftsman mower", gear: true }, sale, jobs, link }), /in the pictures/); assert.doesNotMatch(s.tip, /report picture/); }
});
