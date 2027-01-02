// OwnFix VIN lookup (Tom 12/27): type a VIN, see its finished jobs if the owner turned the lookup on.
// Share codes (Tom 12/28): type the code the owner gave you, see the whole report, with the photos and videos.
(function (root) {
  const C = typeof module !== "undefined" && module.exports ? require("./checks.js") : root.TWChecks;
  const API = "https://business-pro-local.onrender.com/api/truewrench";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = n => Number(n).toLocaleString("en-US");
  const J = typeof module !== "undefined" && module.exports ? require("./joblist.js") : root.TWJobs;
  const NAMES = { gold: "GOLD RECORD", solid: "SOLID RECORD", photo: "PHOTO RECORD", notverified: "NOT VERIFIED", waiting: "WAITING TO BE CHECKED", incomplete: "INCOMPLETE RECORD", shop: "SHOP RECORD", shopyes: "SHOP VERIFIED" };
  // 1/1/27 (Tom): the shop's seal. It comes from our server, only after the shop itself said yes.
  const sealBox = seal => `<div class="seal"><i aria-hidden="true">&#10003;</i><div><b>Shop Verified</b><span translate="no">${esc(seal.name)}</span><small>${esc([seal.kind, seal.town].filter(Boolean).join(", "))}</small></div></div>`;
  const whoDid = jobs => { const shops = jobs.filter(j => j.shop).length; return !shops ? "done by the owner" : shops === jobs.length ? "done by a shop" : "some by the owner and some by a shop"; };
  const shopWord = jobs => jobs.some(j => j.shop) ? `<p>For work a shop did, the owner took a picture of the invoice. <b>Shop Verified</b> means we got hold of the shop at the phone number Google has for it, and the shop said yes, they did that job.</p>` : "";
  const KINDS = ["odo_start", "vin", "before", "receipt", "after", "odo_end"];
  function jobCard(row, vin) {
    const job = { ...row, vin, closedAt: 1 }, n = k => row.has[k] || 0;
    const missing = KINDS.filter(k => C.needs(job, k) && !n(k)), { grade } = C.grade(job, n, missing);
    const same = row.startMiles === row.endMiles || row.endMiles == null, day = new Date(row.on + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const at = row.startMiles == null ? "" : ` at ${num(row.startMiles)}${same ? "" : ` to ${num(row.endMiles)}`} miles`;
    const ticks = row.shop ? [["Invoice from the shop", n("receipt") > 0], ["VIN is on the invoice", row.vinCheck === "verified"], ["The shop said they did this job", !!row.seal]] : [["VIN matched the photo", row.vinCheck === "verified"], ["Starting miles matched the photo", row.startCheck === "verified"], ["Ending miles matched the photo", row.endCheck === "verified"],
      ["Before photos", n("before") > 0], ["Photos or video of the work", n("during") + n("video") + n("oldpart") + n("newpart") > 0], ["After photos", n("after") > 0], [n("receipt") || !row.noParts ? "Receipt" : "No parts bought", n("receipt") > 0 || row.noParts]];
    return `<section class="job"><h2>${esc(row.title)}</h2><p>${esc(day + at)}</p>${row.seal ? sealBox(row.seal) : `<span class="pill ${grade}">${NAMES[grade] || ""}</span>`}
      <ul class="ticks">${ticks.map(([t, ok]) => `<li><i aria-hidden="true">${ok ? "&#10003;" : ""}</i><span>${t}${ok ? "" : " (no)"}</span></li>`).join("")}</ul></section>`;
  }
  // ---- 12/31 (Tom): every VIN has something. Factory details and recalls, free from the U.S. government ----
  const shortDay = on => new Date(on + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const carTitle = car => [car.year, car.make, car.model].filter(Boolean).join(" ");
  function factsHtml(facts, vin) {
    const { car, recalls } = facts;
    if (!car) return `<section><h2>We couldn't find this vehicle</h2><p>The government's list doesn't have this VIN. Check it for a typo. Very old vehicles and ones built for other countries often aren't on it.</p></section>`;
    const rows = C.carRows(car);
    const check = `<a class="check" href="https://www.nhtsa.gov/recalls?vymm=${encodeURIComponent(vin)}" target="_blank" rel="noopener">Check this exact VIN for free</a>`;
    const one = r => `<details class="recall"><summary><b>${esc(r.part || "Safety recall")}</b>${r.on ? `<span>Issued ${esc(shortDay(r.on))}</span>` : ""}</summary>
        <p>${esc(r.what)}</p>
        ${r.parkIt ? `<p class="stop">Don't drive it until this is fixed.</p>` : ""}${r.parkOutside ? `<p class="stop">Park it outside, away from buildings, until this is fixed.</p>` : ""}
        ${r.risk ? `<h3>The risk</h3><p>${esc(r.risk)}</p>` : ""}${r.fix ? `<h3>The fix</h3><p>${esc(r.fix)}</p>` : ""}${r.full && r.full !== r.what ? `<h3>Which vehicles</h3><p>${esc(r.full)}</p>` : ""}${r.id ? `<p class="cap">Recall ${esc(r.id)}</p>` : ""}</details>`;
    return `${car.typo ? `<section><h2>Check the VIN</h2><p>The numbers in this VIN don't add up. One of them may be typed wrong, so this could be the wrong vehicle.</p></section>` : ""}
      ${rows.length ? `<section><h2>How it was built</h2><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl></section>` : ""}
      <section><h2>Safety recalls</h2>${!recalls ? `<p>The recall list isn't answering right now, so we can't say if there are any.</p>${check}`
        : !recalls.length ? `<p>None listed for this year and model.</p>${check}`
        : `<p><b>${recalls.length} listed for this year and model.</b></p><p>Not every one covers every vehicle, and some may already be fixed. A recall repair is free at the dealer.</p>${check}${recalls.map(one).join("")}`}</section>
      <p class="cap">Vehicle details and recalls come from the U.S. government (NHTSA).</p>`;
  }
  function results(out, facts) {
    const about = facts ? factsHtml(facts, out.vin) : "", name = facts && facts.car ? carTitle(facts.car) : "";
    if (!out.jobs.length) return `${name ? `<section class="car"><h2>${esc(name)}</h2><b>${esc(out.vin)}</b></section>` : ""}${about}<section><h2>${facts ? "No OwnFix jobs to show" : "Nothing to show for this VIN"}</h2><p>Either it isn't in OwnFix, or the owner hasn't turned on the lookup.</p><p>Buying it? Ask the seller to send you their OwnFix Report.</p></section>`;
    return `<section class="car"><h2>${esc(name || "This vehicle")}</h2><b>${esc(out.vin)}</b><p>${out.jobs.length} finished job${out.jobs.length > 1 ? "s" : ""}, ${whoDid(out.jobs)}</p></section>
      ${out.jobs.map(j => jobCard(j, out.vin)).join("")}
      <section><h2>Good to know</h2>${shopWord(out.jobs)}<p>${out.jobs.some(j => j.shop) ? "Everything else, the owner did and took the photos." : "The owner did this work and took the photos."} OwnFix checks the VIN and miles against them. We don't inspect the vehicle, and there may be other work that isn't here.</p><p>Want to see the photos and receipts? Ask the owner for their OwnFix Report.</p></section>${about}`;
  }
  // ---- a share code's report ----
  const CALLED = { odo_start: "Starting miles", vin: "VIN photo", before: "Before", oldpart: "Old part", during: "The work", newpart: "New part", video: "Video", receipt: "Receipt", after: "After", odo_end: "Ending miles" };
  const called = (job, kind) => (job.shop && kind === "receipt" && "Invoice") || (job.any && kind === "vin" && "House number") || (job.gear && { odo_start: "Hour meter", vin: "Serial number" }[kind]) || CALLED[kind] || "Photo";
  // 12/28: dates and times read the way they did where the work got done, the same as on the pictures, wherever the buyer is
  let zone; const inZone = o => { try { return new Intl.DateTimeFormat("en-US", { ...o, timeZone: zone }); } catch (e) { return new Intl.DateTimeFormat("en-US", o); } };
  const day = t => inZone({ month: "long", day: "numeric", year: "numeric" }).format(new Date(t));
  const stamp = t => inZone({ month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(t));
  const READ = { verified: "Matched the photo", unread: "Not checked yet (no signal)", photo: "In the photo, but the app couldn't read it. Zoom in to check it", notverified: "Did not match the photo" };
  const fileUrl = (code, n) => `${API}/shared/${encodeURIComponent(code)}/${Number(n)}`;
  function shareJob(job, code) {
    const n = k => job.has[k] || 0, missing = C.missingKinds(job, KINDS, n), { grade } = C.grade(job, n, missing), span = J.spanText(J.workSpan(job.times));
    const mi = !job.gear && job.startMiles != null, moved = job.endMiles != null && job.endMiles !== job.startMiles, pics = job.files.filter(f => f.type === "image/jpeg"), vids = job.files.filter(f => f.type !== "image/jpeg");
    if (job.shop) return shopJob(job, code, pics, grade);
    const rows = [[job.any ? "For" : job.gear && !job.quick ? "Equipment" : "Vehicle", job.vehicle], job.vin && !job.any && [job.gear ? "Serial number" : "VIN", job.vin], job.place && ["Address", `${job.place}${job.word ? ` (${job.word})` : ""}`],
      mi && ["Miles", `${num(job.startMiles)}${moved ? ` to ${num(job.endMiles)}` : ""}`], job.gear && !job.noMeter && job.startMiles != null && ["Hours", num(job.startMiles)], ["Started", stamp(job.startedAt)], ["Finished", stamp(job.closedAt)],
      span && ["Before to after photos", span], (job.parts || []).length && ["Part numbers", job.parts.join(", ")], job.noSwap && ["Replaced", "Nothing was replaced"], job.noParts && ["Parts", "No parts bought"], (job.tools || []).length && ["Tools used", job.tools.join(", ")]].filter(Boolean);
    const checks = [[job.gear ? "Hours" : "Starting miles", job.startCheck], ["Ending miles", job.gear ? "" : job.endCheck], [job.any ? "House number" : job.gear ? "Serial number" : "VIN", job.any && !job.files.some(f => f.kind === "vin") ? "" : job.vinCheck]].filter(([, v]) => READ[v]);
    const left = job.pictures - pics.length, more = job.clips - vids.length;
    return `<section class="job"><h2>${esc(job.title)}</h2><p>${esc(day(job.closedAt))}</p><span class="pill ${grade}">${NAMES[grade] || ""}</span>
      <dl>${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      ${job.quick ? `<p class="cap">The VIN and miles weren't checked on this one.</p>` : ""}
      ${checks.length ? `<ul class="ticks">${checks.map(([t, v]) => `<li><i aria-hidden="true">${v === "verified" ? "&#10003;" : ""}</i><span>${t}: ${READ[v].charAt(0).toLowerCase() + READ[v].slice(1)}</span></li>`).join("")}</ul>` : ""}
      ${job.notes ? `<h3>Notes</h3><p class="notes">${esc(job.notes)}</p>` : ""}
      ${pics.length ? `<h3>Pictures</h3><div class="pics">${pics.map(f => `<figure><button type="button" class="pic" data-pic="${Number(f.n)}" aria-label="${esc(called(job, f.kind))}, see it bigger"><img src="${fileUrl(code, f.n)}" alt="${esc(called(job, f.kind))}" loading="lazy"></button><figcaption><b>${esc(called(job, f.kind))}</b><br>${esc(stamp(f.takenAt))}</figcaption></figure>`).join("")}</div>` : ""}
      ${vids.length ? `<h3>Video${vids.length > 1 ? "s" : ""}</h3>${vids.map(f => `<video controls playsinline preload="metadata" src="${fileUrl(code, f.n)}"></video><p class="cap">${esc(stamp(f.takenAt))}</p>`).join("")}` : ""}
      ${left > 0 || more > 0 ? `<p class="cap">The owner left out ${[left > 0 && `${left} picture${left > 1 ? "s" : ""}`, more > 0 && `${more} video${more > 1 ? "s" : ""}`].filter(Boolean).join(" and ")}.</p>` : ""}
      ${job.files.length ? `<details><summary>Fingerprints</summary><p class="fp">Each picture and video is fingerprinted when it's taken. If somebody has the original, its fingerprint has to match.<br>${job.files.map(f => `${esc(called(job, f.kind))}, ${esc(stamp(f.takenAt))}: ${esc(f.hash)}`).join("<br>")}</p></details>` : ""}</section>`;
  }
  function shopJob(job, code, pics, grade) {
    const rows = [[job.any ? "For" : job.gear ? "Equipment" : "Vehicle", job.vehicle], job.vin && !job.any && [job.gear ? "Serial number" : "VIN", job.vin], ["Done on", day(C.doneAt(job))], job.startMiles != null && [job.gear ? "Hours on the invoice" : "Miles on the invoice", num(job.startMiles)], job.invoice && ["Invoice number", job.invoice], (job.parts || []).length && ["Part numbers", job.parts.join(", ")], job.seal && ["The shop said yes", day(job.seal.at)]].filter(Boolean);
    return `<section class="job"><h2>${esc(job.title)}</h2><p>Done by a shop, ${esc(day(C.doneAt(job)))}</p>${job.seal ? sealBox(job.seal) : `<span class="pill ${grade}">${NAMES[grade] || ""}</span><p class="cap">The shop hasn't confirmed this one.</p>`}
      <dl>${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>
      ${job.vinCheck === "verified" ? `<ul class="ticks"><li><i aria-hidden="true">&#10003;</i><span>The VIN is on the invoice</span></li></ul>` : ""}
      ${job.notes ? `<h3>Notes</h3><p class="notes">${esc(job.notes)}</p>` : ""}
      ${pics.length ? `<h3>The invoice</h3><div class="pics">${pics.map(f => `<figure><button type="button" class="pic" data-pic="${Number(f.n)}" aria-label="Invoice, see it bigger"><img src="${fileUrl(code, f.n)}" alt="Invoice" loading="lazy"></button><figcaption><b>Invoice</b><br>${esc(stamp(f.takenAt))}</figcaption></figure>`).join("")}</div>` : `<p class="cap">The owner left out the picture of the invoice.</p>`}</section>`;
  }
  // ---- 12/31 (Tom): a for-sale page. The pictures and price on top, then every job under it ----
  function saleTop(report, code) {
    const s = { ...report.sale, contact: C.dashed(report.sale.contact) }, gear = report.jobs.some(j => j.gear && !j.quick), phone = (/(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}/.exec(s.contact || "") || [""])[0], tel = phone.replace(/\D/g, "");
    const more = [["What's good about it", s.about], ["What it needs", s.fix], ["Its story", s.story], ["What's original", s.original], ["Colors", [s.colorOut && `${s.colorOut} outside`, s.colorIn && `${s.colorIn} inside`].filter(Boolean).join(", ")]].filter(([, words]) => words);
    return `<section class="car sale"><h2>For sale</h2><b class="thing">${esc(s.name || report.thing)}</b><strong class="price">$${num(s.price)}</strong>${s.miles != null ? `<p>${num(s.miles)} ${gear ? "hours" : "miles"}</p>` : ""}${s.town ? `<p translate="no">${esc(s.town)}</p>` : ""}
      ${s.contact ? `<p class="reach" translate="no">${esc(s.contact)}</p>` : ""}${tel ? `<div class="two"><a class="check" href="tel:${tel}">Call</a><a class="check" href="sms:${tel}">Text</a></div>` : ""}</section>
      ${s.pics.length ? `<section><div class="pics sale">${s.pics.map((n, i) => `<figure><button type="button" class="pic" data-pic="${Number(n)}" aria-label="Picture ${i + 1}, see it bigger"><img src="${fileUrl(code, n)}" alt="Picture ${i + 1}"${i > 3 ? ` loading="lazy"` : ""}></button></figure>`).join("")}</div></section>` : ""}
      ${more.length ? `<section>${more.map(([t, words]) => `<h3>${t}</h3><p class="notes" translate="no">${esc(words)}</p>`).join("")}</section>` : ""}
      ${(s.equip || []).length ? `<section><h2>What it has</h2><ul class="has">${s.equip.map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="cap">Listed by the seller.</p></section>` : ""}
      <div id="built"></div>
      <section class="car"><h2>${report.jobs.some(j => j.shop) ? "The work that's been done" : "The work the owner did"}</h2><p>${report.jobs.length} finished job${report.jobs.length === 1 ? "" : "s"}, with the photos and dates.</p><button type="button" class="plain" id="print">Print or save it</button></section>`;
  }
  function shareReport(report, code) {
    zone = report.zone || undefined;
    const jobs = report.jobs.slice().sort((a, b) => C.doneAt(b) - C.doneAt(a)), any = jobs.some(j => !j.gear);
    return `${report.sale ? saleTop(report, code) : `<section class="car"><h2>OwnFix Report</h2><b class="thing">${esc(report.thing)}</b><p>${jobs.length} finished job${jobs.length === 1 ? "" : "s"}, ${whoDid(jobs)}. Shared ${esc(day(report.madeAt))}.</p><button type="button" class="plain" id="print">Print or save it</button></section>`}
      ${jobs.map(j => shareJob(j, code)).join("")}
      <section><h2>Good to know</h2>${shopWord(jobs)}<p>${jobs.some(j => j.shop) ? "Everything else, the owner did. The photos and videos were taken with" : "The owner did this work and took the photos and videos with"} the camera inside the OwnFix app. The app stamps the date and time.${any ? " It checks the VIN and miles against the photos." : ""} We don't inspect anything, and there may be other work that isn't here.</p>${report.sale ? `<p>The seller wrote the price and the ad, and picked the pictures at the top. OwnFix isn't part of the sale. See the vehicle and check the title before you pay anybody.</p>` : ""}</section>`;
  }
  // 12/31 (Tom): the factory breakdown on a for-sale page, read off the VIN
  function builtHtml(car, vin, sale = {}) { // the owner can change what the VIN said, and then the page says so
    const ok = car && !car.typo ? car : null, rows = sale.built || C.carRows(ok), off = sale.off || [], safety = ((ok && ok.safety) || []).filter(x => !off.includes(x)), changed = sale.built || off.length;
    if (!rows.length && !safety.length) return "";
    return `<section><h2>How it was built</h2>${rows.length ? `<dl>${rows.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>` : ""}${safety.length ? `<h3>Safety</h3><ul class="has">${safety.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${vin ? `<a class="check" href="https://www.nhtsa.gov/recalls?vymm=${encodeURIComponent(vin)}" target="_blank" rel="noopener">Check this VIN for recalls</a>` : ""}<p class="cap">${!ok ? "Listed by the seller." : changed ? "Some of this was read off the VIN by the U.S. government (NHTSA). The seller changed some of it." : "Read off the VIN by the U.S. government (NHTSA). It doesn't list every option."}</p></section>`;
  }
  async function getFacts(vin) {
    try {
      const r = await fetch(API + "/facts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vin }), signal: AbortSignal.timeout(70000) }), x = await r.json();
      return x.success ? x : null;
    } catch (e) { return null; }
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { results, shareReport, builtHtml }; return; }
  const $ = id => document.getElementById(id), say = t => { $("msg").textContent = t; };
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const vin = $("vin").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    $("out").innerHTML = ""; document.body.classList.remove("has-report");
    if (vin.length <= 9) return openCode(vin);
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return say(vin.length !== 17 ? `A share code is 8 letters and numbers, and a VIN is 17. You typed ${vin.length}.` : "A VIN never has an I, O or Q. Check for a 1 or a 0.");
    $("vin").value = vin; $("go").disabled = true; say("Looking it up…");
    try {
      const asked = getFacts(vin);
      const r = await fetch(API + "/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vin }), signal: AbortSignal.timeout(70000) });
      const out = await r.json();
      if (!out.success) say(out.error);
      else { const facts = await asked; say(""); $("out").innerHTML = results(out, facts); $("out").scrollIntoView({ behavior: "smooth" }); }
    } catch (err) { say("Couldn't reach OwnFix. Check your signal and try again."); }
    $("go").disabled = false;
  });
  async function openCode(code) {
    if (code.length !== 8) return say(code ? `A share code is 8 letters and numbers, and a VIN is 17. You typed ${code.length}.` : "Type a share code or a VIN first.");
    if (/[01ILO]/.test(code)) return say("A share code never has a 0, 1, I, L or O. Check it again.");
    $("vin").value = `${code.slice(0, 4)}-${code.slice(4)}`; $("go").disabled = true; say("Opening the report\u2026");
    try {
      const r = await fetch(API + "/shared", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(70000) });
      const out = await r.json();
      if (!out.success) say(out.error);
      else { say(""); $("out").innerHTML = shareReport(out.report, code); document.body.classList.add("has-report"); const vin = out.report.sale && (out.report.jobs.find(j => /^[A-HJ-NPR-Z0-9]{17}$/.test(j.vin || "")) || {}).vin; const sale = out.report.sale, show = car => { if ($("built")) $("built").innerHTML = builtHtml(car, vin, sale); }; if (sale && sale.built) show(null); if (vin) getFacts(vin).then(f => { if (f && f.car) show(f.car); }); if (!document.body.classList.contains("from-link")) $("out").scrollIntoView({ behavior: "smooth" }); }
    } catch (err) { say("Couldn't reach OwnFix. Check your signal and try again."); }
    $("go").disabled = false;
  }
  $("out").addEventListener("click", e => {
    if (e.target.closest("#print")) return void print();
    const b = e.target.closest("[data-pic]"); if (!b) return;
    $("bigpic").src = b.querySelector("img").src; $("bigpic").alt = b.querySelector("img").alt; $("big").showModal();
  });
  $("big").addEventListener("click", () => $("big").close());
  // the link the owner sent: lookup.html#CODE (after the #, so no website ever gets the code in its records)
  const fromLink = () => { const code = decodeURIComponent(location.hash.slice(1)).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length === 17) { $("vin").value = code; return $("form").requestSubmit(); } // 12/31: a link with a VIN in it looks it up by itself
    if (code.length !== 8) return;
    document.body.classList.add("from-link"); // 12/29 (Tom): they tapped a link, so just the report, no box to type in
    openCode(code).then(() => { if (document.body.classList.contains("has-report")) document.title = document.querySelector(".sale") ? "For sale" : "OwnFix Report"; else document.body.classList.remove("from-link"); });
  };
  addEventListener("hashchange", fromLink); fromLink();
})(typeof self !== "undefined" ? self : this);
