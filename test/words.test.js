// OwnFix in Spanish and French (Tom 12/30): every word covered, nothing somebody typed gets changed, and English stays the same.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const L = require("../lang.js"), J = require("../joblist.js");
const read = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const { es, fr } = L.WORDS, holes = s => [...new Set(s.match(/\{\d+\}/g) || [])].sort().join();

test("Spanish and French have the same sentences, with every number and name still in them", () => {
  assert.deepEqual(Object.keys(es), Object.keys(fr));
  for (const words of [es, fr]) for (const [en, theirs] of Object.entries(words)) { assert.ok(theirs.trim(), en); assert.equal(holes(theirs), holes(en), en); }
});
test("a new pop-up or button in the app can't be forgotten", () => {
  const app = read("app.js"), missing = [];
  for (const [, words] of app.matchAll(/(?:title|text|placeholder): "([^"\\<]*[A-Za-z]{3}[^"\\<]*)"/g)) if (!(words in es) && !/@|^\d|^VIN$/.test(words)) missing.push(words);
  assert.deepEqual([...new Set(missing)], [], "add these to words.js, in Spanish and French");
  for (const job of J.ALL) { assert.ok(job.title in es, job.title); assert.ok(job.group in es, job.group); for (const tool of job.tools) assert.ok(tool in es, tool); }
});
test("words with numbers, names and dates in them", () => {
  const t = L.maker("es"), f = L.maker("fr");
  assert.equal(t("3 jobs"), "3 trabajos");
  assert.equal(t("1 finished job, done by the owner"), "1 trabajo terminado por el dueño");
  assert.equal(f("OPEN · day 2 of 7"), "OUVERT · jour 2 sur 7");
  assert.equal(f("Started Dec 31, 2026"), "Commencé 31 déc. 2026");
  assert.equal(t("• Engine cool? Hot oil and fluids burn."), "• ¿Motor frío? El aceite y los líquidos calientes queman.");
});
test("what somebody typed is left alone, and English changes nothing", () => {
  for (const lang of ["es", "fr"]) for (const typed of ["My old truck saved", "Fixed the squeak", "Bob's Camaro", "Used the good oil from Dan"]) assert.equal(L.maker(lang)(typed), typed);
  assert.equal(L.maker("en")("3 jobs"), "3 jobs");
});
test("it opens in the phone's language until they pick one", () => {
  assert.equal(L.pick(null, ["es-MX", "en-US"]), "es");
  assert.equal(L.pick(null, ["pt-BR", "fr-CA"]), "fr");
  assert.equal(L.pick(null, ["de-DE"]), "en");
  assert.equal(L.pick("en", ["es-MX"]), "en");
});
test("jobs can be searched in their language, with or without the accents", () => {
  const find = L.searchIn({ search: J.search }, L.maker("es"));
  assert.ok(find("transmision").some(x => x.title === "Transmission fluid change"));
  assert.ok(find("brake pads").some(x => x.title === "Front brake pads and rotors"), "English still works");
});
test("the drop-down is on the app and on the report page, before the page draws anything", () => {
  for (const [page, last] of [["index.html", "app.js"], ["lookup.html", "lookup.js"]]) { const h = read(page); assert.ok(h.indexOf("words.js") > 0 && h.indexOf("words.js") < h.indexOf('src="lang.js') && h.indexOf('src="lang.js') < h.indexOf(`src="${last}`), page); }
});
