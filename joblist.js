// OwnFix job list (12/16, Tom): pick the job instead of typing it. Tools are only suggestions;
// the owner taps the ones he really used. Plain data + logic, shared by the app and the tests.
(function (root) {
  const LIST = [
    ["Fluids", [
      ["Oil and filter change", "Drain pan, Oil filter wrench, Socket set, Torque wrench, Funnel"],
      ["Transmission fluid change", "Drain pan, Fluid pump, Socket set, Torque wrench, Funnel"],
      ["Differential fluid change", "Drain pan, Fluid pump, Socket set, Torque wrench"],
      ["Transfer case fluid change", "Drain pan, Fluid pump, Socket set, Torque wrench"],
      ["Coolant flush", "Drain pan, Funnel, Pliers, Screwdriver set"],
      ["Brake fluid flush", "Brake bleeder kit, Line wrench set, Jack stands, Lug wrench"],
      ["Power steering fluid change", "Fluid pump, Drain pan, Funnel, Pliers"]
    ]],
    ["Brakes", [
      ["Front brake pads and rotors", "C-clamp or piston tool, Socket set, Torque wrench, Jack stands, Lug wrench"],
      ["Rear brake pads and rotors", "Piston wind-back tool, Socket set, Torque wrench, Jack stands, Lug wrench"],
      ["Brake caliper replacement", "Brake bleeder kit, Line wrench set, Socket set, Torque wrench, Jack stands"],
      ["Brake line replacement", "Line wrench set, Flaring tool, Brake bleeder kit, Jack stands"]
    ]],
    ["Engine", [
      ["Spark plugs", "Spark plug socket, Socket extension set, Torque wrench, Gap tool"],
      ["Ignition coils", "Socket set, Socket extension set, Torque wrench"],
      ["Engine air filter", "Screwdriver set, Socket set"],
      ["Serpentine belt", "Belt tool, Socket set, Breaker bar"],
      ["Timing belt and water pump", "Socket set, Breaker bar, Torque wrench, Belt tool, Drain pan"],
      ["Thermostat", "Socket set, Pliers, Drain pan, Gasket scraper"],
      ["Radiator replacement", "Socket set, Pliers, Drain pan, Funnel"],
      ["Valve cover gasket", "Socket set, Torque wrench, Gasket scraper"],
      ["Oxygen sensor", "Oxygen sensor socket, Breaker bar, Penetrating oil, Code reader"]
    ]],
    ["Electrical", [
      ["Battery replacement", "10mm wrench, Terminal cleaner, Socket set"],
      ["Alternator replacement", "Socket set, Belt tool, Multimeter, Torque wrench"],
      ["Starter replacement", "Socket set, Socket extension set, Jack stands, Multimeter"],
      ["Headlight or bulb replacement", "Screwdriver set, Gloves, Trim tool set"]
    ]],
    ["Suspension and tires", [
      ["Tire rotation", "Jack, Jack stands, Lug wrench, Torque wrench"],
      ["Shocks or struts", "Spring compressor, Socket set, Breaker bar, Torque wrench, Jack stands"],
      ["Ball joint", "Ball joint press, Socket set, Breaker bar, Torque wrench, Jack stands"],
      ["Tie rod end", "Tie rod puller, Wrench set, Torque wrench, Jack stands"],
      ["Wheel bearing or hub", "Axle nut socket, Breaker bar, Torque wrench, Jack stands"],
      ["CV axle", "Axle nut socket, Pry bar, Breaker bar, Torque wrench, Jack stands"],
      ["Sway bar links", "Wrench set, Socket set, Jack stands"]
    ]],
    ["Exhaust, body and inside", [
      ["Exhaust or muffler", "Socket set, Penetrating oil, Reciprocating saw, Jack stands"],
      ["Rust repair", "Grinder, Wire brush, Safety glasses, Respirator"],
      ["Cabin air filter", "Screwdriver set, Trim tool set"],
      ["Wiper blades", ""],
      ["Window regulator", "Trim tool set, Socket set, Screwdriver set"]
    ]]
  ];
  // 12/26 (Tom): mowers, tractors and equipment
  const GEAR = [
    ["Engine and fluids", [
      ["Engine oil and filter", "Drain pan, Oil filter wrench, Socket set, Funnel"],
      ["Spark plug", "Spark plug socket, Gap tool"],
      ["Air filter", "Screwdriver set"],
      ["Fuel filter", "Pliers, Screwdriver set, Drain pan"],
      ["Carburetor cleaning", "Screwdriver set, Socket set, Carburetor cleaner"],
      ["Hydraulic fluid and filter", "Drain pan, Oil filter wrench, Wrench set, Funnel"],
      ["Coolant", "Drain pan, Funnel, Pliers"]
    ]],
    ["Moving parts", [
      ["Blades sharpened or replaced", "Socket set, Breaker bar, Torque wrench, Gloves"],
      ["Belt replacement", "Socket set, Wrench set, Pliers"],
      ["Grease fittings", "Grease gun, Rags"],
      ["Bearings or bushings", "Socket set, Bearing puller, Hammer"],
      ["Hydraulic hose", "Wrench set, Drain pan, Gloves"],
      ["Tires, wheels or tracks", "Jack, Socket set, Torque wrench"]
    ]],
    ["Electrical", [
      ["Battery", "Wrench set, Terminal cleaner"],
      ["Starter or solenoid", "Socket set, Multimeter"]
    ]]
  ];
  // 12/26 (Tom): the house, the furnace, anything you take care of
  const HOUSE = [
    ["Heat, water and air", [
      ["Furnace or AC filter", ""],
      ["Furnace or boiler service", "Screwdriver set, Shop vacuum, Wire brush"],
      ["Water heater flush", "Garden hose, Bucket, Pliers"],
      ["Dryer vent cleaning", "Vent brush, Shop vacuum, Screwdriver set"],
      ["Well or water filter", "Filter wrench, Bucket"]
    ]],
    ["Inside", [
      ["Plumbing repair", "Pipe wrench, Pliers, Bucket"],
      ["Outlet, switch or light", "Voltage tester, Screwdriver set, Wire stripper"],
      ["Smoke and CO detectors", "Step ladder"],
      ["Appliance repair", "Screwdriver set, Nut driver set, Multimeter"]
    ]],
    ["Outside", [
      ["Gutter cleaning", "Ladder, Gloves, Garden hose"],
      ["Roof repair", "Ladder, Hammer, Pry bar"],
      ["Paint or stain", "Brushes, Roller, Scraper"],
      ["Deck, steps or siding", "Drill, Saw, Level, Hammer"]
    ]]
  ];
  const clean = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const flat = list => list.flatMap(([group, jobs]) => jobs.map(([title, tools]) => ({ group, title, tools: tools ? tools.split(", ") : [] })));
  const ALL = flat(LIST), GEAR_ALL = flat(GEAR), HOUSE_ALL = flat(HOUSE);

  // Every word typed has to show up in the job (or its group), in any order: "rear pads", "fluid trans".
  function search(typed, gear) {
    const words = clean(typed).split(" ").filter(Boolean);
    return (gear === "any" ? HOUSE_ALL : gear ? GEAR_ALL : ALL).filter(job => words.every(w => clean(job.title + " " + job.group).includes(w)));
  }
  // 1/1/27 (Tom): which jobs are on a shop's invoice. Every main word of the job has to be on one line, and "recommended" lines don't count.
  const SAME = { disc: "rotor", discs: "rotor", lof: "oil filter", trans: "transmission", coolant: "coolant", bulb: "bulb", replace: "", install: "" }, SMALL = new Set(["and", "or", "the", "a", "of", "change", "replacement", "repair", "service", "flush", "cleaning", "replaced"]);
  const main = s => clean(s).split(" ").flatMap(w => (SAME[w] !== undefined ? SAME[w] : w).split(" ")).filter(w => w && !SMALL.has(w)).map(w => w.replace(/(?<=\w{3})s$/, ""));
  function fromInvoice(text, gear) {
    const list = gear === "any" ? HOUSE_ALL : gear ? GEAR_ALL : ALL, hits = [];
    for (const line of String(text || "").split(/\n+/)) {
      if (/\b(recommend\w*|declined?|next|suggest\w*|inspect\w*|due|future|test(?:ed)?|check(?:ed)?)\b/i.test(line)) continue;
      const words = new Set(main(line));
      const fit = list.map(job => ({ job, need: [...new Set(main(job.title.replace(/ or .*$/, "")))] })).filter(({ need }) => need.length && need.every(w => words.has(w))).sort((a, b) => b.need.length - a.need.length)[0];
      if (fit && !hits.includes(fit.job.title)) hits.push(fit.job.title);
    }
    return hits.slice(0, 4);
  }
  // "Transmission fluid change, front and rear" still finds the transmission job's tools.
  function toolsFor(title) {
    const t = clean(title);
    const hit = ALL.concat(GEAR_ALL, HOUSE_ALL).filter(job => t.startsWith(clean(job.title))).sort((a, b) => b.title.length - a.title.length)[0];
    return hit ? hit.tools : [];
  }
  // Time from the first before photo to the first after photo: nobody types it, the stamps say it.
  function workSpan(photos) {
    const first = kind => (photos || []).filter(p => p.kind === kind).map(p => p.takenAt).sort((a, b) => a - b)[0];
    const from = first("before"), to = first("after");
    return from && to && to > from ? to - from : null;
  }
  function spanText(ms) {
    if (!(ms > 0)) return "";
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return `${min} min`;
    if (min < 1440) return `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ""}`;
    const days = Math.floor(min / 1440), hours = Math.round((min % 1440) / 60);
    return `${days} day${days > 1 ? "s" : ""}${hours ? ` ${hours} hr` : ""}`;
  }
  // 12/26 (Tom): was there enough time between the before and after photos to do the job? These are the fewest minutes a good
  // hand could do it in, on the low side on purpose, so an honest fast job never gets called out. Not on the list = no opinion.
  const LEAST = {
    "Oil and filter change": 10, "Transmission fluid change": 20, "Differential fluid change": 10, "Transfer case fluid change": 10, "Coolant flush": 20, "Brake fluid flush": 15, "Power steering fluid change": 5,
    "Front brake pads and rotors": 25, "Rear brake pads and rotors": 25, "Brake caliper replacement": 20, "Brake line replacement": 20,
    "Spark plugs": 10, "Ignition coils": 5, "Engine air filter": 1, "Serpentine belt": 5, "Timing belt and water pump": 90, "Thermostat": 15, "Radiator replacement": 40, "Valve cover gasket": 25, "Oxygen sensor": 5,
    "Battery replacement": 4, "Alternator replacement": 20, "Starter replacement": 20, "Headlight or bulb replacement": 1,
    "Tire rotation": 10, "Shocks or struts": 30, "Ball joint": 30, "Tie rod end": 15, "Wheel bearing or hub": 30, "CV axle": 30, "Sway bar links": 10,
    "Exhaust or muffler": 15, "Rust repair": 30, "Cabin air filter": 1, "Wiper blades": 1, "Window regulator": 25,
    "Engine oil and filter": 8, "Spark plug": 1, "Air filter": 1, "Fuel filter": 2, "Carburetor cleaning": 15, "Hydraulic fluid and filter": 15, "Coolant": 15,
    "Blades sharpened or replaced": 8, "Belt replacement": 8, "Grease fittings": 2, "Bearings or bushings": 20, "Hydraulic hose": 8, "Tires, wheels or tracks": 10, "Battery": 3, "Starter or solenoid": 10,
    "Furnace or AC filter": 1, "Furnace or boiler service": 20, "Water heater flush": 15, "Dryer vent cleaning": 8, "Well or water filter": 3, "Gutter cleaning": 15, "Paint or stain": 20
  };
  function timeCheck(title, ms) { // null = nothing to say about it
    const t = clean(title), hit = Object.keys(LEAST).filter(k => t === clean(k) || t.startsWith(clean(k) + " ")).sort((a, b) => b.length - a.length)[0];
    return hit && ms > 0 ? { ok: ms >= LEAST[hit] * 60000, least: LEAST[hit] } : null;
  }
  // Front-screen gauge: how far along to the next mark (5, 10, 25, 50, 100...)
  function gaugeFill(n) {
    const next = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find(x => n < x) || n || 1;
    return Math.max(0, Math.min(1, n / next));
  }
  const api = { LIST, ALL, GEAR, GEAR_ALL, HOUSE, HOUSE_ALL, search, fromInvoice, toolsFor, workSpan, spanText, timeCheck, LEAST, gaugeFill, clean };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TWJobs = api;
})(typeof self !== "undefined" ? self : this);
