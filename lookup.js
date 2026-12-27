// OwnFix VIN lookup (Tom 12/27): type a VIN, see its finished jobs if the owner turned the lookup on.
(function (root) {
  const C = typeof module !== "undefined" && module.exports ? require("./checks.js") : root.TWChecks;
  const API = "https://business-pro-local.onrender.com/api/truewrench";
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = n => Number(n).toLocaleString("en-US");
  const NAMES = { gold: "GOLD RECORD", solid: "SOLID RECORD", notverified: "NOT VERIFIED", waiting: "WAITING TO BE CHECKED", incomplete: "INCOMPLETE RECORD" };
  const KINDS = ["odo_start", "vin", "before", "receipt", "after", "odo_end"];
  function jobCard(row, vin) {
    const job = { ...row, vin, closedAt: 1 }, n = k => row.has[k] || 0;
    const missing = KINDS.filter(k => C.needs(job, k) && !n(k)), { grade } = C.grade(job, n, missing);
    const same = row.startMiles === row.endMiles || row.endMiles == null, day = new Date(row.on + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    const at = row.startMiles == null ? "" : ` at ${num(row.startMiles)}${same ? "" : ` to ${num(row.endMiles)}`} miles`;
    const ticks = [["VIN matched the photo", row.vinCheck === "verified"], ["Starting miles matched the photo", row.startCheck === "verified"], ["Ending miles matched the photo", row.endCheck === "verified"],
      ["Before photos", n("before") > 0], ["Photos or video of the work", n("during") + n("video") + n("oldpart") + n("newpart") > 0], ["After photos", n("after") > 0], [n("receipt") || !row.noParts ? "Receipt" : "No parts bought", n("receipt") > 0 || row.noParts]];
    return `<section class="job"><h2>${esc(row.title)}</h2><p>${esc(day + at)}</p><span class="pill ${grade}">${NAMES[grade] || ""}</span>
      <ul class="ticks">${ticks.map(([t, ok]) => `<li><i aria-hidden="true">${ok ? "&#10003;" : ""}</i><span>${t}${ok ? "" : " (no)"}</span></li>`).join("")}</ul></section>`;
  }
  function results(out, name) {
    if (!out.jobs.length) return `<section><h2>Nothing to show for this VIN</h2><p>Either it isn't in OwnFix, or the owner hasn't turned on the lookup.</p><p>Buying it? Ask the seller to send you their OwnFix Report.</p></section>`;
    return `<section class="car"><h2>${esc(name || "This vehicle")}</h2><b>${esc(out.vin)}</b><p>${out.jobs.length} finished job${out.jobs.length > 1 ? "s" : ""}, done by the owner</p></section>
      ${out.jobs.map(j => jobCard(j, out.vin)).join("")}
      <section><h2>Good to know</h2><p>The owner did this work and took the photos. OwnFix checks the VIN and miles against them. We don't inspect the vehicle, and there may be other work that isn't here.</p><p>Want to see the photos and receipts? Ask the owner for their OwnFix Report.</p></section>`;
  }
  async function carName(vin) {
    try {
      const r = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`, { signal: AbortSignal.timeout(6000) }), x = ((await r.json()).Results || [])[0] || {};
      return [x.ModelYear, String(x.Make || "").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()), x.Model].filter(Boolean).join(" ");
    } catch (e) { return ""; }
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { results }; return; }
  const $ = id => document.getElementById(id), say = t => { $("msg").textContent = t; };
  $("form").addEventListener("submit", async e => {
    e.preventDefault();
    const vin = $("vin").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    $("out").innerHTML = "";
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) return say(vin.length !== 17 ? `A VIN is 17 letters and numbers. You typed ${vin.length}.` : "A VIN never has an I, O or Q. Check for a 1 or a 0.");
    $("vin").value = vin; $("go").disabled = true; say("Looking it up…");
    try {
      const r = await fetch(API + "/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vin }), signal: AbortSignal.timeout(70000) });
      const out = await r.json();
      if (!out.success) say(out.error);
      else { const name = out.jobs.length ? await carName(vin) : ""; say(""); $("out").innerHTML = results(out, name); $("out").scrollIntoView({ behavior: "smooth" }); }
    } catch (err) { say("Couldn't reach OwnFix. Check your signal and try again."); }
    $("go").disabled = false;
  });
})(typeof self !== "undefined" ? self : this);
