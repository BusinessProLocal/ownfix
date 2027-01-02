// OwnFix checks — plain logic shared by the app and the tests (no screen code here).
// 12/17 (Tom): the app reads the odometer and VIN photos itself, so a picture of a laptop
// (or of somebody else's car) can't pass as proof. Miles have to go up from the last job.
(function (root) {
  // Amazon Associates tag. Empty until Tom joins Amazon Associates; links still work without it.
  const AMAZON_TAG = "";

  // ---------- odometer ----------
  // What the photo says vs. what was typed.
  //  "match"    the typed miles appear in the photo
  //  "nomatch"  the photo has numbers, but not the typed miles
  //  "nodigits" no numbers at all in the photo (a laptop, a wall, a blurry shot)
  //  "unread"   the reader couldn't run (no signal the first time, old phone)
  function odometerCheck(ocrText, typedMiles, readerRan, shortest = 3) { // an hour meter can be 2 digits
    if (!readerRan) return { result: "unread", seen: [] };
    const typed = String(typedMiles == null ? "" : typedMiles).replace(/\D/g, "");
    const text = String(ocrText || "");
    const groups = (text.match(/\d[\d,. ]*\d|\d/g) || [])
      .map(g => g.replace(/[^\d]/g, ""))
      .filter(g => g.length >= 1);
    const seen = [...new Set(groups.filter(g => g.length >= 3))].slice(0, 4);
    if (!groups.some(g => g.length >= shortest)) return { result: "nodigits", seen: [] };
    if (!typed) return { result: "nomatch", seen };
    // Digits split apart on one line still count ("98 7 02"), but the number has to be whole:
    // 12,348 typed for 112,348 on the dash is not a match (12/24).
    const bare = x => x.replace(/^0+(?=\d)/, ""), want = bare(typed);
    const hit = text.split(/\n+/).some(line => {
      const bits = line.replace(/(\d)[,.](?=\d{3}(?!\d))/g, "$1").split(/[^\d]+/).filter(Boolean);
      const few = bits.join("").length <= typed.length + 5; // a line full of specks can't be pieced together into a number
      // a lone digit just before a 5-digit number is probably its first digit read apart ("1 12348")
      return bits.some((_, i) => { if (typed.length < 6 && i && /^[1-9]$/.test(bits[i - 1])) return false; let run = ""; for (let k = i; k < bits.length && run.length < typed.length && (k === i || few); k++) { run += bits[k]; if (bare(run) === want) return true; } return false; });
    });
    return { result: hit ? "match" : "nomatch", seen };
  }

  // The reader looks several times. If any look saw the same number with one more digit in front (112,348 when
  // 12,348 was typed), a later look that skipped that digit can't pass it.
  function milesMatcher(typedMiles) {
    const typed = String(typedMiles == null ? "" : typedMiles).replace(/\D/g, "");
    let longer = false;
    return text => {
      if (typed.length === 5 && new RegExp(`(^|\\D)[1-9]${typed}(?!\\d)`).test(String(text || "").replace(/(\d)[,.](?=\d{3}(?!\d))/g, "$1"))) longer = true;
      return !longer && odometerCheck(text, typed, true).result === "match";
    };
  }

  // Highest miles on record for this vehicle from earlier jobs (start or finish).
  function lastKnownMiles(jobs, vehicleKey, skipJobId) {
    let best = null;
    for (const j of jobs || []) {
      if (!j || j.id === skipJobId) continue;
      if (vehicleKey && (typeof vehicleKey === "string" ? keyOf(j) !== vehicleKey : !sameCar(j, vehicleKey))) continue;
      for (const m of [j.startMiles, j.endMiles]) {
        if (typeof m === "number" && !isNaN(m) && (best == null || m > best)) best = m;
      }
    }
    return best;
  }
  // Jobs belong to a vehicle by VIN when there is one, otherwise by name.
  function keyOf(v) { return v ? (v.vin ? "vin:" + String(v.vin).toUpperCase() : "name:" + String(v.vehicle || v.name || "").toLowerCase().trim()) : ""; }

  // Adding the VIN later can't lose the jobs from before it: those still go by the name.
  function sameCar(job, v) { return !!job && !!v && (job.vin && v.vin ? keyOf(job) === keyOf(v) : [v.vehicle || v.name, ...(v.was || [])].some(name => keyOf({ name: job.vehicle || job.name }) === keyOf({ name }))); } // was: names it had before

  // ---------- VIN ----------
  const VIN_VALUES = { A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9 };
  const VIN_WEIGHTS = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
  function vinCheckDigitOk(vin) {
    vin = String(vin || "").toUpperCase();
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return false;
    let sum = 0;
    for (let i = 0; i < 17; i++) {
      const c = vin[i];
      const v = /\d/.test(c) ? Number(c) : VIN_VALUES[c];
      sum += v * VIN_WEIGHTS[i];
    }
    const r = sum % 11;
    return vin[8] === (r === 10 ? "X" : String(r));
  }
  // Finds VINs in what the reader saw. Readers mix up O/0, I/1 and Q/0 — VINs never use I, O or Q.
  function findVins(ocrText) {
    const raw = String(ocrText || "").toUpperCase();
    const lines = raw.split(/\n+/).concat([raw.replace(/\s+/g, "")]);
    const out = [];
    for (const line of lines) {
      const s = line.replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/[IL](?=\d)/g, "1").replace(/Q/g, "0");
      for (let i = 0; i + 17 <= s.length; i++) {
        const c = s.slice(i, i + 17);
        if (/^[A-HJ-NPR-Z0-9]{17}$/.test(c) && /\d/.test(c) && /[A-Z]/.test(c) && !out.includes(c)) out.push(c);
      }
    }
    return out.sort((a, b) => vinCheckDigitOk(b) - vinCheckDigitOk(a));
  }
  // The one VIN on the sticker, or "" when it isn't certain. 12/26, Tom's MDX: the reader had 5J8YD7H52LL001543 right, then an L got
  // turned into a 1 and a piece running into the next word passed the check digit by luck. So: every VIN ends in 4 numbers, never has
  // U, Z or 0 for the year, an L stays an L, and what comes right after the letters VIN wins.
  const vinOk = v => /^\d{0,2}[A-Z]/.test(v) && /^[1-9A-HJ-NPR-Z][A-HJ-NPR-Z0-9]{7}[0-9X][A-HJ-NPR-TV-Y1-9][A-HJ-NPR-Z0-9]{3}\d{4}$/.test(v) && vinCheckDigitOk(v);
  function bestVin(ocrText) {
    const tidy = t => t.replace(/[^A-Z0-9]/g, ""), fix = v => v.replace(/[OQ]/g, "0").replace(/I/g, "1");
    const lines = String(ocrText || "").toUpperCase().split(/\n+/), named = [], alone = [];
    for (const line of lines) {
      const s = tidy(line), words = line.split(/[^A-Z0-9]+/).filter(Boolean);
      for (const m of s.matchAll(/V[A-Z0-9]?N(?=([A-Z0-9]{17}))/g)) named.push(m[1]);
      for (let i = 0; i < words.length; i++) for (let j = i + 1, w = ""; j <= Math.min(words.length, i + 2) && w.length < 18; j++) { w = words.slice(i, j).join(""); if (w.length === 17) alone.push(w); if (w.length === 18 && w[0] === "I") alone.push(w.slice(1)); }
    }
    const only = list => { const u = [...new Set(list.map(fix).filter(vinOk))]; return u.length === 1 ? u[0] : ""; };
    // the last 4 have to be numbers, so a letter there is a number read wrong. Anything else that doesn't check out: no guessing
    const tail = v => v.slice(0, 13) + fix(v.slice(13)).replace(/L/g, "1").replace(/S/g, "5").replace(/B/g, "8").replace(/G/g, "6").replace(/Z/g, "2");
    if (named.length) return only(named) || only(named.map(tail)); // it says VIN right there, so nothing else on the sticker counts
    return only(alone) || only(alone.map(tail));
  }
  //  "match"    the VIN on file is in the photo
  //  "other"    a different VIN was read (another car?)
  //  "noread"   no VIN could be read
  //  "unread"   the reader couldn't run
  function vinCheck(ocrText, vinOnFile, readerRan) {
    if (!readerRan) return { result: "unread", seen: [] };
    const want = String(vinOnFile || "").toUpperCase();
    const found = findVins(ocrText);
    const squashed = String(ocrText || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/O/g, "0").replace(/Q/g, "0");
    if (want && (found.includes(want) || squashed.includes(want) || (want.length === 17 && squashed.includes(want.slice(-8))))) return { result: "match", seen: [want] };
    const other = bestVin(ocrText);
    if (other && other === want) return { result: "match", seen: [want] };
    if (other) return { result: "other", seen: [other] };
    return { result: "noread", seen: [] };
  }

  // ---------- is the picture sharp? (12/26, Tom: red until it's in focus, green when you can zoom in on it) ----------
  // In a sharp picture an edge goes from dark to light in a step or two. In a blurry one it takes a lot of steps.
  // So: the steepest edges, compared to how much light and dark there is. gray = brightness 0-255, w across, h down.
  // Blur the picture again and see how much of its strongest edges are lost. A sharp picture loses a lot, a blurry one
  // was already soft and loses little. Works on any subject, not just printed numbers (checked on real photos 12/26).
  function smooth(g, w, h) {
    const o = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      o[i] = (g[i - w - 1] + g[i - w] + g[i - w + 1] + g[i - 1] + g[i] + g[i + 1] + g[i + w - 1] + g[i + w] + g[i + w + 1]) / 9;
    }
    return o;
  }
  function sharpness(gray, w, h, top = 0.97) {
    const first = smooth(gray, w, h), pad = 6; // the first pass takes the grain out of a dim picture
    let again = first;
    for (let k = 0; k < 4; k++) again = smooth(again, w, h);
    const step = (p, i) => Math.max(Math.abs(p[i] - p[i - 1]), Math.abs(p[i] - p[i - w])), steps = new Uint32Array(2561);
    let n = 0, cut = 0;
    for (let y = pad; y < h - pad; y++) for (let x = pad; x < w - pad; x++) { steps[Math.round(step(first, y * w + x) * 10)]++; n++; }
    // half a step under, or evenly crisp edges would all round out of it
    for (let v = 0, sum = 0; v < steps.length; v++) { sum += steps[v]; if (sum >= n * top) { cut = (v - 0.5) / 10; break; } }
    if (cut < 7) return 0; // too dark, or nothing there to focus on
    let before = 0, after = 0;
    for (let y = pad; y < h - pad; y++) for (let x = pad; x < w - pad; x++) { const i = y * w + x, s = step(first, i); if (s >= cut) { before += s; after += step(again, i); } }
    return 1 - after / before;
  }
  const SHARP = 0.29;
  // 12/26 (Tom, his odometer looked good but never went green): a dash is mostly black, so the numbers' edges are a tiny part of
  // the picture, and zooming in softens them a little. Look at fewer edges, and at half size too, where a readable number is still crisp.
  function numbersSharp(gray, w, h) {
    const W = w >> 1, H = h >> 1, half = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * 2 * w + x * 2; half[y * W + x] = (gray[i] + gray[i + 1] + gray[i + w] + gray[i + w + 1]) >> 2; }
    return Math.max(sharpness(gray, w, h, 0.995), sharpness(half, W, H, 0.995)) >= SHARP;
  }
  // The reader looked at the box: did it make out a number that long, and was it sure?
  const LONG = { miles: 4, hours: 2, vin: 8 };
  const readable = (words, what) => (words || []).some(x => x.confidence >= 65 && String(x.text || "").replace(/[^A-Z0-9]/gi, "").length >= LONG[what]);

  // ---------- where a house job was done (12/26, Tom) ----------
  // What goes on the picture. The address alone only gets "(GPS)" when the phone really was there and it's the street the
  // phone found. Anything else shows the numbers too, so nobody can type one address and take the pictures at another.
  const spotOf = text => { const [a, b] = String(text || "").split(",").map(Number); return Number.isFinite(a) && Number.isFinite(b) && text ? { a, b } : null; };
  function feetApart(one, two) {
    const rad = Math.PI / 180, y = (two.a - one.a) * rad, x = (two.b - one.b) * rad * Math.cos((one.a + two.a) / 2 * rad);
    return Math.sqrt(x * x + y * y) * 20902231;
  }
  const street = text => String(text || "").toLowerCase().split(",")[0].replace(/^\s*\d+\S*\s+/, "").replace(/[^a-z0-9]/g, "");
  function placeStamp(job, p) {
    if (!job || !job.any) return "";
    if (!job.spot || !p) return job.place || "";
    const ft = Math.max(1, Math.round(p.accuracy * 3.281)), numbers = `GPS ${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)} (within ${ft} ft)`, home = spotOf(job.at);
    if (!job.place) return numbers;
    const there = home && feetApart(home, { a: p.latitude, b: p.longitude }) <= 500 + ft, same = street(job.found) && street(job.place) === street(job.found);
    return there && same ? `${job.place} (GPS)` : `${job.place} · ${numbers}`;
  }

  // ---------- equipment (12/26, Tom: mowers, tractors, anything you fix yourself) ----------
  // The number on the sticker, not a VIN: any length. Readers mix up O/0, Q/0, I/1 and L/1, so both sides get the same treatment.
  const plainSerial = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[OQ]/g, "0").replace(/[IL]/g, "1");
  function serialCheck(ocrText, onFile, readerRan) {
    if (!readerRan) return { result: "unread", seen: [] };
    const want = plainSerial(onFile);
    return want.length >= 4 && plainSerial(ocrText).includes(want) ? { result: "match", seen: [onFile] } : { result: "noread", seen: [] };
  }
  // Best guess at the serial number on a sticker: what comes after "serial" or "S/N", or the longest thing with numbers in it.
  function findSerial(ocrText) {
    const text = String(ocrText || "").toUpperCase(), ok = s => /\d/.test(s) && s.length >= 5 && s.length <= 25;
    const said = [...text.matchAll(/(?:SERIAL(?:\s*(?:NUMBER|NO|NUM))?|S\s*\/?\s*N)\b[^A-Z0-9]*([A-Z0-9][A-Z0-9-]{3,24})/g)].map(m => m[1].replace(/-/g, "")).filter(ok)[0];
    return said || (text.match(/[A-Z0-9][A-Z0-9-]{4,24}/g) || []).map(s => s.replace(/-/g, "")).filter(ok).sort((a, b) => b.length - a.length)[0] || "";
  }

  // ---------- what a job needs (12/25, Tom: the VIN and the receipt aren't a bonus) ----------
  // Every open job, and everything finished from here on. Jobs finished before keep the rules they were finished under.
  const strict = job => !!job && (!job.closedAt || job.ver >= 6);
  function needs(job, kind) {
    if (job && job.shop) return kind === "receipt"; // 1/1/27 (Tom): a shop did it. The shop's invoice is the proof, and nobody at the shop takes pictures.
    // equipment: before and after, the number unless there isn't one, the hours if it has a meter. No receipt.
    if (job && job.gear) return kind === "vin" ? !job.noVin : kind === "odo_start" ? !job.noMeter : kind === "before" || kind === "after";
    if (kind === "vin") return strict(job) || !!(job && job.ver >= 4 && job.vin);
    if (kind === "receipt") return strict(job) && !job.noParts;
    // 12/29 (Tom): "you got to have the old part and you got to have a new part." Verified cars and trucks, unless nothing was replaced.
    if (kind === "oldpart" || kind === "newpart") return !!job && (!job.closedAt || job.ver >= 7) && !job.noSwap;
    return ["odo_start", "before", "after", "odo_end"].includes(kind);
  }
  // A VIN photo with no VIN to match it to doesn't count yet.
  const missingKinds = (job, order, has) => order.filter(k => needs(job, k) && (!has(k) || (k === "vin" && !job.vin)));

  // ---------- badge (12/24, Tom: photos being there isn't enough, they have to match) ----------
  // has(kind) = how many of that photo; missing = names of the photos it still needs.
  function grade(job, has, missing) {
    if (!job.closedAt) return { grade: "open", why: [] };
    if (job.shop && !missing.length) return { grade: job.seal && job.seal.state === "yes" ? "shopyes" : "shop", why: [] };
    if (missing.length) return { grade: "incomplete", why: missing.map(name => `Missing: ${name.toLowerCase()}`) };
    const checks = job.gear ? [...(job.noMeter ? [] : [["Hours", job.startCheck]]), ...(job.noVin ? [] : [["Serial number", job.vin ? job.vinCheck : "none"]])]
      : [["Starting miles", job.startCheck], ["Ending miles", job.endCheck], ["VIN", job.vin ? job.vinCheck : "none"]];
    // "photo" (12/26, Tom): equipment only. The app couldn't read the number, but a person can see it in the picture: good record, just not Gold.
    // A car or truck may be under warranty, so the app has to read its VIN.
    const bad = checks.filter(([, v]) => v !== "verified" && v !== "unread" && !(v === "photo" && job.gear));
    if (bad.length) return { grade: "notverified", why: bad.map(([name, v]) => v === "none" ? (job.gear ? "No serial number to match" : "No VIN on this vehicle to match") : v ? `${name} didn't match the photo` : `${name} never got checked`) };
    const wait = checks.filter(([, v]) => v === "unread");
    if (wait.length) return { grade: "waiting", why: ["The photos get checked when there's a signal"] };
    if (job.gear && !job.noVin && job.vinCheck === "photo") return { grade: "solid", why: ["The app couldn't read the serial number. Zoom in on the photo to check it."] };
    if (job.gear) return job.noVin ? { grade: "photo", why: job.quick ? ["The VIN and miles weren't checked. A warranty company may not accept this one."] : job.any ? [] : ["Gold also needs a number to match"] } : { grade: "gold", why: [] };
    const more = [];
    if (!has("during") && !has("video") && !(has("oldpart") && has("newpart"))) more.push("photos or video of you doing the work");
    if (!has("receipt") && !job.noParts) more.push("a receipt");
    return more.length ? { grade: "solid", why: [`Gold also needs ${more.join(" and ")}`] } : { grade: "gold", why: [] };
  }
  // A jump this big is probably a typo: 1,000 miles inside one job, 50,000 since the last one.
  const bigJump = (from, to, sameJob) => typeof from === "number" && to - from > (sameJob ? 1000 : 50000);

  // ---------- tools ----------
  function amazonLink(tool) {
    const q = encodeURIComponent(String(tool || "").trim());
    return "https://www.amazon.com/s?k=" + q + (AMAZON_TAG ? "&tag=" + encodeURIComponent(AMAZON_TAG) : "");
  }
  // Tools from earlier jobs with the same name (on this phone), most used first.
  function toolsUsedBefore(jobs, title, skipJobId) {
    const t = String(title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const count = {};
    for (const j of jobs || []) {
      if (!j || j.id === skipJobId || !Array.isArray(j.tools)) continue;
      const jt = String(j.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (jt !== t) continue;
      for (const tool of j.tools) count[tool] = (count[tool] || 0) + 1;
    }
    return Object.keys(count).sort((a, b) => count[b] - count[a]);
  }

  // ---------- safety ----------
  const SAFETY = [
    "Engine cool? Hot oil and fluids burn.",
    "Jack stands under the car. Never trust the jack alone.",
    "Wheel chocks on the wheels that stay down.",
    "Negative battery cable off for electrical work.",
    "Protective gear: safety glasses, gloves, and welding gear if you weld.",
  ];

  const GEAR_SAFETY = [
    "Engine off and cool? Hot oil, gas and mufflers burn.",
    "Spark plug wire or battery cable off, so it can't start on you.",
    "Parked flat and blocked, so it can't roll or drop.",
    "Buckets, decks and blades down or held up with real supports.",
    "Protective gear: safety glasses and heavy gloves.",
  ];

  const HOUSE_SAFETY = [
    "Power off at the breaker for anything electrical or with a motor.",
    "Water shut off for plumbing. Gas shut off for a furnace, stove or water heater.",
    "Smell gas? Get out and call the gas company.",
    "Ladder on solid, level ground, with somebody nearby.",
    "Protective gear: safety glasses, gloves, and a mask for dust.",
  ];

  // ---------- a shop did it (1/1/27, Tom): "You snap the invoice and OwnFix reads it in." ----------
  const pad = n => String(n).padStart(2, "0");
  // the day the work got done. A shop's job can go in months later, so it goes by the invoice, not by when it was typed in.
  const doneAt = job => job && job.doneOn ? Date.parse(job.doneOn + "T16:00:00Z") : job && job.closedAt;
  const NAMED = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function invoiceDate(text, now) {
    const found = [];
    for (const line of text.split(/\n+/)) {
      const good = /\b(date|invoice|completed|closed|finished|ready|serviced?|out)\b/i.test(line), bad = /\b(due|next|expir\w*|warranty|valid|birth|dob|until|promised|sold|purchased|printed)\b/i.test(line);
      const add = (y, m, d) => { y = Number(y); if (y < 100) y += 2000; const t = new Date(y, m - 1, d); if (m >= 1 && m <= 12 && t.getDate() === Number(d) && y >= 1980 && t.getTime() <= now) found.push({ on: `${y}-${pad(m)}-${pad(d)}`, rank: bad ? 0 : good ? 2 : 1 }); };
      for (const m of line.matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d/-])/g)) add(m[3], Number(m[1]), Number(m[2]));
      for (const m of line.matchAll(/(?<!\d)(20\d\d|19\d\d)-(\d{1,2})-(\d{1,2})(?!\d)/g)) add(m[1], Number(m[2]), Number(m[3]));
      for (const m of line.matchAll(/\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? +(\d{4})\b/g)) { const n = NAMED.indexOf(m[1].slice(0, 3).toLowerCase()); if (n >= 0) add(m[3], n + 1, Number(m[2])); }
    }
    return (found.filter(f => f.rank).sort((a, b) => b.rank - a.rank)[0] || { on: "" }).on;
  }
  function apart(a, b) { // how many letters are wrong, missing or extra
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  }
  // What's printed on the invoice. Only what it's sure of: anything it can't find is left blank for them to fill in.
  function readInvoice(text, { vin = "", now = Date.now() } = {}) {
    text = String(text || ""); const out = { on: invoiceDate(text, now), miles: null, invoice: "", vin: "" }, miles = [];
    for (const line of text.split(/\n+/)) {
      if (/\b(next|due|every|interval|warranty|per|recommend\w*)\b/i.test(line)) continue;
      for (const m of line.matchAll(/\b(?:odometer|odom|odo|mileage|miles|mi)\b[^\d\n]{0,18}(\d{1,3}(?:[,.]\d{3})+|\d{3,6})(?![\d/])/gi)) miles.push({ n: Number(m[1].replace(/\D/g, "")), out: /\bout\b/i.test(m[0]) });
      for (const m of line.matchAll(/(?<![\d$.,/-])(\d{1,3}(?:,\d{3})+|\d{4,6})\s*(?:miles|mi)\b/gi)) miles.push({ n: Number(m[1].replace(/\D/g, "")) });
      const no = !out.invoice && /\b(?:invoice|inv|repair order|work order|r\.?o\.?|w\.?o\.?|ticket)\b\s*(?:(?:number|num|no)\b\.?|#|:)[\s#:.]*([A-Z0-9][A-Z0-9-]{2,14})\b/i.exec(line);
      if (no && /\d/.test(no[1]) && !/^\d{1,2}-\d{1,2}-\d{2,4}$/.test(no[1])) out.invoice = no[1].toUpperCase();
    }
    const best = miles.filter(m => m.n > 0 && m.n < 1000000).sort((a, b) => (b.out ? 1 : 0) - (a.out ? 1 : 0))[0];
    if (best) out.miles = best.n;
    // a blurry picture can turn LL into L1L. The last 6 (the car's own number) have to be right, and the rest all but 2. (1/1, Tom's test invoice)
    const tidy = v => String(v).toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/[OQ]/g, "0").replace(/I/g, "1"), mine = tidy(vin);
    if (mine.length === 17 && text.split(/\s+/).map(tidy).some(w => w.length >= 15 && w.length <= 19 && w.slice(-6) === mine.slice(-6) && apart(w, mine) <= 2)) { out.vin = "match"; return out; }
    const look = vinCheck(text, vin, true); out.vin = vin && look.result === "match" ? "match" : look.result === "other" && vin ? "other" : "";
    return out;
  }
  // a short number for a report. Same job, same number every time.
  function reportNo(id) { let h = 2166136261; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return "OF-" + h.toString(36).toUpperCase().padStart(7, "0"); }
  // 12/31 (Tom): "the breakdown of the whole car. You have the VIN number." The same list on the lookup, the for-sale page, the sign and the ads.
  const carRows = car => !car ? [] : [["Trim", car.trim], ["Body", car.body], ["Engine", car.engine], ["Fuel", car.fuel], ["Drive", car.drive], ["Transmission", car.trans], ["Built in", car.built]].filter(([, v]) => v);
  // 12/31 (Tom): a phone number always has its dashes, however it was typed: 2075550100, (207) 555 0100, +1 207.555.0100
  const dashed = words => String(words == null ? "" : words).replace(/(^|[^\d-])(?:\+?1[ .-]?)?\(?(\d{3})\)?[ .-]*(\d{3})[ .-]*(\d{4})(?![\d-])/g, "$1$2-$3-$4");
  const api = { doneAt, readInvoice, dashed, carRows, reportNo, bestVin, sharpness, numbersSharp, readable, placeStamp, SHARP, HOUSE_SAFETY, AMAZON_TAG, SAFETY, GEAR_SAFETY, serialCheck, findSerial, needs, missingKinds, sameCar, grade, bigJump, odometerCheck, milesMatcher, lastKnownMiles, keyOf, vinCheckDigitOk, findVins, vinCheck, amazonLink, toolsUsedBefore };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TWChecks = api;
})(typeof self !== "undefined" ? self : this);
