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
  const width = (s, size, bold) => { let w = 0; for (const c of s) w += WIDE[c.charCodeAt(0) - 32] || 556; return w * size / 1000 * (bold ? 1.08 : 1); };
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

  // report: { title, thing, badge, checks: [{ done, name, word }], lines: [[label, text]], note, logo }
  // photos: [{ name, when, hash, jpeg, w, h }]; logo is a JPEG too: { jpeg, w, h }
  // jobs: [{ report, photos }], one after the other. More than one gets a list of them on the front.
  function pdf(jobs, logo, front) {
    let report = { logo };
    const objects = [], add = o => objects.push(o), images = [], pages = [];
    let ops = [], used = [], y = 0;
    const say = (s, x, size, { bold, color = TEXT } = {}) => ops.push(`BT /${bold ? "B" : "R"} ${size} Tf ${color} rg ${x.toFixed(1)} ${y.toFixed(1)} Td ${inPdf(s)} Tj ET`);
    const picture = (p, x, y0, w, h) => { let n = images.indexOf(p) + 1; if (!n) n = images.push(p); used.push(n); ops.push(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${x.toFixed(1)} ${y0.toFixed(1)} cm /I${n} Do Q`); };
    const start = () => {
      ops = []; used = [];
      // 12/26 (Tom): just the logo on white paper, no color behind it
      if (report.logo) { const h = 40, w = h * report.logo.w / report.logo.h; picture(report.logo, (W - w) / 2, H - 66, w, h); }
      else { y = H - 54; say("OwnFix", (W - width("OwnFix", 26, true)) / 2, 26, { bold: true }); }
      y = H - 94;
    };
    const end = () => pages.push({ ops: ops.join("\n"), used });
    const text = (s, size, o = {}) => { // wraps, and starts a new page when it runs out of room
      const x = EDGE + (o.indent || 0), room = W - EDGE - x;
      for (const line of wrap(s, size, o.bold, room)) {
        if (y < EDGE + 24) { end(); start(); }
        say(line, o.center ? (W - width(line, size, o.bold)) / 2 : x, size, o); y -= size * 1.35;
      }
    };
    if (front) {
      start(); text(front.title, 22, { bold: true, center: true }); text(front.thing, 12, { color: DIM, center: true }); y -= 14;
      for (const j of jobs) { text(j.report.title, 13, { bold: true }); text([j.report.date, j.report.badge].filter(Boolean).join(", "), 11, { color: DIM }); y -= 6; }
      end();
    }
    for (const one of jobs) {
    report = { ...one.report, logo }; const photos = one.photos;
    start();
    text(report.title, 22, { bold: true, center: true }); text(report.thing, 12, { color: DIM, center: true });
    if (report.badge) text(report.badge, 12, { bold: true, center: true });
    y -= 10; text("Confirmed", 15, { bold: true }); y -= 2;
    for (const c of report.checks) {
      if (y < EDGE + 44) { end(); start(); }
      ops.push(`${TEXT} RG 1 w ${EDGE} ${(y - 1.5).toFixed(1)} 11 11 re S`);
      if (c.done) ops.push(`1.6 w ${EDGE + 2.5} ${(y + 4).toFixed(1)} m ${EDGE + 4.8} ${(y + 1.2).toFixed(1)} l ${EDGE + 9} ${(y + 7.2).toFixed(1)} l S`);
      text(c.name, 12, { indent: 20 }); if (c.word) text(c.word, 11, { indent: 20, color: DIM });
      y -= 3;
    }
    for (const [label, words] of report.lines) { y -= 6; text(label, 12, { bold: true }); text(words, 12); }
    y -= 10; text(report.note, 10, { color: DIM });
    end();
    photos.forEach((p, i) => { // one to a page, so any picture can be printed by itself
      start();
      text(p.name, 16, { bold: true, center: true }); text(p.when, 12, { center: true });
      const room = y - EDGE - 40, k = Math.min((W - 2 * EDGE) / p.w, room / p.h), w = p.w * k, h = p.h * k;
      picture(p, (W - w) / 2, y - h, w, h); y -= h + 14;
      text(`Fingerprint: ${p.hash}`, 7, { color: DIM, center: true });
      text(`${report.title}, picture ${i + 1} of ${photos.length}`, 9, { color: DIM, center: true });
      end();
    });
    }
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
  const api = { zip, pdf, wrap, crc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TWPackage = api;
})(typeof self !== "undefined" ? self : this);
