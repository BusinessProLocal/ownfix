// OwnFix v12 — proof of DIY work.
// v12 (12/26, Tom): mowers, tractors and equipment (a serial number instead of a VIN, hours instead of miles),
// old part and new part photos, and the VIN can wait when you add a vehicle.
// v11 (12/25, Tom): tap any box on a job to add to it, after photos and ending miles any time before you finish,
// every job needs a VIN and a receipt (or "No parts bought").
// v10 (12/24, Tom): badges mean the miles and VIN matched, big picture button where the thumb is (or tap anywhere),
// miles that jump too far get questioned, receipt reminder, part numbers.
// v8 (12/24, Tom): online records. Sign in with your email and every job saves to your own private account (sync.js).
// v7 (12/24, Tom): the location is never on a photo, a video or anything shared (most jobs are in somebody's driveway).
// 12/26 (Tom): unless they turn it on for a house. Then the address, and the GPS if they want it, is stamped on that house's photos. Off until they pick it.
// v6 (12/24, Tom): red, white and blue skin, logo, vehicle photo, gauges, recent jobs with their photos.
// v5 (12/24, Tom): pick the job from a list, work time read off the photo stamps, backup and restore.
// v4 (12/17, Tom): VIN plate photo locks each job to the car, the app reads the odometer and VIN photos,
// miles can't go down, parts receipt is required, safety reminder before the before photos,
// tools used per job with buy links, and a service record to share when selling the car.
// Photos come ONLY from the in-app camera (no gallery, no uploads).
// Every photo is stamped with date/time and fingerprinted (SHA-256).
// Everything is saved on this phone (IndexedDB) and works offline. Online records are a second copy.

const KINDS = {
  odo_start: { name: "Starting odometer" }, // what's needed is in checks.js (needs)
  vin:       { name: "VIN plate" },
  before:    { name: "Before photos" },
  oldpart:   { name: "Old part coming off" },
  during:    { name: "During photos" },
  newpart:   { name: "New part going on" },
  video:     { name: "Job videos" },
  receipt:   { name: "Receipts" },
  after:     { name: "After photos" },
  odo_end:   { name: "Ending odometer" },
};
const ORDER = ["odo_start", "vin", "before", "oldpart", "during", "newpart", "video", "receipt", "after", "odo_end"];
const VIDEO_MAX_SEC = 180; // 3 minutes per clip keeps files phone-sized
const DAY = 86400000;
// 12/24 (Tom): two cars. 12/31: two are free, more are $5 each, one time. The first two stay where they always were on the phone.
const CAR_MAX = 10, FREE_CARS = 2, CAR_KEYS = Array.from({ length: CAR_MAX }, (_, n) => n ? `tw_vehicle${n + 1}` : "tw_vehicle"), CAR_PHOTOS = Array.from({ length: CAR_MAX }, (_, n) => n ? `vehicle-photo-${n + 1}` : "vehicle-photo");
const carPhotoId = () => CAR_PHOTOS[carOn()]; // the picture on the front screen: just for looks, never part of a record

// ---------------- storage (IndexedDB) ----------------
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("truewrench", 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore("jobs", { keyPath: "id" });
        const p = d.createObjectStore("photos", { keyPath: "id" });
        p.createIndex("jobId", "jobId");
      };
      r.onsuccess = () => { DB.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = DB.db.transaction(store, mode);
      const s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  async put(store, v) { const out = await DB.tx(store, "readwrite", s => s.put(v)); Sync.touched(); return out; },
  get(store, id) { return DB.tx(store, "readonly", s => s.get(id)); },
  async del(store, id) { const out = await DB.tx(store, "readwrite", s => s.delete(id)); Sync.touched(); return out; },
  all(store) { return DB.tx(store, "readonly", s => s.getAll()); },
  photosFor(jobId) { return DB.tx("photos", "readonly", s => s.index("jobId").getAll(jobId)); },
};

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmt = t => new Date(t).toLocaleString([], { month: "numeric", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const fmtDate = t => new Date(t).toLocaleDateString([], { month: "numeric", day: "numeric", year: "numeric" });
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const miles = n => (n == null || n === "") ? "—" : Number(n).toLocaleString() + " mi";
const hours = n => (n == null || n === "") ? "—" : Number(n).toLocaleString() + (Number(n) === 1 ? " hour" : " hours");
const meter = x => x && x.gear ? hours : miles; // equipment runs on hours
const MOVES = ["before", "oldpart", "during", "newpart", "receipt", "after"]; // the boxes a picture can move between
const nameOf = (job, kind) => (job && job.shop && kind === "receipt" && "Invoice") || (job && job.any && kind === "vin" && "House number") || (job && job.gear && !job.quick && { odo_start: "Hour meter", vin: "Serial number" }[kind]) || KINDS[kind].name;
const $ = id => document.getElementById(id);
async function sha256(blob) {
  if (!crypto.subtle) return "";
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
}
// v1: opens YouTube (app on Android) already searched for this vehicle + job. v2 will list them in the app.
function howToUrl(job) {
  const q = `${job.vehicle || ""} ${job.title || ""} DIY`.replace(/\s+/g, " ").trim();
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
}
const C = window.TWChecks, J = window.TWJobs, B = window.TWBackup;
const P = window.TWPackage; // PDF and zip
const S4 = window.TWSell; // the For Sale package: ads, window sign, bill of sale
const needed = C.needs;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ---------------- pop-up ----------------
function pop({ title, text, input, body, ready, buttons }) {
  unzoom();
  return new Promise(res => {
    const box = $("popBox");
    box.innerHTML =
      (title ? `<h3>${esc(title)}</h3>` : "") +
      (text ? `<p>${text}</p>` : "") + (body || "") +
      (input ? `<input id="popIn" type="${input.type || "text"}" inputmode="${input.mode || "text"}" placeholder="${esc(input.placeholder || "")}" value="${esc(input.value || "")}" style="margin-top:10px">` : "") +
      (buttons || [{ text: "OK", cls: "gold", value: true }]).map((b, i) => `<button class="btn ${b.cls || "gold"}" data-i="${i}">${esc(b.text)}</button>`).join("");
    // the phone's back button is the same as Cancel. No Cancel on it = it stays up, unless OK is the only answer.
    const list = [...box.querySelectorAll("button")], no = (buttons || []).findIndex(b => !b.value);
    pop.no = () => { const b = list[no] || (list.length === 1 && !input ? list[0] : null); if (b) b.click(); };
    $("pop").style.display = "flex";
    const inp = $("popIn");
    if (inp) setTimeout(() => inp.focus(), 50);
    if (ready) ready(box);
    box.querySelectorAll("button").forEach(btn => btn.onclick = () => {
      const b = (buttons || [{ value: true }])[btn.dataset.i];
      if (b.check && !b.check()) return; // a box still needs something
      $("pop").style.display = "none";
      res({ value: b.value, input: inp ? inp.value.trim() : null });
    });
  });
}

// ---------------- year, make and model (12/29, Tom: "It just has the year, make, and model") ----------------
const NOTLISTED = "Not on the list";
const CAR_MAKES = [["Cars and trucks", ["Acura", "Alfa Romeo", "AMC", "Audi", "Bentley", "BMW", "Buick", "Cadillac", "Chevrolet", "Chrysler", "Dodge", "Fiat", "Ford", "Freightliner", "Genesis", "Geo", "GMC", "Honda", "Hummer", "Hyundai", "Infiniti", "International", "Isuzu", "Jaguar", "Jeep", "Kia", "Land Rover", "Lexus", "Lincoln", "Lucid", "Maserati", "Mazda", "Mercedes-Benz", "Mercury", "Mini", "Mitsubishi", "Nissan", "Oldsmobile", "Plymouth", "Polestar", "Pontiac", "Porsche", "Ram", "Rivian", "Saab", "Saturn", "Scion", "Smart", "Subaru", "Suzuki", "Tesla", "Toyota", "Volkswagen", "Volvo"]],
  ["Motorcycles", ["Aprilia", "BMW", "Can-Am", "Ducati", "Harley-Davidson", "Honda", "Indian", "Kawasaki", "KTM", "Moto Guzzi", "Royal Enfield", "Suzuki", "Triumph", "Victory", "Yamaha"]],
  ["Motorhomes", ["Coachmen", "Entegra", "Fleetwood", "Forest River", "Holiday Rambler", "Jayco", "Monaco", "Newmar", "Thor", "Tiffin", "Winnebago"]]];
// 12/29 (Tom): "You should have the trim in there too. It changes the car a lot." No free list goes by model, so these are the usual ones for each make.
const TRIMS = { Acura: ["A-Spec", "Advance", "Base", "Sport Hybrid", "Technology", "Type S"], Audi: ["Premium", "Premium Plus", "Prestige"], BMW: ["Base", "M Sport", "xDrive"], Buick: ["Avenir", "Base", "Convenience", "Essence", "Preferred", "Premium", "Sport Touring"],
  Cadillac: ["Base", "Luxury", "Platinum", "Premium Luxury", "Sport", "V-Series"], Chevrolet: ["Custom", "High Country", "LS", "LT", "LTZ", "Premier", "RS", "SS", "Trail Boss", "WT", "Z71", "ZR2"], Chrysler: ["300S", "Limited", "LX", "Pacifica Limited", "Touring", "Touring L"],
  Dodge: ["Citadel", "Crew", "GT", "R/T", "Scat Pack", "SE", "SLT", "SRT", "SXT"], Ford: ["King Ranch", "Lariat", "Limited", "Platinum", "Raptor", "S", "SE", "SEL", "ST", "Titanium", "Tremor", "XL", "XLT"], GMC: ["AT4", "Base", "Denali", "Elevation", "Pro", "SLE", "SLT"],
  Honda: ["DX", "EX", "EX-L", "Elite", "LX", "RTL", "Si", "Sport", "Touring", "TrailSport", "Type R"], Hyundai: ["Blue", "Calligraphy", "GLS", "Limited", "N Line", "SE", "SEL", "Ultimate", "XRT"], Jeep: ["Altitude", "Laredo", "Latitude", "Limited", "Overland", "Rubicon", "Sahara", "Sport", "Summit", "Trailhawk", "Willys"],
  Kia: ["EX", "GT-Line", "LX", "LXS", "S", "SX", "X-Line", "X-Pro"], Lexus: ["Base", "F Sport", "Luxury", "Premium"], Lincoln: ["Black Label", "Reserve", "Select", "Standard"], Mazda: ["Carbon Edition", "Grand Touring", "Preferred", "Select", "Sport", "Touring", "Turbo"],
  Mitsubishi: ["ES", "GT", "LE", "SE", "SEL"], Nissan: ["Platinum", "PRO-4X", "Rock Creek", "S", "SL", "SR", "SV"], Ram: ["Big Horn", "Laramie", "Limited", "Lone Star", "Longhorn", "Rebel", "SLT", "ST", "Tradesman", "TRX"], Subaru: ["Base", "Limited", "Onyx Edition", "Outdoor", "Premium", "Sport", "STI", "Touring", "Wilderness", "WRX"],
  Tesla: ["Long Range", "Performance", "Plaid", "Standard Range"], Toyota: ["CE", "L", "LE", "Limited", "Nightshade", "Platinum", "SE", "SR", "SR5", "TRD Off-Road", "TRD Pro", "TRD Sport", "XLE", "XSE"], Volkswagen: ["GLI", "GTI", "R-Line", "S", "SE", "SEL", "SEL Premium", "TDI"], Volvo: ["Core", "Inscription", "Momentum", "Plus", "R-Design", "Ultimate"] };
const GEAR_KINDS = ["Riding mower", "Zero-turn mower", "Push mower", "Garden tractor", "Farm tractor", "Snowblower", "Snowmobile", "ATV", "Side-by-side", "Golf cart", "Boat motor", "Generator", "Pressure washer", "Chainsaw", "String trimmer", "Leaf blower", "Tiller", "Wood splitter", "Wood chipper", "Excavator", "Loader", "Skid steer"];
const GEAR_MAKES = ["Ariens", "Bobcat", "Briggs & Stratton", "Can-Am", "Case", "Caterpillar", "Champion", "Craftsman", "Cub Cadet", "DeWalt", "Echo", "EGO", "Exmark", "Generac", "Gravely", "Greenworks", "Honda", "Husqvarna", "John Deere", "Kawasaki", "Kubota", "Mahindra", "Massey Ferguson", "Mercury", "Milwaukee", "New Holland", "Polaris", "Poulan Pro", "Ryobi", "Scag", "Simplicity", "Ski-Doo", "Snapper", "Stihl", "Toro", "Troy-Bilt", "Yamaha", "Yard Machines"];
const YEARS = () => Array.from({ length: new Date().getFullYear() + 2 - 1920 }, (_, i) => String(new Date().getFullYear() + 1 - i));
// One box to pick from. "Not on the list" turns it into one you type in. groups: [[name, [choices]]] or [choices]; none = type it in.
const pickBox = (id, label, groups, value = "", hint = "", first = "Pick one") => {
  const flat = (groups || []).flatMap(g => Array.isArray(g) ? g[1] : [g]), opt = x => `<option${x === value && !opt.did ? (opt.did = true, " selected") : ""}>${esc(x)}</option>`;
  return `<label for="${id}">${label}</label>` + (groups ? `<select id="${id}"><option value="">${esc(first)}</option>${value && !flat.includes(value) ? opt(value) : ""}${groups.map(g => Array.isArray(g) ? `<optgroup label="${esc(g[0])}">${g[1].map(opt).join("")}</optgroup>` : opt(g)).join("")}<option value="${NOTLISTED}">${NOTLISTED}</option></select>`
    : `<input id="${id}" maxlength="40" autocomplete="off" placeholder="${esc(hint)}" value="${esc(value)}">`);
};
const boxVal = id => { const v = $(id) ? $(id).value.trim() : ""; return v === NOTLISTED ? "" : v; };
// Models for that year and make come from the government's free vehicle list. No signal or nothing there: type it in.
const MODELS = {};
async function carModels(year, make) {
  const key = `${year} ${make}`.toLowerCase();
  if (MODELS[key]) return MODELS[key];
  try {
    const at = "https://vpic.nhtsa.dot.gov/api/vehicles/" + (+year > 1995 ? `GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}` : `GetModelsForMake/${encodeURIComponent(make)}`);
    const got = ((await (await fetch(at + "?format=json", { signal: AbortSignal.timeout(8000) })).json()).Results || []).filter(x => String(x.Make_Name || "").toLowerCase() === make.toLowerCase());
    const list = [...new Set(got.map(x => String(x.Model_Name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    if (list.length) MODELS[key] = list;
    return list;
  } catch (e) { return []; }
}
// "2020 Acura MDX Sport Hybrid" back into its three boxes
function splitName(name) {
  const m = /^((?:19|20)\d\d)\s+(.+)$/.exec(String(name || "").trim()), rest = m ? m[2] : String(name || "").trim();
  const make = CAR_MAKES.flatMap(g => g[1]).filter(x => (rest.toLowerCase() + " ").startsWith(x.toLowerCase() + " ")).sort((a, b) => b.length - a.length)[0] || "";
  return { year: m ? m[1] : "", make, model: rest.slice(make.length).trim() };
}
// "MDX Sport Hybrid" with MDX on the list = model MDX, trim Sport Hybrid
function splitTrim(text, list) {
  const low = text.toLowerCase() + " ", model = list.filter(m => low.startsWith(m.toLowerCase() + " ")).sort((a, b) => b.length - a.length)[0];
  return model ? { model, trim: text.slice(model.length).trim() } : { model: text, trim: "" };
}
// 12/29 (Tom): "why doesn't it recognize that I pretty much have the same car?" Same year and make, and one name is the start of the
// other: 2020 Acura MDX and 2020 Acura MDX Sport Hybrid. An XLT and a Lariat are two different trucks.
function alike(a, b) {
  if (!a || !b || a.gear || b.gear || (a.vin && b.vin && a.vin !== b.vin)) return false;
  const [x, y] = [a, b].map(c => splitName(c.name)), words = c => c.model.toLowerCase().split(/[\s,]+/).filter(Boolean), [p, q] = [words(x), words(y)].sort((m, n) => m.length - n.length);
  return !!(x.year && x.year === y.year && x.make && x.make === y.make && p.length && p.every((w, i) => w === q[i]));
}
// Marks the first box that's still empty and says which one.
function boxesOk(ids) {
  const bad = ids.find(([id]) => !boxVal(id)), say = $("boxSay");
  if (say) say.textContent = bad ? bad[1] : "";
  if (bad) $(bad[0]).focus();
  return !bad;
}
const onList = (box, id, label, hint) => { // "Not on the list" picked
  const el = $(id);
  if (!el || el.value !== NOTLISTED) return false;
  box.querySelector(`[data-f="${id}"]`).innerHTML = pickBox(id, label, null, "", hint); $(id).focus(); return true;
};
async function askYearMakeModel(name, extra) {
  const was = splitName(name), f = (id, html) => `<div class="ymm" data-f="${id}">${html}</div>`;
  const trimBox = (make, keep) => pickBox("ymTrim", "Trim (if you know it)", TRIMS[make] || null, keep, "Like Sport or Limited", "I don't know");
  let turn = 0;
  const r = await pop({ title: "Your vehicle", body: f("ymYear", pickBox("ymYear", "Year", YEARS(), was.year, "1966")) + f("ymMake", pickBox("ymMake", "Make", CAR_MAKES, was.make, "Make")) + f("ymModel", pickBox("ymModel", "Model", was.model ? [was.model] : [], was.model, "", "Pick the year and make first")) + f("ymTrim", trimBox(was.make, "")) + '<p id="boxSay" role="alert"></p>',
    ready: box => {
      const fill = async keep => {
        const year = boxVal("ymYear"), make = boxVal("ymMake"), spot = box.querySelector('[data-f="ymModel"]'), mine = ++turn;
        if (!year || !make) return;
        spot.innerHTML = pickBox("ymModel", "Model", [], keep, "", "One moment…"); $("ymModel").disabled = true;
        const list = await carModels(year, make);
        if (mine !== turn || !spot.isConnected) return;
        if (keep && list.length) {
          const got = splitTrim(keep, list);
          if (got.trim && !boxVal("ymTrim")) { keep = got.model; box.querySelector('[data-f="ymTrim"]').innerHTML = trimBox(make, got.trim); }
        }
        spot.innerHTML = list.length ? pickBox("ymModel", "Model", list, keep) : pickBox("ymModel", "Model", null, keep, "Type the model");
      };
      box.addEventListener("change", box.ymm = e => {
        const id = e.target.id;
        if ($("boxSay")) $("boxSay").textContent = "";
        if (!$("ymYear") || !["ymYear", "ymMake", "ymModel", "ymTrim"].includes(id)) return;
        if (onList(box, id, { ymYear: "Year", ymMake: "Make", ymModel: "Model", ymTrim: "Trim (if you know it)" }[id], { ymYear: "1915", ymMake: "Type the make", ymModel: "Type the model", ymTrim: "Type the trim" }[id])) return;
        if (id === "ymMake") box.querySelector('[data-f="ymTrim"]').innerHTML = trimBox(boxVal("ymMake"), "");
        if (id === "ymYear" || id === "ymMake") fill(id === "ymYear" ? boxVal("ymModel") : "");
      });
      if (was.year && was.make) fill(was.model);
    },
    buttons: [{ text: "Next", cls: "gold", value: true, check: () => boxesOk([["ymYear", "Pick the year."], ["ymMake", "Pick the make."], ["ymModel", "Pick the model."]]) }, ...extra, { text: "Cancel", cls: "ghost", value: false }] });
  const box = $("popBox"); box.removeEventListener("change", box.ymm); turn = -1;
  return { value: r.value, name: ["ymYear", "ymMake", "ymModel", "ymTrim"].map(boxVal).join(" ").trim() };
}
async function askGear() {
  const f = (id, html) => `<div class="ymm" data-f="${id}">${html}</div>`, box = $("popBox"), names = { gKind: ["What is it?", "Type what it is"], gMake: ["Make", "Type the make"], gYear: ["Year (if you know it)", "1998"] };
  const swap = e => { if ($("boxSay")) $("boxSay").textContent = ""; if (names[e.target.id]) onList(box, e.target.id, ...names[e.target.id]); };
  const r = await pop({ title: "Your equipment", body: f("gKind", pickBox("gKind", "What is it?", GEAR_KINDS)) + f("gMake", pickBox("gMake", "Make", GEAR_MAKES)) + f("gModel", pickBox("gModel", "Model (if you know it)", null, "", "X350")) + f("gYear", pickBox("gYear", "Year (if you know it)", YEARS(), "", "", "I don't know")) + '<p id="boxSay" role="alert"></p>',
    ready: () => box.addEventListener("change", swap),
    buttons: [{ text: "Next", cls: "gold", value: true, check: () => boxesOk([["gKind", "Pick what it is."], ["gMake", "Pick the make."]]) }, { text: "Cancel", cls: "ghost", value: false }] });
  box.removeEventListener("change", swap);
  const kind = boxVal("gKind"), low = GEAR_KINDS.includes(kind) && !/^[A-Z]{2}/.test(kind) ? kind.toLowerCase() : kind;
  return { value: r.value, input: [boxVal("gYear"), boxVal("gMake"), boxVal("gModel"), low].filter(Boolean).join(" ") };
}

function busy(text) {
  pop.no = null;
  $("popBox").innerHTML = `<h3>One moment</h3><p>${esc(text)}</p>`;
  $("pop").style.display = "flex";
}
function unbusy() { $("pop").style.display = "none"; }

// ---------------- photo reader (OCR) ----------------
// Reads numbers/letters off the odometer and VIN photos right on the phone (Tesseract).
// First use downloads the reader (needs signal once); after that it's cached.
const OCR = {
  worker: null, loading: null,
  load() {
    if (this.worker) return Promise.resolve(this.worker);
    if (!this.loading) this.loading = (async () => {
      if (!window.Tesseract) await new Promise((res, rej) => {
        const sc = document.createElement("script");
        sc.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
        sc.onload = res; sc.onerror = rej; document.head.appendChild(sc);
      });
      this.worker = await Tesseract.createWorker("eng");
      return this.worker;
    })().catch(e => { this.loading = null; throw e; });
    return this.loading;
  },
  failedAt: 0, reading: 0, peeking: false,
  // A quick look at what's in the camera's box, to turn the light green. Never gets in the way of a real reading.
  async peek(canvas, what, still) {
    if (this.peeking || this.reading || (!this.worker && Date.now() - this.failedAt < 300000)) return false;
    this.peeking = true;
    try {
      const pic = await new Promise(r => canvas.toBlob(r, "image/png"));
      const w = await this.load().catch(e => { this.failedAt = Date.now(); throw e; });
      if (this.reading || !still()) return false;
      await w.setParameters({ tessedit_char_whitelist: what === "vin" ? VIN_CHARS : DIGITS, tessedit_pageseg_mode: "11", classify_enable_learning: "0" });
      if (this.reading || !still()) return false;
      const r = await w.recognize(pic);
      return C.readable(r && r.data && r.data.words, what);
    } catch (e) { return false; } finally { this.peeking = false; }
  },
  // Dash numbers are often bright on black, dim, or small. Gray it, stretch the contrast, dark numbers on white.
  // middle: just the middle half, twice as big, for small numbers. plain: only leaves the stamp off the bottom.
  async sharpen(blob, area, { middle = false, plain = false } = {}) {
    const img = await createImageBitmap(blob), w0 = area ? area.w : img.width, full = area ? area.h : img.height;
    const top = middle ? Math.round(full / 4) : 0, h0 = middle ? Math.round(full / 2) : full;
    const k = Math.min(2, 1800 / Math.max(w0, h0)), c = document.createElement("canvas");
    c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!plain) g.filter = "blur(1.5px)"; // a dark photo is full of specks that look like numbers
    g.drawImage(img, 0, top, w0, h0, 0, 0, c.width, c.height);
    g.filter = "none";
    if (!plain) {
      const d = g.getImageData(0, 0, c.width, c.height), a = d.data, count = new Uint32Array(256), n = a.length / 4;
      for (let i = 0; i < a.length; i += 4) { const y = (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8; a[i] = y; count[y]++; }
      const at = part => { let sum = 0; for (let v = 0; v < 256; v++) { sum += count[v]; if (sum > n * part) return v; } return 255; };
      const lo = at(0.001), hi = Math.max(lo + 1, at(0.999)), flip = at(0.5) < (lo + hi) / 2; // mostly dark = light numbers, so turn it over
      for (let i = 0; i < a.length; i += 4) { let v = Math.max(0, Math.min(255, (a[i] - lo) * 255 / (hi - lo))); if (flip) v = 255 - v; a[i] = a[i + 1] = a[i + 2] = v; }
      g.putImageData(d, 0, 0);
    }
    return new Promise(r => c.toBlob(r, "image/png"));
  },
  // 12/24, Tom's MDX: from farther back or a little blurry, the miles came out as nothing. This cuts out the part inside
  // the camera's box, makes it `wide` across, and with crisp brings the edges back.
  async zoomIn(blob, area, wide, crisp, whole, turn = 0) {
    const img = await createImageBitmap(blob), W = area ? area.w : img.width, H = area ? area.h : img.height;
    const [x, y, w, h] = whole ? [0, H * 0.1, W, H * 0.8] : [W * 0.1, H * 0.39, W * 0.8, H * 0.22], c = document.createElement("canvas");
    c.width = wide; c.height = Math.round(h * wide / w);
    const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingQuality = "high";
    if (!crisp || wide > 1000) g.filter = `blur(${crisp ? 1 : 1.5}px)`;
    if (turn) { g.fillStyle = "#999"; g.fillRect(0, 0, c.width, c.height); g.translate(c.width / 2, c.height / 2); g.rotate(turn * Math.PI / 180); g.translate(-c.width / 2, -c.height / 2); } // the phone was held crooked
    g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.filter = "none";
    const gray = (a, i) => (a[i] * 77 + a[i + 1] * 150 + a[i + 2] * 29) >> 8, clamp = v => Math.max(0, Math.min(255, v));
    const d = g.getImageData(0, 0, c.width, c.height), a = d.data, n = a.length / 4, Y = new Uint8ClampedArray(n), count = new Uint32Array(256);
    let soft = null;
    if (crisp) {
      const c2 = document.createElement("canvas"); c2.width = c.width; c2.height = c.height;
      const g2 = c2.getContext("2d", { willReadFrequently: true });
      g2.filter = `blur(${wide / 160}px)`; g2.drawImage(c, 0, 0);
      soft = g2.getImageData(0, 0, c.width, c.height).data;
    }
    for (let i = 0; i < n; i++) { const v = gray(a, i * 4); Y[i] = soft ? clamp(v + 2 * (v - gray(soft, i * 4))) : v; count[Y[i]]++; }
    const at = part => { let sum = 0; for (let v = 0; v < 256; v++) { sum += count[v]; if (sum > n * part) return v; } return 255; };
    const lo = at(0.001), hi = Math.max(lo + 1, at(0.995)), flip = at(0.5) < (lo + hi) / 2;
    for (let i = 0; i < n; i++) { const v = clamp((Y[i] - lo) * 255 / (hi - lo)); a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = flip ? 255 - v : v; }
    g.putImageData(d, 0, 0);
    return new Promise(done => c.toBlob(done, "image/png"));
  },
  // 1/1/27 (Tom): a whole page of words, like a shop's invoice
  async page(photo) {
    if (!this.worker && Date.now() - this.failedAt < 300000) return "";
    const limit = ms => new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms));
    let text = ""; this.reading++;
    try {
      const w = await Promise.race([this.load(), limit(20000)]).catch(e => { this.failedAt = Date.now(); throw e; });
      await w.setParameters({ tessedit_char_whitelist: "", tessedit_pageseg_mode: "4", classify_enable_learning: "0" });
      const a = photo.area;
      for (const [pic, opts] of [[photo.blob, a ? { rectangle: { left: 0, top: 0, width: a.w, height: a.h } } : {}], [await this.sharpen(photo.blob, a, { plain: true }), {}]]) {
        const r = await Promise.race([w.recognize(pic, opts), limit(30000)]);
        text += "\n" + ((r && r.data && r.data.text) || "");
      }
    } catch (e) { /* no signal the first time, or too slow: they type it in */ } finally { this.reading--; }
    return text.trim();
  },
  // good(text) = this reading settles it. If not, it tries the sharpened picture before giving up.
  async read(photoOrBlob, whitelist, good, whole) { // whole: no box on the camera, so look all over the photo
    const limit = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms));
    // No signal in the garage: don't keep everyone waiting on every photo. Try again after 5 minutes.
    if (!this.worker && Date.now() - this.failedAt < 300000) return { ok: false, text: "" };
    const blob = photoOrBlob.blob || photoOrBlob, area = photoOrBlob.area;
    let best = null; this.reading++;
    try {
      const w = await Promise.race([this.load(), limit(15000)]).catch(e => { this.failedAt = Date.now(); throw e; });
      const once = async (mode, pic, opts = {}) => {
        await w.setParameters({ tessedit_char_whitelist: whitelist, tessedit_pageseg_mode: mode, classify_enable_learning: "0" });
        const r = await Promise.race([w.recognize(pic, opts), limit(20000)]), text = (r && r.data && r.data.text) || "";
        if (best === null || (!/\w{3}/.test(best) && /\w{3}/.test(text))) best = text;
        return good && good(text) ? { ok: true, text } : null;
      };
      let hit = await once("11", blob, area ? { rectangle: { left: 0, top: 0, width: area.w, height: area.h } } : {});
      if (!hit && good) {
        const stopAt = Date.now() + 15000;
        for (const [mode, wide, crisp, turn] of whole ? [["11", 1600, true], ["11", 1600, false, 5], ["11", 1600, false, -5], ["11", 1600, false, 10], ["11", 1600, false, -10], ["6", 2200, true]] : [["11", 800, true], ["6", 1200, true], ["11", 1600, false]]) {
          if (hit || Date.now() > stopAt) break;
          hit = await once(mode, await this.zoomIn(blob, area, wide, crisp, whole, turn));
        }
        const clear = hit ? null : await this.sharpen(blob, area);
        for (const [mode, pic] of [["6", { plain: true }], ["11"], ["6"], ["11", { middle: true }]]) {
          if (hit || Date.now() > stopAt) break; // nobody should stand there waiting
          hit = await once(mode, pic ? await this.sharpen(blob, area, pic) : clear);
        }
      }
      return hit || { ok: true, text: best || "" };
    } catch (e) { return best === null ? { ok: false, text: "" } : { ok: true, text: best }; }
    finally { this.reading--; }
  },
};
const DIGITS = "0123456789";
const VIN_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

// ---------------- camera (in-app only) ----------------
// Pinching in the camera left the whole page zoomed in, and the pop-up ran off his screen (12/26). This puts it back.
function unzoom() {
  const v = document.querySelector('meta[name="viewport"]'), was = v.content;
  if (!window.visualViewport || visualViewport.scale <= 1.01 || was.includes("maximum")) return;
  v.content = was + ", maximum-scale=1"; setTimeout(() => { v.content = was; }, 300);
}
const Cam = {
  stream: null,
  async start(audio = false) {
    const video = { facingMode: { ideal: "environment" }, width: { ideal: audio ? 1280 : 1920 }, height: { ideal: audio ? 720 : 1080 } };
    try { this.stream = await navigator.mediaDevices.getUserMedia({ video, audio }); }
    catch (e) { if (!audio) throw e; this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false }); }
    if (!audio) await this.focusingLens(video);
    $("video").srcObject = this.stream;
    $("camAim").style.display = "none"; // only the miles and VIN photos turn it on
    this.lens();
  },
  // 12/26 (Tom: his own camera focused, ours didn't): some phones hand over a back lens that can't focus. Find one that can, and remember it.
  async focusingLens(video) {
    const modes = s => { const t = s.getVideoTracks()[0], c = t && t.getCapabilities ? t.getCapabilities() : {}; return c.focusMode || []; }, can = m => m.includes("continuous") || m.includes("single-shot");
    const first = modes(this.stream);
    if (!first.length || can(first)) return; // it focuses, or the phone doesn't say
    try {
      const from = this.stream.getVideoTracks()[0].getSettings().deviceId, saved = localStorage.getItem("tw_lens");
      const backs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput" && d.deviceId !== from && /back|rear|environment/i.test(d.label)).sort((a, b) => (b.deviceId === saved) - (a.deviceId === saved));
      this.stream.getTracks().forEach(t => t.stop()); // most phones only run one camera at a time
      for (const d of backs) {
        let s = null;
        try { s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: d.deviceId }, width: video.width, height: video.height } }); } catch (e) { continue; }
        if (can(modes(s))) { this.stream = s; localStorage.setItem("tw_lens", d.deviceId); return; }
        s.getTracks().forEach(t => t.stop());
      }
    } catch (e) {}
    if (!this.stream.getVideoTracks().some(t => t.readyState === "live")) this.stream = await navigator.mediaDevices.getUserMedia({ video });
  },
  // Every change to the camera has to say "keep focusing" too: a new setting wipes out the ones before it.
  focusMode: "",
  keep(more = {}) { return { advanced: [{ ...(this.focusMode ? { focusMode: this.focusMode } : {}), ...(this.torch ? { torch: true } : {}), ...more }] }; },
  // Still blurry after a couple of seconds: make the lens focus again.
  lastTry: 0, tries: 0,
  async refocus() {
    const t = this.stream && this.stream.getVideoTracks()[0];
    if (!t || !t.getCapabilities || this.moving || this.tries >= 2 || Date.now() - this.lastTry < 4000) return; // two nudges, then leave it alone: asking over and over on a dark dash keeps the lens hunting
    const m = t.getCapabilities().focusMode || [], z = this.hw ? { zoom: this.hw.base * Math.min(this.zoom, this.hw.max) } : {};
    if (!m.includes("single-shot")) return;
    this.lastTry = Date.now(); this.tries++;
    try {
      await t.applyConstraints(this.keep({ ...z, focusMode: "single-shot" }));
      if (this.focusMode) setTimeout(() => { if (this.stream && t.readyState === "live" && !this.moving) t.applyConstraints(this.keep(this.hw ? { zoom: this.hw.base * Math.min(this.zoom, this.hw.max) } : {})).catch(() => {}); }, 1500);
    } catch (e) {}
  },
  // ---- zoom (12/24, Tom): two fingers, or the - and + under the button. Uses the phone's own zoom as far as it goes, then enlarges the picture.
  // 12/26 (Tom): red until the picture is sharp, green when it can be zoomed in on. It never stops anybody from taking it.
  watching: 0, sharp: false,
  // inBox: "miles", "hours" or "vin" when there's a number to read in the box. Then the app reading it counts as green too.
  watchFocus(on, inBox) {
    clearInterval(this.watching); this.sharp = false;
    const cam = $("cam"); cam.classList.remove("sharp", "soft");
    if (!on) return;
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    let good = 0, bad = 0, readAt = 0; this.lastTry = 0; this.tries = 0;
    const c2 = document.createElement("canvas");
    const look = () => {
      const v = $("video"), W = v.videoWidth, H = v.videoHeight;
      if (!W || !H) return;
      const k = 1 / this.close, w = W * k * (inBox ? 0.8 : 0.6), h = H * k * (inBox ? 0.22 : 0.35);
      c.width = Math.min(800, Math.round(w)); c.height = Math.max(1, Math.round(c.width * h / w));
      g.drawImage(v, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data, gray = new Uint8Array(d.length / 4);
      for (let i = 0; i < gray.length; i++) gray[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
      good = (inBox ? C.numbersSharp(gray, c.width, c.height) : C.sharpness(gray, c.width, c.height) >= C.SHARP) ? good + 1 : 0; // two good looks in a row, so it doesn't flicker
      const read = Date.now() - readAt < 2500;
      this.sharp = good >= 2 || read; bad = good || read ? 0 : bad + 1;
      if (inBox && !good && !OCR.peeking) { // dark numbers on white, full contrast, like the real reading
        const n = new Uint32Array(256), at = p => { let s = 0; for (let i = 0; i < 256; i++) { s += n[i]; if (s > gray.length * p) return i; } return 255; };
        for (const y of gray) n[y]++;
        const lo = at(0.001), hi = Math.max(lo + 1, at(0.995)), flip = at(0.5) < (lo + hi) / 2, pic = new ImageData(c.width, c.height);
        for (let i = 0; i < gray.length; i++) { const y = Math.max(0, Math.min(255, (gray[i] - lo) * 255 / (hi - lo))); pic.data[i * 4] = pic.data[i * 4 + 1] = pic.data[i * 4 + 2] = flip ? 255 - y : y; pic.data[i * 4 + 3] = 255; }
        c2.width = c.width; c2.height = c.height; c2.getContext("2d").putImageData(pic, 0, 0);
        const mine = this.watching;
        OCR.peek(c2, inBox, () => this.watching === mine && !!this.stream).then(ok => { if (ok && this.watching === mine) readAt = Date.now(); });
      }
      if (bad >= 5) this.refocus();
      cam.classList.toggle("sharp", this.sharp); cam.classList.toggle("soft", !this.sharp);
      $("camFocus").textContent = this.sharp ? "In focus" : "Not in focus yet";
    };
    this.watching = setInterval(look, 400); look();
  },
  // Light (12/26, Tom): for a sticker under a seat or down in a mower deck. Only shows on phones that allow it.
  torch: false,
  light(on) {
    this.torch = on; $("camLight").setAttribute("aria-pressed", on); $("camLight").textContent = on ? "Light on" : "Light";
    const t = this.stream && this.stream.getVideoTracks()[0];
    if (!t) return;
    // A phone that won't take the light, focus and zoom in one go says nothing or says no. Then ask for the light by itself.
    const lit = () => { const s = t.getSettings ? t.getSettings() : {}; return s.torch === undefined || s.torch === on; };
    return t.applyConstraints(this.keep({ ...(this.hw ? { zoom: this.hw.base * Math.min(this.zoom, this.hw.max) } : {}), torch: on })).then(() => { if (!lit()) throw new Error("light"); })
      .catch(() => t.applyConstraints({ advanced: [{ torch: on }] }))
      .catch(() => { if (this.stream && t === this.stream.getVideoTracks()[0]) { this.torch = false; $("camLight").setAttribute("aria-pressed", false); $("camLight").textContent = "Light won't turn on"; } });
  },
  zoom: 1, max: 5, close: 1, hw: null, pinchedAt: 0, waiting: null, moving: false,
  lens() {
    this.hw = null; this.noZoom = false; this.torch = false; this.focusMode = ""; $("camLight").style.display = "none"; $("camLight").textContent = "Light"; $("camLight").setAttribute("aria-pressed", false);
    try {
      const t = this.stream.getVideoTracks()[0], caps = t.getCapabilities ? t.getCapabilities() : {}, q = caps.zoom;
      if (q && q.max > q.min) { const base = q.min <= 1 ? Math.min(1, q.max) : q.min; if (q.max / base > 1.05) this.hw = { track: t, base, max: q.max / base }; }
      if (caps.torch) $("camLight").style.display = "block";
      if ((caps.focusMode || []).includes("continuous")) { this.focusMode = "continuous"; t.applyConstraints(this.keep()).catch(() => {}); }
    } catch (e) { this.hw = null; }
    this.max = this.hw ? Math.min(10, Math.max(5, this.hw.max)) : 5;
    this.setZoom(1);
    this.lateLens(this.stream);
  },
  // Some phones only say they have a light, a zoom or a focus a moment after the camera opens. Look again.
  lateLens(stream) {
    for (const ms of [400, 1200, 2500]) setTimeout(() => {
      if (!stream || this.stream !== stream) return;
      const t = stream.getVideoTracks()[0], caps = t && t.getCapabilities ? t.getCapabilities() : {}, q = caps.zoom;
      if (caps.torch) $("camLight").style.display = "block";
      if (!this.focusMode && (caps.focusMode || []).includes("continuous")) { this.focusMode = "continuous"; t.applyConstraints(this.keep(this.hw ? { zoom: this.hw.base * Math.min(this.zoom, this.hw.max) } : {})).catch(() => {}); }
      if (!this.hw && !this.noZoom && this.zoom === 1 && q && q.max > q.min) {
        const base = q.min <= 1 ? Math.min(1, q.max) : q.min;
        if (q.max / base > 1.05) { this.hw = { track: t, base, max: q.max / base }; this.max = Math.min(10, Math.max(5, this.hw.max)); this.setZoom(1); }
      }
    }, ms);
  },
  setZoom(z) {
    this.zoom = Math.max(1, Math.min(this.max, z));
    const far = this.hw ? Math.min(this.zoom, this.hw.max) : 1;
    this.close = this.zoom / far;
    $("video").style.transform = this.close > 1.001 ? `scale(${this.close})` : "";
    $("zoomTxt").textContent = `${this.zoom.toFixed(1).replace(".0", "")}x`;
    $("zoomOut").disabled = this.zoom <= 1; $("zoomIn").disabled = this.zoom >= this.max;
    if (this.hw) { this.waiting = far; this.moveLens(); }
  },
  // one request at a time, always finishing on the newest one
  async moveLens() {
    if (this.moving) return; this.moving = true;
    try {
      while (this.waiting != null && this.hw) {
        const hw = this.hw, z = this.waiting; this.waiting = null;
        try { await hw.track.applyConstraints(this.keep({ zoom: hw.base * z })); }
        catch (e) { if (this.hw === hw && this.stream) { this.hw = null; this.noZoom = true; this.max = 5; this.setZoom(this.zoom); } }
      }
    } finally { this.moving = false; }
  },
  stepZoom(up) { const z = this.zoom; this.setZoom(up ? (z < 1.95 ? Math.floor(z * 2 + 0.01) / 2 + 0.5 : Math.floor(z + 0.01) + 1) : (z <= 2.01 ? Math.ceil(z * 2 - 0.01) / 2 - 0.5 : Math.ceil(z - 0.01) - 1)); },
  gestures() {
    const cam = $("cam"), gap = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    let from = 0, at = 1;
    cam.addEventListener("touchstart", e => { if (e.touches.length === 2) { from = gap(e); at = this.zoom; this.pinchedAt = Date.now(); e.preventDefault(); } }, { passive: false });
    cam.addEventListener("touchmove", e => { if (e.touches.length === 2 && from) { this.setZoom(at * gap(e) / from); this.pinchedAt = Date.now(); e.preventDefault(); } }, { passive: false });
    cam.addEventListener("touchend", e => { if (from) this.pinchedAt = Date.now(); if (e.touches.length < 2) from = 0; });
    cam.addEventListener("click", e => { if (Date.now() - this.pinchedAt < 500) { e.stopPropagation(); e.preventDefault(); } }, true); // letting go of a pinch never takes a photo
    $("camLight").onclick = () => this.light(!this.torch);
    $("zoomOut").onclick = () => this.stepZoom(false); $("zoomIn").onclick = () => this.stepZoom(true);
  },
  // What's on the screen is what goes in the photo.
  paint(g, W, H) {
    const v = $("video"), w = v.videoWidth || W, h = v.videoHeight || H, k = this.close;
    g.drawImage(v, (w - w / k) / 2, (h - h / k) / 2, w / k, h / k, 0, 0, W, H);
  },
  stop() {
    this.watchFocus(false);
    if (this.watchId != null) navigator.geolocation.clearWatch(this.watchId);
    this.watchId = null; this.here = null;
    this.hw = null; this.waiting = null; $("video").style.transform = "";
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null; $("video").srcObject = null;
  },
  // Where the work was done (12/26, Tom): only for a house, and only if they turned it on. The GPS is stamped on the picture and not kept anywhere else.
  here: null, watchId: null,
  findSpot(job) {
    this.here = null;
    if (!job.any || !job.spot || !navigator.geolocation) return;
    this.watchId = navigator.geolocation.watchPosition(p => { this.here = p; }, () => {}, { enableHighAccuracy: true, maximumAge: 30000 });
  },
  placeLine(job) { return C.placeStamp(job, this.here && Date.now() - this.here.timestamp < 120000 ? this.here.coords : null); },
  async snap(job, kind) {
    const v = $("video"), c = $("canvas");
    const W = Math.min(v.videoWidth || 1280, 1600);
    const H = Math.round(W * (v.videoHeight || 720) / (v.videoWidth || 1280));
    const where = this.placeLine(job), base = Math.round(H * 0.11), strip = where ? Math.round(H * 0.155) : base;
    c.width = W; c.height = H + strip;
    const g = c.getContext("2d");
    this.paint(g, W, H);
    const now = Date.now();
    g.fillStyle = "#00153c"; g.fillRect(0, H, W, strip);
    g.fillStyle = "#c8102e"; g.fillRect(0, H, W, Math.max(2, base * 0.04));
    const f1 = Math.round(base * 0.34), f2 = Math.round(base * 0.26);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#ffffff"; g.font = `bold ${f1}px Arial`;
    g.fillText(`OWNFIX · ${MOVES.includes(kind) ? "" : `${nameOf(job, kind).toUpperCase()} · `}${fmt(now)}`, W / 2, H + base * 0.36, W * 0.96);
    g.fillStyle = "#d5e0f5"; g.font = `${f2}px Arial`;
    g.fillText([job.title, job.vehicle].filter(Boolean).join(" · "), W / 2, H + base * 0.74, W * 0.96);
    if (where) g.fillText(where, W / 2, H + base * 1.12, W * 0.96);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
    const hash = await sha256(blob);
    const photo = { id: uid(), jobId: job.id, kind, takenAt: now, clean: true, hash, blob, area: { w: W, h: H }, ...(where.endsWith(" (GPS)") ? { here: true } : {}) };
    const fl = $("flash"); fl.style.opacity = ".8"; setTimeout(() => fl.style.opacity = "0", 120);
    if (navigator.vibrate) navigator.vibrate(40);
    return photo;
  },
  // 12/24 (Tom): look the picture over before it counts. Nothing is saved until "Use this photo"; the camera stays on (same zoom) for another try.
  review(photo, ask = "Can you read it clearly?") {
    return new Promise(res => {
      $("shot").querySelector("p").textContent = ask;
      const u = URL.createObjectURL(photo.blob), shown = Date.now();
      $("shotImg").src = u; $("shot").style.display = "flex";
      const pick = use => () => {
        if (Date.now() - shown < 400) return; // a double tap on the shutter isn't an answer
        $("shot").style.display = "none"; $("shotImg").removeAttribute("src"); URL.revokeObjectURL(u);
        $("shotUse").onclick = $("shotAgain").onclick = null;
        res(use);
      };
      $("shotUse").onclick = pick(true); $("shotAgain").onclick = pick(false);
    });
  },
  // Job video: recorded only here. Every frame gets the OwnFix stamp (live date/time, job)
  // burned in, the clip is fingerprinted (SHA-256) and locked to the job. Max 3 minutes a clip.
  record(job) {
    return new Promise(async res => {
      if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
        await pop({ title: "Video not supported", text: "This browser can't record video. Open OwnFix in Chrome." });
        return res(0);
      }
      try { await this.start(true); }
      catch (e) {
        await pop({ title: "Camera blocked", text: "OwnFix needs the camera (and microphone for sound). Tap the lock icon by the web address, turn them on, then try again." });
        return res(0);
      }
      const v = $("video"), c = $("canvas"), g = c.getContext("2d");
      const lbl = $("camLbl"), cnt = $("camCount"), done = $("camDone"), shut = $("shutter");
      lbl.textContent = "Job video"; cnt.textContent = "Tap the red button to record (3 min max)";
      done.style.opacity = ".4"; shut.classList.add("rec");
      $("cam").style.display = "flex";
      await new Promise(r => v.readyState >= 2 ? r() : v.onloadeddata = r);
      const W = Math.min(v.videoWidth || 1280, 1280), H = Math.round(W * (v.videoHeight || 720) / (v.videoWidth || 1280));
      const strip = Math.round(H * 0.1);
      c.width = W; c.height = H + strip;
      let raf = 0;
      const draw = () => {
        this.paint(g, W, H);
        g.fillStyle = "#00153c"; g.fillRect(0, H, W, strip);
        g.fillStyle = "#c8102e"; g.fillRect(0, H, W, Math.max(2, strip * 0.04));
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = "#ffffff"; g.font = `bold ${Math.round(strip * 0.34)}px Arial`;
        const now = new Date();
        g.fillText(`OWNFIX · JOB VIDEO · ${now.toLocaleDateString()} ${now.toLocaleTimeString()}`, W / 2, H + strip * 0.36, W * 0.96);
        g.fillStyle = "#d5e0f5"; g.font = `${Math.round(strip * 0.26)}px Arial`;
        g.fillText([job.title, job.vehicle].filter(Boolean).join(" · "), W / 2, H + strip * 0.74, W * 0.96);
        raf = requestAnimationFrame(draw);
      };
      draw();
      const out = c.captureStream(30);
      this.stream.getAudioTracks().forEach(t => out.addTrack(t));
      const type = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)) || "";
      let rec = null, chunks = [], startedAt = 0, timer = 0, saved = 0, finishing = false;
      const close = () => {
        cancelAnimationFrame(raf); clearInterval(timer);
        $("cam").style.display = "none"; unzoom(); shut.classList.remove("rec", "on"); this.stop();
        shut.onclick = done.onclick = $("camCancel").onclick = null;
        res(saved);
      };
      const stopRec = () => new Promise(r => { if (!rec || rec.state === "inactive") return r(); rec.onstop = r; rec.stop(); });
      const save = async () => {
        if (finishing) return; finishing = true;
        clearInterval(timer); await stopRec(); shut.classList.remove("on");
        const blob = new Blob(chunks, { type: (rec && rec.mimeType) || type || "video/webm" });
        cnt.textContent = "Saving…";
        const secs = Math.round((Date.now() - startedAt) / 1000);
        const clip = { id: uid(), jobId: job.id, kind: "video", takenAt: startedAt, secs, clean: true, hash: await sha256(blob), blob };
        await DB.put("photos", clip);
        saved++;
        if (navigator.vibrate) navigator.vibrate(60);
        close();
      };
      shut.onclick = () => {
        if (rec && rec.state === "recording") return save();
        chunks = [];
        try { rec = new MediaRecorder(out, { mimeType: type || undefined, videoBitsPerSecond: 2500000 }); }
        catch (e) { rec = new MediaRecorder(out); }
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.start(1000);
        startedAt = Date.now(); shut.classList.add("on"); done.style.opacity = "1";
        timer = setInterval(() => {
          const s = (Date.now() - startedAt) / 1000;
          cnt.textContent = `● REC ${mmss(s)} / ${mmss(VIDEO_MAX_SEC)} — tap again to stop`;
          if (s >= VIDEO_MAX_SEC) save();
        }, 250);
      };
      done.onclick = () => { if (rec && rec.state === "recording") save(); };
      $("camCancel").onclick = async () => {
        if (rec && rec.state === "recording") {
          const r = await pop({ title: "Throw this clip away?", text: "It hasn't been saved yet.", buttons: [{ text: "Keep recording", cls: "gold", value: false }, { text: "Throw it away", cls: "danger", value: true }] });
          if (!r.value) return;
          await stopRec();
        }
        close();
      };
    });
  },

  // One raw frame, not saved anywhere (used to scan the VIN when adding the vehicle).
  grab(label, hint = "Pinch to zoom until it fills the screen, then tap") {
    return new Promise(async res => {
      try { await this.start(); }
      catch (e) {
        await pop({ title: "Camera blocked", text: "OwnFix needs the camera. Tap the lock icon by the web address, turn Camera on, then try again." });
        return res(null);
      }
      $("camLbl").textContent = label; $("camCount").textContent = hint;
      $("camDone").style.opacity = ".4";
      $("cam").style.display = "flex"; this.watchFocus(true, false);
      const close = (b) => {
        $("cam").style.display = "none"; unzoom(); this.stop();
        $("shutter").onclick = $("video").onclick = $("camDone").onclick = $("camCancel").onclick = null;
        res(b);
      };
      $("shutter").onclick = $("video").onclick = async () => {
        const v = $("video"), c = $("canvas");
        c.width = v.videoWidth || 1280; c.height = v.videoHeight || 720;
        this.paint(c.getContext("2d"), c.width, c.height);
        close(await new Promise(r => c.toBlob(r, "image/jpeg", 0.9)));
      };
      $("camDone").onclick = () => {};
      $("camCancel").onclick = () => close(null);
    });
  },

  // 12/31 (Tom): "Walk around the car, take pictures, and they just go in that folder." The camera stays open. Each one is saved as it's
  // taken, so closing it or a phone call never loses any.
  many(label, room, save) {
    return new Promise(async res => {
      try { await this.start(); }
      catch (e) {
        await pop({ title: "Camera blocked", text: "OwnFix needs the camera. Tap the lock icon by the web address, turn Camera on, then try again." });
        return res(0);
      }
      let taken = 0, saving = false;
      const say = () => { $("camCount").textContent = taken ? `${taken} taken` : "Walk around it. Take as many as you want."; $("camDone").style.opacity = taken ? "1" : ".4"; };
      $("camLbl").textContent = label; say(); $("camCancel").style.visibility = "hidden";
      $("cam").style.display = "flex"; this.watchFocus(true, false);
      const close = () => {
        if (saving) return void setTimeout(close, 100);
        $("cam").style.display = "none"; unzoom(); this.stop(); $("camCancel").style.visibility = "";
        $("shutter").onclick = $("video").onclick = $("camDone").onclick = $("camCancel").onclick = null;
        res(taken);
      };
      $("shutter").onclick = $("video").onclick = async () => {
        if (saving || taken >= room) return;
        saving = true;
        try {
          const v = $("video"), c = $("canvas"); c.width = v.videoWidth || 1280; c.height = v.videoHeight || 720;
          this.paint(c.getContext("2d"), c.width, c.height);
          const fl = $("flash"); fl.style.opacity = ".8"; setTimeout(() => fl.style.opacity = "0", 120);
          await save(await new Promise(r => c.toBlob(r, "image/jpeg", 0.9))); taken++; say();
        } catch (e) { $("camCount").textContent = "That one didn't save. Try again."; }
        saving = false;
        if (taken >= room) close();
      };
      $("camDone").onclick = $("camCancel").onclick = close;
    });
  },

  // Opens the camera; resolves with how many photos were taken.
  shoot(job, kind, { min = 1, max = 99 } = {}) {
    return new Promise(async res => {
      try { await this.start(); }
      catch (e) {
        await pop({ title: "Camera blocked", text: "OwnFix needs the camera. Tap the lock icon by the web address, turn Camera on, then try again." });
        return res(0);
      }
      let taken = 0;
      const lbl = $("camLbl"), cnt = $("camCount"), done = $("camDone");
      lbl.textContent = nameOf(job, kind);
      const aim = { odo_start: "Put the miles in this box", odo_end: "Put the miles in this box", vin: job.gear ? "Put the serial number in this box" : "" }[job.any ? "" : kind]; // a house: the whole front, not just the number
      $("camAim").style.display = aim ? "block" : "none"; $("camAimTxt").textContent = !aim ? "" : !job.gear || kind === "vin" ? aim : "Put the hours in this box";
      this.findSpot(job);
      const upd = () => {
        cnt.textContent = taken ? `${taken} taken` : "Pinch to zoom, tap to take it";
        done.style.opacity = taken >= min ? "1" : ".4";
      };
      upd();
      $("cam").style.display = "flex"; this.watchFocus(true, !aim ? "" : kind === "vin" ? "vin" : job.gear ? "hours" : "miles");
      const close = () => {
        $("cam").style.display = "none"; unzoom(); this.stop();
        $("shutter").onclick = $("video").onclick = $("camDone").onclick = $("camCancel").onclick = null;
        res(taken);
      };
      let busy = false, askedSpot = false;
      $("shutter").onclick = $("video").onclick = async () => { // the button, or anywhere on the picture
        if (busy) return; busy = true;
        try {
          if (job.any && job.spot && !this.here && !askedSpot) { // give the GPS a few seconds, once
            askedSpot = true; cnt.textContent = "Finding the GPS…";
            for (let i = 0; i < 16 && !this.here; i++) await new Promise(r => setTimeout(r, 500));
            upd();
            if (!this.here) await pop({ title: "No GPS yet", text: "Your photos still count. They'll have the date and time, just not the GPS. If you want it on there, turn on Location for OwnFix in your phone's settings." });
          }
          const photo = await this.snap(job, kind);
          if (!(await this.review(photo))) return;
          await DB.put("photos", photo); taken++; upd(); if (taken >= max) return close();
          // 12/26 (Tom): "1 taken" in small print at the top was easy to miss
          const more = await pop({ title: "✓ Photo saved", text: `<b>${esc(nameOf(job, kind))}: ${taken} so far</b>`, buttons: [{ text: "Take another photo", cls: "gold", value: true }, { text: "Done, go to the next step", cls: "navy", value: false }] });
          if (!more.value) close();
        }
        finally { busy = false; }
      };
      done.onclick = () => { if (taken >= min) close(); };
      $("camCancel").onclick = close;
    });
  },
};

Cam.gestures();

// ---------------- online records ----------------
const API = "https://business-pro-local.onrender.com/api/truewrench";
const Sync = window.TWSync.create({ api: API, DB, sha256,
  vehicle: { get: n => cars()[n], set: (v, n) => { const was = cars()[n]; setCar(n, v && was && was.any && v.any && was.name === v.name ? { ...Object.fromEntries(["place", "spot", "at", "found"].filter(k => was[k]).map(k => [k, was[k]])), ...v } : v); } },
  onChange: () => App.onlineChanged() });

// ---------------- helpers ----------------
// The cars on this phone, and the one that's picked. vehicle() is always the picked one.
function cars() { return CAR_KEYS.map(k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }); }
function setCar(n, v) { if (v) localStorage.setItem(CAR_KEYS[n], JSON.stringify(v)); else localStorage.removeItem(CAR_KEYS[n]); }
function carOn() { const all = cars(), n = Number(localStorage.getItem("tw_car")) || 0; return all[n] ? n : Math.max(0, all.findIndex(Boolean)); }
const otherCars = n => cars().filter((c, i) => c && i !== n);
const carRoom = () => Math.min(CAR_MAX, FREE_CARS + (Buy.have().cars || 0)), isFull = () => cars().filter(Boolean).length >= carRoom();

// ---------------- things that cost money (12/31, Tom) ----------------
// Off for everybody until Google's payment setup is done. ownfixapp.com/?try=1 turns on the test version on one phone: every button works
// and nothing is charged. ?try=0 turns it back off.
const Buy = {
  ITEMS: { car: { name: "One more vehicle", price: "$5" }, quick: { name: "Quick For Sale Package", price: "$4.99" }, everyday: { name: "Everyday For Sale Package", price: "$19.99" }, classic: { name: "Classic For Sale Package", price: "$29.99" }, check: { name: "One more shop check", price: "$1.99" } },
  on: () => localStorage.getItem("tw_try") === "1",
  have() { try { return JSON.parse(localStorage.getItem("tw_bought")) || {}; } catch (e) { return {}; } },
  fromLink() { const t = new URLSearchParams(location.search).get("try"); if (t === null) return; if (t === "1") localStorage.setItem("tw_try", "1"); else localStorage.removeItem("tw_try"); history.replaceState(null, "", location.pathname); },
  async ask(key) {
    if (!this.on()) return false;
    const it = this.ITEMS[key];
    const r = await pop({ title: it.name, text: `<b style="font-size:26px">${it.price}</b><br>One time.<br><br><b>Test version:</b> nothing gets charged.`, buttons: [{ text: "Buy it (test)", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
    if (!r.value) return false;
    if (key === "car") localStorage.setItem("tw_bought", JSON.stringify({ ...this.have(), cars: (this.have().cars || 0) + 1 }));
    const more = { check: 1, everyday: 3, classic: 3 }[key]; // 1/1/27 (Tom): a few shop checks come with the For Sale package
    if (more) localStorage.setItem("tw_bought", JSON.stringify({ ...this.have(), checks: (this.have().checks || 0) + more }));
    return true;
  },
};
// what's for sale on this phone, by vehicle: what they typed, the package they have, and the code of the page once it's up
const Sales = {
  all() { try { return JSON.parse(localStorage.getItem("tw_sales")) || {}; } catch (e) { return {}; } },
  get: v => Sales.all()[C.keyOf(v)] || null,
  set(v, sale) { const all = Sales.all(); if (sale) all[C.keyOf(v)] = sale; else delete all[C.keyOf(v)]; localStorage.setItem("tw_sales", JSON.stringify(all)); },
  move(was, now) { const sale = Sales.get(was); if (sale && C.keyOf(was) !== C.keyOf(now)) { Sales.set(was, null); Sales.set(now, sale); } },
  pics: async sale => (await DB.photosFor("sale-" + sale.id)).sort((a, b) => a.takenAt - b.takenAt),
};
function vehicle() { return cars()[carOn()]; }

function status(job, photos) {
  // photos and videos that stayed on another phone still count: their details came over with the job
  const n = k => photos.concat(job.away || []).filter(p => p.kind === k).length;
  const missing = C.missingKinds(job, ORDER, n);
  const total = ORDER.filter(k => needed(job, k)).length;
  const days = Math.floor(((job.closedAt || Date.now()) - job.startedAt) / DAY) + 1;
  const { grade, why } = C.grade(job.shop ? { ...job, seal: Sync.seal(job.id) } : job, n, missing.map(k => nameOf(job, k)));
  const [cls, name] = { open: ["p-open", `OPEN · day ${days}${days > 7 ? " (over a week)" : " of 7"}`], incomplete: ["p-inc", "INCOMPLETE RECORD"], notverified: ["p-nv", "NOT VERIFIED"],
    waiting: ["p-wait", "WAITING TO BE CHECKED"], solid: ["p-solid", "SOLID RECORD"], photo: ["p-solid", "PHOTO RECORD"], gold: ["p-gold", "GOLD RECORD"], shop: ["p-shop0", "SHOP RECORD"], shopyes: ["p-shop", "SHOP VERIFIED"] }[grade];
  const pill = `<span class="pill ${cls}">${name}</span>`, gold = grade === "gold";
  return { missing, total, days, pill, gold, n, grade, name, why };
}

async function askMiles(title, min, gear) {
  while (true) {
    const r = await pop({
      title, text: gear ? "Type the hours as they show on the photo. Leave off anything after the dot." : "Type the miles exactly as they show on the odometer photo.",
      input: { type: "number", mode: "numeric", placeholder: gear ? "Hours" : "Miles" },
      buttons: [{ text: gear ? "Save hours" : "Save miles", cls: "gold", value: true }, { text: "Retake the photo", cls: "ghost", value: "retake" }],
    });
    if (r.value === "retake") return null;
    const v = parseInt(r.input, 10);
    if (isNaN(v) || v < 0) { await pop({ title: gear ? "Hours needed" : "Miles needed", text: gear ? "Please type the hours." : "Please type the odometer miles." }); continue; }
    if (min != null && v < min) {
      const ok = await pop({ title: "Check the miles", text: `That's lower than the starting ${miles(min)}. Is it right?`,
        buttons: [{ text: "Fix it", cls: "gold", value: false }, { text: "Yes, keep it", cls: "ghost", value: true }] });
      if (!ok.value) continue;
    }
    return v;
  }
}

const settled = check => check === "verified" || check === "unread" || check === "photo";
// The part of the photo that was inside the camera's box, big enough to read in a pop-up.
async function closeUp(photo, whole) { // whole: a VIN photo has no box, so show all of it
  try {
    const img = await createImageBitmap(photo.blob), W = photo.area ? photo.area.w : img.width, H = photo.area ? photo.area.h : img.height, c = document.createElement("canvas");
    const [x, y, w, h] = whole ? [0, H * 0.1, W, H * 0.8] : [W * 0.08, H * 0.32, W * 0.84, H * 0.36];
    c.width = 900; c.height = Math.round(900 * h / w);
    c.getContext("2d").drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    return `<img src="${c.toDataURL("image/jpeg", 0.9)}" alt="Your photo, up close" style="max-width:100%;max-height:42vh;border-radius:8px;margin-top:10px">`;
  } catch (e) { return ""; }
}
async function retake(job, kind) {
  const old = (await DB.photosFor(job.id)).filter(p => p.kind === kind), n = await Cam.shoot(job, kind, { min: 1, max: 1 });
  if (n) for (const p of old) await DB.del("photos", p.id); // the old one only goes once there's a new one
  return n;
}
async function latestPhoto(job, kind) {
  return (await DB.photosFor(job.id)).filter(p => p.kind === kind).sort((a, b) => b.takenAt - a.takenAt)[0];
}

// Miles typed + checked against the photo. Returns { miles, check } — check: verified | unread | notverified.
// floor = miles this reading can't go below (last job on this vehicle, or this job's start).
async function milesWithCheck(job, kind, title, floor, floorWhy) {
  const sameJob = kind === "odo_end", gear = !!job.gear, show = meter(job), word = gear ? "hours" : "miles", thing = gear ? "machine" : "vehicle";
  let sure = null; // a big jump he already said is right
  while (true) {
    const typed = await askMiles(title, null, gear);
    if (typed === null) { await retake(job, kind); continue; }
    if (floor != null && typed < floor) {
      const r = await pop({ title: gear ? "Hours can't go down" : "Miles can't go down", text: `${esc(floorWhy)}: ${show(floor)}.<br>You typed ${show(typed)}.`,
        buttons: [{ text: `Fix the ${word}`, cls: "gold", value: "fix" }, { text: "Retake the photo", cls: "ghost", value: "retake" }, { text: "Keep it (marked not verified)", cls: "ghost", value: "keep" }] });
      if (r.value === "fix") continue;
      if (r.value === "retake") { await retake(job, kind); continue; }
      return { miles: typed, check: "notverified" };
    }
    if (sure !== typed && C.bigJump(floor, typed, sameJob)) {
      const r = await pop({ title: `That's a lot of ${word}`, text: sameJob ? `That's <b>${miles(typed - floor)}</b> during this job. Is that right?` : `That's <b>${show(typed - floor)}</b> since your last job on this ${thing}. Is that right?`,
        buttons: [{ text: `Fix the ${word}`, cls: "gold", value: false }, { text: "Yes, that's right", cls: "ghost", value: true }] });
      if (!r.value) continue;
      sure = typed;
    }
    busy(gear ? "Reading the hour meter…" : "Reading the odometer photo…");
    const photo = await latestPhoto(job, kind);
    const o = photo ? await OCR.read(photo, DIGITS, gear ? t => C.odometerCheck(t, typed, true, 2).result === "match" : C.milesMatcher(typed)) : { ok: false, text: "" };
    unbusy();
    const c = C.odometerCheck(o.text, typed, o.ok, gear ? 2 : 3);
    if (c.result === "match") return { miles: typed, check: "verified" };
    if (c.result === "unread") return { miles: typed, check: "unread" };
    const r = c.result === "nodigits"
      ? await pop({ title: `We couldn't read the ${word}`, text: `Retake it with the ${word} inside the box on the screen. Hold still until the numbers look sharp.`,
          buttons: [{ text: "Retake the photo", cls: "gold", value: "retake" }, { text: "Keep it (marked not verified)", cls: "ghost", value: "keep" }] })
      : await pop({ title: `Check the ${word}`, text: `The photo reads ${c.seen.map(esc).join(", ")}.<br>You typed ${esc(typed)}.`,
          buttons: [{ text: `Fix the ${word}`, cls: "gold", value: "fix" }, { text: "Retake the photo", cls: "ghost", value: "retake" }, { text: "Keep it (marked not verified)", cls: "ghost", value: "keep" }] });
    if (r.value === "fix") continue;
    if (r.value === "retake") { await retake(job, kind); continue; }
    return { miles: typed, check: "notverified" };
  }
}

// 12/26 (Tom): nobody should have to type a VIN. The barcode on the door sticker is the surest, then the letters themselves.
// sure = the VIN's own check digit works out, so every character was read right.
async function barcodeVin(blob) {
  try {
    if (!("BarcodeDetector" in window)) return "";
    const can = await BarcodeDetector.getSupportedFormats(), formats = ["code_39", "code_128", "data_matrix", "qr_code"].filter(f => can.includes(f));
    if (!formats.length) return "";
    const img = await createImageBitmap(blob), codes = await Promise.race([new BarcodeDetector({ formats }).detect(img), new Promise(d => setTimeout(() => d([]), 5000))]);
    return codes.map(c => C.bestVin(c.rawValue)).find(Boolean) || "";
  } catch (e) { return ""; }
}
async function readVin(photo) {
  const bar = await barcodeVin(photo.blob || photo);
  if (bar) return { vin: bar, sure: true, ran: true };
  const o = await OCR.read(photo, VIN_CHARS, t => !!C.bestVin(t), true), vin = o.ok ? C.bestVin(o.text) : "";
  return { vin, sure: !!vin, ran: o.ok };
}
const spaced = code => `${code.slice(0, 4)}-${code.slice(4)}`; // a share code, easier to read and type
const bigVin = vin => `<b style="display:block;font-size:21px;letter-spacing:1px;overflow-wrap:anywhere;margin:8px 0">${esc(vin)}</b>`;
// Typing it is the last resort. Returns the VIN, or "" if they back out.
async function typeVin(vin, text, skip) {
  while (true) {
    const r = await pop({ title: "Type the VIN", text, input: { placeholder: "VIN", value: vin }, buttons: [{ text: "Save the VIN", cls: "gold", value: true }, { text: skip, cls: "ghost", value: false }] });
    if (!r.value) return "";
    vin = r.input.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!vin) continue;
    if (C.vinCheckDigitOk(vin)) return vin;
    const sure = await pop({ title: "Check the VIN", text: `${esc(vin)} doesn't look like a valid VIN (${vin.length} characters). VINs never use I, O or Q.`,
      buttons: [{ text: "Fix it", cls: "gold", value: false }, { text: "It's right, keep it", cls: "ghost", value: true }] });
    if (sure.value) return vin;
  }
}
// VIN plate photo checked against the VIN on file. Returns verified | unread | notverified.
async function vinWithCheck(job) {
  const check = (t, ok) => job.gear ? C.serialCheck(t, job.vin, ok) : C.vinCheck(t, job.vin, ok), word = job.gear ? "serial number" : "VIN";
  while (true) {
    busy(`Reading the ${word} photo…`);
    const photo = await latestPhoto(job, "vin");
    if (photo && !job.gear && job.vin && await barcodeVin(photo.blob) === job.vin) { unbusy(); return "verified"; }
    const o = photo ? await OCR.read(photo, VIN_CHARS, t => check(t, true).result === "match", !job.gear) : { ok: false, text: "" };
    unbusy();
    const c = check(o.text, o.ok);
    if (c.result === "match") return "verified";
    if (c.result === "unread") return "unread";
    const r = c.result === "other"
      ? await pop({ title: "That VIN doesn't match", text: `The photo shows ${c.seen.map(esc).join(", ")}.<br>Your vehicle is ${esc(job.vin)}.`,
          buttons: [{ text: "Retake the photo", cls: "gold", value: "retake" }, { text: "Keep it (marked not verified)", cls: "ghost", value: "keep" }] })
      : await pop({ title: `Couldn't read the ${word}`, text: `${job.gear ? `Can <b>you</b> read it in the photo? It should say<br><b>${esc(job.vin)}</b>` : "The app has to read your VIN, because a warranty company will check it. Get closer or zoom in, turn on the light if it's dark, and hold still."}${photo ? await closeUp(photo, !job.gear) : ""}`,
          buttons: [...(job.gear ? [{ text: "Yes, I can read it", cls: "gold", value: "photo" }, { text: "No, retake the photo", cls: "ghost", value: "retake" }] : [{ text: "Retake the photo", cls: "gold", value: "retake" }]), ...(job.gear ? [{ text: "Fix the number", cls: "ghost", value: "fix" }] : []), { text: "Keep it (marked not verified)", cls: "ghost", value: "keep" }] });
    if (r.value === "retake") { await retake(job, "vin"); continue; }
    if (r.value === "photo") return "photo";
    if (r.value === "fix") { await typeSerial(job, job.vin, "Type it just like it is on the sticker."); continue; }
    return "notverified";
  }
}

// 12/26 (Tom): the number on a mower, tractor or machine. It's kept with the machine, so nobody types it twice.
async function setSerial(job, vin) {
  const mine = cars().findIndex(c => c && c.gear && C.sameCar({ vehicle: job.vehicle, vin: job.vin }, c));
  job.vin = vin; delete job.noVin; await DB.put("jobs", job);
  if (mine >= 0) { const { noVin, ...c } = cars()[mine]; setCar(mine, { ...c, vin }); Sync.touched(); }
}
async function typeSerial(job, guess, text) {
  while (true) {
    const r = await pop({ title: "Serial number", text, input: { placeholder: "Serial number", value: guess || "" }, buttons: [{ text: "Save the number", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
    if (!r.value) return false;
    const vin = r.input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 30);
    if (!vin) continue;
    await setSerial(job, vin);
    return true;
  }
}
async function noNumber(job) {
  const mine = cars().findIndex(c => c && c.gear && C.sameCar({ vehicle: job.vehicle, vin: job.vin }, c));
  for (const p of (await DB.photosFor(job.id)).filter(p => p.kind === "vin")) await DB.del("photos", p.id);
  job.noVin = true; job.vin = ""; delete job.vinCheck; await DB.put("jobs", job);
  if (mine >= 0) { setCar(mine, { ...cars()[mine], vin: "", noVin: true }); Sync.touched(); }
}

// 12/25 (Tom): every job needs the VIN and a photo of it. No VIN on the vehicle yet? This photo fills it in.
// Returns true once the job has both.
// again = he tapped Retake, so the camera opens no matter what (12/26: it kept asking about the old photo instead)
async function takeVin(job, again) {
  const mine = cars().findIndex(c => c && C.sameCar({ vehicle: job.vehicle }, { name: c.name }));
  if (!job.vin && mine >= 0 && cars()[mine].vin) job.vin = cars()[mine].vin; // added to the vehicle after the job started
  const waiting = !again && !job.vinCheck && await latestPhoto(job, "vin"); // the photo's there, it just never got matched
  if (!waiting && !(await retake(job, "vin"))) return false;
  job.vinCheck = null; await DB.put("jobs", job); // the old check was for the old photo
  while (!job.vin && job.gear) { // a serial number has nothing in it to check itself by, so they look at it and say yes
    busy("Reading the number…");
    const photo = await latestPhoto(job, "vin"), o = await OCR.read(photo, VIN_CHARS + "/-.: ", t => !!C.findSerial(t));
    unbusy();
    const guess = (o.ok ? C.findSerial(o.text) : "") || "", near = await closeUp(photo);
    const r = guess
      ? await pop({ title: "Is this the serial number?", text: `We read it off your photo. Make sure it isn't the model number.${bigVin(guess)}${near}`, buttons: [{ text: "Yes, that's it", cls: "gold", value: "yes" }, { text: "Fix it", cls: "ghost", value: "type" }, { text: "Take the photo again", cls: "ghost", value: "retake" }, { text: "Not now", cls: "ghost", value: "" }] })
      : await pop({ title: "We couldn't read the number", text: `${o.ok ? "Get close or pinch to zoom until the number fills the box, turn the light on if it's dark, and hold still." : "The reader needs signal the first time."}${near}`, buttons: [{ text: "Take the photo again", cls: "gold", value: "retake" }, { text: "Type it in", cls: "ghost", value: "type" }, { text: "Not now", cls: "ghost", value: "" }] });
    if (!r.value) return false;
    if (r.value === "yes") await setSerial(job, guess);
    else if (r.value === "retake") await retake(job, "vin");
    else await typeSerial(job, guess, "Type it just like it is on the sticker.");
  }
  if (!job.vin) {
    let vin = "", read = false;
    while (!vin) {
      busy("Reading the VIN…");
      const photo = await latestPhoto(job, "vin"), got = await readVin(photo);
      unbusy();
      const near = await closeUp(photo, true);
      const r = got.sure
        ? await pop({ title: "Is this your VIN?", text: `We read it off your photo.${bigVin(got.vin)}${near}`, buttons: [{ text: "Yes, that's it", cls: "gold", value: "yes" }, { text: "Take the photo again", cls: "ghost", value: "retake" }, { text: "Not now", cls: "ghost", value: "" }] })
        : await pop({ title: "We couldn't read the VIN", text: `${got.ran ? "Get close or pinch to zoom until the VIN is easy to read, turn the light on if it's dark, and hold still." : "The reader needs signal the first time."}${near}`, buttons: [{ text: "Take the photo again", cls: "gold", value: "retake" }, { text: "Type it in", cls: "ghost", value: "type" }, { text: "Not now", cls: "ghost", value: "" }] });
      if (!r.value) return false;
      if (r.value === "yes") { vin = got.vin; read = true; }
      else if (r.value === "retake") await retake(job, "vin");
      else vin = await typeVin(got.vin, "The 17 letters and numbers from the sticker.", "Go back");
    }
    job.vin = vin;
    if (mine >= 0 && !cars().some(c => c && c.vin === vin)) { setCar(mine, { ...cars()[mine], vin }); Sync.touched(); } // so nobody types it twice
    if (read) job.vinCheck = "verified"; // the app read this VIN off this photo
    await DB.put("jobs", job);
    if (read) return true;
  }
  job.vinCheck = await vinWithCheck(job);
  await DB.put("jobs", job);
  return true;
}
// The ending miles, any time before the job is finished. again = a new photo even if there is one.
async function takeEnd(job, again) {
  if (again || !(await latestPhoto(job, "odo_end"))) {
    if (!(await retake(job, "odo_end"))) return false;
    job.endMiles = null; job.endCheck = null; await DB.put("jobs", job);
  }
  const m = await milesWithCheck(job, "odo_end", "Ending miles", job.startMiles, "This job started at");
  job.endMiles = m.miles; job.endCheck = m.check;
  await DB.put("jobs", job);
  return true;
}

// Photos taken with no signal get read later. Runs from the front screen, a job at a time, and never asks anything.
const LATER = [["startCheck", "odo_start", "startMiles"], ["endCheck", "odo_end", "endMiles"], ["vinCheck", "vin", "vin"]];
let checkingLater = false;
async function checkLater() {
  if (checkingLater || navigator.onLine === false) return;
  checkingLater = true;
  let changed = false;
  try {
    for (const job of await DB.all("jobs")) {
      for (const [field, kind, value] of LATER) {
        if (job[field] !== "unread") continue;
        const photo = await latestPhoto(job, kind);
        if (!photo) continue;
        const look = t => kind === "vin" ? (job.gear ? C.serialCheck : C.vinCheck)(t, job.vin, true) : C.odometerCheck(t, job[value], true, job.gear ? 2 : 3);
        const o = await OCR.read(photo, kind === "vin" ? VIN_CHARS : DIGITS, kind === "vin" || job.gear ? t => look(t).result === "match" : C.milesMatcher(job[value]));
        if (!o.ok) return; // still no signal
        const fresh = await DB.get("jobs", job.id);
        if (!fresh || fresh[field] !== "unread") continue;
        const saw = look(o.text).result;
        fresh[field] = saw === "match" ? "verified" : job.gear && kind === "vin" && saw === "noread" ? "photo" : "notverified"; // not readable isn't the same as wrong
        await DB.put("jobs", fresh); changed = true;
      }
    }
  } finally { checkingLater = false; if (changed && App.screen === "home" && $("pop").style.display !== "flex") App.home(); }
}

// Looks up year/make/model from a VIN (free government decoder). Needs signal; returns "" if not.
async function decodeVin(vin) {
  try {
    const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`);
    const x = ((await r.json()).Results || [])[0] || {};
    const make = String(x.Make || "").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()); // ACURA → Acura (model stays: MDX)
    return [x.ModelYear, make, x.Model, x.Trim].filter(Boolean).join(" ");
  } catch (e) { return ""; }
}

const CHECK_TXT = {
  verified: ["ok", "✓ read from the photo"],
  unread: ["dim", "– not checked (no signal for the reader)"],
  photo: ["ok", "✓ in the photo, zoom in to read it"],
  notverified: ["warn", "⚠ not verified by the photo"],
};
// 12/26 (Tom): a check box next to everything the job calls for, so you can see what's done and what isn't
const tick = (done, name, word, go) => `<${go ? `button type="button" onclick="${go}"` : "div"} class="tick ${done ? "done" : "todo"}"><i>${done ? "&#10003;" : ""}</i><span>${esc(name)}${word ? `<small>${esc(word)}</small>` : ""}</span></${go ? "button" : "div"}>`;
// The address is only "confirmed" by photos taken there with the GPS on. Typed in with no GPS says so.
function placeInfo(j, photos) {
  if (!j.any || !j.place) return null;
  const all = photos.filter(p => p.kind !== "video").length, here = photos.filter(p => p.here).length;
  return { place: j.place, ok: here > 0, word: here ? `Confirmed by the GPS on ${here} of ${all} photo${all === 1 ? "" : "s"}` : j.spot ? "The GPS hasn't confirmed it on a photo yet" : "Typed in, not confirmed by the GPS" };
}
// 12/26 (Tom): the facts of the job with a check mark by each one: when, how long, where, then the photos
function confirmed(j, s, photos, span) {
  if (j.shop) return shopTicks(j, s);
  const at = placeInfo(j, photos), time = j.closedAt ? J.timeCheck(j.title, J.workSpan(photos.concat(j.away || []))) : null;
  return tick(true, `Started ${fmt(j.startedAt)}`)
    + (j.closedAt ? tick(true, `Finished ${fmt(j.closedAt)}`, [span && !time && `${span} from the before to the after photos`, s.days > 1 && `${s.days} days`].filter(Boolean).join(", ")) : tick(false, "Finished", "Not finished yet", `App.finish('${j.id}')`))
    + (time ? tick(time.ok, "Enough time to do the job", `${span} from the before to the after photos.${time.ok ? "" : ` We'd expect at least ${time.least} min.`}`) : "")
    + (at ? tick(at.ok, at.place, at.word) : "") + doneList(j, s);
}
// ---- 1/1/27 (Tom): Shop Verified ----
const dayOf = on => on ? new Date(on + "T12:00:00").toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" }) : "";
const sealBox = seal => `<div class="seal"><i aria-hidden="true">&#10003;</i><div><b>Shop Verified</b><span translate="no">${esc(seal.name)}</span><small translate="no">${esc([seal.kind, seal.town].filter(Boolean).join(", "))}</small></div></div>`;
// where the check is, in one sentence
function sealWord(seal) {
  if (!seal) return "We haven't asked the shop yet";
  const when = seal.sendAt ? new Date(seal.sendAt).toLocaleString([], { weekday: "long", hour: "numeric", minute: "2-digit" }) : "", called = seal.way === "call";
  return { yes: "The shop said yes, they did this job", no: "The shop said this wasn't their job", queued: called ? `They're closed right now. We'll call them ${when}` : `They're closed right now. We'll text them ${when}`,
    sent: called ? "We're calling them now" : "We texted them. Waiting for a yes", noanswer: "We called, and nobody pressed yes or no", failed: seal.why === "stop" ? "This shop asked us not to contact them" : "It didn't go through" }[seal.state] || "";
}
function shopTicks(j, s) {
  const seal = Sync.seal(j.id);
  return tick(s.n("receipt") > 0, "Invoice from the shop", s.n("receipt") ? "" : "Still needed") + tick(!!j.doneOn, "Date on the invoice", dayOf(j.doneOn))
    + (j.vin && !j.any ? tick(j.vinCheck === "verified", j.gear ? "Serial number is on the invoice" : "VIN is on the invoice", j.vinCheck === "verified" ? "" : "We couldn't find it in the picture") : "")
    + tick(!!seal && seal.state === "yes", seal && seal.state === "yes" ? `Verified by ${seal.name}` : "The shop said yes", seal && seal.state === "yes" ? fmtDate(seal.at) : sealWord(seal));
}
function doneList(j, s) {
  const checkOf = { odo_start: j.startCheck, odo_end: j.endCheck, vin: j.vinCheck };
  return ORDER.filter(k => needed(j, k) || s.n(k)).map(k => {
    const want = needed(j, k), done = want ? !s.missing.includes(k) : true, v = checkOf[k], again = done && v === "notverified";
    const word = again ? "Not verified by the photo" : !done ? "Still needed" : k === "receipt" && j.noParts && !s.n(k) ? "No parts bought" : v && CHECK_TXT[v] ? CHECK_TXT[v][1].replace(/^[✓–⚠]\s*/, "") : "";
    return tick(!again && done, nameOf(j, k), word, j.closedAt ? "" : `App.tap('${j.id}','${k}')`); // tap it on the list and go right there
  }).join("");
}
function mapBox(spot) {
  const at = encodeURIComponent(spot.replace(" ", ""));
  return `<div class="map"><span>No signal for the map. Tap to try Google Maps.</span>
    <iframe src="https://www.google.com/maps?q=${at}&z=17&output=embed" title="Map of this spot" loading="lazy" tabindex="-1"></iframe>
    <a href="https://www.google.com/maps?q=${at}" target="_blank" rel="noopener" aria-label="Open this spot in Google Maps"></a></div>`;
}
function checkLine(label, v) {
  if (!v || !CHECK_TXT[v]) return "";
  const [cls, txt] = CHECK_TXT[v];
  return `<div class="chk ${cls}">${esc(label)}: ${esc(txt)}</div>`;
}

// ---------------- screens ----------------
let deferredInstall = null;
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const FOOT = `<p class="foot"><a href="lookup.html">Look up a report</a><a href="privacy.html">Privacy</a><a href="delete.html">Delete my account</a><a href="mailto:ownfixapp@gmail.com">Email us</a></p>`;
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; if (App.screen === "home") App.home(); });

// 12/29 (a tester): "when I press the phone back button after viewing a pic, it closes the whole app." Now it closes what's on
// top (a pop-up, a picture, the camera), then goes back a screen. Only the front screen leaves the app.
const PhoneBack = {
  on: null, layers: ["pop", "view", "shot", "cam"], // top one first
  phone: /android/i.test(navigator.userAgent),
  top() { return this.layers.find(id => $(id).style.display === "flex") || (this.phone && App.screen !== "home" ? "screen" : ""); },
  press() {
    const top = this.top();
    if (top === "pop") { if (pop.no) pop.no(); }
    else if (top === "view") { const v = $("view").querySelector("video"); if (v) v.pause(); if (App.paper) App.closePaper(); else $("view").style.display = "none"; }
    else if (top === "shot") $("shotAgain").click();
    else if (top === "cam") $("camCancel").click();
    else if (top === "screen") App.back();
  },
  watch() {
    const need = !!this.top();
    if (window.CloseWatcher) {
      if (need && !this.on) { const w = this.on = new CloseWatcher(); w.onclose = () => { if (this.on !== w) return; this.on = null; this.press(); this.watch(); }; }
      else if (!need && this.on) { const w = this.on; this.on = null; w.destroy(); }
    } else if (this.phone && need && !(history.state && history.state.ownfix)) history.pushState({ ownfix: 1 }, ""); // older browsers
  },
  start() {
    const look = new MutationObserver(() => this.watch());
    for (const id of this.layers) look.observe($(id), { attributes: true, attributeFilter: ["style"] });
    addEventListener("popstate", () => { if (!window.CloseWatcher && this.top()) { this.press(); this.watch(); } });
  },
};

const App = {
  screen: "home", urls: [],
  clearUrls() { this.urls.forEach(u => URL.revokeObjectURL(u)); this.urls = []; },
  // which screen: the front gets the whole logo, the rest get the small one and Back
  go(screen) {
    this.screen = screen; this.clearUrls();
    document.body.classList.toggle("inner", screen !== "home");
    $("back").style.display = screen === "home" ? "none" : "block";
    PhoneBack.watch();
  },
  url(blob) { const u = URL.createObjectURL(blob); this.urls.push(u); return u; },

  // 12/26 (Tom): one place to find every job, under the thing it was done on
  async jobRow(j, named) {
    const ph = (await DB.photosFor(j.id)).sort((a, b) => a.takenAt - b.takenAt), s = status(j, ph), stills = ph.filter(p => p.kind !== "video");
    const thumb = stills.find(p => p.kind === "after") || stills.find(p => p.kind === "before") || stills[0], span = J.spanText(J.workSpan(ph.concat(j.away || [])));
    return `<button class="jobrow" onclick="App.job('${j.id}')">
        <div class="thumb">${thumb ? `<img src="${this.url(thumb.blob)}" alt="">` : "No photo"}</div>
        <div><b>${esc(j.title)}</b><small>${j.closedAt ? `${fmtDate(C.doneAt(j))}${span ? " &middot; " + span : ""}` : `Started ${fmtDate(j.startedAt)}`}</small>${named ? `<small>${esc(j.vehicle)}</small>` : ""}${s.pill}</div></button>`;
  },
  // on My jobs: the job, and under it a check box and its own Print button
  async jobLine(j, named) {
    return `<div class="jobline">${await this.jobRow(j, named)}${j.closedAt ? `<div class="jobdo"><label><input type="checkbox" class="jobcheck" value="${j.id}" onchange="App.checkJob(this.value, this)"><i></i><span class="pickword">Add to report</span></label><button class="btn navy" onclick="App.report(['${j.id}'])">Print or share</button></div>` : ""}</div>`;
  },
  async jobs() {
    this.go("jobs"); this.checked = new Set();
    const printAll = list => { const done = list.filter(j => j.closedAt); return done.length > 1 ? `<button class="btn ghost" onclick="App.report([${done.map(j => `'${j.id}'`).join()}])">Print or share all ${done.length}</button>` : ""; };
    const all = (await DB.all("jobs")).sort((a, b) => (b.closedAt || b.startedAt) - (a.closedAt || a.startedAt)), mine = cars().filter(Boolean);
    let h = `<h1 class="head">My jobs</h1>`;
    if (!all.length) h += `<p class="note">No jobs yet. They show up here as soon as you start one.</p>`;
    for (const c of mine) {
      const list = all.filter(j => C.sameCar(j, c));
      h += `<h2 class="head">${esc(c.name)}</h2>`;
      if (!list.length) h += `<p class="note">No jobs yet.</p>`;
      h += printAll(list);
      for (const j of list) h += await this.jobLine(j);
    }
    const old = all.filter(j => !mine.some(c => C.sameCar(j, c)));
    if (old.length) { h += `<h2 class="head">Other things you worked on</h2>`; h += printAll(old); for (const j of old) h += await this.jobLine(j, true); }
    $("main").innerHTML = h + `<div class="stick" id="jobBar" style="display:none"><button class="btn gold" onclick="App.printChecked()"></button></div>`;
    scrollTo(0, 0);
  },

  back() { return this.screen === "share" ? this.shareBack() : this.screen === "saleequip" ? this.equipDone() : this.screen === "saleform" && (Sales.get(vehicle()) || {}).code ? this.sell() : this.screen === "report" ? (this.rep && this.rep.sharing ? this.record(true) : this.jobs()) : this.screen === "pick" ? this.startNew() : this.screen === "shop" ? this.job(this.onJob) : this.home(); }, // from a report, back to where he picked the jobs
  async home() {
    this.go("home"); this.then = false;
    const v = vehicle();
    const every = (await DB.all("jobs")).sort((a, b) => b.startedAt - a.startedAt);
    // 12/26 (Tom): pick the house and it's only the house. Every job is under See all my jobs.
    const old = every.filter(j => !cars().some(c => c && C.sameCar(j, c)));
    const jobs = !v ? old : every.filter(j => C.sameCar(j, v)), going = v && jobs.find(j => !j.closedAt);
    if (!v && !jobs.length && !installed() && !Sync.on() && !localStorage.getItem("tw_hello")) return this.hello();
    let h = "";
    // 1/1/27 (Tom, on his tablet): "I can't log into my account so I can pull up my car." It was a little link at the bottom.
    if (!Sync.on() || Sync.S.problem === "signin") h += `<button class="btn navy" onclick="App.signIn('login')">Log in</button>`;
    if (deferredInstall) h += `<button class="btn ghost" onclick="App.install()">Install OwnFix on this phone or tablet</button>`;
    const all = cars(), many = all.filter(Boolean).length > 1;
    if (many) h += `<div class="cars" role="group" aria-label="Which vehicle">${all.map((c, n) => c ? `<button aria-pressed="${n === carOn()}" onclick="App.pickCar(${n})">${esc(c.name)}</button>` : "").join("")}</div>`;
    if (v) {
      const pic = await DB.get("photos", carPhotoId()), at = C.lastKnownMiles(jobs, v);
      h += `<div class="card car"><button class="carpic" onclick="App.carPhoto()" aria-label="${pic ? "Change the photo of your vehicle" : "Add a photo of your vehicle"}">${pic ? `<img src="${this.url(pic.blob)}" alt="">`
          : `<svg width="38" height="31" viewBox="0 0 34 28" fill="none" stroke="#fff" stroke-width="2.2" aria-hidden="true"><path d="M3 7h7l3-4h8l3 4h7v18H3z"/><circle cx="17" cy="15.5" r="5.5"/></svg>Add a photo${v.any ? (/\b(house|home)\b/i.test(v.name) ? " of your house" : "") : ` of your ${v.gear ? "machine" : "vehicle"}`}`}</button>
        <div class="carname">${esc(v.name)}</div>
        <div class="carsub">${at != null ? (v.gear ? hours(at) : miles(at).replace(" mi", " miles")) + " &middot;" : ""}<button class="link" onclick="App.editVehicle()">Change</button> &middot; <button class="link" onclick="App.dropCar(carOn())">Delete</button></div></div>
        ${!isFull() ? `<button class="link addcar" onclick="App.editVehicle(true)">+ Add something else you fix</button>` : Buy.on() && carRoom() < CAR_MAX ? `<button class="link addcar" onclick="App.moreRoom()">+ Add another one, $5</button>` : ""}
        ${going ? `<button class="btn gold go" onclick="App.job('${going.id}')">Keep going<small>${esc(going.title)}</small></button><button class="btn ghost" onclick="App.startNew()">Start a different job</button>` : `<button class="btn gold go" onclick="App.startNew()">Start a new job</button>`}
        ${every.length ? `<button class="btn navy" onclick="App.jobs()">See all my jobs${every.length > 1 ? ` (${every.length})` : ""}</button>` : ""}`;
    } else h += `<div class="card"><h2>What do you fix?</h2><p class="note">Your car, truck, motorcycle, mower, tractor, equipment, even your house. Add it first.</p><button class="btn gold" onclick="App.editVehicle()">Add it</button></div>`;
    if (jobs.length) {
      const rows = [];
      let shots = 0, gold = 0;
      for (const j of jobs) {
        const ph = (await DB.photosFor(j.id)).sort((a, b) => a.takenAt - b.takenAt), s = status(j, ph);
        const stills = ph.filter(p => p.kind !== "video");
        shots += stills.length;
        if (s.gold) gold++;
        rows.push({ j, s, span: J.spanText(J.workSpan(ph.concat(j.away || []))), thumb: stills.find(p => p.kind === "after") || stills.find(p => p.kind === "before") || stills[0] });
      }
      const done = jobs.filter(j => j.closedAt).length;
      const gauge = (n, label) => {
        const a = Math.PI * (1 - J.gaugeFill(n)), x = (40 + 32 * Math.cos(a)).toFixed(1), y = (40 - 32 * Math.sin(a)).toFixed(1);
        return `<div class="gauge"><svg viewBox="0 0 80 46" fill="none" stroke-width="7" stroke-linecap="round" aria-hidden="true"><path stroke="#d9e0ee" d="M8 40a32 32 0 0 1 64 0"/>${n ? `<path stroke="#c8102e" d="M8 40A32 32 0 0 1 ${x} ${y}"/>` : ""}</svg><b>${n.toLocaleString()}</b><span>${label}</span></div>`;
      };
      // 12/29 (a tester): "I did 3 jobs but it only lists 1"
      if (v && every.length > jobs.length) h += `<p class="note onlythis">Just for <b>${esc(v.name)}</b>. Your other jobs are under See all my jobs.</p>`;
      h += `<div class="gauges">${gauge(done, done === 1 ? "Job done" : "Jobs done")}${gauge(shots, shots === 1 ? "Photo" : "Photos")}${gauge(gold, gold === 1 ? "Gold record" : "Gold records")}</div>`;
      const show = rows.slice(0, 5);
      h += `<h2 class="head">Recent jobs</h2>` + show.map(({ j, s, span, thumb }) => `<button class="jobrow" onclick="App.job('${j.id}')">
        <div class="thumb">${thumb ? `<img src="${this.url(thumb.blob)}" alt="">` : "No photo"}</div>
        <div><b>${esc(j.title)}</b><small>${j.closedAt ? `${fmtDate(C.doneAt(j))}${span ? " &middot; " + span : ""}` : `Started ${fmtDate(j.startedAt)}`}</small>${!v ? `<small>${esc(j.vehicle)}</small>` : ""}${s.pill}</div></button>`).join("");
      if (v && jobs.some(j => j.closedAt && C.sameCar(j, v))) h += (Buy.on() && (!v.any || v.other) ? `<button class="btn navy" onclick="App.sell()">For Sale Package</button>` : "") + `<button class="btn ghost" onclick="App.record()">OwnFix Report (for selling)</button>`;
      if (v && !v.gear && v.vin && (Sync.on() || Sync.S.ready) && jobs.some(j => j.closedAt && j.vin === v.vin)) h += this.lookupSwitch(v.vin);
    } else {
      h += `<h2 class="head">How it works</h2>` + [["Take a before photo", "It's stamped with the date and time."], ["Do the work", "Add your parts, tools and receipts."], ["Take an after photo", "Finish the job and your record is locked."]]
        .map(([t, s], i) => `<div class="step"><i>${i + 1}</i><div><b>${t}</b><small>${s}</small></div></div>`).join("");
    }
    h += `<div id="online">${await this.onlineCard(every)}</div>`;
    if (!Sync.on()) h += `<button class="link" onclick="App.newPhone()">Got a new phone or tablet? Bring your records over.</button>`;
    h += FOOT;
    $("main").innerHTML = h;
    scrollTo(0, 0);
    Sync.soon(1500);
    setTimeout(checkLater, 1200);
  },

  // What somebody sees when they scan the shirt: what it is, before anything asks for their car.
  hello() {
    $("main").innerHTML = `<div class="hello"><p>Engine blew.</p><p>Warranty said</p><b>Prove it.</b><p class="q">Could you?</p></div>
      <p class="say">You can do your own work and still keep your warranty. But if you can't prove it, they can turn you down. OwnFix keeps the proof.</p>
      <div class="who">${[["Doing your own work?", "Keep your own proof. If your engine blows and you can't prove the oil changes, don't count on the warranty company to pay. They'll be looking for a reason not to."], ["Selling your car?", "A history report may not show the work you did at home. Your OwnFix Report does, and that can help you get a better price."]]
        .map(([t, x]) => `<div><b>${t}</b><small>${x}</small></div>`).join("")}</div>
      ${deferredInstall ? `<button class="btn gold" onclick="App.install()">Put OwnFix on my phone or tablet</button><button class="btn ghost" onclick="App.start()">Try it here first</button>` : `<button class="btn gold" onclick="App.start()">Get started</button>`}
      <button class="btn navy" onclick="App.signIn('login')">Log in</button>
      <h2 class="head">What it saves on every job</h2>
      ${[["Your miles, before and after", "The app reads them right off your dash."], ["Your VIN", "So nobody can say it was a different car."], ["Photos with the date and time", "Taken in the app and locked when you finish."], ["Your receipts and part numbers", "Right there with the job."]]
        .map(([t, x], i) => `<div class="step"><i>${i + 1}</i><div><b>${t}</b><small>${x}</small></div></div>`).join("")}
      ${/iPhone|iPad/.test(navigator.userAgent) ? `<p class="note">On an iPhone, open this in Safari, tap Share, then Add to Home Screen.</p>` : ""}
      <p class="note">Every warranty is different. Check what yours asks for.</p>
      ${FOOT}`;
    scrollTo(0, 0);
  },
  start() { localStorage.setItem("tw_hello", "1"); this.home(); },

  // ---- online records (12/24, Tom) ----
  async onlineCard(jobs) {
    const lastBackup = Number(localStorage.getItem("tw_backup") || 0);
    const behind = jobs.filter(j => (j.closedAt || j.startedAt) > lastBackup).length;
    if (Sync.on()) {
      const [cls, line] = await this.onlineLine(jobs);
      return `<div class="card"><h2>Online records</h2><p class="note ${cls}" role="status">${line}</p>
        ${Sync.S.problem === "signin" ? `<button class="btn gold" onclick="App.signIn('login')">Log in again</button>` : ""}
        <button class="btn ghost" onclick="App.account()">My account</button></div>`;
    }
    if (Sync.S.ready) return `<div class="card"><h2>Keep your records online</h2>
      <p class="note">${jobs.length ? `<span class="warnline">Your records are only on this phone or tablet.</span> ` : ""}Lose the phone, keep the proof. Make an account and every job saves to it. Only you can see it.</p>
      <button class="btn ghost" onclick="App.signIn()">Turn on online records</button>
      ${jobs.length ? `<button class="link" onclick="App.backup()">Or save a copy to a file</button>` : ""}</div>`;
    // 12/24 (Tom): a brand-new user has nothing to back up, so nothing shows until there are jobs
    return jobs.length ? `<div class="card"><h2>Save a copy of your records</h2>
      <p class="note">${behind ? `<span class="warnline">${lastBackup ? `${behind} job${behind > 1 ? "s" : ""} not saved since ${fmtDate(lastBackup)}.` : "No copy saved yet."}</span> Your records are only on this phone or tablet.` : `Copy saved ${fmtDate(lastBackup)}.`}</p>
      <button class="btn ghost" onclick="App.backup()">Save a copy</button></div>` : "";
  },
  async onlineLine(jobs) {
    const S = Sync.S;
    if (S.problem === "signin") return ["warnline", "You've been logged out, so new jobs aren't saving online."];
    if (S.busy) return ["", S.left > 1 ? `Saving online. ${S.left} jobs to check.` : "Saving online."];
    let not = 0;
    for (const j of jobs) if (!(await Sync.isSaved(j))) not++;
    if (S.problem === "offline") return ["", not ? `No signal. ${not} job${not > 1 ? "s" : ""} will save online when it's back.` : "No signal right now. Everything was already saved online."];
    if (S.problem) return ["warnline", esc(S.problem)];
    return not ? ["", `${not} job${not > 1 ? "s" : ""} waiting to save online.`] : ["okline", jobs.length ? "&#10003; Every job is saved online." : "&#10003; It's on. Your jobs will save here as you do them."];
  },
  drawing: 0,
  async onlineChanged() {
    // jobs came down from the account: show them, but never yank somebody out of what they're doing
    if (!Sync.S.busy && Sync.S.brought && this.screen === "home" && $("pop").style.display !== "flex") { Sync.S.brought = 0; return this.home(); }
    const turn = ++this.drawing, spot = $("online");
    if (!spot) return;
    const html = this.screen === "account" ? await this.accountCard(await DB.all("jobs")) : await this.onlineCard(await DB.all("jobs"));
    if (turn === this.drawing && $("online") === spot) spot.innerHTML = html;
  },

  // 1/1/27 (Tom): "We should just have an email and password for them to log in." The code only comes when they make or change a password,
  // because that's what proves the email is theirs. how: "login", "new", or "forgot" (that's also how a password gets changed)
  async signIn(how) {
    const jobs = await DB.all("jobs"), was = localStorage.getItem("tw_email") || "";
    let email = was, password = "", note = "", step = how || (was ? "login" : "new");
    const WHAT = {
      login: { title: "Log in", text: "", label: "Password", fill: "current-password", go: "Log in", more: [["Forgot my password", "forgot"], ["Make a new account", "new"]] },
      new: { title: "Make your account", text: "Your records are private. Videos stay on this phone or tablet.", label: "Make up a password (8 or more characters)", fill: "new-password", go: "Next", more: [["I already have an account", "login"]] },
      forgot: { title: "Make a new password", text: "Never made one? This is the place. Your jobs stay right where they are.", label: "New password (8 or more characters)", fill: "new-password", go: "Next", more: [["Back to log in", "login"]] },
    };
    const ask = w => {
      let mail, word, say;
      return pop({ title: w.title, text: w.text,
        body: `<form id="logForm" class="logform"><label for="logMail">Email</label><input id="logMail" name="username" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="you@example.com" value="${esc(email)}">
          <label for="logWord">${w.label}</label><div class="logword"><input id="logWord" name="password" type="password" autocomplete="${w.fill}" autocapitalize="none" spellcheck="false" maxlength="200"><span role="button" tabindex="0" id="logShow" aria-pressed="false">Show</span></div>
          <p class="warnline" id="logSay" role="alert">${esc(note)}</p><input type="submit" hidden></form>`,
        ready: box => {
          mail = box.querySelector("#logMail"); word = box.querySelector("#logWord"); say = box.querySelector("#logSay");
          if (step !== "login" || password) word.value = password;
          const show = box.querySelector("#logShow"), flip = () => { const on = word.type === "password"; word.type = on ? "text" : "password"; show.textContent = on ? "Hide" : "Show"; show.setAttribute("aria-pressed", on); };
          show.onclick = flip; show.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } };
          box.querySelector("#logForm").onsubmit = e => { e.preventDefault(); box.querySelector(".btn.gold").click(); };
          mail.oninput = word.oninput = () => { say.textContent = ""; };
          setTimeout(() => (mail.value ? word : mail).focus(), 50);
        },
        buttons: [{ text: w.go, cls: "gold", value: "go", check: () => {
          email = mail.value.trim().toLowerCase(); password = word.value;
          const wrong = !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(email) ? "Check the email address." : !password ? "Type your password." : step !== "login" && [...password].length < 8 ? "Use at least 8 characters for your password." : "";
          say.textContent = wrong; if (wrong) (wrong === "Check the email address." ? mail : word).focus();
          return !wrong;
        } }, ...w.more.map(([text, value]) => ({ text, cls: "ghost", value })), { text: "Cancel", cls: "ghost", value: false }] }).then(a => { if (a.value && a.value !== "go") email = mail.value.trim().toLowerCase(); return a; });
    };
    const finish = async r => {
      const same = Sync.on() && was === r.email;
      localStorage.setItem("tw_email", r.email); localStorage.setItem("tw_hello", "1");
      // the phone offers to remember it, so next time it's one tap
      try { if (window.PasswordCredential) navigator.credentials.store(new PasswordCredential({ id: r.email, password })).catch(() => {}); } catch (e) {}
      if (same) Sync.again(r); else Sync.begin(r);
      $("popBox").innerHTML = "";
      await this.home();
      return true;
    };
    while (true) {
      const a = await ask(WHAT[step]);
      note = "";
      if (!a.value) { $("popBox").innerHTML = ""; return false; }
      if (a.value !== "go") { step = a.value; password = ""; continue; }
      if (was && was !== email && jobs.length) {
        const ok = await pop({ title: "Different email", text: `The ${jobs.length} job${jobs.length > 1 ? "s" : ""} on this phone or tablet will be added to <b>${esc(email)}</b>.<br><br>Last time it was ${esc(was)}.`,
          buttons: [{ text: "Use a different email", cls: "gold", value: false }, { text: "Yes, add them", cls: "ghost", value: true }] });
        if (!ok.value) continue;
      }
      if (step === "login") {
        busy("Logging in…");
        try { const r = await Sync.logIn(email, password); unbusy(); return finish(r); } catch (e) { unbusy(); note = e.message; password = ""; continue; }
      }
      busy("Sending your code…");
      try { await Sync.askCode(email); } catch (e) { unbusy(); note = e.message; continue; }
      unbusy();
      let line = `We sent it to <b>${esc(email)}</b>. If you don't see it, check your spam folder.<br><br>It's just this once, to make sure the email is yours.`;
      while (true) {
        const c = await pop({ title: "Type the code", text: line, input: { type: "text", mode: "numeric", placeholder: "6-digit code" },
          buttons: [{ text: "Log in", cls: "gold", value: "go" }, { text: "Send a new code", cls: "ghost", value: "again" }, { text: "Cancel", cls: "ghost", value: false }] });
        if (!c.value) return false;
        if (c.value === "again") { note = "We'll send a new code."; break; }
        busy("Logging in…");
        try { const r = await Sync.verify(email, c.input, password); unbusy(); return finish(r); } catch (e) { unbusy(); line = `<span class="warnline">${esc(e.message)}</span>`; }
      }
    }
  },
  async newPhone() {
    if (!Sync.S.ready) return this.restore();
    const r = await pop({ title: "Bring your records over", text: "Log in with the same email and your jobs come right over.",
      buttons: [{ text: "Log in", cls: "gold", value: "in" }, { text: "Use a saved copy (file)", cls: "ghost", value: "file" }, { text: "Cancel", cls: "ghost", value: false }] });
    if (r.value === "in") return this.signIn("login");
    if (r.value === "file") return this.restore();
  },
  async accountCard(jobs) {
    const s = Sync.state(); if (!s) return "";
    const [cls, line] = await this.onlineLine(jobs);
    return `<h2>Online records</h2><p style="margin:0 0 8px;overflow-wrap:anywhere"><b>${esc(s.email)}</b></p><p class="note ${cls}" role="status">${line}</p>`;
  },
  async account() {
    if (!Sync.on()) return this.home();
    this.go("account");
    $("main").innerHTML = `<div class="card" id="online">${await this.accountCard(await DB.all("jobs"))}</div>
      <div class="card"><h2>What gets saved</h2><p class="note" style="margin:0">Your vehicle, your jobs and your photos. Only you can see them, unless you turn on the VIN lookup or give somebody a share code. The VIN lookup never shows your photos. Videos stay on this phone unless you put them on a share code. The app never asks where you are.</p></div>
      ${((Sync.state() || {}).shared || []).length ? `<div class="card"><h2>VIN lookup</h2><p class="note" style="margin:0">Anybody with one of these VINs can see its finished jobs.</p>${Sync.state().shared.map(vin => this.lookupSwitch(vin, true)).join("")}</div>` : ""}
      ${Sync.codes().length ? `<div class="card"><h2>Share codes</h2><p class="note" style="margin:0">Anybody with one of these can see that report.</p>${Sync.codes().map(c => `<div class="codeline"><button class="link" onclick="App.showCode('${c.code}')">${spaced(c.code)}</button><small>${esc(c.thing)}<br>${c.jobs} job${c.jobs === 1 ? "" : "s"}, made ${fmtDate(c.madeAt)}${c.address ? ". Shows the address" : ""}</small><button class="btn ghost" onclick="App.endCode('${c.code}')">Turn it off</button></div>`).join("")}</div>` : ""}
      <button class="btn gold" onclick="Sync.now()">Save now</button>
      <button class="btn ghost" onclick="App.backup()">Save a copy to a file</button>
      <button class="btn ghost" onclick="App.signIn('forgot')">Change my password</button>
      <button class="btn ghost" onclick="App.signOut()">Log out</button>
      <button class="btn danger" onclick="App.deleteOnline()">Delete my online records</button>`;
    scrollTo(0, 0);
  },
  // 12/27 (Tom): the VIN lookup. Off until the owner turns it on, for one VIN at a time.
  lookupSwitch(vin, named) { const on = Sync.shares(vin); return `<button class="switch ${on ? "on" : ""}" role="switch" aria-checked="${on}" style="margin-bottom:12px" onclick="App.flipLookup('${esc(vin)}')"><b${named ? ' style="font-size:15px;overflow-wrap:anywhere"' : ""}>${named ? esc(vin) : "VIN lookup"}</b><span>${on ? "On" : "Off"}</span><i></i></button>`; },
  async flipLookup(vin) {
    const from = this.screen, on = Sync.shares(vin), back = () => from === "account" ? this.account() : this.home();
    if (!Sync.on()) {
      const r = await pop({ title: "Log in first", text: "The VIN lookup shows the jobs you've saved online, so it needs online records turned on.", buttons: [{ text: "Log in or make an account", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
      if (r.value) await this.signIn();
      return;
    }
    const r = on
      ? await pop({ title: "Turn off the VIN lookup?", text: `Nobody will be able to look up this VIN anymore.${bigVin(vin)}`, buttons: [{ text: "Turn it off", cls: "gold", value: true }, { text: "Leave it on", cls: "ghost", value: false }] })
      : await pop({ title: "Turn on the VIN lookup?", text: `Anybody who types in this VIN at ownfixapp.com/lookup.html will see its finished jobs.${bigVin(vin)}<b>They see:</b> the job names, dates, miles and check marks.<br><br><b>They never see:</b> your name, email, address, notes, photos or receipts.<br><br>It stays on until you turn it off.`,
        buttons: [{ text: "Turn it on", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
    if (!r.value) return;
    busy("One second…");
    let out;
    try { if (!on) await Sync.now(); out = await Sync.share(vin, !on); } catch (e) { unbusy(); await pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal to change this." : e.message) }); return; }
    unbusy(); await back();
    if (!on) await pop({ title: "The VIN lookup is on", text: out.jobs ? `<b>${out.jobs} finished job${out.jobs > 1 ? "s" : ""}</b> will show for this VIN.` : "Nothing shows yet. A job only shows once it's finished, saved online, and its VIN photo matched." });
  },
  async signOut() {
    const r = await pop({ title: "Log out?", text: "Your records stay on this phone or tablet and online. New jobs won't save online until you log back in.",
      buttons: [{ text: "Log out", cls: "gold", value: true }, { text: "Stay logged in", cls: "ghost", value: false }] });
    if (!r.value) return;
    await Sync.signOut();
    this.home();
  },
  async deleteOnline() {
    const r = await pop({ title: "Delete your online records?", text: "Everything you saved online is erased and your account is closed. This can't be undone.<br><br>What's on this phone stays on this phone.",
      buttons: [{ text: "Keep them", cls: "gold", value: false }, { text: "Delete everything online", cls: "danger", value: true }] });
    if (!r.value) return;
    busy("Deleting…");
    try { await Sync.deleteAccount(); unbusy(); await pop({ title: "Deleted", text: "Nothing of yours is online anymore." }); }
    catch (e) { unbusy(); await pop({ title: "Not deleted yet", text: esc(e.message) }); return; }
    this.home();
  },

  // 12/24: one file with every job, photo and video, to keep somewhere other than this phone.
  async backup() {
    const jobs = await DB.all("jobs");
    let photos = await DB.all("photos");
    const mb = list => Math.max(1, Math.round(list.reduce((sum, p) => sum + p.blob.size, 0) / 1048576));
    const clips = photos.filter(p => p.kind === "video");
    if (clips.length) {
      const r = await pop({ title: "Include videos?", text: `With videos it's about ${mb(photos)} MB. Photos only is about ${mb(photos.filter(p => p.kind !== "video"))} MB.`,
        buttons: [{ text: "Everything", cls: "gold", value: "all" }, { text: "Photos only", cls: "ghost", value: "photos" }, { text: "Cancel", cls: "ghost", value: false }] });
      if (!r.value) return;
      if (r.value === "photos") photos = photos.filter(p => p.kind !== "video");
    }
    const madeAt = Date.now();
    // the private location stays on this phone, so it isn't in the copy either
    const file = B.pack({ vehicle: cars()[0], vehicle2: cars()[1], more: cars().slice(2), jobs, photos: photos.filter(p => p.kind !== "sale").map(({ geo, ...p }) => p), madeAt });
    const a = document.createElement("a");
    a.href = this.url(file); a.download = `OwnFix Backup ${new Date(madeAt).toLocaleDateString("sv-SE")}.twbackup`;
    document.body.appendChild(a); a.click(); a.remove();
    const r = await pop({ title: "Copy saved", text: "It's in this phone's <b>Downloads</b>. Now send it somewhere else, like your email or your computer. If the phone is lost, a copy on the phone is lost too.",
      buttons: [{ text: "Got it", cls: "gold", value: true }, { text: "It didn't download", cls: "ghost", value: false }] });
    if (r.value) localStorage.setItem("tw_backup", String(madeAt));
    this.home();
  },

  restore() {
    const pick = document.createElement("input");
    pick.type = "file";
    pick.onchange = () => pick.files[0] && this.bringIn(pick.files[0]);
    pick.click();
  },
  // Jobs already on this phone are never touched. Every photo has to match the fingerprint it was
  // taken with, and the record says the job came from a backup.
  async bringIn(file) {
    busy("Checking the backup…");
    let added = 0, had = 0; const changed = [];
    try {
      const data = await B.open(file);
      const here = new Set((await DB.all("jobs")).map(j => j.id));
      for (const job of data.jobs) {
        if (here.has(job.id)) { had++; continue; }
        const photos = data.items.filter(item => item.jobId === job.id).map(data.photo);
        let ok = true;
        for (const p of photos) if (p.hash && (await sha256(p.blob)) !== p.hash) { ok = false; break; }
        if (!ok) { changed.push(job.title); continue; }
        for (const p of photos) await DB.put("photos", { ...p, blob: new Blob([await p.blob.arrayBuffer()], { type: p.blob.type }) });
        await DB.put("jobs", { ...job, restoredAt: Date.now() });
        added++;
      }
      if (!cars().some(Boolean)) for (const [n, c] of [data.vehicle, data.vehicle2, ...(data.more || [])].slice(0, CAR_MAX).entries()) {
        if (!c || !c.name) continue;
        setCar(n, { name: String(c.name), vin: String(c.vin || ""), ...Object.fromEntries(["gear", "any", "other", "noVin", "noMeter"].filter(k => c[k]).map(k => [k, true])), ...(c.any && c.place ? { place: String(c.place).slice(0, 80) } : {}), ...(c.any && c.spot ? { spot: true } : {}), ...(Array.isArray(c.was) && c.was.length ? { was: c.was.slice(-10).map(x => String(x).slice(0, 120)) } : {}) });
        const pic = data.items.find(item => item.id === CAR_PHOTOS[n]);
        if (pic) { const p = data.photo(pic); await DB.put("photos", { ...p, blob: new Blob([await p.blob.arrayBuffer()], { type: p.blob.type }) }); }
      }
      unbusy();
      await pop({ title: added ? "Records brought over" : "Nothing new", text: [
        added ? `${added} job${added > 1 ? "s" : ""} added.` : "", had ? `${had} already on this phone.` : "",
        changed.length ? `Left out because a photo was changed: ${changed.map(esc).join(", ")}.` : "", !added && !had && !changed.length ? "That backup has no jobs in it." : ""].filter(Boolean).join("<br>") });
    } catch (e) {
      unbusy();
      await pop({ title: "Couldn't bring it in", text: e.name === "QuotaExceededError" ? "This phone is out of room. Free up some space and try again." : esc(e.message) });
    }
    this.home();
  },

  // The picture on the front screen. 12/26 (Tom): it opens the camera, never the gallery.
  async carPhoto() {
    const id = carPhotoId(), v = vehicle();
    while (true) {
      const shot = await Cam.grab(v ? v.name : "Photo", "Pinch to zoom, tap to take it");
      if (!shot) return;
      if (!(await Cam.review({ blob: shot }, "Like how it looks?"))) continue;
      try {
        const img = await createImageBitmap(shot), c = document.createElement("canvas");
        const k = Math.min(1, 1200 / Math.max(img.width, img.height));
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
        await DB.put("photos", { id, jobId: id, kind: "vehicle", takenAt: Date.now(), blob });
      } catch (e) { await pop({ title: "Couldn't save that picture", text: "Try it again." }); continue; }
      return this.home();
    }
  },

  async install() { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; this.home(); },

  pickCar(n) { localStorage.setItem("tw_car", String(n)); if (this.then) { this.then = false; return this.newJob(); } this.home(); },
  async editVehicle(second, kind) {
    if (second && isFull()) return; // never write over one that is there
    const n = second ? cars().findIndex(c => !c) : carOn(), v = (!second && cars()[n]) || {}, other = otherCars(n);
    if (!v.name) { // 12/26 (Tom): not just cars and trucks
      const what = kind ? { value: kind } : await pop({ title: "What are you adding?", text: "If you drive it on the road, pick the first one.", buttons: [{ text: "Car, truck, motorcycle or motorhome", cls: "gold", value: "car" }, { text: "Mower, tractor or equipment", cls: "gold", value: "gear" }, { text: "My house", cls: "gold", value: "any" }, { text: "Anything else", cls: "gold", value: "other" }, { text: "Cancel", cls: "ghost", value: false }] });
      if (!what.value) return;
      if (what.value !== "car") return this.editGear(n, { ...v, any: what.value === "any" || what.value === "other", other: what.value === "other" }, other);
    } else if (v.gear) return this.editGear(n, v, other);
    // 12/29 (Tom): "It should just automatically go to a place where I can pick the year, make, model. Then on the next page, you can ask for a VIN."
    const a = await askYearMakeModel(v.name || "", v.name ? [{ text: "Delete this vehicle", cls: "danger", value: "off" }] : []);
    if (a.value === "off") return this.dropCar(n);
    if (!a.value || !a.name) return;
    const twin = !v.name && other.find(c => alike({ name: a.name }, c));
    if (twin) {
      const r = await pop({ title: "You already have that one", text: `<b style="font-size:21px">${esc(twin.name)}</b><br>is already on this phone.`,
        buttons: [{ text: "Use that one", cls: "gold", value: "same" }, { text: "It's a second one just like it", cls: "ghost", value: "new" }, { text: "Cancel", cls: "ghost", value: "" }] });
      if (r.value === "same") return this.pickCar(cars().findIndex(c => c && C.keyOf(c) === C.keyOf(twin)));
      if (!r.value) return;
    }
    let vin = v.vin || "";
    const how = await pop({ title: v.vin ? "Your VIN" : "Add the VIN?", text: `${v.vin ? bigVin(v.vin) : ""}You only need it for jobs you want <b>verified</b>, like for a warranty or if you might sell it. It's on the driver's door sticker, or the frame by the handlebars on a motorcycle.<br><br>A scanned VIN goes to the U.S. government's free vehicle lookup.`,
      buttons: [...(v.vin ? [{ text: "Keep this VIN", cls: "gold", value: "skip" }] : []), { text: "Take a picture of the VIN", cls: v.vin ? "navy" : "gold", value: "scan" }, { text: "Type it in", cls: "navy", value: "type" }, ...(v.vin ? [] : [{ text: "Skip the VIN", cls: "ghost", value: "skip" }]), { text: "Cancel", cls: "ghost", value: false }] });
    if (!how.value) return;
    if (how.value === "scan") {
      while (true) {
        const blob = await Cam.grab("VIN sticker");
        if (!blob) return;
        busy("Reading the VIN…");
        const got = await readVin(blob), same = v.name && (!v.vin || v.vin === got.vin), found = got.sure ? (same ? a.name : await decodeVin(got.vin)) : "";
        unbusy();
        const r = got.sure
          ? await pop({ title: found ? "Is this it?" : "Is this your VIN?", text: `${found ? `<b style="font-size:21px">${esc(found)}</b>` : "We read it off your picture."}${bigVin(got.vin)}`, buttons: [{ text: "Yes, that's it", cls: "gold", value: "yes" }, { text: "Take the picture again", cls: "ghost", value: "again" }, { text: "Cancel", cls: "ghost", value: "" }] })
          : await pop({ title: "We couldn't read the VIN", text: got.ran ? "Get close or pinch to zoom until the VIN fills the screen, turn the light on if it's dark, and hold still." : "The reader needs signal the first time.", buttons: [{ text: "Take the picture again", cls: "gold", value: "again" }, { text: "Type it in", cls: "ghost", value: "type" }, { text: "Skip the VIN", cls: "ghost", value: "skip" }] });
        if (!r.value) return;
        if (r.value === "again") continue;
        if (r.value === "yes") return this.saveCar(n, v, other, { name: found || a.name, vin: got.vin });
        how.value = r.value;
        break;
      }
    }
    while (how.value === "type") {
      const b = await pop({ title: "VIN", text: "17 letters and numbers. It locks every verified job to this vehicle.", input: { placeholder: "VIN", value: vin },
        buttons: [{ text: "Save", cls: "gold", value: true }, { text: "Skip for now", cls: "ghost", value: "skip" }] });
      if (b.value === "skip") { vin = v.vin || ""; break; } // the job asks for it
      vin = (b.input || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!vin || C.vinCheckDigitOk(vin)) break;
      const r = await pop({ title: "Check the VIN", text: `${esc(vin)} doesn't look like a valid VIN (${vin.length} characters). VINs never use I, O or Q.`,
        buttons: [{ text: "Fix it", cls: "gold", value: false }, { text: "It's right, keep it", cls: "ghost", value: true }] });
      if (r.value) break;
    }
    return this.saveCar(n, v, other, { name: a.name, vin });
  },
  // 12/28 (Tom): "It could have 3 or 4 lawnmowers. How do you know which is which?" Jobs without a VIN or serial number go by the
  // name, so every thing gets its own. Same name as something else = ask, never mix them.
  async ownName(v, other, next) {
    const others = [].concat(other || []), full = !!this.noRoom && this.noRoom();
    const low = x => String(x || "").toLowerCase().trim(), names = c => c ? [c.name, ...(c.was || [])].map(low) : [];
    let fresh = false;
    if (v.was) next = { ...next, was: v.was };
    if (v.name && v.vin && v.vin === next.vin && low(v.name) !== low(next.name)) next = { ...next, was: [...new Set([...(v.was || []), v.name])].filter(x => low(x) !== low(next.name)).slice(-10) };
    // 12/29 (a tester): he changed the name to start on the next one, and the first one's job was left with nothing to belong to
    if (v.name && !v.vin && !next.vin && low(v.name) !== low(next.name)) {
      const had = (await DB.all("jobs")).filter(j => C.sameCar(j, v)).length;
      if (had) {
        const r = await pop({ title: "Same one, or a different one?", text: `<b>${esc(v.name)}</b> has ${had} job${had === 1 ? "" : "s"} on it.${full ? "<br><br>If it's a different one, this takes its place on the front screen. The jobs stay saved under See all my jobs." : ""}`,
          buttons: [{ text: "Same one, just a new name", cls: "gold", value: "same" }, { text: "It's a different one", cls: "ghost", value: "new" }, { text: "Cancel", cls: "ghost", value: "" }] });
        if (!r.value) return null;
        if (r.value === "same") next = { ...next, was: [...new Set([...(v.was || []), v.name])].filter(x => low(x) !== low(next.name)).slice(-10) };
        else { fresh = true; const { was, place, spot, at, found, ...clean } = next; next = { ...clean, fresh }; }
      }
    }
    while (true) {
      const twin = others.find(c => c.vin && next.vin && C.keyOf(c) === C.keyOf(next));
      if (twin) { await pop({ title: "You already have that one", text: `${esc(twin.name)} is already on this phone.` }); return null; }
      const taken = others.some(c => names(c).includes(low(next.name))) || (fresh && names(v).includes(low(next.name)));
      if (!taken) {
        if (v.name && low(v.name) === low(next.name)) return next; // its own name
        const old = (await DB.all("jobs")).filter(j => C.sameCar(j, { name: next.name, vin: next.vin }) && !(j.vin && j.vin === next.vin) && (fresh || !C.sameCar(j, v))).length;
        if (!old) return next;
        const r = await pop({ title: "Is this the same one?", text: `You already have ${old} job${old === 1 ? "" : "s"} saved under <b>${esc(next.name)}</b>.`,
          buttons: [{ text: "Yes, same one", cls: "gold", value: "same" }, { text: "No, it's a different one", cls: "ghost", value: "new" }, { text: "Cancel", cls: "ghost", value: "" }] });
        if (!r.value) return null;
        if (r.value === "same") return next;
      }
      const a = await pop({ title: "Give this one its own name", text: `${taken ? `You already have <b>${esc(next.name)}</b> on this phone. ` : ""}Add something so you can tell them apart, like the color or whose it is.`, input: { placeholder: `${next.name}, red`, value: next.name },
        buttons: [{ text: "Save", cls: "gold", value: true }, { text: "Cancel", cls: "ghost", value: false }] });
      if (!a.value || !a.input) return null;
      next = { ...next, name: a.input };
    }
  },
  async saveCar(n, v, other, next) {
    next = await this.ownName(v, other, next);
    if (!next) return;
    return this.putCar(n, v, other, next);
  },
  noRoom: () => isFull(),
  async putCar(n, v, other, { fresh, ...next }) {
    if (fresh && !isFull()) n = cars().findIndex(c => !c); // there's room for both
    // a different vehicle doesn't keep the old one's picture (fixing the name or adding the VIN does)
    else if (fresh || (v.name && v.name !== next.name && (v.vin || "") !== next.vin)) await DB.del("photos", CAR_PHOTOS[n]);
    if (v.name && !fresh) Sales.move(v, next); // a new name or a VIN: its for-sale page stays with it
    setCar(n, next); Sync.touched();
    this.pickCar(n);
  },
  async editGear(n, v, other) {
    const a = !v.name && !v.any ? await askGear() : await pop({ title: v.name ? "Change the name" : "What is it?", text: v.any ? "Anything you take care of." : "Make and kind, so a buyer knows what it is.", input: { placeholder: v.other ? "Living room air purifier" : v.any ? "My house" : "Craftsman riding mower", value: v.name || "" },
      buttons: [{ text: "Next", cls: "gold", value: true }, ...(v.name ? [{ text: "Delete this", cls: "danger", value: "off" }] : []), { text: "Cancel", cls: "ghost", value: false }] });
    if (a.value === "off") return this.dropCar(n);
    if (!a.value || !a.input) return;
    const h = v.any ? { value: "no" } : await pop({ title: "Does it have an hour meter?", text: "It shows how many hours the engine has run. Most riding mowers and tractors have one.",
      buttons: [{ text: "Yes", cls: "gold", value: "yes" }, { text: "No", cls: "ghost", value: "no" }] });
    const spot = v.any ? Object.fromEntries(["place", "spot", "at", "found"].filter(k => v[k]).map(k => [k, v[k]])) : {};
    let next = { name: a.input, vin: v.vin || "", gear: true, ...spot, ...(v.any ? { any: true } : {}), ...(v.other ? { other: true } : {}), ...(v.noVin || v.any ? { noVin: true } : {}), ...(h.value === "no" ? { noMeter: true } : {}) };
    next = await this.ownName(v, other, next);
    if (!next) return;
    return this.putCar(n, v, other, next);
  },
  // 12/26 (Tom): address and GPS live right on the job, on or off any time. What's picked carries over to the next job on the same house.
  whereCard(j) {
    const on = !!j.spot, at = on && j.at ? j.at.replace(" ", "") : "";
    return `<div class="card sec"><h3>Where you did the work</h3>
      <div class="note">Optional. Stamps the address on this job's photos. Anybody you share them with will see it.</div>
      <button class="switch${on ? " on" : ""}" role="switch" aria-checked="${on}" onclick="App.flipSpot('${j.id}')"><b>GPS</b><span>${on ? "On" : "Off"}</span><i></i></button>
      ${at ? mapBox(at) : ""}
      <label for="place" class="placel">${at && j.found ? "Is this the right address? Fix it if it isn't." : "Address"}</label>
      <input id="place" maxlength="80" autocomplete="street-address" placeholder="12 Main Street, Sanford, Maine" value="${esc(j.place || "")}">
      ${on ? `<button class="btn ghost" onclick="App.findMe('${j.id}')">Find my address again</button><div class="note">The map comes from Google and the address lookup from Google or OpenStreetMap, so they get the spot when you turn this on.</div>` : ""}</div>`;
  },
  askPhone() {
    return new Promise((yes, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(yes, no, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }) : no({ code: 0, message: "no location on this phone" }));
  },
  async findMe(id) {
    busy("Finding where you are…");
    try {
      const { latitude, longitude } = (await this.askPhone()).coords, j = await DB.get("jobs", id);
      let found = "";
      try {
        const r = await fetch(API + "/address", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: +latitude.toFixed(6), lng: +longitude.toFixed(6) }), signal: AbortSignal.timeout(20000) });
        if (r.ok) found = String((await r.json()).address || "");
      } catch (e) {} // no signal: they can type it
      await this.setWhere(id, { at: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`, found, ...(found && (!j.place || j.place === j.found) ? { place: found } : {}) });
      unbusy(); return true;
    } catch (e) {
      unbusy();
      const said = esc(String(e.message || "").slice(0, 120));
      await pop({ title: "The phone didn't give us a location", text: (e.code === 1 ? "It's blocked. Open your phone's <b>Settings</b>, then <b>Apps</b>, then <b>Chrome</b>, then <b>Permissions</b>, then <b>Location</b>, and pick <b>Allow only while using the app</b>. Do the same for <b>OwnFix</b> if Location is listed there. Then try again."
        : "Make sure <b>Location</b> is turned on for the phone, then try again. Near a window or outside works best.") + `<br><br><small>What the phone said: ${e.code || 0}${said ? ", " + said : ""}</small>` });
      return false;
    } finally { if (this.screen === "job") await this.stay(id); }
  },
  async flipSpot(id) {
    const j = await DB.get("jobs", id), on = !j.spot;
    if (on && !(await this.findMe(id))) return;
    await this.setWhere(id, { spot: on });
    await this.stay(id);
  },
  async setWhere(id, change) {
    const j = await DB.get("jobs", id), fix = o => { const n = { ...o, ...change }; for (const k of ["place", "spot", "at", "found"]) if (!n[k]) delete n[k]; return n; };
    await DB.put("jobs", fix(j));
    const mine = cars().findIndex(c => c && c.any && C.sameCar(j, c));
    if (mine >= 0) setCar(mine, fix(cars()[mine]));
  },
  async stay(id) { const y = scrollY; await this.job(id); scrollTo(0, y); },
  // Sold it, or typed it in wrong. Its jobs always stay.
  async dropCar(n, back) {
    const c = cars()[n], at = cars().findIndex((x, i) => i !== n && alike(c, x)), other = cars()[at];
    if (!c) return;
    const had = (await DB.all("jobs")).filter(j => C.sameCar(j, c)).length, jobs = `${had} job${had === 1 ? "" : "s"}`;
    // the same car put in twice: what was done under this name goes to the one that stays
    const twin = had && !c.vin && !!other;
    const r = await pop({ title: `Delete ${c.name}?`, text: twin ? `Its ${jobs} will move to your <b>${esc(other.name)}</b>.` : had ? `Its ${jobs} and the photos stay saved under See all my jobs. If you're selling it, share its OwnFix Report first.` : "It has no jobs on it.",
      buttons: [{ text: "Keep it", cls: "gold", value: false }, { text: "Delete it", cls: "danger", value: true }] });
    if (!r.value) return back ? this.startNew() : undefined;
    if (twin) setCar(at, { ...other, was: [...new Set([...(other.was || []), c.name, ...(c.was || [])])].slice(-10) });
    if (Sales.get(c)) await this.saleOff(c);
    await DB.del("photos", CAR_PHOTOS[n]);
    for (let i = n; i < CAR_MAX - 1; i++) { // the ones after it move up
      const pic = await DB.get("photos", CAR_PHOTOS[i + 1]);
      if (pic) { await DB.put("photos", { ...pic, id: CAR_PHOTOS[i], jobId: CAR_PHOTOS[i] }); await DB.del("photos", CAR_PHOTOS[i + 1]); }
      setCar(i, cars()[i + 1]);
    }
    setCar(CAR_MAX - 1, null); Sync.touched();
    if (back) { localStorage.setItem("tw_car", "0"); return this.startNew(); }
    this.pickCar(0);
  },

  // 12/16 (Tom): pick the job, don't type it. The typed search and "my own job" are still there.
  // 12/26 (Tom): a new job starts with what you're working on, and you can add another one right there
  then: false, // true = go pick the job as soon as the new thing is added
  async startNew() {
    this.go("where"); this.then = false;
    const all = cars(), full = isFull(), rows = [];
    for (const [n, c] of all.entries()) if (c) {
      const pic = await DB.get("photos", CAR_PHOTOS[n]);
      rows.push(`<div class="jobline"><button class="jobrow" onclick="App.workOn(${n})"><div class="thumb">${pic ? `<img src="${this.url(pic.blob)}" alt="">` : "No photo"}</div><div><b>${esc(c.name)}</b><small>${c.other ? "Anything else" : c.any ? (/\b(house|home)\b/i.test(c.name) ? "House" : "House or anything else") : c.gear ? "Mower or equipment" : "Vehicle"}</small></div></button><button class="link rowdel" onclick="App.dropCar(${n},true)" aria-label="Delete ${esc(c.name)}">Delete</button></div>`);
    }
    $("main").innerHTML = `<h1 class="head">What are you working on?</h1>${rows.join("")}<h2 class="head">Add something new</h2>${full && Buy.on() && carRoom() < CAR_MAX ? `<p class="note">You have ${all.filter(Boolean).length} on this phone. Add another one for $5, one time.</p><button class="btn gold" onclick="App.moreRoom()">Add another one, $5</button>` : full ? `<p class="note">You have ${all.filter(Boolean).length} on this phone, and that's the most it holds right now. Delete one to add another. Its jobs stay saved.</p>`
      : [["car", "Car, truck, motorcycle or motorhome"], ["gear", "Mower, tractor or equipment"], ["any", "My house"], ["other", "Anything else"]].map(([k, t]) => `<button class="btn ghost" onclick="App.addThing('${k}')">+ ${t}</button>`).join("")}`;
    scrollTo(0, 0);
  },
  async moreRoom() { const from = this.screen; if (!(await Buy.ask("car"))) return; if (from === "where") { await this.startNew(); return; } return this.editVehicle(true); },
  workOn(n) { localStorage.setItem("tw_car", String(n)); return this.newJob(); },
  addThing(kind) { this.then = true; return this.editVehicle(true, kind); },
  // 1/1/27 (Tom): the first question on every new job, so nobody has to know about Shop Verified ahead of time
  async newJob(mine) {
    if (!mine) {
      this.atWork(vehicle());
      const r = await pop({ title: "Who did the work?", text: "If a shop did it, all you need is the invoice.", buttons: [{ text: "I did it", cls: "gold", value: "me" }, { text: "A shop did it", cls: "navy", value: "shop" }, { text: "Cancel", cls: "ghost", value: "" }] });
      if (!r.value) return this.startNew();
      if (r.value === "shop") return this.startShop();
    }
    this.go("pick");
    const last = {}, on = vehicle() || {}, gear = on.any ? "any" : !!on.gear;
    for (const j of (await DB.all("jobs")).filter(x => x.closedAt).sort((a, b) => a.closedAt - b.closedAt)) {
      const span = J.workSpan((await DB.photosFor(j.id)).concat(j.away || []));
      if (span) last[J.clean(j.title)] = span;
    }
    $("main").innerHTML = `<div class="card"><h2>What are you doing?</h2>
      <input id="find" type="search" placeholder="Search jobs" autocomplete="off" aria-label="Search jobs"></div>
      <div id="picks"></div>
      <button class="btn ghost" id="own">Type my own job</button>`;
    const draw = () => {
      const hits = J.search($("find").value, gear);
      $("picks").innerHTML = hits.length ? (gear === "any" ? J.HOUSE : gear ? J.GEAR : J.LIST).map(([group]) => {
        const rows = hits.filter(x => x.group === group);
        return rows.length ? `<div class="card"><h2>${esc(group)}</h2>${rows.map(x => `<button class="pick" data-t="${esc(x.title)}">${esc(x.title)}${last[J.clean(x.title)] ? `<small>Took you ${J.spanText(last[J.clean(x.title)])} last time</small>` : ""}</button>`).join("")}</div>` : "";
      }).join("") : `<p class="note">Not on the list. Tap "Type my own job."</p>`;
      $("picks").querySelectorAll(".pick").forEach(b => b.onclick = () => this.startJob(b.dataset.t, true));
    };
    $("find").oninput = draw;
    $("own").onclick = () => this.startJob($("find").value.trim(), false);
    draw();
    scrollTo(0, 0);
  },

  // 12/26 (Tom): once he's on a job, the job is the only thing on the screen
  atWork(v, title) {
    this.go("work");
    $("main").innerHTML = `<div class="card work"><p class="note">You're working on</p><h2>${esc(title || v.name)}</h2>${title ? `<p class="note">${esc(v.name)}</p>` : ""}</div>`;
    scrollTo(0, 0);
  },
  async startJob(picked, fromList) {
    const v = vehicle();
    this.atWork(v, picked);
    const t = await pop({ title: "New job", text: fromList ? "Add anything else, like front or rear, or just tap Next." : "What are you doing?", input: { placeholder: v.other ? "Cleaned the filter" : v.any ? "New furnace filter" : v.gear ? "Blades sharpened" : "Transmission fluid change, front and rear", value: picked || "" },
      buttons: [{ text: "Next", cls: "gold", value: true }, { text: "Cancel", cls: "ghost", value: false }] });
    if (!t.value || !t.input) return this.newJob(true);
    this.atWork(v, t.input);
    // 12/16 (Tom): watch the how-to videos BEFORE the wrench comes out, then start the job.
    while (true) {
      const w = await pop({ title: t.input, text: `${esc(v.name)}<br><br>Watch how others did this job first, then start yours.`,
        buttons: [{ text: "\u25B6 Watch how-to videos", cls: "yt", value: "yt" }, { text: "Start job", cls: "gold", value: "go" }, { text: "Cancel", cls: "ghost", value: false }] });
      if (!w.value) return this.newJob(true);
      if (w.value === "go") break;
      window.open(howToUrl({ vehicle: v.name, title: t.input }), "_blank", "noopener");
    }
    const how = v.gear ? "yes" : await this.askVerify(), quick = how === "quick";
    if (!how) return this.newJob(true);
    // 12/26 (Tom): it opens the job card, not the camera. He picks what to do from there; tap() keeps the photos in order.
    const job = { id: uid(), ver: 7, title: t.input, vehicle: v.name, vin: quick ? "" : v.vin || "",
      ...(quick ? { quick: true, gear: true, noVin: true, noMeter: true } : {}), ...(v.gear ? { gear: true, ...(v.other ? { other: true } : {}), ...(v.any ? { any: true, ...Object.fromEntries(["place", "spot", "at", "found"].filter(k => v[k]).map(k => [k, v[k]])) } : {}), ...(v.noMeter ? { noMeter: true } : {}), ...(v.noVin ? { noVin: true } : {}) } : {}),
      startedAt: Date.now(), closedAt: null, startMiles: null, endMiles: null, notes: "", tools: [] };
    await DB.put("jobs", job);
    return this.job(job.id);
  },
  // ---------------- a shop did it (1/1/27, Tom) ----------------
  async startShop() {
    const v = vehicle();
    if (!localStorage.getItem("tw_shop_seen")) {
      await pop({ title: "How Shop Verified works", body: [["Snap the invoice", "We read it in, and you check it."], ["Pick the shop", "We find it and its phone number on Google."], ["We ask the shop", "They get a text or a call: did you do this job? When they say yes, your job gets their seal."]].map(([t, s], i) => `<div class="step"><i>${i + 1}</i><div><b>${t}</b><small>${s}</small></div></div>`).join("") + `<p class="note">The shop doesn't take pictures and never pays.</p>`, buttons: [{ text: "Got it", cls: "gold", value: true }] });
      localStorage.setItem("tw_shop_seen", "1");
    }
    const job = { id: uid(), ver: 7, shop: true, title: "", vehicle: v.name, vin: v.vin || "", ...(v.gear ? { gear: true, ...(v.other ? { other: true } : {}), ...(v.any ? { any: true } : {}) } : {}),
      startedAt: Date.now(), closedAt: null, startMiles: null, endMiles: null, notes: "", tools: [] };
    await DB.put("jobs", job);
    if (!(await Cam.shoot(job, "receipt", { min: 1 }))) { await this.wipe(job.id); return this.home(); }
    await this.readInvoice(job.id);
    return this.job(job.id);
  },
  // Fills in what it can read, and never writes over something they typed
  async readInvoice(id) {
    const j = await DB.get("jobs", id), pics = (await DB.photosFor(id)).filter(p => p.kind === "receipt");
    busy("Reading the invoice…");
    let text = ""; for (const p of pics.slice(0, 3)) text += "\n" + await OCR.page(p);
    unbusy();
    const got = C.readInvoice(text, { vin: j.gear ? "" : j.vin }), jobs = J.fromInvoice(text, j.any ? "any" : !!j.gear);
    if (!j.title && jobs.length) j.title = jobs.join(", ");
    if (!j.doneOn && got.on) j.doneOn = got.on;
    if (j.startMiles == null && got.miles != null && !j.any) j.startMiles = got.miles;
    if (!j.invoice && got.invoice) j.invoice = got.invoice;
    const same = j.gear ? !j.any && j.vin && C.serialCheck(text, j.vin, true).result === "match" : got.vin === "match";
    if (same) j.vinCheck = "verified"; else delete j.vinCheck;
    await DB.put("jobs", j);
    if (got.vin === "other") await pop({ title: "Is this the right invoice?", text: `The VIN on it doesn't look like the one on your ${esc(j.vehicle)}. If it's for a different vehicle, take a new picture.` });
    else if (!/\w{3}/.test(text)) await pop({ title: "We couldn't read the invoice", text: "That's okay. Fill in the boxes off the paper. The reader needs a signal the first time." });
  },
  async shopJob(j, photos, s) {
    const id = j.id, open = !j.closedAt, seal = Sync.seal(id), pick = j.shopPick, pics = photos.filter(p => p.kind === "receipt"), word = j.gear ? "Hours" : "Miles", away = (j.away || []).filter(p => p.kind === "receipt").length;
    let h = `<div class="card">${open ? "" : `<button class="btn gold" style="margin:0 0 14px" onclick="App.report(['${id}'])">Print</button>`}<h2>${esc(j.title || "Work a shop did")}</h2><div class="note">${esc(j.vehicle)}${j.vin && !j.any ? (j.gear ? " · Serial number " : " · VIN ") + esc(j.vin) : ""}</div>
      ${seal && seal.state === "yes" ? sealBox(seal) : s.pill}<div class="ticks">${shopTicks(j, s)}</div></div>`;
    if (!open) h += this.askCard(j, seal);
    h += `<div class="card"><h2>1. The invoice</h2><div class="grid">${pics.map(p => `<img src="${this.url(p.blob)}" onclick="App.view('${p.id}')" alt="Invoice">`).join("")}${open ? `<button class="addt" onclick="App.addInvoice('${id}')">+<br>Photo</button>` : ""}</div>${!pics.length && away ? `<div class="empty">On the phone that took it</div>` : ""}</div>`;
    h += `<div class="card shopf"><h2>2. What's on it</h2>${open ? `<p class="note">Check these against the paper, and fix anything that's wrong.</p>` : ""}`;
    if (open) h += `<label for="sf-title">What the shop did</label><input id="sf-title" value="${esc(j.title)}" maxlength="120" placeholder="Front brakes, oil change">
      <label for="sf-doneOn">Date on the invoice</label><input id="sf-doneOn" type="date" value="${esc(j.doneOn || "")}" max="${new Date().toLocaleDateString("sv-SE")}">
      ${j.any ? "" : `<label for="sf-miles">${word} on the invoice</label><input id="sf-miles" inputmode="numeric" maxlength="9" value="${j.startMiles == null ? "" : Number(j.startMiles).toLocaleString("en-US")}" placeholder="Leave it blank if it isn't there">`}
      <label for="sf-invoice">Invoice number</label><input id="sf-invoice" value="${esc(j.invoice || "")}" maxlength="30" placeholder="Leave it blank if it isn't there">`;
    else h += [["Done on", dayOf(j.doneOn)], !j.any && j.startMiles != null && [word, Number(j.startMiles).toLocaleString("en-US")], j.invoice && ["Invoice number", j.invoice]].filter(Boolean).map(([a, b]) => `<div class="note" style="margin-top:8px">${a}</div><div class="odo">${esc(b)}</div>`).join("");
    h += `</div><div class="card"><h2>3. The shop</h2>${pick ? `<div class="locked" translate="no"><b>${esc(pick.name)}</b>${pick.address ? `<span>${esc(pick.address)}</span>` : ""}${pick.phone ? `<strong>&#128274; ${esc(C.dashed(pick.phone))}</strong>` : ""}</div>${pick.id ? `<p class="note">The phone number comes from Google, so it can't be changed here.</p>` : `<p class="note">You typed this one in, so we can't ask them.</p>`}` : open ? `<p class="note">We find the shop on Google and ask them if they did the job.</p>` : `<p class="note">No shop on this one.</p>`}
      ${open ? `<button class="btn ${pick ? "ghost" : "gold"}" onclick="App.findShop('${id}')">${pick ? "Pick a different shop" : "Find the shop"}</button>` : ""}</div>
      <div class="card"><h2>Notes</h2><textarea id="notes" aria-label="Notes" placeholder="Anything to remember" ${open ? "" : "readonly"}>${esc(j.notes)}</textarea></div>
      ${open ? `<button class="btn gold" onclick="App.finish('${id}')">Finish job</button>` : `<p class="note">This record is closed and locked.</p>`}<button class="btn danger" onclick="App.remove('${id}')">Delete job</button>`;
    $("main").innerHTML = h;
    if (open) for (const el of $("main").querySelectorAll("input, textarea")) el.onchange = () => this.keepShop(id);
    scrollTo(0, 0);
    if (!open && Sync.on() && seal && ["queued", "sent", "noanswer"].includes(seal.state)) Sync.checks().then(() => { const now = Sync.seal(id); if (this.screen === "job" && this.onJob === id && $("pop").style.display !== "flex" && JSON.stringify(now) !== JSON.stringify(seal)) this.stay(id); }).catch(() => {});
  },
  async keepShop(id) {
    const j = await DB.get("jobs", id); if (!j || j.closedAt) return j;
    const val = k => $("sf-" + k) ? $("sf-" + k).value.trim() : null;
    if (val("title") !== null) {
      j.title = val("title"); j.doneOn = val("doneOn"); if (!j.doneOn) delete j.doneOn; j.invoice = val("invoice"); if (!j.invoice) delete j.invoice;
      if (val("miles") !== null) { const n = val("miles").replace(/\..*$/, "").replace(/\D/g, ""); j.startMiles = n ? Number(n) : null; }
      j.notes = $("notes").value;
      await DB.put("jobs", j);
    }
    return j;
  },
  async addInvoice(id) {
    const j = await this.keepShop(id), had = (await DB.photosFor(id)).some(p => p.kind === "receipt");
    if (await Cam.shoot(j, "receipt", { min: 1 }) && !had) await this.readInvoice(id);
    return this.stay(id);
  },
  askCard(j, seal) {
    const pick = j.shopPick || {}, state = seal && seal.state;
    if (state === "yes" || !pick.id) return "";
    const again = seal && seal.sends > 0, done = state === "no" || (again && seal.sends > 1) || (seal && seal.why === "stop"), wait = again && seal.sentAt > Date.now() - 20 * 3600000;
    return `<div class="card"><h2>${seal ? esc(sealWord(seal)) : "Get the shop's seal"}</h2>${done ? "" : state === "queued" ? `<p class="note">You don't have to do anything. Check back after that.</p><button class="btn ghost" onclick="App.cancelAsk('${j.id}')">Cancel it</button>` : wait ? `<p class="note">Give them a day to answer. You can send it one more time tomorrow.</p>` : `<p class="note">${again ? "You get one more try." : "We ask the shop if they did this job. When they say yes, their seal goes on it."}</p><button class="btn gold" onclick="App.askShop('${j.id}')">${again ? "Ask them one more time" : "Ask the shop"}</button>`}</div>`;
  },
  // 1/1 (Tom): he picked a real shop while he was testing, and there was no way to take it back but deleting the job
  async cancelAsk(id) {
    const seal = Sync.seal(id), r = await pop({ title: "Cancel it?", text: `We won't text or call ${esc(seal ? seal.name : "them")}. The job stays just like it is.`, buttons: [{ text: "Yes, cancel it", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] });
    if (!r.value) return;
    let sorry = "";
    try { busy("One second…"); await Sync.cancelAsk(id); } catch (e) { sorry = e.offline ? "You need a signal to cancel it. Try again when you have one." : e.message; await Sync.checks().catch(() => {}); }
    unbusy();
    await pop(sorry ? { title: "That didn't work", text: esc(sorry) } : { title: "It's canceled", text: "Nobody gets a text or a call." });
    return this.job(id);
  },
  // Find it by name and town, or the ones close by. The number comes from Google and there's no box to type one in.
  async findShop(id) {
    await this.keepShop(id);
    if (!Sync.on()) {
      const r = await pop({ title: "Log in first", text: "We look the shop up on Google and ask them for you, so you need an account. It's free.", buttons: [{ text: "Log in or make an account", cls: "gold", value: "in" }, { text: "Just type the shop's name", cls: "ghost", value: "type" }, { text: "Not now", cls: "ghost", value: "" }] });
      if (r.value === "type") return this.typeShop(id);
      if (!r.value) return;
      await this.signIn();
      if (!Sync.on()) return this.job(id);
    }
    this.go("shop"); this.onJob = id;
    $("main").innerHTML = `<div class="card"><h2>Which shop did it?</h2><form id="shopForm"><input id="shopQ" type="search" placeholder="Shop name and town" autocomplete="off" aria-label="Shop name and town" maxlength="100"><button class="btn gold">Find it</button></form><button class="btn navy" id="shopNear">Shops near me</button><p class="note">Near me uses your location one time to search Google. We don't keep it.</p></div><div id="shopHits"></div><button class="btn ghost" onclick="App.typeShop('${id}')">It's not on Google</button>`;
    const look = async what => {
      busy("Looking on Google…");
      let shops = [], sorry = "";
      try { const j = await DB.get("jobs", id); shops = await Sync.findShops({ ...what, kind: j.any ? "any" : j.gear ? "gear" : "car" }); } catch (e) { sorry = e.offline ? "You need a signal to look up a shop." : e.message; }
      unbusy();
      if (!$("shopHits")) return;
      $("shopHits").innerHTML = sorry ? `<p class="note warnline">${esc(sorry)}</p>` : shops.length ? `<div class="card"><h2>Tap the right one</h2>${shops.map((s, i) => `<button class="pick" data-i="${i}" translate="no">${esc(s.name)}<small>${esc(s.address)}</small><small>${esc([s.kind, C.dashed(s.phone)].filter(Boolean).join(" · "))}</small></button>`).join("")}<p class="note">Results from Google</p></div>` : `<p class="note">Nothing came up with a phone number. Try the name the way it is on the invoice, and add the town.</p>`;
      for (const b of $("shopHits").querySelectorAll(".pick")) b.onclick = () => this.pickShop(id, shops[b.dataset.i]);
    };
    $("shopForm").onsubmit = e => { e.preventDefault(); const q = $("shopQ").value.trim(); if (q.length > 2) { $("shopQ").blur(); look({ q }); } };
    $("shopNear").onclick = async () => {
      busy("Finding where you are…");
      const at = await new Promise(res => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => res(p.coords), () => res(null), { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 }) : res(null));
      unbusy();
      if (!at) return void await pop({ title: "We couldn't get your location", text: "Turn on location for OwnFix, or type the shop's name and town." });
      look({ lat: Number(at.latitude.toFixed(3)), lng: Number(at.longitude.toFixed(3)) });
    };
    scrollTo(0, 0);
  },
  async pickShop(id, shop) {
    const j = await DB.get("jobs", id); if (!j || j.closedAt) return;
    j.shopPick = { id: shop.id, name: shop.name, town: shop.town, address: shop.address, kind: shop.kind, phone: shop.phone };
    await DB.put("jobs", j); return this.job(id);
  },
  async typeShop(id) {
    await this.keepShop(id);
    const r = await pop({ title: "The shop's name", text: "It goes on your record. We can only ask a shop that's on Google, so this job won't get the seal.", input: { placeholder: "Shop name" }, buttons: [{ text: "Save", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] });
    if (!r.value || !r.input) return;
    const j = await DB.get("jobs", id); j.shopPick = { name: r.input.slice(0, 80) };
    await DB.put("jobs", j); return this.job(id);
  },
  async finishShop(id) {
    const j = await this.keepShop(id), pick = j.shopPick;
    if (!(await DB.photosFor(id)).some(p => p.kind === "receipt") && !(j.away || []).some(p => p.kind === "receipt")) { const r = await pop({ title: "Invoice needed", text: "Take a picture of the shop's invoice. It's the proof on this job.", buttons: [{ text: "Open camera", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] }); return r.value ? this.addInvoice(id) : undefined; }
    const go = box => { const el = $("sf-" + box); if (el) { el.scrollIntoView({ block: "center" }); el.focus(); } };
    if (!j.title) { await pop({ title: "What did the shop do?", text: "Type it the way it is on the invoice." }); return go("title"); }
    if (!j.doneOn || j.doneOn > new Date().toLocaleDateString("sv-SE")) { await pop({ title: "Check the date", text: "Put in the date that's on the invoice." }); return go("doneOn"); }
    if (!pick) { const r = await pop({ title: "Which shop did it?", text: "Find the shop so we can ask them for their seal.", buttons: [{ text: "Find the shop", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] }); return r.value ? this.findShop(id) : undefined; }
    const r = await pop({ title: "Finish this job?", text: `<b>${esc(j.title)}</b><br>${esc(dayOf(j.doneOn))}<br>${esc(pick.name)}<br><br>The record locks. After this, nothing on it can be changed.`, buttons: [{ text: "Finish and lock it", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] });
    if (!r.value) return;
    j.ver = 7; j.closedAt = Date.now();
    await DB.put("jobs", j); await this.job(id);
    if (pick.id) return this.askShop(id);
  },
  // The record is locked and saved online first, so the shop says yes to exactly what a buyer sees
  async askShop(id) {
    const j = await DB.get("jobs", id), pick = j && j.shopPick, sorry = e => pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal for this. Your job is saved, so you can ask them later." : e.message) });
    if (!pick || !pick.id) return;
    if (!Sync.on()) { const r = await pop({ title: "Log in first", text: "We ask the shop for you, so the job has to be saved online.", buttons: [{ text: "Log in or make an account", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] }); if (!r.value) return; await this.signIn(); if (!Sync.on()) return; }
    const had = Sync.seal(id), again = had && had.sends > 0;
    let left;
    try { busy("One second…"); left = await Sync.checks(); } catch (e) { unbusy(); return sorry(e); }
    unbusy();
    if (!again) {
      const used = Object.values(left.seals).filter(s => s.state !== "failed" || s.sends).length, room = left.tester && Buy.on() ? 1 + (Buy.have().checks || 0) - used : left.left;
      if (room < 1) {
        if (left.tester && Buy.on()) { if (!(await Buy.ask("check"))) return; }
        else return void await pop({ title: "You used your free check", text: "More are coming soon. This job is saved, with the invoice on it." });
      }
    }
    const r = await pop({ title: `Ask ${pick.name}?`, text: `We send them one text or call: did you do this job? They'll see the job, the date, your ${j.any ? "invoice" : "vehicle, the VIN and the invoice"}. They never see your name from us unless it's on the invoice.${!again && left.left === 1 && !left.tester ? "<br><br><b>Your first one is free.</b>" : ""}`, buttons: [{ text: "Ask them", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
    if (!r.value) return;
    let seal;
    try {
      busy("Saving your job online…");
      await Sync.now();
      if (!(await Sync.isSaved(await DB.get("jobs", id)))) throw new Error("Your job is still saving online. Give it a minute with a good signal and try again.");
      busy("Asking the shop…");
      seal = await Sync.askShop(id);
    } catch (e) { unbusy(); await sorry(e); return this.job(id); }
    unbusy();
    await pop({ title: seal.state === "failed" ? "It didn't go through" : "You're all set", text: esc(sealWord(seal)) + (seal.state === "failed" ? "" : ".<br><br>When they say yes, their seal shows up on this job.") });
    return this.job(id);
  },

  // 12/29 (Tom): "there's going to be some cars or trucks where people ain't going to want to check the VIN... they don't have to."
  // quick = a car or truck job that's just a record: before and after, and nothing about the VIN or the miles. It can't be Gold.
  async askVerify() {
    const r = await pop({ title: "Do you want this job verified?", text: "<b>Verify it</b> for a warranty, or if you might sell it. You'll take pictures of the VIN and the miles, before and after, the old part and the new part, and your receipt.<br><br><b>Just keep a record</b> only needs before and after photos. A warranty company may not accept that one.",
      buttons: [{ text: "Verify it", cls: "gold", value: "yes" }, { text: "Just keep a record", cls: "navy", value: "quick" }, { text: "Cancel", cls: "ghost", value: "" }] });
    return r.value;
  },
  async setQuick(id, on) {
    const j = await DB.get("jobs", id);
    if (!j || j.closedAt) return;
    const typed = $("notes"); if (typed) j.notes = typed.value;
    if (on) Object.assign(j, { quick: true, gear: true, noVin: true, noMeter: true, vin: "", startMiles: null, endMiles: null }), ["startCheck", "endCheck", "vinCheck", "noSwap"].forEach(k => delete j[k]);
    else {
      const car = cars().find(c => c && !c.gear && C.sameCar(j, c));
      for (const k of ["quick", "gear", "noVin", "noMeter"]) delete j[k];
      j.vin = (car && car.vin) || "";
    }
    await DB.put("jobs", j); return this.job(id);
  },
  async gearNumber(job) {
    const r = await pop({ title: "Serial number", text: "Take a photo of the number sticker. It proves the work was done on this machine.<br><br>It's usually under the seat or on the frame.",
      buttons: [{ text: "Open camera", cls: "gold", value: "take" }, { text: "No number on it", cls: "ghost", value: "none" }, { text: "Later", cls: "ghost", value: false }] });
    if (r.value === "take") return takeVin(job);
    if (r.value === "none") { await noNumber(job); return true; }
    return false;
  },
  // 12/17 (Tom): the safety reminder comes up once, right before the first before photo, and goes on the record.
  async beforeWork(job) {
    await pop({ title: "Safety first", text: `<div style="text-align:left">${(job.any ? C.HOUSE_SAFETY : job.gear && !job.quick ? C.GEAR_SAFETY : C.SAFETY).map(x => "&bull; " + esc(x)).join("<br>")}</div>`,
      buttons: [{ text: "Seen safety suggestions", cls: "gold", value: true }] });
    job.safetySeenAt = Date.now();
    await DB.put("jobs", job);
    await pop({ title: "Before photos", text: "Take photos of the area before you start: the parts, the plugs, the old fluid level, anything that shows where you began.<br><br><b>Replacing a part?</b> Get a photo of the old one coming off and the new one before it goes on. Each has its own box on the job.", buttons: [{ text: "Open camera", cls: "gold", value: true }] });
  },
  // What has to be there before the work starts: the miles or hours, and a before photo
  async notYet(j, kind) {
    if (!["oldpart", "during", "newpart", "video", "after", "odo_end"].includes(kind)) return "";
    const missing = status(j, await DB.photosFor(j.id)).missing;
    return ["odo_start", "before"].find(k => missing.includes(k)) || (kind === "odo_end" && j.startMiles == null ? "odo_start" : "");
  },

  async wipe(id) {
    Sync.deleted(id);
    for (const p of await DB.photosFor(id)) await DB.del("photos", p.id);
    await DB.del("jobs", id);
  },

  async job(id) {
    this.go("job");
    const j = await DB.get("jobs", id);
    if (!j) return this.home();
    this.onJob = id;
    const photos = (await DB.photosFor(id)).sort((a, b) => a.takenAt - b.takenAt);
    if (j.shop) return this.shopJob(j, photos, status(j, photos));
    const s = status(j, photos), span = J.spanText(J.workSpan(photos.concat(j.away || [])));
    const open = !j.closedAt;
    let h = `<div class="card">${open ? "" : `<button class="btn gold" style="margin:0 0 14px" onclick="App.report(['${id}'])">Print</button>`}<h2>${esc(j.title)}</h2>
      <div class="note">${esc(j.vehicle)}${j.vin ? (j.gear ? " · Serial number " : " · VIN ") + esc(j.vin) : ""}</div>
      ${s.pill}${s.why.map(w => `<div class="note" style="margin-top:4px">${esc(w)}</div>`).join("")}
      ${j.gear ? (j.noMeter ? "" : `<div style="margin-top:12px"><div class="note">Hours</div><div class="odo">${hours(j.startMiles).replace(/ hours?/, "")}</div></div>`) : `<div class="row2" style="margin-top:12px">
        <div><div class="note">Start</div><div class="odo">${miles(j.startMiles)}</div></div>
        <div><div class="note">Finish</div><div class="odo">${miles(j.endMiles)}</div></div>
      </div>`}
      ${j.endMiles != null && j.startMiles != null ? `<div class="note" style="margin-top:6px">Driven during the job: ${miles(j.endMiles - j.startMiles)}</div>` : ""}
      <h3 class="conf">${open ? "Confirmed so far" : "Confirmed"}</h3>
      <div class="ticks">${confirmed(j, s, photos, span)}${j.safetySeenAt ? tick(true, `Safety suggestions seen ${fmt(j.safetySeenAt)}`) : ""}${Sync.on() ? (await Sync.isSaved(j) ? tick(true, `Saved online ${fmt(Sync.savedAt(id))}`) : tick(false, "Saved online", "Not saved yet")) : ""}</div>
      ${!open && j.any && j.at && placeInfo(j, photos)?.ok ? mapBox(j.at) : ""}
      <div class="checks">${j.gear && j.noVin && !j.any && !j.quick ? `<div class="chk dim">– No number on it</div>` : ""}
      ${j.restoredAt ? `<div class="chk dim">– Brought in from a backup ${fmtDate(j.restoredAt)}, fingerprints matched</div>` : ""}</div>
    </div>`;
    // still open = still fixable
    if (open && j.startMiles != null && !settled(j.startCheck) && needed(j, "odo_start")) h += `<button class="btn ghost" onclick="App.fixCheck('${id}','odo_start')">Fix the ${j.gear ? "hours" : "starting miles"}</button>`;
    if (open && j.vinCheck === "notverified") h += `<button class="btn ghost" onclick="App.fixCheck('${id}','vin')">Take the ${j.gear ? "number" : "VIN"} photo again</button>`;
    if (open && j.endCheck === "notverified") h += `<button class="btn ghost" onclick="App.tap('${id}','odo_end')">Fix the ending miles</button>`;
    if (open && j.quick && !s.n("vin") && !s.n("odo_start") && !s.n("odo_end")) h += `<button class="btn ghost" onclick="App.setQuick('${id}',false)">Verify it (VIN and miles)</button>`;
    else if (open && !j.gear && j.startMiles == null && !s.n("vin") && !s.n("odo_start") && !s.n("odo_end")) h += `<button class="btn ghost" onclick="App.setQuick('${id}',true)">Don't need it verified? Just keep a record</button>`;
    if (open && s.missing.length) h += `<p class="note tapnote">Tap anything on the list, or scroll down.</p>`;
    if (open && j.any && !j.other) h += this.whereCard(j);
    for (const k of ORDER) {
      if (j.gear && !(j.quick && s.n(k)) && (k === "odo_end" || k === "odo_start" && j.noMeter || k === "vin" && j.noVin && (!j.any || j.other))) continue;
      const away = (j.away || []).filter(p => p.kind === k);
      const list = photos.concat(away).filter(p => p.kind === k);
      const noParts = k === "receipt" && j.noParts && !list.length;
      const noSwap = !!j.noSwap && !j.gear && (k === "oldpart" || k === "newpart") && !list.length;
      const tag = noParts ? `<span class="have">No parts bought</span>` : noSwap ? `<span class="have">Nothing was replaced</span>` : needed(j, k) ? (s.missing.includes(k) ? `<span class="need">Needed</span>` : "") : list.length ? "" : `<span class="opt">Optional</span>`;
      const redo = { odo_start: j.startCheck, odo_end: j.endCheck, vin: j.vinCheck }[k] === "notverified", done = !redo && (noParts || noSwap || (needed(j, k) ? !s.missing.includes(k) : list.length > 0));
      // 12/25 (Tom): the whole box is a button until the job is finished
      const one = k === "vin" || k.startsWith("odo"), add = open ? `<button class="addt">${one && list.length ? "Retake" : k === "video" ? "+<br>Record" : "+<br>Photo"}</button>` : "";
      h += `<div class="card sec${open ? " tap" : ""}"${open ? ` onclick="App.tapBox(event,'${id}','${k}')"` : ""}><h3 class="boxed"><i class="bigck ${done ? "done" : redo || needed(j, k) ? "todo" : ""}" role="img" aria-label="${done ? "Done" : "Not done"}">${done ? "&#10003;" : ""}</i><b>${nameOf(j, k)}</b>${tag}</h3>`;
      h += list.length ? `<div class="grid">${list.map(p => away.includes(p)
          ? `<div class="vtile" style="cursor:default"><small style="padding:4px">${fmt(p.takenAt)}<br>On the phone that took it</small></div>` : p.kind === "video"
          ? `<div class="vtile" onclick="App.view('${p.id}')"><span>&#9654;</span><small>${mmss(p.secs || 0)}</small></div>`
          : `<img src="${this.url(p.blob)}" onclick="App.view('${p.id}')" alt="">`).join("")}${add}</div>`
        : `<div class="empty">${k === "video" ? `Record the job in the app: stamped, fingerprinted and locked to this job.${j.noSwap && !j.gear ? " A Gold record needs photos or video of the work." : ""}`
          : k === "during" ? (j.gear || !j.noSwap ? "You doing the work." : "A Gold record needs photos or video of the work.")
          : noSwap ? "Nothing was replaced on this job." : k === "oldpart" ? "Show why it had to go, and that it came off." : k === "newpart" ? "Get the part number in the picture before it goes on."
          : k === "receipt" ? (noParts ? "Nothing was bought for this job." : j.any && !j.other ? "Good to have on a big job, like a remodel." : j.gear ? "Good to have on a big job." : "Your warranty company may ask for it.")
          : !open ? "None." : k === "vin" ? (j.any ? "The front of the house with the number showing, so a buyer knows it's the right one." : j.gear ? "The number sticker. It's usually under the seat or on the frame." : "The sticker on the driver's door, or the plate on the dash. On a motorcycle, the frame by the handlebars. It locks this job to your vehicle.")
          : k === "after" ? "Take these once the work is done, before you tap Finish job." : k === "odo_end" ? "Take this once the work is done, before you tap Finish job." : "None yet."}</div>${add ? `<div class="grid">${add}</div>` : ""}`;
      if (k === "vin" && j.gear && open && !j.vin && !j.any) h += `<button class="btn ghost" onclick="App.noNum('${id}')">No number on it</button>`;
      if (k === "oldpart" && open && !j.gear && !s.n("oldpart") && !s.n("newpart")) h += `<button class="btn ghost" onclick="App.noSwap('${id}')">${j.noSwap ? "I did replace something" : "Nothing was replaced"}</button>`;
      if (k === "receipt" && open && !list.length && !j.gear) h += `<button class="btn ghost" onclick="App.noParts('${id}')">${noParts ? "I did buy parts" : "No parts bought"}</button>`;
      if (k === "receipt") h += `${(j.parts || []).map((t, i) => `<div class="tool"><span>Part ${esc(t)}</span>${open ? `<button class="x" onclick="App.delPart('${id}',${i})" aria-label="Remove">&#10005;</button>` : ""}</div>`).join("")}
        ${open ? `<button class="btn ghost" onclick="App.addParts('${id}')">+ Part numbers</button>` : ""}`;
      h += `</div>`;
    }
    // 12/26 (Tom): the photos that need taking come first, everything extra goes under them
    h += `<a class="btn yt" href="${howToUrl(j)}" target="_blank" rel="noopener">&#9654; Watch how-to videos</a>
    <div class="note" style="margin:-4px 0 12px">YouTube videos for ${esc(j.vehicle)}: ${esc(j.title)}</div>`;
    const tools = j.tools || [];
    const before = C.toolsUsedBefore(await DB.all("jobs"), j.title, j.id).filter(x => !tools.includes(x));
    const usual = open ? J.toolsFor(j.title).filter(x => !tools.concat(before).some(y => y.toLowerCase() === x.toLowerCase())) : [];
    const chips = list => list.map(t => `<button class="chip" onclick="App.addTool('${id}', this.dataset.t)" data-t="${esc(t)}">+ ${esc(t)}</button>`).join("");
    h += `<div class="card sec${open ? " tap" : ""}"${open ? ` onclick="App.tapBox(event,'${id}','tools')"` : ""}><h3>Tools used</h3>
      ${tools.length ? tools.map((t, i) => `<div class="tool"><span>${esc(t)}</span>
        <a class="buy" href="${C.amazonLink(t)}" target="_blank" rel="noopener sponsored">Buy</a>
        ${open ? `<button class="x" onclick="App.delTool('${id}',${i})" aria-label="Remove">&#10005;</button>` : ""}</div>`).join("")
        : `<div class="empty">List the tools you used so the next person knows what to have ready.</div>`}
      ${before.length ? `<div class="note" style="margin-top:8px">Used last time on this job:</div><div>${chips(before)}</div>` : ""}
      ${usual.length ? `<div class="note" style="margin-top:8px">Often used on this job. Tap the ones you used:</div><div>${chips(usual)}</div>` : ""}
      <button class="btn ghost" onclick="App.addTool('${id}')">+ Add a tool</button>
      ${C.AMAZON_TAG ? `<div class="note">As an Amazon Associate, OwnFix earns from qualifying purchases.</div>` : ""}
    </div>`;
    h += `<div class="card sec"><h3>Notes</h3>
      <textarea id="notes" placeholder="Fluid amounts, torque, anything to remember" ${open ? "" : "readonly"}>${esc(j.notes)}</textarea></div>`;
    if (open) h += `<button class="btn gold" onclick="App.finish('${id}')">Finish job</button>`;
    else h += `<p class="note">This record is closed and locked.</p>`;
    h += `<button class="btn danger" onclick="App.remove('${id}')">Delete job</button>`;
    $("main").innerHTML = h;
    const n = $("notes"), pl = $("place");
    if (pl) pl.onchange = () => this.setWhere(id, { place: pl.value.trim() });
    if (open) n.onchange = async () => { const jj = await DB.get("jobs", id); jj.notes = n.value; await DB.put("jobs", jj); };
    scrollTo(0, 0);
  },

  // a tap anywhere on a box, except on something in it that already does its own thing
  tapBox(e, id, kind) { const on = e.target.closest("button,a,img,.vtile"); if (!on || on.classList.contains("addt")) this.tap(id, kind); },
  async tap(id, kind) {
    const j = await DB.get("jobs", id);
    if (!j || j.closedAt) return;
    if (kind === "tools") return this.addTool(id);
    const first = await this.notYet(j, kind);
    if (first) {
      const name = nameOf(j, first), r = await pop({ title: `${esc(name)} first`, text: `${first === "before" ? "They show" : "It shows"} how things were before the work, so nobody can question it.`,
        buttons: [{ text: "Take it now", cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] });
      return r.value ? this.tap(id, first) : undefined;
    }
    if (kind === "before" && !j.safetySeenAt) await this.beforeWork(j);
    if (kind === "video") return this.addVideo(id);
    if (kind === "vin") return this.fixCheck(id, "vin");
    if (kind === "odo_start") return this.fixCheck(id, "odo_start", true);
    if (kind === "odo_end") { await takeEnd(j, j.endMiles != null); return this.job(id); }
    return this.add(id, kind);
  },
  async noNum(id) {
    const j = await DB.get("jobs", id);
    if (!j || j.closedAt || !j.gear) return;
    await noNumber(j);
    this.job(id);
  },
  async noSwap(id) {
    const j = await DB.get("jobs", id);
    if (!j || j.closedAt) return;
    if (j.noSwap) delete j.noSwap; else j.noSwap = true;
    await DB.put("jobs", j);
    this.job(id);
  },
  async noParts(id) {
    const j = await DB.get("jobs", id);
    if (!j || j.closedAt) return;
    if (j.noParts) delete j.noParts; else j.noParts = true;
    await DB.put("jobs", j);
    this.job(id);
  },

  async add(id, kind) {
    const j = await DB.get("jobs", id);
    const n = await Cam.shoot(j, kind, { min: 1 });
    if ((kind === "oldpart" || kind === "newpart") && n && j.noSwap) { delete j.noSwap; await DB.put("jobs", j); }
    if (kind === "receipt" && n && j.noParts) { delete j.noParts; await DB.put("jobs", j); }
    if (kind === "receipt" && n) return this.addParts(id);
    this.job(id);
  },

  // 12/24 (Tom): part numbers, right after the receipt photo. Skipping is fine.
  async addParts(id) {
    const r = await pop({ title: "Part numbers", text: "Type them off the receipt or the box, separated by commas. Some warranty companies ask for them.", input: { placeholder: "08200-9008A, 15400-PLM" },
      buttons: [{ text: "Save", cls: "gold", value: true }, { text: "Skip", cls: "ghost", value: false }] });
    if (r.value && r.input) {
      const j = await DB.get("jobs", id);
      j.parts = j.parts || [];
      for (const t of r.input.split(",").map(x => x.trim().slice(0, 60)).filter(Boolean)) if (j.parts.length < 50 && !j.parts.some(x => x.toLowerCase() === t.toLowerCase())) j.parts.push(t);
      await DB.put("jobs", j);
    }
    if (this.screen === "job") return this.job(id);
  },
  async delPart(id, i) {
    const j = await DB.get("jobs", id);
    (j.parts || []).splice(i, 1);
    await DB.put("jobs", j);
    this.job(id);
  },

  // The starting miles or VIN didn't match, and the job isn't finished yet
  async fixCheck(id, kind, again) {
    const j = await DB.get("jobs", id);
    if (kind === "vin") {
      if (j.any) await retake(j, "vin"); else await takeVin(j, true);
      return this.job(id);
    } else {
      if (again || !(await latestPhoto(j, "odo_start"))) {
        if (!(await retake(j, "odo_start"))) return this.job(id);
        j.startCheck = null; await DB.put("jobs", j);
      }
      const m = await milesWithCheck(j, "odo_start", j.gear ? "Hours" : "Starting miles", C.lastKnownMiles(await DB.all("jobs"), j, id), `Your last job on this ${j.gear ? "machine" : "vehicle"} was at`);
      j.startMiles = m.miles; j.startCheck = m.check;
    }
    await DB.put("jobs", j);
    this.job(id);
  },

  // Redo one photo while the job is still open. The old one only goes once there's a new one.
  async redo(pid) {
    $("view").style.display = "none";
    const p = await DB.get("photos", pid), j = p && await DB.get("jobs", p.jobId);
    if (!j || j.closedAt) return;
    if (p.kind === "odo_start" || p.kind === "vin") return this.fixCheck(j.id, p.kind, true);
    if (p.kind === "odo_end") { await takeEnd(j, true); return this.job(j.id); } // a new photo means new miles
    if (await Cam.shoot(j, p.kind, { min: 1, max: 1 })) await DB.del("photos", pid);
    this.job(j.id);
  },

  async addVideo(id) {
    const j = await DB.get("jobs", id);
    await Cam.record(j);
    this.job(id);
  },

  async addTool(id, name) {
    if (!name) {
      const r = await pop({ title: "Add tools", text: "One or more, separated by commas.", input: { placeholder: "10mm socket, drain pan, fluid pump" },
        buttons: [{ text: "Add", cls: "gold", value: true }, { text: "Cancel", cls: "ghost", value: false }] });
      if (!r.value || !r.input) return;
      name = r.input;
    }
    const j = await DB.get("jobs", id);
    j.tools = j.tools || [];
    for (const t of String(name).split(",").map(x => x.trim()).filter(Boolean)) if (!j.tools.some(x => x.toLowerCase() === t.toLowerCase())) j.tools.push(t);
    await DB.put("jobs", j);
    this.job(id);
  },

  async delTool(id, i) {
    const j = await DB.get("jobs", id);
    (j.tools || []).splice(i, 1);
    await DB.put("jobs", j);
    this.job(id);
  },

  // Service record for selling the car: every finished job on this vehicle, with its proof.
  async recordJobs() {
    const v = vehicle();
    const jobs = (await DB.all("jobs")).filter(j => j.closedAt && C.sameCar(j, v)).sort((a, b) => a.startedAt - b.startedAt);
    return { v, jobs };
  },

  // 12/28 (Tom): "I want to be able to click on the jobs that I've done." He checks the ones that go on it. Nothing goes that isn't checked.
  picked: new Set(),
  async record(keep) {
    this.go("record");
    const { v, jobs } = await this.recordJobs();
    this.picked = new Set(jobs.map(j => j.id).filter(id => jobs.length === 1 || (keep && this.picked.has(id))));
    let h = `<div class="card"><h2>OwnFix Report</h2>
      <div style="font-size:18px;font-weight:bold">${esc(v.name)}</div>${v.vin ? `<div class="note">${v.gear ? "Serial number" : "VIN"} ${esc(v.vin)}</div>` : ""}
      <div class="note" style="margin-top:6px">${jobs.length > 1 ? "Add the jobs you want on the report. They only see the ones you add." : "Send it to a buyer or your warranty company."}</div>
      ${jobs.length > 1 ? `<div class="jobdo" style="padding:10px 0 0"><label><input type="checkbox" id="pickAll" onchange="App.pickJobs(this.checked)"><i></i>All ${jobs.length} jobs</label></div>` : ""}</div>`;
    for (const j of jobs) h += `<div class="jobline">${await this.jobRow(j)}<div class="jobdo"><label><input type="checkbox" class="pickjob" value="${j.id}" onchange="App.pickJob(this.value, this.checked)"><i></i><span class="pickword">Add to report</span></label></div></div>`;
    $("main").innerHTML = h + `<div class="stick two" id="pickBar" style="display:none"><button class="btn navy" onclick="App.shareRecord()">Send as a file</button><button class="btn gold" id="pickGo" onclick="App.report(App.pickedIds(), true)"></button></div>`;
    this.showPicked(); scrollTo(0, 0);
  },
  pickedIds() { return [...document.querySelectorAll(".pickjob")].map(b => b.value).filter(id => this.picked.has(id)); },
  pickJob(id, on) { if (on) this.picked.add(id); else this.picked.delete(id); this.showPicked(); },
  pickJobs(on) { for (const b of document.querySelectorAll(".pickjob")) if (on) this.picked.add(b.value); else this.picked.delete(b.value); this.showPicked(); },
  showPicked() {
    const boxes = [...document.querySelectorAll(".pickjob")], n = this.pickedIds().length;
    for (const b of boxes) { b.checked = this.picked.has(b.value); this.pickWord(b); }
    if ($("pickAll")) $("pickAll").checked = n === boxes.length;
    $("pickBar").style.display = n ? "" : "none";
    $("pickGo").textContent = n === 1 && boxes.length === 1 ? "Get a share code" : `Share ${n} job${n === 1 ? "" : "s"}`;
  },

  async shareRecord() {
    const want = this.pickedIds();
    busy("Building your OwnFix Report…");
    const { v, jobs: every } = await this.recordJobs(), jobs = every.filter(j => want.includes(j.id));
    // photos from before v7 have the location printed in the strip at the bottom, so the shared copy leaves the strip off
    const small = async (p) => {
      try {
        const img = await createImageBitmap(p.blob);
        const tall = p.clean ? img.height : Math.min(img.height, p.area ? p.area.h : Math.floor(img.height / 1.12));
        const c = document.createElement("canvas"); const W = Math.min(p.kind === "vin" ? 1600 : 640, img.width); // the number has to be readable when somebody zooms in
        c.width = W; c.height = Math.round(tall * W / img.width);
        c.getContext("2d").drawImage(img, 0, 0, img.width, tall, 0, 0, c.width, c.height);
        return c.toDataURL("image/jpeg", p.kind === "vin" ? 0.85 : 0.7);
      } catch (e) { return ""; }
    };
    const plain = { verified: "read from the photo", unread: "not checked (no signal)", photo: "in the photo (the app couldn't read it, so zoom in to check it)", notverified: "NOT verified by the photo" };
    let body = "";
    for (const j of jobs) {
      const ph = (await DB.photosFor(j.id)).sort((a, b) => a.takenAt - b.takenAt);
      const pick = [];
      for (const k of ["odo_start", "vin", "before", "oldpart", "newpart", "receipt", "after", "odo_end"]) pick.push(...ph.filter(p => p.kind === k).slice(0, k === "before" || k === "after" ? 2 : 1));
      let imgs = "";
      for (const p of pick) { const d = await small(p); if (d) imgs += `<figure><img src="${d}" alt=""><figcaption>${esc(nameOf(j, p.kind))}<br>${fmt(p.takenAt)}</figcaption></figure>`; }
      body += `<section><h2>${esc(j.title)}</h2>
        <p>${j.shop ? `Done by a shop on ${esc(dayOf(j.doneOn))}${j.startMiles != null && !j.any ? `<br>${j.gear ? "Hours" : "Miles"} on the invoice: ${Number(j.startMiles).toLocaleString("en-US")}` : ""}${(x => x && x.state === "yes" ? `<br><b>Shop Verified by ${esc(x.name)}, ${esc(x.town)}</b>` : "<br>The shop hasn't confirmed this one")(Sync.seal(j.id))}` : `${fmt(j.startedAt)} to ${fmt(j.closedAt)}`}${j.shop ? "" : j.gear ? (j.noMeter ? "" : `<br>Hours: ${hours(j.startMiles).replace(/ hours?/, "")}`) : `<br>Miles: ${miles(j.startMiles)} → ${miles(j.endMiles)}`}
        ${j.startCheck ? `<br>${j.gear ? "Hours" : "Starting miles"}: ${plain[j.startCheck] || ""}` : ""}${j.endCheck ? `<br>Ending miles: ${plain[j.endCheck] || ""}` : ""}${j.vinCheck ? `<br>${nameOf(j, "vin")}: ${j.shop ? "on the invoice" : plain[j.vinCheck] || ""}` : ""}${j.quick ? "<br>The VIN and miles weren't checked" : j.gear && j.noVin && !j.any ? "<br>No serial number on it" : ""}
        ${placeInfo(j, ph) ? `<br>Done at: <b>${esc(j.place)}</b><br>${esc(placeInfo(j, ph).word)}` : ""}
        <br>Record: <b>${esc(status(j, ph).name)}</b>${(j.parts || []).length ? `<br>Part numbers: ${esc(j.parts.join(", "))}` : ""}${j.noSwap ? "<br>Nothing was replaced" : ""}${j.noParts ? "<br>No parts bought" : ""}
        ${J.workSpan(ph.concat(j.away || [])) ? `<br>Before to after photos: ${J.spanText(J.workSpan(ph.concat(j.away || [])))}` : ""}${j.restoredAt ? `<br>Brought in from a backup ${fmtDate(j.restoredAt)}; every photo matched its fingerprint` : ""}
        ${j.safetySeenAt ? `<br>Safety suggestions seen ${fmt(j.safetySeenAt)}` : ""}
        ${(j.tools || []).length ? `<br>Tools: ${esc(j.tools.join(", "))}` : ""}${j.notes ? `<br>Notes: ${esc(j.notes)}` : ""}</p>
        <div class="g">${imgs}</div>
        <details><summary>Fingerprints (${ph.length + (j.away || []).length})</summary><p class="fp">${ph.concat(j.away || []).map(p => `${esc(nameOf(j, p.kind))} ${fmt(p.takenAt)}: ${esc(p.hash || "")}`).join("<br>")}</p></details>
      </section>`;
    }
    const logo = await fetch("logo-word.png?v=3").then(r => r.blob()).then(b => new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); })).catch(() => "");
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OwnFix Report - ${esc(v.name)}</title><style>body{margin:0;background:#f3f5f9;color:#0a1c3f;font-family:Arial,sans-serif;text-align:center}
header{background:#00153c;color:#fff;border-bottom:5px solid #c8102e;padding:14px}h1{margin:0 0 6px}h1 img{width:100%;max-width:420px;border:0;border-radius:0}main{max-width:700px;margin:0 auto;padding:12px}
section{background:#fff;border:1px solid #c3cde0;border-radius:12px;padding:14px;margin:12px 0}h2{color:#0a1c3f;font-size:18px;margin:0 0 6px}
.g{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}figure{margin:0;width:calc(50% - 6px)}img{width:100%;border-radius:6px;border:1px solid #c3cde0}
figcaption{font-size:12px;color:#41527a}.fp{font-size:11px;color:#41527a;word-break:break-all;text-align:left}p{line-height:1.5}.n{color:#41527a;font-size:13px}</style></head>
<body><header><h1>${logo ? `<img src="${logo}" alt="OwnFix">` : "OwnFix"}</h1><div>${v.any ? "Maintenance" : v.gear ? "Equipment" : "Vehicle"} report</div></header><main>
<section><h2>${esc(v.name)}</h2>${v.vin ? `<p>${v.gear ? "Serial number" : "VIN"} ${esc(v.vin)}</p>` : ""}<p>${jobs.length} job${jobs.length === 1 ? "" : "s"} · made ${fmt(Date.now())}</p>
<p class="n">Every photo was taken with the OwnFix in-app camera (no gallery uploads), stamped with the date and time, and fingerprinted when it was taken. ${v.any ? "" : `The app reads the ${v.gear ? "hour meter and serial number" : "odometer and VIN"} photos and marks any reading it couldn't confirm. `}Videos stay on the owner's phone; their fingerprints are listed.</p></section>
${body}</main></body></html>`;
    unbusy();
    const name = `OwnFix Report ${v.name} ${new Date().toISOString().slice(0, 10)}.html`.replace(/[^A-Za-z0-9 ._-]/g, "");
    const file = new File([html], name, { type: "text/html" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = this.url(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  },

  // ---- the report: see it, leave pictures out, then send, print or save (12/26, Tom) ----
  rep: null,
  async reportOf(j) { // everything that goes on it, for the screen and for the PDF
    const every = (await DB.photosFor(j.id)).sort((a, b) => a.takenAt - b.takenAt), pics = every.filter(p => p.kind !== "video"), vids = every.filter(p => p.kind === "video" && (p.clean || !p.geo)), s = status(j, every), span = J.spanText(J.workSpan(every.concat(j.away || [])));
    if (j.shop) {
      const seal = Sync.seal(j.id), ok = seal && seal.state === "yes", pick = j.shopPick || {}, word = j.gear ? "Hours" : "Miles", on = j.startMiles != null && !j.any;
      return { j, pics, vids: [], at: null, videos: 0, badge: s.name, number: C.reportNo(j.id), list: shopTicks(j, s),
        glance: [["Record", s.name], ["Done on", fmtDate(C.doneAt(j))], on ? [word, Number(j.startMiles).toLocaleString("en-US")] : null, ["Pictures", `${pics.length} of ${pics.length}`]].filter(Boolean),
        lines: [[j.any ? "For" : j.gear ? "Equipment" : "Vehicle", j.vehicle], j.vin && !j.any && [j.gear ? "Serial number" : "VIN", j.vin], ["Done by", ok ? seal.name : pick.name || "A shop"], (ok ? seal.town : pick.town) && ["Where", ok ? seal.town : pick.town], ok && ["Shop said yes", fmtDate(seal.at)], on && [`${word} on the invoice`, Number(j.startMiles).toLocaleString("en-US")], j.invoice && ["Invoice number", j.invoice], (j.parts || []).length && ["Part numbers", j.parts.join(", ")]].filter(Boolean) };
    }
    const at = placeInfo(j, every), number = C.reportNo(j.id), mi = j.startMiles != null && j.endMiles != null;
    const glance = [["Record", s.name], ["Finished", fmtDate(j.closedAt)], span ? ["Time", span] : null, j.gear ? (j.noMeter ? null : ["Hours", hours(j.startMiles).replace(/ hours?/, "")]) : mi ? ["Miles", miles(j.endMiles).replace(/ miles?/, "")] : null, ["Pictures", `${pics.length} of ${pics.length}`]].filter(Boolean);
    const lines = [[j.any ? "For" : j.gear && !j.quick ? "Equipment" : "Vehicle", j.vehicle], j.vin && [j.gear ? "Serial number" : "VIN", j.vin], at && ["Address", at.place], !j.gear && mi && ["Miles", `${miles(j.startMiles)} to ${miles(j.endMiles)}`],
      (j.parts || []).length && ["Part numbers", j.parts.join(", ")], (j.tools || []).length && ["Tools used", j.tools.join(", ")]].filter(Boolean);
    const list = confirmed(j, s, every, span) + (j.safetySeenAt ? tick(true, `Safety suggestions seen ${fmt(j.safetySeenAt)}`) : ""); // the same list that's on the job
    return { j, pics, vids, at, videos: every.length - pics.length, badge: s.name, number, glance, lines, list };
  },
  async report(ids, sharing) {
    const jobs = [];
    for (const id of ids) { const j = await DB.get("jobs", id); if (j && j.closedAt) jobs.push(await this.reportOf(j)); }
    if (!jobs.length) return;
    this.go("report"); this.rep = { jobs, ids, sharing: !!sharing, address: false, on: new Set(jobs.flatMap(x => x.pics.concat(x.vids).map(p => p.id))) };
    const canShare = Sync.on() || Sync.S.ready;
    $("main").innerHTML = `<p class="note tapnote">Tap a picture to leave it out.${jobs.some(x => x.pics.some(p => p.kind === "receipt")) ? " Leave out a receipt if it shows a card number." : ""}</p>
      ${jobs.map((x, n) => `<section class="paper"><div class="phead"><img src="logo-print.jpg?v=1" alt="OwnFix"><p><b>Report ${x.number}</b><br>${fmtDate(Date.now())}</p></div>
        <h2>${esc(x.j.title)}</h2><p class="for">${esc(x.j.vehicle)}</p>
        <div class="glance">${x.glance.map(([a, b]) => `<div><small>${a}</small><b${a === "Pictures" ? ` id="count${n}"` : ""}>${esc(b)}</b></div>`).join("")}</div>
        <h3>Details</h3><dl>${x.lines.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
        <h3>What was confirmed</h3><div class="ticks">${x.list}</div>
        ${x.j.notes ? `<h3>Notes</h3><p class="pl">${esc(x.j.notes)}</p>` : ""}
        <h3>Photos</h3><div class="ppicks">${x.pics.map(p => `<button type="button" class="ppick" id="pick-${p.id}" role="checkbox" onclick="App.pickOne('${p.id}')"><img src="${this.url(p.blob)}" alt=""><i></i><span><b>${esc(nameOf(x.j, p.kind))}</b><br>${fmt(p.takenAt)}</span></button>`).join("")}</div>
        ${x.vids.length && canShare ? `<h3>Videos</h3><p class="note">These go with a share code. They can't be printed.</p><div class="ppicks">${x.vids.map(p => `<button type="button" class="ppick" id="pick-${p.id}" role="checkbox" onclick="App.pickOne('${p.id}')"><div class="vpic">&#9654; ${mmss(p.secs || 0)}</div><i></i><span><b>Video</b><br>${fmt(p.takenAt)}</span></button>`).join("")}</div>` : ""}</section>`).join("")}
      <div class="stick${canShare ? " two" : ""}">${sharing ? "" : `<button class="btn gold" id="makePack" onclick="App.makePack()">Print</button>`}${canShare ? `<button class="btn ${sharing ? "gold" : "navy"}" onclick="App.shareSetup()">Get a share code</button>` : ""}</div>`;
    this.showPicks(); scrollTo(0, 0);
  },
  pickOne(pid) { const on = this.rep.on; if (on.has(pid)) on.delete(pid); else on.add(pid); this.showPicks(); },
  showPicks() {
    const { jobs, on } = this.rep;
    for (const p of jobs.flatMap(x => x.pics.concat(x.vids))) { const b = $("pick-" + p.id); if (!b) continue; const yes = on.has(p.id); b.classList.toggle("on", yes); b.setAttribute("aria-checked", yes); b.querySelector("i").textContent = yes ? "\u2713" : ""; }
    jobs.forEach((x, n) => { $("count" + n).textContent = `${x.pics.filter(p => on.has(p.id)).length} of ${x.pics.length}`; });
  },
  // ---- 12/28 (Tom): a share code for any report, a car, a house, a tractor. "They should be able to see the whole report, including
  // photos", and the videos. The house address and GPS stay off unless he turns them on, and off takes them off the photos too. ----
  shareBack() { return this.report(this.rep.ids, this.rep.sharing); },
  shareSetup() {
    const { jobs, on, address } = this.rep, pics = jobs.flatMap(x => x.pics).filter(p => on.has(p.id)), vids = jobs.flatMap(x => x.vids).filter(p => on.has(p.id)), homes = jobs.filter(x => x.at || this.houseNumber(x)), places = [...new Set(homes.filter(x => x.at).map(x => x.at.place))];
    this.go("share");
    const some = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    $("main").innerHTML = `<div class="card"><h2>Get a share code</h2>
      <p class="note">Give somebody the code and they see this report on their phone or computer. They don't need the app.</p>
      <div style="font-size:18px;font-weight:bold">${esc(this.shareThing())}</div><div class="note">${some(jobs.length, "job")}, ${some(pics.length, "picture")}, ${some(vids.length, "video")}</div></div>
      ${homes.length ? `<div class="card"><h2>Address and GPS</h2><button class="switch ${address ? "on" : ""}" role="switch" aria-checked="${address}" onclick="App.rep.address = !App.rep.address; App.shareSetup()"><b>Show the address</b><span>${address ? "On" : "Off"}</span><i></i></button>
        <p class="note" style="margin-bottom:0">${address ? (places.length ? `They'll see <b>${esc(places.join("; "))}</b>, and the address and GPS stamp stays on the photos.` : "They'll see the house number picture.") : places.length ? "We take the address and GPS stamp off the photos and leave out the house number picture." : "We leave out the house number picture."}</p></div>` : ""}
      <div class="card"><h2>What they see</h2><p class="note" style="margin:0"><b>Everything on the report:</b> the jobs, dates, ${jobs.some(x => !x.j.gear) ? "VIN, miles, " : jobs.some(x => x.j.vin) ? "serial number, " : ""}notes, tools, parts, receipts, pictures and videos.<br><br><b>Never:</b> your name or email${homes.length && !address ? ", or the address" : ""}. Look over your notes, job names and receipts for anything private, like a card number.</p></div>
      <button class="btn gold" onclick="App.makeCode()">Get the code</button>
      <button class="btn ghost" onclick="App.back()">Leave out a picture</button>`;
    scrollTo(0, 0);
  },
  // 12/28: a house number picture is the address, even on a job where he never typed one or had the GPS off
  houseNumber(x) { return !!x.j.any && x.pics.some(p => p.kind === "vin"); },
  shareThing() { const things = [...new Set(this.rep.jobs.map(x => x.j.vehicle))]; return things.length > 2 ? `${things.length} things` : things.join(" and "); },
  async makeCode() {
    if (!Sync.on()) {
      const r = await pop({ title: "Log in first", text: "A share code shows a report you've saved online, so it needs online records turned on.", buttons: [{ text: "Log in or make an account", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
      if (r.value) { const rep = this.rep; if (await this.signIn()) { this.rep = rep; this.shareSetup(); } }
      return;
    }
    const { jobs, on, address } = this.rep;
    busy("Saving your jobs online\u2026");
    let code;
    try {
      await Sync.now();
      for (const x of jobs) if (!(await Sync.isSaved(await DB.get("jobs", x.j.id)))) throw Object.assign(new Error("Your jobs are still saving online. Give it a minute with a good signal and try again."), { plain: true });
      const files = [];
      for (const x of jobs) {
        const hide = !!x.at && !address;
        for (const p of x.pics.filter(p => on.has(p.id) && !(p.kind === "vin" && x.j.any && !address))) files.push({ id: p.id, type: "image/jpeg", blob: await this.buyerCopy(p, hide || !p.clean) });
        for (const p of x.vids.filter(p => on.has(p.id))) files.push({ id: p.id, type: p.blob.type.split(";")[0] || "video/webm", blob: p.blob });
      }
      code = await Sync.shareCode({ jobs: jobs.map(x => x.j.id), thing: this.shareThing(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, address, places: address ? Object.fromEntries(jobs.filter(x => x.at).map(x => [x.j.id, { place: x.at.place, word: x.at.word }])) : {}, files,
        onStep: (n, all, video) => busy(`Sending ${video ? "video" : "picture"} ${n + 1} of ${all}. Keep OwnFix open.`) });
    } catch (e) { unbusy(); await pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal to make a code. Try again when you have one." : e.plain || e.status ? e.message : "Close OwnFix, open it again and try once more. Your jobs are still saved.") }); return; }
    unbusy();
    await this.showCode(code); this.home();
  },
  // the picture a buyer gets: big enough to zoom in on, with the stamp strip off when the address is private
  async buyerCopy(p, cut) {
    const img = await createImageBitmap(p.blob), tall = cut ? Math.min(img.height, p.area ? p.area.h : Math.floor(img.height / 1.12)) : img.height, k = Math.min(1, 1800 / Math.max(img.width, tall));
    if (!cut && k === 1 && p.blob.type === "image/jpeg") return p.blob;
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(tall * k);
    c.getContext("2d").drawImage(img, 0, 0, img.width, tall, 0, 0, c.width, c.height);
    return new Promise((res, no) => c.toBlob(b => b ? res(b) : no(new Error("picture")), "image/jpeg", 0.85));
  },
  async showCode(code) {
    const row = Sync.codes().find(c => c.code === code) || { thing: "" }, link = `https://ownfixapp.com/lookup.html#${code}`;
    const words = `Here's my OwnFix Report${row.thing ? ` for ${row.thing}` : ""}. Tap to see it:\n${link}`; // 12/29 (Tom): one tap opens it, no code to type
    let line = "They tap the link and the report opens. It works until you turn it off.";
    while (true) {
      const r = await pop({ title: "Send your report", text: `${line}<br><br>For a paper ad or a window sign, use the code:<b class="bigcode">${spaced(code)}</b>They type it in at ownfixapp.com/lookup.html`, buttons: [{ text: "Send the report", cls: "gold", value: "send" }, { text: "Copy the link", cls: "navy", value: "copy" }, { text: "Done", cls: "ghost", value: "" }] });
      if (!r.value) return;
      if (r.value === "send" && navigator.share) { try { await navigator.share({ title: "OwnFix Report", text: words }); continue; } catch (e) { if (e.name === "AbortError") continue; } }
      try { await navigator.clipboard.writeText(link); line = "<b>Link copied.</b> Paste it in a text, an email or your ad."; } catch (e) { line = `Copy this link: ${esc(link)}`; }
    }
  },
  // ---------------- the For Sale package (12/31, Tom) ----------------
  // Front screen > Sell it > pick a package > one page to fill in > everything on one screen.
  saleCar() { const v = vehicle(); return { name: (Sales.get(v) || {}).name || v.name, vin: v.vin || "", gear: !!v.gear }; },
  async sell() {
    const v = vehicle(), sale = Sales.get(v);
    if (!Buy.on()) return this.home();
    if (sale && sale.code && Sync.on() && Sync.codes().length && !Sync.codes().some(c => c.code === sale.code)) { Sales.set(v, { ...sale, code: "" }); return this.sell(); } // turned off under My account
    if (sale) return sale.code ? this.saleDone() : this.saleForm();
    this.go("sell");
    const box = (key, title, list) => `<div class="card"><h2>${title}</h2><b class="bigcode">${Buy.ITEMS[key].price}</b><ul class="gets">${list.map(x => `<li>${x}</li>`).join("")}</ul><button class="btn gold" onclick="App.buySale('${key}')">Pick this one</button></div>`;
    // 12/31 (Tom): a mower doesn't need the $19.99 one
    $("main").innerHTML = `<h1 class="head">For Sale Package</h1><p class="note">A buyer can see every job you did on it. That's what helps you get your price.</p>
      ${v.gear ? box("quick", "Quick", ["For mowers, tools and other small stuff", "A for-sale page with your pictures, price and every job", "Your ad written for Facebook, Craigslist and OfferUp", "A simple for sale sign to print"]) : ""}
      ${box("everyday", "Everyday", ["A for-sale page with your pictures, price and every job", "A window sign with a QR code, ready to print", v.gear ? "Your ad written for Facebook, Craigslist and OfferUp" : "Your ad written for Facebook, Craigslist, OfferUp, Cars.com and Autotrader", "A picture of your report to put in the ad", "A bill of sale to print"])}
      ${v.any ? "" : box("classic", "Classic", ["Everything in Everyday", `The story of your ${v.gear ? "machine" : "vehicle"}, and what's original on it`, v.gear ? "Your ad written for eBay too" : "Your ad written for eBay, Hemmings and Bring a Trailer too"])}`;
    scrollTo(0, 0);
  },
  async buySale(plan) { if (!(await Buy.ask(plan))) return; const v = vehicle(); Sales.set(v, { id: uid(), plan }); return this.saleForm(); },
  async saleForm() {
    const v = vehicle(), sale = Sales.get(v), jobs = (await this.recordJobs()).jobs, pics = await Sales.pics(sale), classic = sale.plan === "classic", up = !!sale.code;
    this.go("saleform");
    if (sale.miles === undefined) { const at = C.lastKnownMiles(jobs, v); if (at != null) sale.miles = at; }
    const box = (key, label, hint, more = "") => `<label for="sale-${key}" class="placel">${label}</label><input id="sale-${key}" data-sale="${key}" value="${esc(sale[key] == null ? "" : sale[key])}" placeholder="${esc(hint)}" ${more}>`;
    const area = (key, label, hint, max = 1500) => `<label for="sale-${key}" class="placel">${label}</label><textarea id="sale-${key}" data-sale="${key}" maxlength="${max}" placeholder="${esc(hint)}">${esc(sale[key] || "")}</textarea>`;
    $("main").innerHTML = `<h1 class="head">${up ? "Change your ad" : "Your ad"}</h1><p class="note"><b>${esc(v.name)}</b></p>
      <div class="card">${box("price", "Your price", "21,500", 'inputmode="numeric" maxlength="12"')}${v.noMeter || v.any ? "" : box("miles", v.gear ? "Hours on it" : "Miles on it", v.gear ? "450" : "98,000", 'inputmode="numeric" maxlength="12"')}
        ${box("town", "Your town", "Sanford, Maine", 'maxlength="80"')}${box("contact", "Your phone number, so buyers can reach you", "207-555-0100", 'maxlength="120"')}
        <p class="note" style="margin:8px 0 0">Anybody with the link or the sign will see this.</p></div>
      <div class="card">${area("about", "What's good about it", "Runs great, new tires, no rust")}${area("fix", "What it needs, if anything", "Small dent in the back bumper")}
        ${classic ? area("story", "Its story", "Where it came from, who had it, what you did to it", 4000) + area("original", "What's original", "Original engine and paint") : ""}</div>
      ${up ? "" : `<div class="card"><h2>Pictures for the ad</h2>${this.picsPanel(pics)}</div>
      <div class="card"><h2>Your OwnFix Report</h2><p class="note">${jobs.length} finished job${jobs.length === 1 ? "" : "s"} will be on your for-sale page, with the pictures. Your notes show too, so look them over first. Videos stay on this phone.</p>
        <button class="switch ${sale.receipts ? "on" : ""}" role="switch" aria-checked="${!!sale.receipts}" onclick="App.saleReceipts()"><b>Show receipts</b><span>${sale.receipts ? "On" : "Off"}</span><i></i></button>${sale.receipts ? `<p class="note" style="margin:8px 0 0">Make sure none of them show a card number.</p>` : ""}</div>`}
      <button class="btn gold" onclick="${up ? "App.saveSale()" : "App.makeSale()"}">${up ? "Save the changes" : "Make my package"}</button>`;
    for (const el of document.querySelectorAll("[data-sale]")) el.oninput = () => this.keepSale();
    $("sale-contact").onchange = e => { e.target.value = C.dashed(e.target.value); this.keepSale(); };
    this.keepSale(); scrollTo(0, 0);
  },
  // the pictures for the ad: the same on the page they fill in and on number 3 of the package
  picsPanel(pics) {
    return `<p class="note">${pics.length ? `You have ${pics.length}. ` : ""}Get all four sides, the inside, the engine, the miles and anything that needs work.</p>
        ${pics.length < 30 ? `<button class="btn gold" onclick="App.salePic()">Take pictures</button><button class="btn navy" onclick="App.pickSalePics()">Pick from my photos</button>` : ""}
        ${pics.length ? `<div class="ppicks">${pics.map(p => `<div class="salepic"><img src="${this.url(p.blob)}" alt=""><button class="link" onclick="App.dropSalePic('${p.id}')">Take it out</button></div>`).join("")}</div>` : ""}`;
  },
  async addPhone() { await this.saleForm(); $("sale-contact").scrollIntoView({ block: "center" }); $("sale-contact").focus(); },
  // saved as they type, so a phone call doesn't lose it
  keepSale() {
    const v = vehicle(), sale = { ...Sales.get(v) }; if (!sale.id) return {};
    for (const el of document.querySelectorAll("[data-sale]")) { const k = el.dataset.sale, words = el.value.trim(); sale[k] = k === "price" || k === "miles" ? (words.replace(/\.\d*$/, "").replace(/\D/g, "") ? Number(words.replace(/\.\d*$/, "").replace(/\D/g, "")) : null) : words; }
    Sales.set(v, sale); return sale;
  },
  async saleAgain() { this.keepSale(); const y = scrollY; await this.saleForm(); scrollTo(0, y); },
  async saleReceipts() { const v = vehicle(), sale = this.keepSale(); Sales.set(v, { ...sale, receipts: !sale.receipts }); return this.saleAgain(); },
  async salePic() {
    const v = vehicle(), sale = this.keepSale(), jobId = "sale-" + sale.id;
    const taken = await Cam.many(v.name, 30 - (await DB.photosFor(jobId)).length, async shot => DB.put("photos", { id: "sale-" + uid(), jobId, kind: "sale", takenAt: Date.now(), blob: await this.buyerCopy({ blob: shot }, false) }));
    if (taken) return this.salePicsChanged();
  },
  // On the page they fill in, just show them. Once the package is made, they go on the for-sale page too, with the same link.
  async salePicsChanged() {
    if (this.screen !== "saledone") return this.saleAgain();
    await this.sendSalePics(); return this.saleDone(3);
  },
  salePicsWait(sale, pics) { const up = sale.up || {}, have = new Set(pics.map(p => p.id)); return pics.some(p => up[p.id] === undefined) || Object.keys(up).some(id => !have.has(id)); },
  async sendSalePics() {
    const v = vehicle(), sale = Sales.get(v), pics = await Sales.pics(sale), up = sale.up || {}, add = pics.filter(p => up[p.id] === undefined), keep = pics.filter(p => up[p.id] !== undefined);
    if (!this.salePicsWait(sale, pics)) return;
    busy("One second\u2026");
    try {
      const numbers = await Sync.salePics(sale.code, add.map(p => ({ type: "image/jpeg", blob: p.blob, takenAt: p.takenAt })), keep.map(p => up[p.id]), (n, all) => busy(`Sending picture ${n + 1} of ${all}. Keep OwnFix open.`));
      Sales.set(v, { ...Sales.get(v), up: Object.fromEntries([...keep.map(p => [p.id, up[p.id]]), ...add.map((p, i) => [p.id, numbers[i]])]) });
      unbusy();
    } catch (e) { unbusy(); await pop({ title: "Not on your page yet", text: `${esc(e.offline ? "You need a signal for this." : e.status ? e.message : "Something went wrong.")} Your pictures are saved on this phone. Open number 3 and tap <b>Put them on my page</b> to try again.` }); }
  },
  // 12/31 (Tom): "It doesn't really matter at that point whether it's a camera or out of the photo array." Only for the ad: a job's photos
  // still come from the camera and nowhere else. Every one is drawn again, so the place it was taken never goes along with it.
  pickSalePics() {
    const pick = document.createElement("input"); pick.type = "file"; pick.accept = "image/*"; pick.multiple = true;
    pick.onchange = () => pick.files.length && this.addSalePics([...pick.files]);
    pick.click();
  },
  async addSalePics(files) {
    const sale = this.keepSale(), jobId = "sale-" + sale.id, room = 30 - (await DB.photosFor(jobId)).length, now = Date.now(); let bad = 0;
    for (const [n, f] of files.slice(0, room).entries()) {
      busy(`Adding picture ${n + 1} of ${Math.min(files.length, room)}.`);
      try {
        const img = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        await DB.put("photos", { id: "sale-" + uid(), jobId, kind: "sale", takenAt: now + n, blob: await new Promise((res, no) => c.toBlob(b => b ? res(b) : no(new Error("picture")), "image/jpeg", 0.85)) });
      } catch (e) { bad++; }
    }
    unbusy();
    if (bad) await pop({ title: "Some didn't open", text: `${bad} picture${bad === 1 ? "" : "s"} couldn't be added. Try a different one, or take it with the camera.` });
    if (files.length > room) await pop({ title: "That's 30 pictures", text: "That's the most an ad can hold. Take one out to add another." });
    return this.salePicsChanged();
  },
  async dropSalePic(id) {
    if (this.screen === "saledone" && (await Sales.pics(Sales.get(vehicle()))).length < 2) { await pop({ title: "Keep at least one", text: "Your page needs a picture. Add another one first, then take this one out." }); return; }
    await DB.del("photos", id); return this.salePicsChanged();
  },
  saleWords(sale) { return Object.fromEntries(["plan", "price", "miles", "town", "contact", "about", "fix", "story", "original", "colorOut", "colorIn", "equip", "name", "built", "off"].filter(k => sale[k] != null && sale[k] !== "" && (sale.plan === "classic" || !["story", "original"].includes(k))).map(k => [k, sale[k]])); },
  async makeSale() {
    const v = vehicle(), sale = this.keepSale(), pics = await Sales.pics(sale);
    if (!sale.price) { await pop({ title: "Add your price", text: "Buyers skip an ad with no price on it." }); $("sale-price").focus(); return; }
    if (!pics.length) { await pop({ title: "Take a picture first", text: "You need at least one picture. More is better." }); return; }
    if (!sale.contact) { const r = await pop({ title: "No way to reach you?", text: "Somebody who scans the sign won't know how to get hold of you.", buttons: [{ text: "Add it", cls: "gold", value: false }, { text: "Leave it off", cls: "ghost", value: true }] }); if (!r.value) { $("sale-contact").focus(); return; } }
    if (!Sync.on()) {
      const r = await pop({ title: "Log in first", text: "Your for-sale page is online, so it needs online records turned on.", buttons: [{ text: "Log in or make an account", cls: "gold", value: true }, { text: "Not now", cls: "ghost", value: false }] });
      if (r.value) { await this.signIn(); if (Sync.on()) return this.saleForm(); }
      return;
    }
    busy("Saving your jobs online\u2026");
    try {
      await Sync.now();
      const { jobs } = await this.recordJobs(), files = [];
      for (const j of jobs) if (!(await Sync.isSaved(j))) throw Object.assign(new Error("Your jobs are still saving online. Give it a minute with a good signal and try again."), { plain: true });
      for (const p of pics) files.push({ sale: true, takenAt: p.takenAt, type: "image/jpeg", blob: p.blob });
      for (const j of jobs) for (const p of (await DB.photosFor(j.id)).sort((a, b) => a.takenAt - b.takenAt)) if (p.kind !== "video" && (p.kind !== "receipt" || sale.receipts)) files.push({ id: p.id, type: "image/jpeg", blob: await this.buyerCopy(p, !p.clean) });
      const code = await Sync.shareCode({ jobs: jobs.map(j => j.id), thing: v.name, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, address: false, places: {}, sale: this.saleWords(sale), files, onStep: (n, all) => busy(`Sending picture ${n + 1} of ${all}. Keep OwnFix open.`) });
      Sales.set(v, { ...Sales.get(v), code, jobIds: jobs.map(j => j.id), up: Object.fromEntries(pics.map((p, n) => [p.id, n])), shots: files.filter(f => !f.sale).length });
    } catch (e) { unbusy(); await pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal for this. What you typed is saved." : e.plain || e.status ? e.message : "Close OwnFix, open it again and try once more. What you typed is saved.") }); return; }
    unbusy(); return this.saleDone();
  },
  async saveSale() {
    const sale = this.keepSale();
    if (!sale.price) { await pop({ title: "Add your price", text: "Buyers skip an ad with no price on it." }); return; }
    busy("One second\u2026");
    try { await Sync.editSale(sale.code, this.saleWords(sale)); } catch (e) { unbusy(); await pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal to change this." : e.message) }); return; }
    unbusy();
    await pop({ title: "Your page is changed", text: "The link and the QR code are still the same. If you changed the price, miles or how to reach you, print a new window sign and fix it in your ads too." });
    return this.saleDone();
  },
  // ---- 12/31 (Tom): "everything that has power this, power that." Tap what it has and it lights up. The VIN fills in the rest. ----
  // Every category works the same (12/31, Tom: "They should even be able to add more to each one, like safety. If they want to add or delete
  // one, they should be able to."): lit = it's on there, tap it to take it off, type in the box to add one.
  fromPaper: "",
  async equip(at) {
    busy("One second\u2026"); const sale = await this.saleSpecs(); unbusy();
    const has = sale.equip || [], cat = sale.cat || {}, off = sale.off || [], vin = sale.safety || [], listed = new Set(S4.EQUIPMENT.flatMap(([, list]) => list));
    const groups = S4.GROUPS.map(t => {
      const own = has.filter(x => !listed.has(x) && (S4.GROUPS.includes(cat[x]) ? cat[x] : "Other") === t), usual = t !== "Safety" ? (S4.EQUIPMENT.find(([n]) => n === t) || [t, []])[1] : vin.length ? [] : ["Front airbags", "Anti-lock brakes", "Stability control", "Backup camera"];
      return [t, [...(t === "Safety" ? vin.map(x => [x, !off.includes(x), true]) : []), ...usual.map(x => [x, has.includes(x)]), ...own.filter(x => !usual.includes(x)).map(x => [x, true])]];
    });
    this.go("saleequip");
    $("main").innerHTML = `<h1 class="head">What it has</h1><p class="note">Lit up means it's on there. Tap to turn one on or off, or add your own.</p>
      ${groups.map(([t, list], n) => `<div class="card" id="cat-${n}"><h2>${t}</h2>${t === "Safety" && vin.length ? `<p class="note">These came from your VIN. Turn off any it doesn't have.</p>` : ""}<div class="sites">${list.map(([x, on, isVin]) => this.hasButton(x, on, t, isVin)).join("")}</div>
        <div class="addown"><input id="own-${n}" maxlength="60" placeholder="Add your own" aria-label="Add your own" enterkeyhint="done" onkeydown="if (event.key === 'Enter') { event.preventDefault(); App.addHas(${n}); }"><button class="btn navy" onclick="App.addHas(${n})">Add</button></div></div>`).join("")}
      <div class="card"><h2>Colors</h2>
        <label for="colorOut" class="placel">Outside color</label><input id="colorOut" maxlength="40" placeholder="Black" value="${esc(sale.colorOut || "")}"><label for="colorIn" class="placel">Inside color</label><input id="colorIn" maxlength="40" placeholder="Gray" value="${esc(sale.colorIn || "")}"></div>
      <div class="stick"><button class="btn gold" onclick="App.equipDone()">Done</button></div>`;
    for (const id of ["colorOut", "colorIn"]) $(id).oninput = () => this.keepHas();
    const card = at && $("cat-" + S4.GROUPS.indexOf(at)); scrollTo(0, card ? Math.max(0, card.getBoundingClientRect().top + scrollY - 90) : 0);
  },
  hasButton: (x, on, t, isVin) => `<button class="site has" data-has="${esc(x)}" data-cat="${t}"${isVin ? " data-vin" : ""} aria-pressed="${Boolean(on)}" onclick="App.flipHas(this)">${esc(x)}</button>`,
  flipHas(b) { b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); this.keepHas(); },
  addHas(n) {
    const box = $("own-" + n), words = box.value.replace(/\s+/g, " ").trim(); if (!words) return box.focus();
    const same = [...document.querySelectorAll("[data-has]")].find(b => b.dataset.has.toLowerCase() === words.toLowerCase()); // it's already there: light it up
    if (same) { same.setAttribute("aria-pressed", true); same.scrollIntoView({ block: "center" }); } else $("cat-" + n).querySelector(".sites").insertAdjacentHTML("beforeend", this.hasButton(words, true, S4.GROUPS[n]));
    box.value = ""; this.keepHas();
  },
  keepHas() {
    const v = vehicle(), sale = Sales.get(v), all = [...document.querySelectorAll("[data-has]")], lit = b => b.getAttribute("aria-pressed") === "true", mine = all.filter(b => !("vin" in b.dataset) && lit(b)), vin = all.filter(b => "vin" in b.dataset);
    Sales.set(v, { ...sale, equip: mine.map(b => b.dataset.has), cat: Object.fromEntries(mine.map(b => [b.dataset.has, b.dataset.cat])), ...(vin.length ? { off: vin.filter(b => !lit(b)).map(b => b.dataset.has) } : {}), colorOut: $("colorOut").value.trim(), colorIn: $("colorIn").value.trim() });
  },
  async equipDone() {
    S4.GROUPS.forEach((t, n) => { if ($("own-" + n).value.trim()) this.addHas(n); }); // typed it and went straight to Done
    this.keepHas(); const back = this.fromPaper; this.fromPaper = "";
    await this.pushSale(); await this.saleDone(2);
    if (back) return this.viewPaper(back);
  },
  // what they changed goes on their page too, with the same link
  async pushSale() {
    const sale = Sales.get(vehicle()); busy("One second\u2026");
    try { await Sync.editSale(sale.code, this.saleWords(sale)); unbusy(); }
    catch (e) { unbusy(); await pop({ title: "Saved on this phone", text: `${esc(e.offline ? "You need a signal to put it on your page." : e.status ? e.message : "It didn't reach your page.")} Your window sticker has it now. Your page gets it the next time you change something with a signal.` }); }
  },
  // the factory breakdown, read off the VIN one time and kept. No VIN, no signal or a VIN that doesn't add up = it's just left off.
  async saleSpecs() {
    const v = vehicle(), sale = Sales.get(v), vin = v.vin || "";
    if (v.gear || !/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return sale;
    if (sale.specs && sale.safety && sale.specsFor === vin) return sale;
    try {
      const x = await (await fetch(API + "/facts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vin }), signal: AbortSignal.timeout(20000) })).json();
      if (!x.success) return sale;
      const now = { ...Sales.get(v), specs: x.car && !x.car.typo ? C.carRows(x.car) : [], safety: (x.car && !x.car.typo && x.car.safety) || [], specsFor: vin }; Sales.set(v, now); return now;
    } catch (e) { return sale; }
  },
  saleLink: code => `https://ownfixapp.com/lookup.html#${code}`,
  // 12/31 (Tom): "Just words on top of each other. When you click on it, then you can explain it." One opens at a time.
  async saleDone(open) {
    const v = vehicle(), sale = Sales.get(v), pics = await Sales.pics(sale);
    if (!sale.up) { sale.up = Object.fromEntries(pics.map((p, n) => [p.id, n])); Sales.set(v, sale); } // made before pictures could change: they went up in this order
    const link = this.saleLink(sale.code), sites = S4.sitesFor(sale.plan, v.gear);
    this.go("saledone");
    $("main").innerHTML = `<h1 class="head">For Sale Package</h1><p class="note"><b>${esc(this.saleCar().name)}</b>, ${S4.money(sale.price)}</p>
      <details class="card fold" name="pkg"><summary>1. Your for-sale page</summary><p class="note">Your pictures, your price and every job. Send it to anybody.</p><button class="btn gold" onclick="App.sendSale()">Send the link</button><a class="btn ghost" href="${link}" target="_blank" rel="noopener">See it</a></details>
      <details class="card fold" name="pkg"><summary>2. Window sign</summary>${sale.contact ? "" : `<p class="note"><b>There's no phone number on it yet.</b></p><button class="btn gold" onclick="App.addPhone()">Add my phone number</button>`}${v.gear ? "" : `<p class="note"><b>Window sticker:</b> everything it has, like on a new one.</p><button class="btn gold" onclick="App.viewPaper('sticker')">View the window sticker</button><button class="btn navy" onclick="App.equip()">${(sale.equip || []).length ? "Change what it has" : "Pick what it has"}</button>`}
        <p class="note"><b>For sale sign:</b> big letters they can read from the road.</p><button class="btn ${v.gear ? "gold" : "ghost"}" onclick="App.viewPaper('sign')">View the sign</button></details>
      <details class="card fold" name="pkg"><summary>3. Pictures for your ads</summary>${this.picsPanel(pics)}
        ${this.salePicsWait(sale, pics) ? `<button class="btn gold" onclick="App.salePicsChanged()">Put them on my page</button>` : ""}
        <p class="note">Before you start your ads, save these to your phone.${sale.plan === "quick" ? "" : " One of your report comes with them."}</p><button class="btn navy" onclick="App.salePics()">Save them to my phone</button></details>
      <details class="card fold" name="pkg"><summary>4. Your ads</summary><p class="note">Tap where you want to sell it. Tap it again to turn it off.</p>
        <div class="sites">${sites.map(x => `<button class="site" id="site-${x.key}" aria-pressed="false" onclick="App.flipSite('${x.key}')">${x.name}<small></small></button>`).join("")}</div>
        <button class="btn gold" id="postAds" onclick="App.postAds()"></button></details>
      ${sale.plan === "quick" ? "" : `<details class="card fold" name="pkg"><summary>5. Bill of sale</summary><p class="note">For when somebody says yes. Write in the price, the date and both names.</p><button class="btn gold" onclick="App.viewPaper('bill')">View it</button></details>`}
      <button class="btn navy" onclick="App.saleForm()">Change my price or phone number</button>
      <button class="btn ghost" onclick="App.sold()">I sold it</button>`;
    this.showSites(); scrollTo(0, 0);
    if (open) { const f = document.querySelectorAll(".fold")[open - 1]; f.open = true; scrollTo(0, Math.max(0, f.getBoundingClientRect().top + scrollY - 90)); }
  },
  async sendSale() {
    const v = vehicle(), sale = Sales.get(v), link = this.saleLink(sale.code);
    if (navigator.share) { try { await navigator.share({ title: "For sale", text: `${S4.title(this.saleCar(), sale)}. See the pictures and every job I did:\n${link}` }); return; } catch (e) { if (e.name === "AbortError") return; } }
    let ok = true; try { await navigator.clipboard.writeText(link); } catch (e) { ok = false; }
    await pop({ title: ok ? "Link copied" : "Copy this link", text: esc(link) });
  },
  async saleJobs(sale) { const jobs = []; for (const id of sale.jobIds || []) { const j = await DB.get("jobs", id); if (j) jobs.push(j.shop ? { ...j, seal: Sync.seal(j.id) } : j); } return jobs; },
  // 12/31 (Tom): "You click Craigslist and it lights up, and you click it again and it turns off the glow." Then one button goes through the lit ones.
  litSites() { const v = vehicle(), sale = Sales.get(v), on = sale.sites || []; return S4.sitesFor(sale.plan, v.gear).filter(x => on.includes(x.key)); },
  flipSite(key) {
    const v = vehicle(), sale = Sales.get(v), on = new Set(sale.sites || []), posted = { ...sale.posted };
    if (on.has(key)) on.delete(key); else { on.add(key); delete posted[key]; } // lit again = do it again
    Sales.set(v, { ...sale, sites: [...on], posted }); this.showSites();
  },
  showSites() {
    const sale = Sales.get(vehicle()), on = sale.sites || [], posted = sale.posted || {}, left = this.litSites().filter(x => !posted[x.key]).length;
    for (const b of document.querySelectorAll(".site")) { const key = b.id.slice(5); b.setAttribute("aria-pressed", on.includes(key)); b.querySelector("small").textContent = on.includes(key) && posted[key] ? "\u2713 Posted" : ""; }
    $("postAds").textContent = !on.length ? "Pick a site first" : !left ? "All posted" : left === 1 ? "Post my ad" : `Post my ${left} ads`;
    $("postAds").disabled = !left;
  },
  // One at a time: copy the ad, open the site, and ask when they come back. The sites make the owner tap Post, so that part is theirs.
  async postAds() {
    busy("One second\u2026"); await this.saleSpecs(); unbusy();
    const v = vehicle(), jobs = await this.saleJobs(Sales.get(v)), list = this.litSites().filter(x => !(Sales.get(v).posted || {})[x.key]);
    for (const [n, site] of list.entries()) {
      const sale = Sales.get(v), words = S4.ad(site, { car: this.saleCar(), sale, jobs, link: this.saleLink(sale.code) });
      let text = words, opened = false;
      while (true) {
        const r = await pop({ title: site.name, text: `${list.length > 1 ? `<b>${n + 1} of ${list.length}</b><br>` : ""}${opened ? "Did you post it?" : esc(site.tip)}`, body: opened ? "" : `<textarea id="adWords" translate="no" aria-label="Your ad" style="height:36vh">${esc(text)}</textarea>`,
          buttons: opened ? [{ text: n + 1 < list.length ? "Yes, next one" : "Yes, it's posted", cls: "gold", value: "yes" }, { text: "Open it again", cls: "navy", value: "again" }, ...(n + 1 < list.length ? [{ text: "Skip this one", cls: "ghost", value: "skip" }] : []), { text: "Stop here", cls: "ghost", value: "" }]
            : [{ text: "Copy my ad and open it", cls: "gold", value: "go" }, ...(n + 1 < list.length ? [{ text: "Skip this one", cls: "ghost", value: "skip" }] : []), { text: "Stop here", cls: "ghost", value: "" }] });
        if (!r.value) return this.showSites();
        if (r.value === "skip") break;
        if (r.value === "yes") { const now = Sales.get(v); Sales.set(v, { ...now, posted: { ...now.posted, [site.key]: Date.now() } }); this.showSites(); break; }
        if (r.value === "again") { opened = false; continue; }
        text = $("adWords").value;
        try { await navigator.clipboard.writeText(text); } catch (e) { $("adWords").select(); document.execCommand("copy"); }
        window.open(site.url, "_blank", "noopener"); opened = true;
      }
    }
    this.showSites();
  },
  async saleLogo() { try { return await createImageBitmap(await (await fetch("logo-print.jpg?v=1")).blob()); } catch (e) { return null; } },
  async saleCard(sale) { return S4.card(document.createElement("canvas"), { car: this.saleCar(), sale, jobs: await this.saleJobs(sale), photos: sale.shots || 0, logo: await this.saleLogo() }); },
  jpegOf: (c, q = 0.92) => new Promise(res => c.toBlob(res, "image/jpeg", q)),
  saveFile(file) { const a = document.createElement("a"); a.href = this.url(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); },
  // 12/31 (Tom): "You should be able to see the actual window sticker full screen," with copy, print and save up in the corner.
  paper: null,
  async viewPaper(what) {
    busy("Putting it together\u2026");
    const v = vehicle(), sale = what !== "bill" ? await this.saleSpecs() : Sales.get(v);
    try {
      await Promise.all(["700 100px Oswald", "500 100px Oswald"].map(f => document.fonts.load(f)));
      const qr = window.qrcode(0, "M"); if (sale.code) { qr.addData(this.saleLink(sale.code)); qr.make(); }
      this.paper = { what, v, z: 1, qr, jobs: await this.saleJobs(sale), logo: await this.saleLogo(), undo: [], name: `${{ sign: "For sale sign", sticker: "Window sticker", bill: "Bill of sale" }[what]} ${v.name}`.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 80) };
      const el = $("view");
      el.innerHTML = `<div class="fullpaper"><div class="paperbar"><button onclick="App.closePaper()">Close</button><span></span><button onclick="App.copyPaper()">Copy</button><button onclick="App.printPaper()">Print</button><button onclick="App.savePaper()">Save</button></div>
        ${what === "bill" ? "" : `<p class="paperhint" id="paperSay" role="status">Tap any line and type on it.</p>`}
        <div class="papersheet"><div class="paperin"></div></div>
        <div class="paperzoom"><button onclick="App.zoomPaper(App.paper.z / 1.5)" aria-label="Zoom out">&minus;</button><button onclick="App.zoomPaper(App.paper.z * 1.5)" aria-label="Zoom in">+</button>${what === "bill" ? "" : `<button class="wide" id="paperUndo" onclick="App.undoPaper()" disabled>Undo</button>`}${what === "sticker" ? `<button class="wide" onclick="App.paperList()">Add something</button>` : ""}</div></div>`;
      unbusy(); el.style.display = "flex"; this.drawPaper();
      const box = el.querySelector(".papersheet"); this.paper.fit = Math.min(box.clientWidth - 12, (box.clientHeight - 12) * 1700 / 2200);
      this.pinch(box); this.zoomPaper(1);
    } catch (e) { unbusy(); this.paper = null; $("view").style.display = "none"; await pop({ title: "That didn't work", text: "Close OwnFix, open it again and try once more." }); }
  },
  // 12/31 (Tom): "It opens a pop-up and not a click on and edit... It should be like in the lead cards." Every line is a box to type in, laid
  // right over the words. Leave the line and it saves. Clear it and it's gone. The boxes are only on the screen, never on the paper.
  drawPaper() {
    const p = this.paper, sale = Sales.get(p.v), car = this.saleCar(), c = document.createElement("canvas"), pct = (n, of) => (n / of * 100).toFixed(3) + "%";
    const spots = p.what === "bill" ? (S4.bill(c, { car, sale }), []) : S4[p.what](c, { car, sale, jobs: p.jobs, code: sale.code, qr: p.qr, logo: p.logo }).spots, sheet = document.querySelector(".paperin");
    p.canvas = c; p.dirty = false; p.off = sale.off || [];
    p.rows = [...S4.builtOf(sale).map(x => [...x]), p.half || ["", ""]]; p.items = Object.fromEntries(S4.stickerSections(sale).filter(x => x[1]).map(([t, list]) => [t, [...list, ""].map(x => ({ was: x, now: x }))]));
    c.setAttribute("role", "img"); c.setAttribute("aria-label", { sign: "Your window sign", sticker: "Your window sticker", bill: "Your bill of sale" }[p.what]);
    sheet.innerHTML = ""; sheet.append(c);
    for (const s of spots) {
      const el = document.createElement(s.btn ? "button" : "input"); el.style.cssText = `left:${pct(s.x, c.width)};top:${pct(s.y, c.height)};width:${pct(s.w, c.width)};height:${pct(s.h, c.height)}`; el.className = s.btn ? "spot" : "ln";
      if (s.btn) { el.setAttribute("aria-label", s.btn === "vin" ? "VIN" : "Work the owner did"); el.onclick = () => this.lockedSpot(s.btn); }
      else {
        el.dataset.ln = s.id; el.value = s.id.startsWith("b:") && p.half && s.id.startsWith(`b:${p.rows.length - 1}:`) ? p.half[Number(s.id.slice(-1))] : s.v; el.placeholder = s.v ? "" : s.hint || ""; el.maxLength = { phone: 120, name: 80, colorOut: 40, colorIn: 40 }[s.id] || (/^b:\d+:1$/.test(s.id) ? 100 : /^b/.test(s.id) ? 40 : 60);
        el.setAttribute("aria-label", "Change this"); el.setAttribute("enterkeyhint", "done"); el.autocomplete = "off"; if (s.id === "price" || s.id === "miles") el.inputMode = "numeric"; if (s.align) el.style.textAlign = s.align;
        const fit = () => { const size = Math.min(s.size, s.w / Math.max(1, (el.value || el.placeholder).length) / (el.value ? 0.56 : 0.64)); el.style.fontSize = (Math.max(12, size) / 17).toFixed(3) + "cqw"; }; fit();
        el.oninput = fit; el.onfocus = () => this.lineIn(el, s); el.onblur = e => this.lineOut(el, e.relatedTarget);
        el.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); this.lineEnter(el); } };
      }
      sheet.append(el);
    }
    const undo = $("paperUndo"); if (undo) undo.disabled = !p.undo.length;
  },
  // big enough to read, and above the keyboard
  lineIn(el, s) {
    const box = document.querySelector(".papersheet"), px = s.size * this.paper.fit * this.paper.z / 1700; el.dataset.was = el.value;
    if (px < 17) this.zoomPaper(Math.min(18 * 1700 / s.size, (box.clientWidth - 24) * 1700 / s.w) / this.paper.fit);
    this.lineShow(el); if (s.id === "price" || s.id === "miles") el.select();
  },
  lineShow(el) { const box = document.querySelector(".papersheet"), b = box.getBoundingClientRect(), r = el.getBoundingClientRect(); box.scrollLeft += r.left + r.width / 2 - b.left - b.width / 2; box.scrollTop += r.top + r.height / 2 - b.top - b.height / 2; },
  lineOut(el, to) {
    const p = this.paper; if (!p || !el.isConnected) return;
    if (el.value !== el.dataset.was) { this.keepLine(el); el.classList.add("held"); }
    if (!(to && to.dataset && to.dataset.ln)) setTimeout(() => this.paper === p && p.dirty && !this.onLine() && this.drawPaper(), 0); // going to another line: draw it when they're done
  },
  onLine() { const el = document.activeElement; return el && el.dataset && el.dataset.ln ? el : null; },
  lineEnter(el) {
    const id = el.dataset.ln, p = this.paper, [kind, where, n] = id.split(":"), find = x => [...document.querySelectorAll("[data-ln]")].find(e => e.dataset.ln === x);
    if (kind === "b" && n === "0" && el.value.trim() && !p.rows[where][1]) return find(`b:${where}:1`).focus(); // named it, now what it has
    const adding = (kind === "c" && Number(n) === p.items[where].length - 1 || kind === "b" && Number(where) === p.rows.length - 1) && el.value.trim();
    if (!adding) return el.blur();
    if (el.value !== el.dataset.was) this.keepLine(el);
    el.dataset.was = el.value; this.drawPaper(); // added one: go right to the next empty line, with the keyboard still up
    const next = find(kind === "c" ? `c:${where}:${(p.items[where] || [""]).length - 1}` : `b:${p.rows.length - 1}:0`); if (next) next.focus();
  },
  keepLine(el) {
    const p = this.paper, sale = Sales.get(p.v), id = el.dataset.ln, words = el.value.replace(/\s+/g, " ").trim(), [kind, where, n] = id.split(":"), num = Number(words.replace(/\.\d*$/, "").replace(/\D/g, "")) || null; let next = {};
    if (id === "price") { if (!num) { el.value = el.dataset.was; return this.paperSay("It needs a price."); } next = { price: num }; }
    else if (id === "miles") next = { miles: num };
    else if (id === "phone") next = { contact: C.dashed(words) };
    else if (id === "name") next = { name: words === p.v.name ? "" : words };
    else if (id === "colorOut" || id === "colorIn") next = { [id]: words };
    else if (kind === "b") {
      p.rows[where][n] = words; const last = p.rows[p.rows.length - 1]; p.half = Number(where) === p.rows.length - 1 && Boolean(last[0]) !== Boolean(last[1]) ? last : null; // half a new line isn't one yet
      const built = p.rows.filter(([a, b]) => a && b); next = { built: JSON.stringify(built) === JSON.stringify(sale.specs || []) ? undefined : built };
      if (p.half) { p.dirty = true; return; }
    } else if (kind === "c") {
      p.items[where][n].now = words; const vin = sale.safety || [], off = new Set(p.off), equip = [], cat = {}, same = (list, x) => [...list].find(y => y.toLowerCase() === x.toLowerCase());
      for (const [t, list] of Object.entries(p.items)) for (const x of list) {
        if (x.was && x.was !== x.now && t === "Safety" && vin.includes(x.was)) off.add(x.was);
        if (!x.now || (x.was === x.now && t === "Safety" && vin.includes(x.was))) continue;
        const back = same(vin, x.now); if (back) { off.delete(back); continue; }
        const word = same(S4.LISTED, x.now) || x.now; if (!same(equip, word)) { equip.push(word); cat[word] = t; }
      }
      next = { equip, cat, off: [...off] };
    }
    p.undo.push(sale); if (p.undo.length > 30) p.undo.shift(); this.keepPaper({ ...sale, ...next });
  },
  keepPaper(sale) { Sales.set(this.paper.v, sale); this.paper.dirty = true; this.paper.changed = true; const undo = $("paperUndo"); if (undo) undo.disabled = !this.paper.undo.length; this.sendPaper(); },
  undoPaper() { const p = this.paper, was = p.undo.pop(); if (!was) return; p.half = null; this.keepPaper(was); this.drawPaper(); },
  paperSay(words) { const el = $("paperSay"); if (el) el.textContent = words; },
  // their page changes too. One at a time, and always the newest.
  async sendPaper() {
    const p = this.paper; p.unsent = true; if (p.sending) return; p.sending = true; this.paperSay("Saving\u2026");
    while (p.unsent) {
      p.unsent = false; const sale = Sales.get(p.v);
      try { await Sync.editSale(sale.code, this.saleWords(sale)); } catch (e) { p.sending = false; p.unsent = true; if (this.paper === p) this.paperSay(e.offline ? "Saved on this phone. Your page needs a signal." : "Saved on this phone, but not on your page yet."); return; }
    }
    p.sending = false; if (this.paper === p) this.paperSay("Saved");
  },
  lockedSpot(k) { return pop(k === "vin" ? { title: "The VIN stays the way it is", text: "A buyer can check it, and it's in your photos." } : { title: "These are your finished jobs", text: "This comes from your finished jobs, with the photos to prove it. That's why it can't be changed here." }); },
  // a line they're still on counts too
  settlePaper() { const el = this.onLine(); if (el) el.blur(); if (this.paper.dirty) this.drawPaper(); },
  async paperList() { const what = this.paper.what; await this.closePaper(true); this.fromPaper = what; return this.equip(); },
  async closePaper(stay) {
    const p = this.paper; if (!p) return; const el = this.onLine(); if (el) el.blur();
    this.paper = null; $("view").style.display = "none";
    if (p.unsent && !p.sending) await this.pushSale();
    if (p.changed && !stay && this.screen === "saledone") await this.saleDone(2);
  },
  // bigger or smaller, around the middle of the screen or the spot between two fingers
  zoomPaper(z, px, py) {
    const box = document.querySelector(".papersheet"), sheet = box && box.querySelector(".paperin"); if (!sheet) return;
    z = Math.max(1, Math.min(5, z)); if (px == null) { px = box.clientWidth / 2; py = box.clientHeight / 2; }
    const was = sheet.getBoundingClientRect(), view = box.getBoundingClientRect(), fx = was.width ? (view.left + px - was.left) / was.width : 0.5, fy = was.height ? (view.top + py - was.top) / was.height : 0.5;
    sheet.style.width = Math.floor(this.paper.fit * z) + "px"; this.paper.z = z;
    const now = sheet.getBoundingClientRect(); box.scrollLeft += now.left + now.width * fx - view.left - px; box.scrollTop += now.top + now.height * fy - view.top - py;
  },
  pinch(box) {
    let from = null; const far = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    box.addEventListener("touchstart", e => { if (e.touches.length === 2) from = { d: far(e.touches), z: this.paper.z }; }, { passive: true });
    box.addEventListener("touchmove", e => {
      if (!from || e.touches.length !== 2) return; e.preventDefault();
      const r = box.getBoundingClientRect(), t = e.touches; this.zoomPaper(from.z * far(t) / from.d, (t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top);
    }, { passive: false });
    box.addEventListener("touchend", e => { if (e.touches.length < 2) from = null; });
  },
  // the keyboard covers the bottom of the screen, so the paper gets the part that's left
  fitPaper() {
    const full = document.querySelector(".fullpaper"), vv = window.visualViewport; if (!this.paper || !full || !vv) return;
    if (vv.scale > 1.01) return; const up = innerHeight - vv.height > 120; full.style.bottom = up ? "auto" : ""; full.style.height = up ? vv.height + "px" : ""; full.style.top = up ? vv.offsetTop + "px" : "";
    const el = this.onLine(); if (el) this.lineShow(el);
  },
  async paperPdf() { this.settlePaper(); const { canvas: c, name } = this.paper, jpeg = await this.jpegOf(c); return new File([P.sheet({ w: c.width, h: c.height, jpeg: new Uint8Array(await jpeg.arrayBuffer()) })], name + ".pdf", { type: "application/pdf" }); },
  async copyPaper() {
    this.settlePaper(); const c = this.paper.canvas;
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise(res => c.toBlob(res, "image/png")) })]); await pop({ title: "Picture copied", text: "Hold your finger where you want it, then tap Paste." }); }
    catch (e) { await pop({ title: "This phone won't copy a picture", text: "Tap Save instead, then add it from your Downloads." }); }
  },
  async printPaper() { // the phone's own list, with the printer on it
    const pdf = await this.paperPdf();
    if (navigator.canShare && navigator.canShare({ files: [pdf] })) { try { await navigator.share({ files: [pdf], title: pdf.name }); return; } catch (e) { if (e.name === "AbortError") return; } }
    this.saveFile(pdf); await pop({ title: "Saved so you can print it", text: `It's in your <b>Downloads</b>. Open it and print it from there:<br><b>${esc(pdf.name)}</b>` });
  },
  async savePaper() { const pdf = await this.paperPdf(); this.saveFile(pdf); await pop({ title: "Saved", text: `It's in your <b>Downloads</b>:<br><b>${esc(pdf.name)}</b>` }); },
  async salePics() {
    const v = vehicle(), sale = Sales.get(v), pics = await Sales.pics(sale); busy("Putting it together\u2026");
    try {
      await Promise.all(["700 100px Oswald", "500 100px Oswald"].map(f => document.fonts.load(f)));
      const base = v.name.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 50), files = pics.map((p, n) => new File([p.blob], `${base} ${String(n + 1).padStart(2, "0")}.jpg`, { type: "image/jpeg" }));
      if (sale.plan !== "quick") files.push(new File([await this.jpegOf(await this.saleCard(sale))], `${base} OwnFix Report.jpg`, { type: "image/jpeg" }));
      for (const f of files) { this.saveFile(f); await new Promise(r => setTimeout(r, 500)); }
      unbusy(); await pop({ title: "Pictures saved", text: `${files.length} picture${files.length === 1 ? " is" : "s are"} in your phone's <b>Downloads</b>.${sale.plan === "quick" ? "" : " The one that says <b>OwnFix Report</b> goes in with the others."} If your phone asked to allow more than one download, say yes and tap it again.` });
    } catch (e) { unbusy(); await pop({ title: "That didn't work", text: "Close OwnFix, open it again and try once more." }); }
  },
  async sold() {
    const v = vehicle(), r = await pop({ title: "Did you sell it?", text: "Your for-sale page comes down, and the link and QR code stop working. Take your ads down on the other sites too. Your jobs stay on your phone.", buttons: [{ text: "Yes, take it down", cls: "gold", value: true }, { text: "Not yet", cls: "ghost", value: false }] });
    if (!r.value) return;
    busy("One second\u2026"); const ok = await this.saleOff(v); unbusy();
    if (!ok) { await pop({ title: "That didn't work", text: "You need a signal to take your page down. Try again when you have one." }); return; }
    await pop({ title: "Your page is down", text: "Congratulations on the sale!" });
    return this.home();
  },
  // the page first. If that can't happen now, nothing is erased, so they can try again. (Deleting the vehicle leaves the code under My account.)
  async saleOff(v) {
    const sale = Sales.get(v); if (!sale) return true;
    if (sale.code) { try { await Sync.endCode(sale.code); } catch (e) { if (e.status !== 404) return false; } }
    for (const p of await DB.photosFor("sale-" + sale.id)) await DB.del("photos", p.id);
    Sales.set(v, null); return true;
  },
  async endCode(code) {
    const r = await pop({ title: "Turn off this code?", text: `<b class="bigcode">${spaced(code)}</b>Nobody will be able to see that report anymore. The copies are erased. Your own jobs stay right where they are.`, buttons: [{ text: "Turn it off", cls: "gold", value: true }, { text: "Leave it on", cls: "ghost", value: false }] });
    if (!r.value) return;
    busy("One second\u2026");
    try { await Sync.endCode(code); } catch (e) { unbusy(); await pop({ title: "That didn't work", text: esc(e.offline ? "You need a signal to change this." : e.message) }); return; }
    unbusy(); this.account();
  },
  // check boxes on My jobs
  checked: new Set(),
  // 12/30: a tester found "Check it" confusing and asked for Select / Unselect. Tom went with words that say what it's for, the same on both pages.
  pickWord(box) { box.parentElement.querySelector(".pickword").textContent = box.checked ? "On the report" : "Add to report"; },
  checkJob(id, box) { if (box.checked) this.checked.add(id); else this.checked.delete(id); this.pickWord(box); this.showBar(); },
  showBar() { const n = this.checked.size, bar = $("jobBar"); bar.style.display = n ? "block" : "none"; bar.firstElementChild.textContent = `Print or share ${n} job${n === 1 ? "" : "s"}`; },
  printChecked() { const order = [...document.querySelectorAll(".jobcheck")].map(b => b.value); return this.report(order.filter(id => this.checked.has(id))); },
  // a picture ready for the PDF. Ones from before 12/24 have the location printed on them, so that strip comes off.
  async printable(blob, tallOf) {
    const img = await createImageBitmap(blob), tall = tallOf ? tallOf(img) : img.height;
    if (tall === img.height && blob.type === "image/jpeg") return { w: img.width, h: img.height, jpeg: new Uint8Array(await blob.arrayBuffer()) };
    const c = document.createElement("canvas"), g = c.getContext("2d"); c.width = img.width; c.height = tall;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0);
    const b = await new Promise(r => c.toBlob(r, "image/jpeg", 0.92));
    return { w: c.width, h: c.height, jpeg: new Uint8Array(await b.arrayBuffer()) };
  },
  async makePack() {
    const { jobs, on } = this.rep, clean = t => String(t).replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, " ").trim().slice(0, 60), day = t => new Date(t).toLocaleDateString("sv-SE");
    busy("Putting it together\u2026");
    let doc, box, base;
    try {
      const out = [], files = [], logo = await fetch("logo-print.jpg?v=1").then(r => r.blob()).then(b => this.printable(b)).catch(() => null);
      for (const [n, x] of jobs.entries()) {
        const { j } = x, holder = document.createElement("div"), photos = [];
        holder.innerHTML = x.list;
        const checks = [...holder.querySelectorAll(".tick")].map(t => { const small = t.querySelector("small"), word = small ? small.textContent : ""; if (small) small.remove(); return { done: t.classList.contains("done"), name: t.querySelector("span").textContent, word }; });
        for (const p of x.pics.filter(p => on.has(p.id))) photos.push({ ...(await this.printable(p.blob, p.clean ? null : img => Math.min(img.height, p.area ? p.area.h : Math.floor(img.height / 1.12)))), name: nameOf(j, p.kind), when: fmt(p.takenAt), hash: p.hash || "", big: p.kind === "receipt" });
        const left = x.pics.length - photos.length;
        const note = `Showing ${photos.length} of ${x.pics.length} pictures.${left ? ` The owner left out ${left}.` : ""}${x.videos ? ` ${x.videos} video${x.videos === 1 ? " is" : "s are"} on the owner's phone.` : ""} Every picture was taken with the camera inside the OwnFix app and stamped with the date and time from the phone. The fingerprint for each one was made when it was taken, and it changes if the picture file is changed.${j.restoredAt ? " This job was brought in from a backup, and every picture matched its fingerprint." : ""}`;
        out.push({ report: { title: j.title, thing: j.vehicle, number: x.number, made: fmtDate(Date.now()), date: fmtDate(C.doneAt(j)), glance: x.glance.map(([a, b]) => [a, a === "Pictures" ? `${photos.length} of ${x.pics.length}` : b]), details: x.lines, checks, notes: j.notes || "", note }, photos });
        const folder = jobs.length > 1 ? `${n + 1} ${clean(j.title)}` : "Pictures";
        photos.forEach((p, i) => files.push({ name: `${folder}/${String(i + 1).padStart(2, "0")} ${clean(p.name)}.jpg`, data: p.jpeg }));
      }
      const things = [...new Set(jobs.map(x => x.j.vehicle))];
      doc = P.pdf(out, logo, jobs.length > 1 ? { title: "OwnFix Report", thing: `${things.join(", ")}: ${jobs.length} jobs`, number: C.reportNo(jobs.map(x => x.j.id).join()), made: fmtDate(Date.now()) } : null);
      base = jobs.length > 1 ? `${clean(`OwnFix ${things.length === 1 ? things[0] : "report"}`)} ${jobs.length} jobs ${day(Date.now())}` : `${clean(`OwnFix ${jobs[0].j.title}`)} ${day(jobs[0].j.closedAt)}`;
      box = P.zip([{ name: base + ".pdf", data: doc }, ...files]);
    } catch (e) { unbusy(); await pop({ title: "That didn't work", text: "Close OwnFix, open it again and try once more. Your jobs are still saved." }); return; }
    unbusy();
    const pdfFile = new File([doc], base + ".pdf", { type: "application/pdf" }), mb = n => n < 1048576 ? "under 1 MB" : `about ${Math.round(n / 1048576)} MB`;
    const save = file => { const a = document.createElement("a"); a.href = this.url(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); };
    const saved = (what, name) => pop({ title: `${what} saved`, text: `It's in your phone's <b>Downloads</b>:<br><b>${esc(name)}</b>` });
    // Print goes right to the phone's own print and send list. Saving comes after.
    const print = async () => { if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) { try { await navigator.share({ files: [pdfFile], title: base }); return true; } catch (e) { return e.name === "AbortError"; } } return false; };
    let shown = await print();
    while (true) {
      const r = await pop({ title: shown ? "Anything else?" : "Your report is ready", text: `The zip has the PDF and every picture by itself (${mb(box.length)}).`,
        buttons: [{ text: shown ? "Print again" : "Print", cls: "gold", value: "pdf" }, { text: "Save the PDF", cls: "navy", value: "keep" }, { text: "Save the zip", cls: "navy", value: "zip" }, { text: "Done", cls: "ghost", value: "" }] });
      if (!r.value) return;
      if (r.value === "zip") { save(new File([box], base + ".zip", { type: "application/zip" })); await saved("Zip", base + ".zip"); continue; }
      if (r.value === "pdf" && await print()) { shown = true; continue; }
      save(pdfFile); await saved("PDF", base + ".pdf");
    }
  },

  async saveVideo(pid) {
    const p = await DB.get("photos", pid);
    const j = await DB.get("jobs", p.jobId);
    if (!p.clean && p.geo) {
      const r = await pop({ title: "Your location is on this video", text: "This one was recorded before we took the location off. Anybody who sees it can tell where it was filmed.",
        buttons: [{ text: "Don't share it", cls: "gold", value: false }, { text: "Share it anyway", cls: "ghost", value: true }] });
      if (!r.value) return;
    }
    const ext = /mp4/.test(p.blob.type) ? "mp4" : "webm";
    const name = `OwnFix ${(j && j.title) || "job"} ${new Date(p.takenAt).toISOString().slice(0, 10)}.${ext}`.replace(/[^A-Za-z0-9 ._-]/g, "");
    const file = new File([p.blob], name, { type: p.blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = this.url(p.blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  },

  async finish(id) {
    if ((await DB.get("jobs", id)).shop) return this.finishShop(id);
    const j = await DB.get("jobs", id);
    const typed = $("notes"); if (typed) { j.notes = typed.value; await DB.put("jobs", j); }
    const missing = async () => status(j, await DB.photosFor(id)).missing;
    const first = await this.notYet(j, "after");
    if (first) return this.tap(id, "after");
    const ask = (title, text, yes) => pop({ title, text, buttons: [{ text: yes, cls: "gold", value: true }, { text: "Go back", cls: "ghost", value: false }] });
    if (j.gear) {
      if ((await missing()).includes("odo_start")) return this.fixCheck(id, "odo_start");
      if ((await missing()).includes("vin") && !(await this.gearNumber(j))) return this.job(id);
    }
    // 12/25 (Tom): no VIN, no finished job
    if ((await missing()).includes("vin")) {
      if (!(await ask("VIN needed", "A verified job needs a photo of your VIN, so nobody can say it was a different vehicle. It's on the driver's door sticker, or the dash by the windshield. On a motorcycle, it's on the frame by the handlebars.", j.vin || !(await latestPhoto(j, "vin")) ? "Take the VIN photo" : "Enter the VIN")).value) return this.job(id);
      if (!(await takeVin(j))) return this.job(id);
    }
    // 12/29 (Tom): the old part and the new part, or say nothing was replaced
    for (const k of ["oldpart", "newpart"]) if ((await missing()).includes(k)) {
      const none = !(await missing()).includes("oldpart") || !(await missing()).includes("newpart") ? [] : [{ text: "Nothing was replaced", cls: "ghost", value: "none" }];
      const r = await pop({ title: k === "oldpart" ? "Old part photo needed" : "New part photo needed", text: "A verified job shows the part that came off and the part that went on, like the old filter and the new filter.<br><br>Can't get the picture? <b>Just keep a record</b> finishes it without the VIN and miles being verified. You can't change it back.",
        buttons: [{ text: "Take the photo", cls: "gold", value: "take" }, ...none, { text: "Just keep a record", cls: "ghost", value: "quick" }, { text: "Go back", cls: "ghost", value: "" }] });
      if (r.value === "none") { j.noSwap = true; await DB.put("jobs", j); }
      else if (r.value === "quick") return this.setQuick(id, true);
      else if (!r.value || !(await Cam.shoot(j, k, { min: 1 }))) return this.job(id);
    }
    const wrong = [needed(j, "odo_start") && !settled(j.startCheck) && (j.gear ? "the hours" : "the starting miles"), needed(j, "vin") && !settled(j.vinCheck) && (j.gear ? "the serial number" : "the VIN")].filter(Boolean);
    if (wrong.length) {
      const r = await pop({ title: "Fix this first?", text: `${esc(wrong.join(" and ").replace(/^t/, "T"))} didn't match the photo. Once you finish, the record locks and says <b>Not verified</b>.`,
        buttons: [{ text: "Go back and fix it", cls: "gold", value: false }, { text: "Finish anyway", cls: "ghost", value: true }] });
      if (!r.value) return this.job(id);
    }
    // 12/25 (Tom): a receipt, or say there wasn't one
    if ((await missing()).includes("receipt")) {
      const r = await pop({ title: "Receipt needed", text: "Your warranty company may ask for it. If you didn't buy anything for this job, say so and it goes on the record.",
        buttons: [{ text: "Take receipt photo", cls: "gold", value: "take" }, { text: "No parts bought", cls: "ghost", value: "none" }, { text: "Go back", cls: "ghost", value: "" }] });
      if (!r.value) return this.job(id);
      if (r.value === "none") { j.noParts = true; await DB.put("jobs", j); }
      else {
        if (!(await Cam.shoot(j, "receipt", { min: 1 }))) return this.job(id);
        const screen = this.screen; this.screen = "finish"; await this.addParts(id); this.screen = screen;
        j.parts = (await DB.get("jobs", id)).parts;
        if (!j.parts) delete j.parts;
      }
    }
    if ((await missing()).includes("after")) {
      if (!(await ask("After photos", "Take photos of the finished work: new fluid level, plugs back in, no leaks.", "Open camera")).value) return this.job(id);
      if (!(await Cam.shoot(j, "after", { min: 1 }))) return this.job(id);
    }
    // the starting miles may have been fixed after the ending ones were taken
    const low = j.endMiles != null && j.endMiles < j.startMiles && j.endCheck !== "notverified";
    if (!j.gear && ((await missing()).includes("odo_end") || j.endMiles == null || low)) {
      if (!(await ask("Ending odometer", low ? `The ending miles are lower than the start (${miles(j.startMiles)}). Take that photo again.` : "Last one: a photo of the odometer now.", "Open camera")).value) return this.job(id);
      if (!(await takeEnd(j, low))) return this.job(id);
    }
    const span = J.workSpan((await DB.photosFor(id)).concat(j.away || [])), time = J.timeCheck(j.title, span);
    if (!(await ask("Finish this job?", `${time && !time.ok ? `That was quick: ${J.spanText(span)} from the before to the after photos. We'd expect at least ${time.least} min, so that box won't be checked.<br><br>` : ""}The record locks. After this, the photos and ${j.gear ? "numbers" : "miles"} can't be changed.`, "Finish and lock it")).value) return this.job(id);
    j.ver = 7;
    j.closedAt = Date.now();
    await DB.put("jobs", j);
    this.job(id);
  },

  async remove(id) {
    const r = await pop({ title: "Delete this job?", text: `All its photos are deleted too${Sync.on() ? ", here and online" : ""}. This can't be undone.`,
      buttons: [{ text: "Delete", cls: "danger", value: true }, { text: "Keep it", cls: "gold", value: false }] });
    if (!r.value) return;
    await this.wipe(id);
    this.home();
  },

  // 12/28 (Tom): "When you put a picture in, it puts a green check. You should be able to uncheck that." Wrong box = move it or take it
  // out, until the job is finished. The picture itself never changes, so its date, time and fingerprint stay what they were.
  async openPic(pid) {
    const p = await DB.get("photos", pid), j = p && await DB.get("jobs", p.jobId);
    return p && j && !j.closedAt && MOVES.includes(p.kind) ? { p, j, all: await DB.photosFor(j.id) } : null;
  },
  async movePic(pid) {
    const it = await this.openPic(pid);
    if (!it) return;
    const { p, j, all } = it, work = all.filter(x => x.id !== pid && !["before", "receipt", "vin", "odo_start"].includes(x.kind));
    // a picture taken after the work started can't turn into a "before"
    const to = MOVES.filter(k => k !== p.kind && !(k === "before" && work.some(x => x.takenAt < p.takenAt)));
    const r = await pop({ title: "Which box does it go in?", text: "It keeps the date and time you took it.", buttons: [...to.map(k => ({ text: nameOf(j, k), cls: "navy", value: k })), { text: "Cancel", cls: "ghost", value: "" }] });
    if (!r.value) return;
    await DB.put("photos", { ...p, kind: r.value });
    if ((r.value === "oldpart" || r.value === "newpart") && j.noSwap) { delete j.noSwap; await DB.put("jobs", j); }
    if (r.value === "receipt" && j.noParts) { delete j.noParts; await DB.put("jobs", j); }
    $("view").style.display = "none";
    return this.stay(j.id);
  },
  async takeOut(pid) {
    const it = await this.openPic(pid);
    if (!it) return;
    const { p, j, all } = it, only = p.kind === "before" && all.filter(x => x.kind === "before").length === 1 && all.some(x => !["before", "receipt", "vin", "odo_start"].includes(x.kind));
    const r = await pop({ title: "Take this picture out?", text: `It comes off this job for good.${only ? " <b>It's your only before photo.</b> A new one will show it was taken after the work started." : ""}`, buttons: [{ text: "Keep it", cls: "gold", value: false }, { text: "Take it out", cls: "danger", value: true }] });
    if (!r.value) return;
    await DB.del("photos", pid);
    $("view").style.display = "none";
    return this.stay(j.id);
  },
  async view(pid) {
    const p = await DB.get("photos", pid);
    const u = this.url(p.blob);
    const el = $("view");
    if (p.kind === "video") {
      el.innerHTML = `<video src="${u}" controls playsinline style="max-width:100%;max-height:70vh;border:1px solid #fff;border-radius:8px"></video>
        <div class="info">Job video · ${fmt(p.takenAt)} · ${mmss(p.secs || 0)}${p.geo ? "<br>Location saved on this phone only. It is never shared." : ""}<br>Fingerprint ${esc((p.hash || "").slice(0, 16))}…</div>
        <button class="btn gold" style="max-width:300px" onclick="App.saveVideo('${p.id}')">Save / share (YouTube, phone)</button>
        <button class="btn ghost" style="max-width:300px" onclick="var v=document.querySelector('#view video');if(v)v.pause();document.getElementById('view').style.display='none'">Close</button>`;
      el.style.display = "flex";
      return;
    }
    const job = await DB.get("jobs", p.jobId);
    el.innerHTML = `<div class="zoomer"><img src="${u}" alt="${esc(nameOf(job, p.kind))}"></div><div class="info" style="margin:6px 0 0">Tap the photo to zoom in</div>
      <div class="info">${esc(nameOf(job, p.kind))} · ${fmt(p.takenAt)}${p.geo ? "<br>Location saved on this phone only. It is never shared." : ""}<br>Fingerprint ${esc(p.hash.slice(0, 16))}…</div>
      ${job && !job.closedAt ? `<button class="btn ghost" style="max-width:300px" onclick="App.redo('${p.id}')">Retake this photo</button>${MOVES.includes(p.kind) ? `<div class="movers">${job.shop ? "" : `<button class="btn navy" onclick="App.movePic('${p.id}')">Move it</button>`}<button class="btn danger" onclick="App.takeOut('${p.id}')">Take it out</button></div>` : ""}` : ""}
      <button class="btn gold" style="max-width:300px" onclick="document.getElementById('view').style.display='none'">Close</button>`;
    el.style.display = "flex";
    // 12/26 (Tom): tap to blow it up around that spot, drag to look around, tap again to go back
    const box = el.querySelector(".zoomer"), img = box.querySelector("img");
    img.onclick = e => {
      const r = img.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (box.classList.toggle("big")) { box.scrollLeft = img.offsetWidth * x - box.clientWidth / 2; box.scrollTop = img.offsetHeight * y - box.clientHeight / 2; }
    };
  },
};

// ---------------- start ----------------
(async () => {
  if ("serviceWorker" in navigator) { // a new version shows up by itself the next time they're on the front screen, never in the middle of a job
    const had = !!navigator.serviceWorker.controller; let fresh = false;
    const swap = () => { if (fresh && App.screen === "home" && $("pop").style.display !== "flex" && $("cam").style.display !== "flex") { fresh = false; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", () => { fresh = had; swap(); });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => document.addEventListener("visibilitychange", () => { if (!document.hidden) { r.update().catch(() => {}); swap(); } })).catch(() => {});
  }
  try { await DB.open(); } catch (e) { $("main").innerHTML = `<p>Storage is blocked on this browser. Turn off private/incognito mode.</p>`; return; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  PhoneBack.start();
  Buy.fromLink(); if (window.visualViewport) for (const e of ["resize", "scroll"]) visualViewport.addEventListener(e, () => App.fitPaper());
  App.home();
  Sync.check();
  addEventListener("online", () => { Sync.check(); Sync.soon(500); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) Sync.soon(1500); });
  // 12/24 (Tom): let him know when somebody puts the app on a phone. Sends one made-up number, nothing about the person.
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) {
    let id = localStorage.getItem("tw_phone");
    if (!id) localStorage.setItem("tw_phone", id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join(""));
    // 12/28 (Tom): and whether it's the Google Play app or the one from the website. Kept from the very first open, so a reload or a retry can't change it.
    let from = localStorage.getItem("tw_from");
    if (!from) localStorage.setItem("tw_from", from = /^android-app:\/\/com\.ownfixapp\.app(\/|$)/.test(document.referrer) ? "play" : "web");
    if (!localStorage.getItem("tw_counted")) Sync.call("/opened", { method: "POST", body: { id, from } }).then(() => localStorage.setItem("tw_counted", "1")).catch(() => {});
  }
})();
