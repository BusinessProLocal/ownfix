// OwnFix language drop-down (Tom 12/30): "so people overseas can use the app in their own language."
// Every screen is still written in English in app.js. This swaps the words as they go on the screen, and nothing that gets saved changes:
// what somebody types stays how they typed it, and a job started in Spanish opens in English on a phone set to English.
(function (root) {
  const WORDS = typeof module !== "undefined" && module.exports ? require("./words.js") : root.TWWords;
  const NAMES = { en: "English", es: "Español", fr: "Français" };
  const MONTHS = { es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."] };
  const EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DATE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2}), (\d{4})\b/g;
  const dates = (s, lang) => s.replace(DATE, (_, m, d, y) => `${d} ${MONTHS[lang][EN.indexOf(m)]} ${y}`);

  // turns "{0} job{1}" into something that can find "3 jobs"
  function patterns(words) {
    return Object.keys(words).filter(k => /\{\d+\}/.test(k)).map(en => {
      const parts = en.split(/(\{\d+\})/), order = parts.filter(p => /^\{\d+\}$/.test(p)), plain = parts.filter(p => !/^\{\d+\}$/.test(p)).join("");
      const re = new RegExp("^" + parts.map(p => /^\{\d+\}$/.test(p) ? "([\\s\\S]*?)" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$");
      return { re, order, to: words[en], size: plain.length, short: /^\{/.test(en) && plain.replace(/[^A-Za-z]/g, "").length < 8 };
    }).sort((a, b) => b.size - a.size);
  }
  function maker(lang) {
    const words = WORDS[lang];
    if (!words) return s => s;
    const list = patterns(words), seen = new Map();
    const one = (text, deep) => {
      const [, a, core, z] = /^([\s•·]*)([\s\S]*?)([\s·]*)$/.exec(text), key = core.replace(/\s+/g, " ");
      if (!/[A-Za-z]{2}/.test(key)) return text;
      if (Object.prototype.hasOwnProperty.call(words, key)) return a + words[key] + z;
      if (deep < 3) for (const p of list) {
        const m = p.re.exec(key);
        if (!m) continue;
        const got = m.slice(1).map(v => one(v, deep + 1));
        // a short one like "{0} saved" only counts for a number or a word of ours, so it never grabs what somebody typed
        if (p.short && !/^\s*\d/.test(m[1]) && got[0] === m[1]) continue;
        const by = {}; p.order.forEach((k, i) => { by[k] = got[i]; });
        return a + p.to.replace(/\{\d+\}/g, k => by[k] === undefined ? k : by[k]) + z;
      }
      return dates(text, lang);
    };
    return text => {
      const s = String(text == null ? "" : text);
      if (seen.has(s)) return seen.get(s);
      const out = one(s, 0);
      if (seen.size > 3000) seen.clear();
      seen.set(s, out);
      return out;
    };
  }
  // the one they picked, or the phone's own language the first time
  function pick(saved, phone) {
    if (NAMES[saved]) return saved;
    for (const l of phone || []) { const two = String(l).slice(0, 2).toLowerCase(); if (NAMES[two]) return two; }
    return "en";
  }
  const plain = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // the job list can be searched in their language, and still in English
  function searchIn(J, t) {
    const english = J.search;
    return (q, kind) => { // kind = car, equipment or house, and only that list is searched
      const hits = english(q, kind), words = plain(q).split(/\s+/).filter(Boolean);
      if (!words.length) return hits;
      return hits.concat(english("", kind).filter(x => !hits.includes(x) && words.every(w => plain(t(x.title) + " " + t(x.group)).includes(w))));
    };
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { maker, pick, searchIn, NAMES, WORDS }; return; }

  let saved = null; try { saved = localStorage.getItem("tw_lang"); } catch { /* storage is blocked: the phone's language it is */ }
  const lang = pick(saved, navigator.languages || [navigator.language]), t = maker(lang), doc = root.document;
  doc.documentElement.lang = lang;
  root.TWLang = { lang, t };
  if (lang !== "en" && root.TWJobs) root.TWJobs.search = searchIn(root.TWJobs, t);

  const ATTRS = ["placeholder", "aria-label", "title", "alt"], ours = new WeakMap();
  const leave = el => !el || Boolean(el.closest("script,style,textarea,[translate=no]"));
  function text(node) {
    if (ours.get(node) === node.nodeValue || leave(node.parentElement)) return;
    // "Record" is a button on the video box, and a noun everywhere else
    const next = node.nodeValue.trim() === "Record" && node.parentElement.closest(".addt") ? t("Record a video") : t(node.nodeValue);
    ours.set(node, next);
    if (next !== node.nodeValue) node.nodeValue = next;
  }
  function attrs(el) {
    if (el.closest("[translate=no]")) return;
    for (const a of ATTRS) if (el.hasAttribute(a)) { const was = el.getAttribute(a), mark = ours.get(el) || {}; if (mark[a] === was) continue; const next = t(was); mark[a] = next; ours.set(el, mark); if (next !== was) el.setAttribute(a, next); }
  }
  function all(node) {
    if (node.nodeType === 3) return text(node);
    if (node.nodeType !== 1) return;
    attrs(node);
    const walk = doc.createTreeWalker(node, 5); let n;
    while ((n = walk.nextNode())) n.nodeType === 3 ? text(n) : attrs(n);
  }
  function box() {
    const spot = doc.createElement("div");
    spot.className = "lang"; spot.setAttribute("translate", "no");
    spot.innerHTML = `<label for="lang">🌐</label><select id="lang" aria-label="Language / Idioma / Langue">${Object.keys(NAMES).map(k => `<option value="${k}"${k === lang ? " selected" : ""}>${NAMES[k]}</option>`).join("")}</select>`;
    spot.querySelector("select").onchange = e => { try { localStorage.setItem("tw_lang", e.target.value); } catch { /* it just won't be remembered */ } root.location.reload(); };
    const main = doc.querySelector("main"); main.parentNode.insertBefore(spot, main);
  }
  box();
  if (lang === "en") return;
  all(doc.body);
  new MutationObserver(list => { for (const m of list) { if (m.type === "characterData") text(m.target); else if (m.type === "attributes") attrs(m.target); else m.addedNodes.forEach(all); } })
    .observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
})(typeof self !== "undefined" ? self : this);
