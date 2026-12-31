// OwnFix job package (12/26, Tom): one finished job as a PDF and a zip, with only the pictures he picked.
// Small PDF and zip writers of our own, so it works with no signal and nobody else ever gets the pictures.
(function (root) {
  const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  const join = parts => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };

  // ---------- zip (nothing squeezed: photos are already small) ----------
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const le = (n, size) => Uint8Array.from({ length: size }, (_, i) => Math.floor(n / 2 ** (8 * i)) & 255);
  function zip(files, when = new Date()) { // [{ name, data }]
    const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, day = (when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
    const out = [], list = []; let at = 0;
    for (const f of files) {
      const name = new TextEncoder().encode(f.name), info = join([le(20, 2), le(0x800, 2), le(0, 2), le(time, 2), le(day, 2), le(crc(f.data), 4), le(f.data.length, 4), le(f.data.length, 4), le(name.length, 2), le(0, 2)]);
      const head = join([le(0x04034b50, 4), info, name]);
      out.push(head, f.data);
      list.push(join([le(0x02014b50, 4), le(20, 2), info, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4), name]));
      at += head.length + f.data.length;
    }
    const dir = join(list);
    return join([...out, dir, le(0x06054b50, 4), le(0, 2), le(0, 2), le(files.length, 2), le(files.length, 2), le(dir.length, 4), le(at, 4), le(0, 2)]);
  }

  // ---------- PDF (letter size, 72 points to the inch) ----------
  const W = 612, H = 792, EDGE = 48;
  const WIDE = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);
  const OTHER = { "\u2013": 150, "\u2014": 151, "\u2018": 145, "\u2019": 146, "\u201c": 147, "\u201d": 148, "\u2022": 149, "\u2026": 133 };
  const plain = s => Array.from(String(s == null ? "" : s).replace(/\s+/g, " "), c => OTHER[c] ? String.fromCharCode(OTHER[c]) : c.charCodeAt(0) < 256 && c.length === 1 ? c : "?").join("");
  const width = (s, size, bold) => { let w = 0; for (const c of s) w += WIDE[c.charCodeAt(0) - 32] || 556; return w * size / 1000 * (bold ? 1.06 : 1); };
  function wrap(text, size, bold, room) {
    const lines = []; let line = "";
    for (let word of plain(text).split(" ")) {
      while (width(word, size, bold) > room) { // one long word, like a fingerprint
        let n = word.length; while (n > 1 && width(word.slice(0, n), size, bold) > room) n--;
        if (line) { lines.push(line); line = ""; }
        lines.push(word.slice(0, n)); word = word.slice(n);
      }
      if (line && width(line + " " + word, size, bold) > room) { lines.push(line); line = word; } else line = line ? line + " " + word : word;
    }
    if (line) lines.push(line);
    return lines;
  }
  const inPdf = s => "(" + s.replace(/[\\()]/g, "\\$&") + ")";
  const TEXT = "0.039 0.11 0.247", DIM = "0.255 0.322 0.478";

  // 12/26 (Tom): laid out like a real vehicle or house report. Logo and report number up top, a summary
  // in boxes, the details in a table, then the pictures with captions, and a page number on every page.
  // jobs: [{ report: { title, thing, number, date, glance: [[label, value]], details: [[label, value]], checks: [{ done, name, word }], notes, note }, photos }]
  // photos: [{ name, when, hash, jpeg, w, h, big }]; logo is a JPEG too; front: { title, thing, number, made }
  const LINE = "0.78 0.82 0.89", SHADE = "0.933 0.945 0.969", FULL = W - 2 * EDGE, LOW = EDGE + 22;
  function pdf(jobs, logo, front) {
    const objects = [], add = o => objects.push(o), images = [], pages = [];
    let ops = [], used = [], y = 0, top = front || jobs[0].report;
    const put = (s, x, at, size, { bold, color = TEXT } = {}) => ops.push(`BT /${bold ? "B" : "R"} ${size} Tf ${color} rg ${x.toFixed(1)} ${at.toFixed(1)} Td ${inPdf(s)} Tj ET`);
    const right = (s, at, size, o) => { s = plain(s); put(s, W - EDGE - width(s, size, o && o.bold), at, size, o); };
    const rule = (at, color = LINE, thick = 0.75) => ops.push(`${color} RG ${thick} w ${EDGE} ${at.toFixed(1)} m ${W - EDGE} ${at.toFixed(1)} l S`);
    const picture = (p, x, y0, w, h) => { let n = images.indexOf(p) + 1; if (!n) n = images.push(p); used.push(n); ops.push(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${x.toFixed(1)} ${y0.toFixed(1)} cm /I${n} Do Q`); };
    const start = () => {
      ops = []; used = [];
      if (logo) { const h = 34, w = h * logo.w / logo.h; picture(logo, EDGE, H - 70, w, h); } else put("OwnFix", EDGE, H - 62, 26, { bold: true }); // on plain white, no color behind it
      right(`Report ${top.number || ""}`, H - 50, 11); right(`Made ${top.made || ""}`, H - 65, 10, { color: DIM });
      rule(H - 80, TEXT, 1.5); y = H - 112;
    };
    const end = () => pages.push({ ops, used, foot: top.title });
    const need = h => { if (y - h < LOW) { end(); start(); } };
    const text = (s, size, o = {}) => { for (const l of wrap(s, size, o.bold, FULL)) { need(size); put(l, EDGE, y, size, o); y -= size * 1.35; } };
    const section = (name, keep = 60) => { y -= 16; need(24 + keep); ops.push(`${SHADE} rg ${EDGE} ${(y - 7).toFixed(1)} ${FULL} 22 re f`); put(plain(name), EDGE + 8, y, 12, { bold: true }); y -= 26; };
    const row = (label, value) => {
      const lines = wrap(value, 11, false, FULL - 150); need(18);
      put(plain(label), EDGE + 8, y, 11, { color: DIM });
      for (const l of lines) { need(14); put(l, EDGE + 142, y, 11, { bold: false }); y -= 14; }
      rule(y + 5, LINE, 0.5); y -= 9;
    };
    if (front) {
      start(); text(front.title, 22, { bold: true }); text(front.thing, 12, { color: DIM });
      section("Jobs in this report");
      for (const j of jobs) { need(30); put(wrap(j.report.title, 12, true, 300)[0] || "", EDGE + 8, y, 12, { bold: true }); right(j.report.date || "", y, 11); y -= 14; put(plain(j.report.glance[0][1]), EDGE + 8, y, 10, { color: DIM }); y -= 8; rule(y, LINE, 0.5); y -= 15; }
      end();
    }
    for (const { report, photos } of jobs) {
      if (!front) top = report;
      start();
      text(report.title, 22, { bold: true }); text(report.thing, 12, { color: DIM }); y -= 6;
      const gap = 8, bw = (FULL - gap * (report.glance.length - 1)) / report.glance.length; // the summary boxes
      report.glance.forEach(([label, value], i) => {
        const x = EDGE + i * (bw + gap); let size = 13; value = plain(value); while (size > 7 && width(value, size, true) > bw - 14) size -= 0.5;
        ops.push(`${LINE} RG 0.75 w ${x.toFixed(1)} ${(y - 40).toFixed(1)} ${bw.toFixed(1)} 44 re S`);
        put(plain(label), x + 7, y - 11, 9, { color: DIM }); put(value, x + 7, y - 29, size, { bold: true });
      });
      y -= 58;
      if (report.details.length) { section("Details"); for (const [a, b] of report.details) row(a, b); }
      section("What was confirmed");
      for (const c of report.checks) {
        const name = wrap(c.name, 11, false, 250), word = c.word ? wrap(c.word, 10, false, FULL - 290) : [], h = Math.max(name.length, word.length) * 13; need(h);
        ops.push(`${TEXT} RG 1 w ${EDGE + 8} ${(y - 1.5).toFixed(1)} 10 10 re S`);
        if (c.done) ops.push(`1.5 w ${EDGE + 10.3} ${(y + 3.6).toFixed(1)} m ${EDGE + 12.4} ${(y + 1).toFixed(1)} l ${EDGE + 16.2} ${(y + 6.6).toFixed(1)} l S`);
        name.forEach((l, i) => put(l, EDGE + 26, y - i * 13, 11)); word.forEach((l, i) => put(l, EDGE + 290, y - i * 13, 10, { color: DIM }));
        y -= h; rule(y + 5, LINE, 0.5); y -= 8;
      }
      if (report.notes) { section("Notes", 20); text(report.notes, 11); }
      if (photos.length) { // two across; a receipt gets the whole width so it can be read
        const cell = (FULL - 14) / 2; let i = 0;
        const fit = (p, w, h) => { const k = Math.min(w / p.w, h / p.h); return [p.w * k, p.h * k]; };
        const under = (p, n, x, at) => { put(plain(`${n}. ${p.name}`), x, at - 13, 11, { bold: true }); put(plain(p.when), x, at - 26, 10, { color: DIM }); };
        const line = () => { const p = photos[i], q = photos[i + 1]; return p.big ? [p] : q && !q.big ? [p, q] : [p]; };
        const tall = list => Math.max(...list.map(p => fit(p, p.big ? FULL : cell, p.big ? 560 : 268)[1]));
        section("Photos", tall(line()) + 34);
        while (i < photos.length) {
          const list = line(), h = tall(list); y += 6; need(h + 34); const from = y + 4;
          list.forEach((p, n) => { const [pw, ph] = fit(p, p.big ? FULL : cell, p.big ? 560 : 268), x = EDGE + n * (cell + 14); picture(p, x, from - ph, pw, ph); under(p, i + n + 1, x, from - h); });
          y = from - h - 50; i += list.length;
        }
      }
      section("About this report", 50); text(report.note, 10, { color: DIM });
      if (photos.length) { y -= 6; text("Picture fingerprints", 10, { bold: true }); photos.forEach((p, i) => text(`${i + 1}. ${p.hash}`, 8, { color: DIM })); }
      end();
    }
    for (const [i, p] of pages.entries()) { ops = p.ops; rule(EDGE + 4); put(plain(p.foot).slice(0, 70), EDGE, EDGE - 9, 9, { color: DIM }); right(`ownfixapp.com   Page ${i + 1} of ${pages.length}`, EDGE - 9, 9, { color: DIM }); p.ops = ops.join("\n"); }
    // 1 catalog, 2 page list, 3-4 fonts, then pictures, then a page and its drawing for each page
    const firstImage = 5, firstPage = firstImage + images.length;
    add(bytes("<< /Type /Catalog /Pages 2 0 R >>"));
    add(bytes(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${firstPage + 2 * i} 0 R`).join(" ")}] >>`));
    for (const f of ["Helvetica", "Helvetica-Bold"]) add(bytes(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
    for (const p of images) add(join([bytes(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`), p.jpeg, bytes("\nendstream")]));
    pages.forEach((p, i) => {
      add(bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${firstPage + 2 * i + 1} 0 R /Resources << /Font << /R 3 0 R /B 4 0 R >> /XObject << ${p.used.map(n => `/I${n} ${firstImage + n - 1} 0 R`).join(" ")} >> >> >>`));
      add(bytes(`<< /Length ${p.ops.length} >>\nstream\n${p.ops}\nendstream`));
    });
    const out = [bytes("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")], places = []; let at = out[0].length;
    objects.forEach((o, i) => { const all = join([bytes(`${i + 1} 0 obj\n`), o, bytes("\nendobj\n")]); places.push(at); at += all.length; out.push(all); });
    out.push(bytes(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`));
    return join(out);
  }
  // one picture that fills a letter page (the window sign and the bill of sale, 12/31)
  function sheet({ w, h, jpeg }) {
    const draw = `q ${W} 0 0 ${H} 0 0 cm /I1 Do Q`, objects = [bytes("<< /Type /Catalog /Pages 2 0 R >>"), bytes("<< /Type /Pages /Count 1 /Kids [3 0 R] >>"), bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /XObject << /I1 5 0 R >> >> >>`), bytes(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`),
      join([bytes(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, bytes("\nendstream")])];
    const out = [bytes("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")], places = []; let at = out[0].length;
    objects.forEach((o, i) => { const all = join([bytes(`${i + 1} 0 obj\n`), o, bytes("\nendobj\n")]); places.push(at); at += all.length; out.push(all); });
    out.push(bytes(`xref\n0 6\n0000000000 65535 f \n${places.map(n => String(n).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`));
    return join(out);
  }
  const api = { zip, pdf, sheet, wrap, crc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TWPackage = api;
})(typeof self !== "undefined" ? self : this);
