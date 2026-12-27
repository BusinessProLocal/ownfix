const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const P = require("../package.js");
const text = b => Buffer.from(b).toString("latin1");
const jpeg = Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
const report = { title: "Kitchen (counters)", thing: "My house", badge: "PHOTO RECORD", checks: [{ done: true, name: "Started 12/26/2026", word: "" }, { done: false, name: "Address", word: "Typed in" }], lines: [["Notes", "word ".repeat(1500)]], note: "Showing 1 of 2 pictures. The owner left out 1.", logo: null };

test("the PDF has a page for the job and one for every picture, and its map of itself is right", () => {
  const photo = { name: "Before photos", when: "12/26/2026", hash: "ab".repeat(32), jpeg, w: 40, h: 30 }, s = text(P.pdf(report, [photo, photo]));
  assert.doesNotMatch(s, / re f/, "no color behind the logo");
  assert.match(s, /^%PDF-1\.4/); assert.match(s, /%%EOF$/);
  assert.match(s, /\(Kitchen \\\(counters\\\)\) Tj/); assert.match(s, /The owner left out 1/);
  assert.equal((s.match(/\/Subtype \/Image/g) || []).length, 2);
  const pages = Number(/\/Count (\d+)/.exec(s)[1]); assert.ok(pages >= 4, "long notes run onto another page"); assert.equal((s.match(/\/Type \/Page /g) || []).length, pages);
  const start = Number(/startxref\n(\d+)/.exec(s)[1]); assert.equal(s.slice(start, start + 4), "xref");
  s.slice(start).match(/\d{10} 00000 n/g).forEach((row, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, Number(row.slice(0, 10)))));
});
test("the zip keeps every picture exactly as it was, so the fingerprints still match", () => {
  assert.equal(P.crc(Buffer.from("123456789")), 0xcbf43926);
  const z = Buffer.from(P.zip([{ name: "a.pdf", data: jpeg }, { name: "Pictures/01 Before photos.jpg", data: jpeg }], new Date(2026, 11, 26, 21, 5)));
  assert.equal(z.readUInt32LE(0), 0x04034b50); assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50); assert.equal(z.readUInt16LE(z.length - 12), 2);
  assert.equal(z.readUInt32LE(z.readUInt32LE(z.length - 6)), 0x02014b50); assert.equal(text(z).split(text(jpeg)).length - 1, 2);
});
test("he picks the pictures, and the report says how many were left out", () => {
  const app = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
  assert.match(app, /Send or print this job/); assert.match(app, /Tap a picture to leave it out/); assert.match(app, /The owner left out \$\{left\}/);
  assert.match(app, /every\.filter\(p => on\.has\(p\.id\)\)/);
});
