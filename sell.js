// OwnFix For Sale package (12/31, Tom): the ad for each site, and what goes on the paper. No screens in here (those are in app.js).
// link: "yes" = the ad can hold a link. "ask" = no link, the report goes in the pictures and they ask for it. "photo" = in the pictures, and
// the ad says nothing about going anywhere else (eBay). "words" = no link and no writing on pictures either (OfferUp).
// Checked 12/31: eBay's links policy, OfferUp's posting rules. The others don't spell it out, so they get the careful one.
(function (root) {
  const { dashed, doneAt } = typeof module !== "undefined" && module.exports ? require("./checks.js") : root.TWChecks;
  const SITES = [
    { key: "post", name: "Your own Facebook post", plan: "everyday", link: "yes", size: "short", url: "https://www.facebook.com/", tip: "For your own page. The link is in it, so one tap opens your for-sale page." },
    { key: "marketplace", name: "Facebook Marketplace", plan: "everyday", link: "ask", size: "short", url: "https://www.facebook.com/marketplace/create/vehicle", tip: "Free. Add the report picture with your car pictures." },
    { key: "craigslist", name: "Craigslist", plan: "everyday", link: "ask", size: "short", url: "https://post.craigslist.org/", tip: "They charge $5. Add the report picture with your car pictures." },
    { key: "offerup", name: "OfferUp", plan: "everyday", link: "words", size: "short", url: "https://offerup.com/", tip: "Leave the report picture out. They don't allow pictures with writing on them." },
    { key: "carscom", name: "Cars.com", plan: "everyday", car: true, link: "ask", size: "long", url: "https://www.cars.com/sell/?privately", tip: "Free. Add the report picture with your car pictures." },
    { key: "autotrader", name: "Autotrader", plan: "everyday", car: true, link: "ask", size: "long", url: "https://www.autotrader.com/sell-my-car", tip: "They charge $9, $29 or $49. Add the report picture with your car pictures." },
    { key: "ebay", name: "eBay Motors", plan: "classic", link: "photo", size: "story", url: "https://www.ebay.com/sl/sell", tip: "eBay has its own fee. Add the report picture with your car pictures." },
    { key: "hemmings", name: "Hemmings", plan: "classic", car: true, link: "ask", size: "story", url: "https://www.hemmings.com/", tip: "For classics. Look for Sell on their page. They have their own fee." },
    { key: "bat", name: "Bring a Trailer", plan: "classic", car: true, link: "ask", size: "story", url: "https://bringatrailer.com/", tip: "For classics. You send it in and they pick what they take." },
  ];
  // 1/1/27 (Tom): some of the jobs can be a shop's, so nothing here says the owner did those
  const mine = jobs => jobs.filter(j => !j.shop), byShop = jobs => jobs.filter(j => j.shop);
  const shopName = j => j.seal && j.seal.state === "yes" ? `done by ${j.seal.name}, and they verified it` : "done by a shop";
  const num = n => Number(n).toLocaleString("en-US"), money = n => "$" + num(n);
  const meter = j => j.endMiles != null ? j.endMiles : j.startMiles; // equipment only has the one reading
  const day = t => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  // Quick (12/31, Tom: "Who's gonna want to pay for a freaking little sign for their lawnmower?") has no report picture, so nothing in it talks about one
  const sitesFor = (plan, gear) => SITES.filter(s => (plan === "classic" || s.plan === "everyday") && !(gear && s.car)).map(s => plan !== "quick" || s.link === "yes" ? s : { ...s, link: "words", tip: "Add your pictures, then post it." });
  const and = list => list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  const dot = s => { s = String(s || "").trim(); return !s || /[.!?]$/.test(s) ? s : s + "."; };
  // the same job done five times is one line in a short ad
  function named(jobs) {
    const seen = new Map();
    for (const j of jobs) seen.set(j.title, (seen.get(j.title) || 0) + 1);
    return [...seen].map(([t, n]) => { const low = (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t).replace(/, (.*)$/, " ($1)"); return n > 1 ? `${low} (${n} times)` : low; });
  }
  // what goes on the paper: the VIN's own words until the owner changes them
  const builtOf = sale => sale.built || sale.specs || [];
  const safetyOf = sale => (sale.safety || []).filter(x => !(sale.off || []).includes(x));
  const at = (sale, gear) => sale.miles == null ? "" : `${num(sale.miles)} ${gear ? "hours" : "miles"}`;
  function title(car, sale) { return [car.name, at(sale, car.gear), money(sale.price)].filter(Boolean).join(", "); }
  function ad(site, { car, sale, jobs, link }) {
    const out = [], every = jobs.slice().sort((a, b) => doneAt(b) - doneAt(a)), list = mine(every), shops = byShop(every), done = named(list), few = done.slice(0, 5), more = done.length - few.length;
    out.push(title(car, sale) + ".");
    if (site.size === "story" && sale.story) out.push(dot(sale.story));
    if (sale.about) out.push(dot(sale.about));
    if (site.size === "story" && sale.original) out.push("What's original: " + dot(sale.original));
    if (sale.fix) out.push("What it needs: " + dot(sale.fix));
    if (site.size !== "short" && builtOf(sale).length) out.push(builtOf(sale).map(([a, b]) => `${a}: ${b}`).join("\n"));
    if (site.size !== "short" && (sale.equip || []).length) out.push("It has: " + dot(sale.equip.map(x => !LISTED.has(x) || /^(Bluetooth|Apple|Android|[A-Z]{2})/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1)).join(", ")));
    if (!list.length) { /* every job was a shop's */ }
    else if (site.size === "short") out.push(`I did the work myself and kept a record of it: ${more ? few.join(", ") + ` and ${more} more` : and(few)}.`);
    else out.push("I did the work myself and kept a record of it:\n" + list.slice(0, 25).map(j => `- ${j.title}, ${day(j.closedAt)}${meter(j) != null ? `, ${num(meter(j))} ${car.gear ? "hours" : "miles"}` : ""}`).join("\n") + (list.length > 25 ? `\n- and ${list.length - 25} more` : ""));
    if (shops.length && site.size === "short") { const names = named(shops), some = names.slice(0, 4); out.push(`A shop did this work, and I have the invoices: ${names.length > 4 ? `${some.join(", ")} and ${names.length - 4} more` : and(some)}.`); }
    else if (shops.length) out.push("A shop did this work, and I have the invoices:\n" + shops.slice(0, 15).map(j => `- ${j.title}, ${day(doneAt(j))}${meter(j) != null ? `, ${num(meter(j))} ${car.gear ? "hours" : "miles"}` : ""}${j.seal && j.seal.state === "yes" ? `, verified by ${j.seal.name}` : ""}`).join("\n") + (shops.length > 15 ? `\n- and ${shops.length - 15} more` : ""));
    out.push({ yes: `See the pictures and every job: ${link}`, ask: "My OwnFix Report is in the pictures. Ask me and I'll send you the full one, with the photos and dates for every job.",
      photo: "My OwnFix Report is in the pictures. It lists the jobs with the dates.", words: "Ask me for my OwnFix Report. It has the photos and dates for every job." }[site.link]);
    if (sale.town) out.push(dot("Located in " + sale.town));
    if (site.link === "yes" && sale.contact) out.push(dot(dashed(sale.contact)));
    return out.join("\n\n");
  }

  // ---------- paper: drawn on a canvas, letter size ----------
  const INK = "#0a1c3f", RED = "#c8102e", DIM = "#41527a";
  function lines(g, text, room) {
    const out = []; let line = "";
    for (let word of String(text).split(/\s+/).filter(Boolean)) {
      while (g.measureText(word).width > room && word.length > 1) { let n = word.length - 1; while (n > 1 && g.measureText(word.slice(0, n)).width > room) n--; if (line) { out.push(line); line = ""; } out.push(word.slice(0, n)); word = word.slice(n); }
      const next = line ? line + " " + word : word;
      if (line && g.measureText(next).width > room) { out.push(line); line = word; } else line = next;
    }
    return line ? out.concat(line) : out;
  }
  // the biggest letters that fit in the room, on up to `max` lines. Gives back where the next thing goes.
  function big(g, text, { x, y, room, size, max = 1, font = "Oswald", weight = 700, color = INK, least = 26 }) {
    let list; do { g.font = `${weight} ${size}px ${font}, Arial`; list = lines(g, text, room); } while (list.length > max && (size -= 4) >= least);
    g.fillStyle = color;
    for (const l of list.slice(0, max)) { g.fillText(l, x, y + size); y += size * 1.22; }
    return y;
  }
  function qrOn(g, qr, x, y, size) {
    const n = qr.getModuleCount(), one = Math.floor(size / (n + 2)), all = one * (n + 2), from = x + (size - all) / 2;
    g.fillStyle = "#fff"; g.fillRect(x, y, size, size); g.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect(from + (c + 1) * one, y + (size - all) / 2 + (r + 1) * one, one, one);
  }
  const PHONE = "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z";
  // how to reach them, with a phone in front when there's a number in it
  function reach(g, words, { x, y, room, size }) {
    const text = dashed(words), icon = /\d{3}-\d{3}-\d{4}/.test(text) ? 1.2 : 0; let list;
    do { g.font = `700 ${size}px Oswald, Arial`; list = lines(g, text, room - icon * size); } while (list.length > (size > 64 ? 1 : 2) && (size -= 4) >= 26);
    list = list.slice(0, 2);
    const from = x - (g.measureText(list[0]).width + icon * size) / 2; g.fillStyle = INK;
    if (icon) { g.save(); g.fillStyle = RED; g.translate(from - size * 0.08, y + size * 0.1); g.scale(size * 1.05 / 24, size * 1.05 / 24); g.fill(new Path2D(PHONE)); g.restore(); }
    list.forEach((l, i) => { g.fillText(l, x + (i ? 0 : icon * size / 2), y + size); y += size * 1.22; });
    return y;
  }
  const blank = (g, w, h) => { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.textBaseline = "alphabetic"; };
  const logoOn = (g, logo, mid, y, w) => { if (logo) g.drawImage(logo, mid - w / 2, y, w, w * logo.height / logo.width); };
  const builtSpots = (spots, i, a, b, one, two, size) => spots.push({ id: `b:${i}:0`, v: a, size: a ? size * 0.8 : size, hint: a ? "" : "+ Add a line", ...one }, { id: `b:${i}:1`, v: b, size, hint: a ? "" : "What it has", ...two });
  function sign(c, { car, sale, code, qr, logo }) {
    c.width = 1700; c.height = 2200; const g = c.getContext("2d"), mid = 850, room = 1460; blank(g, 1700, 2200); g.textAlign = "center";
    g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(50, 50, 1600, 2100);
    // every line he can type on: where it is, how big, and what it says now. The app lays a box over each one.
    const spots = [], line = (id, v, from, to, more) => { spots.push({ id, v, x: 120, y: from, w: 1460, h: to - from, size: (to - from) * 0.75, align: "center", ...more }); return to; };
    let y = big(g, "FOR SALE", { x: mid, y: 70, room, size: 330, color: RED });
    y = line("name", car.name, y, big(g, car.name, { x: mid, y: y - 10, room, size: 120, max: 2 }), { size: 110 });
    y = line("price", money(sale.price), y, big(g, money(sale.price), { x: mid, y, room, size: 210 }), { size: 180 });
    if (at(sale, car.gear)) y = line("miles", num(sale.miles), y, big(g, at(sale, car.gear), { x: mid, y, room, size: 80, weight: 500 }));
    y = line("phone", sale.contact || "", y, sale.contact ? reach(g, sale.contact, { x: mid, y: y + 5, room, size: 100 }) : y + 120, { size: 80, hint: "Add my phone number" });
    const specs = builtOf(sale);
    if (specs.length) { // like the sticker on a new one: the breakdown on the left, the code on the right
      const size = Math.min(600, 1950 - y - 190), step = Math.min(92, size / (specs.length + 1)); y += 14; // one empty row, for adding a line
      g.textAlign = "left";
      specs.forEach(([label, value], i) => { const at = y + i * step; big(g, label, { x: 120, y: at, room: 220, size: 34, font: "Arial", weight: 400, color: DIM }); big(g, value, { x: 350, y: at - 4, room: 570, size: 42, font: "Arial", least: 20 }); g.fillStyle = "#c3cde0"; if (i < specs.length - 1) g.fillRect(120, at + step - 18, 800, 2); builtSpots(spots, i, label, value, { x: 120, y: at - 6, w: 222, h: step - 8 }, { x: 350, y: at - 6, w: 580, h: step - 8 }, 38); });
      builtSpots(spots, specs.length, "", "", { x: 120, y: y + specs.length * step - 6, w: 400, h: step - 8 }, { x: 530, y: y + specs.length * step - 6, w: 400, h: step - 8 }, 38);
      g.textAlign = "center"; qrOn(g, qr, 1580 - size, y - 4, size); y += size - 10;
      y = big(g, "Scan to see every job I did on it", { x: mid, y: y + 10, room, size: 72 });
    } else {
    const size = Math.min(700, 1950 - y - 190); qrOn(g, qr, mid - size / 2, y + 10, size);
    y = big(g, "Scan to see every job I did on it", { x: mid, y: y + size + 10, room, size: 72 });
    }
    big(g, `Or go to ownfixapp.com/lookup.html and type ${code.slice(0, 4)}-${code.slice(4)}`, { x: mid, y, room, size: 42, font: "Arial", weight: 400, color: DIM });
    logoOn(g, logo, mid, 2015, 330);
    return { spots };
  }
  // 12/31 (Tom): "It should look like a real window sticker that you'd get when you first buy a car." The owner taps what it has.
  const EQUIPMENT = [
    ["Power", ["Power windows", "Power locks", "Power mirrors", "Power seats", "Power liftgate", "Remote start", "Keyless entry"]],
    ["Comfort", ["Air conditioning", "Dual-zone climate", "Cruise control", "Leather seats", "Heated seats", "Cooled seats", "Heated steering wheel", "Memory seat", "Third-row seats", "Sunroof"]],
    ["Sound and tech", ["Bluetooth", "Apple CarPlay", "Android Auto", "Navigation", "Premium sound", "USB ports", "Wireless charging", "Rear screens"]],
    ["Outside", ["Alloy wheels", "Fog lights", "LED headlights", "Roof rack", "Running boards", "Tow package", "Bed liner", "Bed cover"]]];
  const LISTED = new Set(EQUIPMENT.flatMap(([, list]) => list)), GROUPS = ["Safety", ...EQUIPMENT.map(([t]) => t), "Other"];
  function stickerSections(sale) {
    const has = sale.equip || [], cat = sale.cat || {}, own = t => has.filter(x => !LISTED.has(x) && (GROUPS.includes(cat[x]) ? cat[x] : "Other") === t);
    return [["How it's built", null, builtOf(sale)], ["Safety", [...safetyOf(sale), ...own("Safety")]], ...EQUIPMENT.map(([t, list]) => [t, [...list.filter(x => has.includes(x)), ...own(t)]]), ["Other", own("Other")]].filter(([, list, rows]) => (rows || list).length);
  }
  // where the words came from. It never says the government read something the owner typed.
  function madeOf(sale) {
    const vin = (sale.specs || []).length || (sale.safety || []).length, changed = sale.built || (sale.off || []).length, more = (sale.equip || []).length || sale.built;
    if (!vin) return more ? "Everything on it was listed by the owner." : "";
    if (changed) return "Some of this was read off the VIN by the U.S. government (NHTSA). The owner changed some of it and listed the rest.";
    return `How it's built${(sale.safety || []).length ? " and safety are" : " is"} read off the VIN by the U.S. government (NHTSA).${more ? " The owner listed the rest." : ""}`;
  }
  function sticker(c, { car, sale, jobs, code, qr, logo }) {
    c.width = 1700; c.height = 2200; const g = c.getContext("2d"), L = 60, R = 1640, SIDE = 1110, spots = [{ id: "name", v: car.name, x: 50, y: 40, w: 1210, h: 220, size: 90 }]; blank(g, 1700, 2200);
    g.fillStyle = INK; g.fillRect(0, 0, 1700, 300); g.fillStyle = RED; g.fillRect(0, 300, 1700, 14);
    g.textAlign = "left"; big(g, car.name, { x: L, y: car.name.length > 22 ? 22 : 70, room: 1180, size: 100, max: 2, color: "#fff" });
    g.fillStyle = "#fff"; g.fillRect(1290, 60, 350, 180); logoOn(g, logo, 1465, 96, 300);
    let x0 = L;
    for (const [id, label, value, w] of [["vin", "VIN", car.vin, 560], ["miles", "Miles", sale.miles == null ? "" : num(sale.miles), 260], ["colorOut", "Outside color", sale.colorOut, 380], ["colorIn", "Inside color", sale.colorIn, 380]]) {
      if (value) { big(g, label, { x: x0, y: 326, room: w - 20, size: 24, font: "Arial", weight: 400, color: DIM }); big(g, value, { x: x0, y: 354, room: w - 20, size: 38, font: "Arial", least: 18 }); }
      if (id !== "vin") spots.push({ id, v: value || "", x: x0 - 6, y: 350, w: w - 14, h: 56, size: 38, hint: "+ " + label }); else if (value) spots.push({ btn: "vin", x: x0 - 6, y: 322, w: w - 14, h: 88 });
      x0 += w;
    }
    // the left side: two columns, and the letters shrink until it all fits
    const parts = stickerSections(sale), top = 430, low = 2030, gap = 40, wide = (SIDE - 40 - L - gap) / 2;
    const flow = (size, draw) => {
      const y = [top, top], one = size * 1.42, head = size * 1.9;
      for (const [title, list, rows] of parts) {
        const n = y[0] <= y[1] ? 0 : 1, x = L + n * (wide + gap); g.font = `400 ${size}px Arial`;
        const items = rows ? rows.map(([a, b]) => { g.font = `700 ${size}px Arial`; return { a, l: lines(g, b, wide - 10) }; }) : list.map(t => ({ l: lines(g, t, wide - size * 1.2) }));
        if (draw) { g.fillStyle = INK; g.fillRect(x, y[n], wide, head - size * 0.3); g.fillStyle = "#fff"; g.font = `700 ${Math.round(size * 1.05)}px Oswald, Arial`; g.fillText(title, x + 14, y[n] + size * 1.14); }
        y[n] += head + size * 0.1;
        for (const [i, it] of items.entries()) {
          const from = y[n];
          if (rows) { if (draw) { g.font = `400 ${Math.round(size * 0.8)}px Arial`; g.fillStyle = DIM; g.fillText(it.a, x + 4, y[n] + size * 0.8); } y[n] += size * 1.05; }
          for (const [i, l] of it.l.entries()) { if (draw) { if (!rows && !i) { g.fillStyle = RED; g.fillRect(x + 6, y[n] + size * 0.45, size * 0.36, size * 0.36); } g.font = `${rows ? 700 : 400} ${size}px Arial`; g.fillStyle = INK; g.fillText(l, x + (rows ? 4 : size * 1.1), y[n] + size); } y[n] += rows ? size * 1.2 : one; }
          if (draw && rows) builtSpots(spots, i, it.a, rows[i][1], { x: x - 2, y: from - size * 0.1, w: wide, h: size * 1.1 }, { x: x - 2, y: from + size * 1.05, w: wide, h: y[n] - from - size }, size);
          else if (draw) spots.push({ id: `c:${title}:${i}`, v: list[i], x: x + size * 1.1 - 6, y: from, w: wide - size * 1.1 + 6, h: y[n] - from, size });
          if (rows) y[n] += size * 0.2;
        }
        // an empty line under each one, to type a new one on. It's blank on the paper.
        if (draw && rows) builtSpots(spots, rows.length, "", "", { x: x - 2, y: y[n], w: wide * 0.5, h: one }, { x: x + wide * 0.52, y: y[n], w: wide * 0.48, h: one }, size);
        else if (draw) spots.push({ id: `c:${title}:${list.length}`, v: "", x: x + size * 1.1 - 6, y: y[n], w: wide - size * 1.1 + 6, h: one, size, hint: "+ Add a line" });
        y[n] += one + size * 0.6;
      }
      return Math.max(...y);
    };
    let size = 40; while (size > 15 && flow(size) > low) size--; flow(size, true);
    // the right side: price, how to reach them, the work, and the code
    const w = R - SIDE, mid = SIDE + w / 2; g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(SIDE, top, w, low - top); g.textAlign = "center";
    let y = big(g, "Asking price", { x: mid, y: top + 18, room: w - 60, size: 44, weight: 500, color: DIM }); y = big(g, money(sale.price), { x: mid, y: y - 6, room: w - 60, size: 128, color: RED });
    spots.push({ id: "price", v: money(sale.price), x: SIDE + 20, y: top + 70, w: w - 40, h: y - top - 70, size: 110, align: "center" }); const callAt = y;
    if (sale.contact) y = reach(g, sale.contact, { x: mid, y: y + 4, room: w - 50, size: 62 }); else y += 80; // room for the Add my phone number button, which doesn't print
    spots.push({ id: "phone", v: sale.contact || "", x: SIDE + 14, y: callAt, w: w - 28, h: y - callAt, size: 56, align: "center", hint: "Add my phone number" });
    const workAt = y + 22, qrSize = 440, qrTop = low - qrSize - 132, list = jobs.slice().sort((a, b) => doneAt(b) - doneAt(a)); y += 22;
    g.fillStyle = INK; g.fillRect(SIDE, y, w, 66); big(g, byShop(list).length ? "Work that's been done" : "Work the owner did", { x: mid, y: y + 4, room: w - 40, size: 44, color: "#fff" }); y += 84;
    const fits = Math.max(0, Math.floor((qrTop - y - 50) / 84)), show = list.slice(0, fits);
    for (const j of show) { g.textAlign = "left"; big(g, j.title, { x: SIDE + 24, y, room: w - 48, size: 31, font: "Arial", least: 18 }); big(g, `${day(doneAt(j))}${meter(j) != null ? `, ${num(meter(j))} miles` : ""}${j.shop ? `, ${shopName(j)}` : ""}`, { x: SIDE + 24, y: y + 37, room: w - 48, size: 25, font: "Arial", weight: 400, color: DIM }); y += 84; }
    g.textAlign = "center"; if (list.length > show.length) big(g, `and ${list.length - show.length} more on the full report`, { x: mid, y: y - 2, room: w - 40, size: 29, font: "Arial", weight: 400, color: DIM });
    spots.push({ btn: "jobs", x: SIDE, y: workAt, w, h: qrTop - workAt - 10 });
    qrOn(g, qr, mid - qrSize / 2, qrTop, qrSize); y = big(g, "Scan for pictures and every job", { x: mid, y: qrTop + qrSize + 6, room: w - 40, size: 42 });
    big(g, `ownfixapp.com/lookup.html, code ${code.slice(0, 4)}-${code.slice(4)}`, { x: mid, y: y + 2, room: w - 40, size: 26, font: "Arial", weight: 400, color: DIM, least: 16 });
    g.font = "400 25px Arial"; g.fillStyle = DIM; y = 2075;
    for (const l of lines(g, `Made by the owner with OwnFix. This is not the original factory sticker. ${madeOf(sale)}`, R - L)) { g.fillText(l, 850, y); y += 34; }
    return { spots };
  }
  // goes in with the car pictures on sites that don't take links, so there's no web address and no QR code on it
  function card(c, { car, sale, jobs, photos, logo }) {
    c.width = 1200; c.height = 1500; const g = c.getContext("2d"), list = jobs.slice().sort((a, b) => doneAt(b) - doneAt(a)), show = list.slice(0, 9), some = byShop(list).length; blank(g, 1200, 1500); g.textAlign = "center";
    logoOn(g, logo, 600, 40, 360);
    let y = big(g, "OwnFix Report", { x: 600, y: 165, room: 1080, size: 90 });
    y = big(g, car.name, { x: 600, y, room: 1080, size: 56, max: 2, weight: 500 });
    y = big(g, `${list.length} job${list.length === 1 ? "" : "s"} ${!some ? "done by the owner" : some === list.length ? "done by a shop" : "done by the owner or a shop"}, ${num(photos)} photo${photos === 1 ? "" : "s"}`, { x: 600, y: y + 4, room: 1080, size: 38, font: "Arial", weight: 400, color: DIM }) + 24;
    for (const j of show) {
      g.fillStyle = "#c3cde0"; g.fillRect(70, y, 1060, 2);
      g.textAlign = "left"; big(g, j.title, { x: 70, y: y + 18, room: 600, size: 40, font: "Arial" });
      g.textAlign = "right"; big(g, `${day(doneAt(j))}${meter(j) != null ? `, ${num(meter(j))} ${car.gear ? "hrs" : "mi"}` : ""}`, { x: 1130, y: y + 20, room: 440, size: 34, font: "Arial", weight: 400, color: DIM });
      y += 86;
    }
    g.textAlign = "center";
    if (list.length > show.length) y = big(g, `and ${list.length - show.length} more`, { x: 600, y: y + 10, room: 1000, size: 38, font: "Arial", weight: 400, color: DIM });
    g.fillStyle = INK; g.fillRect(0, 1370, 1200, 130); big(g, "Ask me for the full report", { x: 600, y: 1390, room: 1080, size: 62, color: "#fff" });
    return c;
  }
  function bill(c, { car, sale }) {
    c.width = 1700; c.height = 2200; const g = c.getContext("2d"), L = 150, R = 1550; blank(g, 1700, 2200);
    g.textAlign = "center"; let y = big(g, "Bill of Sale", { x: 850, y: 110, room: 1400, size: 110 }) + 40; g.textAlign = "left";
    const line = (label, value, x = L, to = R) => { g.font = "400 30px Arial"; g.fillStyle = DIM; g.fillText(label, x, y + 82); g.fillStyle = INK; g.fillRect(x, y + 48, to - x, 3); if (value) big(g, value, { x: x + 6, y: y - 6, room: to - x - 12, size: 44, font: "Arial", least: 22 }); };
    const half = (a, b) => { line(a[0], a[1], L, 820); line(b[0], b[1], 880, R); y += 125; }, whole = (a, b) => { line(a, b); y += 125; };
    whole("Vehicle", car.name);
    half([car.gear ? "Serial number" : "VIN", car.vin || ""], [car.gear ? "Hours" : "Miles on it today", ""]); // written in on the day: the ad could be weeks old
    half(["Price", ""], ["Date", ""]);
    whole("Seller's name", ""); whole("Seller's address", ""); whole("Buyer's name", ""); whole("Buyer's address", "");
    y += 20;
    for (const t of [`The seller owns this ${car.gear ? "equipment" : "vehicle"} and has the right to sell it. The seller got the price above in full.`,
      "It's sold as is, with no warranty from the seller, unless something different is written here:"]) { g.font = "400 36px Arial"; g.fillStyle = INK; for (const l of lines(g, t, R - L)) { g.fillText(l, L, y + 36); y += 50; } y += 14; }
    y += 40; g.fillRect(L, y + 48, R - L, 3); y += 150;
    half(["Seller signs here", ""], ["Date", ""]); half(["Buyer signs here", ""], ["Date", ""]);
    g.font = "400 28px Arial"; g.fillStyle = DIM; y += 40;
    for (const l of lines(g, `Make two copies, one each.${car.gear ? "" : " The title gets signed over too, and most newer vehicles need the miles written on it."} Some states have their own form, so check with yours. This is a simple form, not legal advice.`, R - L)) { g.fillText(l, L, y); y += 38; }
    return c;
  }
  const api = { SITES, sitesFor, ad, title, named, money, sign, sticker, stickerSections, builtOf, madeOf, LISTED, EQUIPMENT, GROUPS, card, bill };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TWSell = api;
})(typeof self !== "undefined" ? self : this);
