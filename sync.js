// OwnFix online records (12/24, Tom): a private copy of every job, saved to the owner's account whenever there's signal.
// The phone stays in charge: everything works with no signal, and nothing here ever holds up a job.
// What never leaves the phone on its own: videos (only if the owner puts one on a share code), and any location (including older photos that have it printed on them).
(function (root) {
  const KEY = "tw_online";
  // 12/24 (Tom): two cars. Each has its own place on the phone, its own picture and its own place online.
  const CARS = Array.from({ length: 10 }, (_, n) => n ? { n, pic: `vehicle-photo-${n + 1}`, field: `vehicle${n + 1}`, path: `/vehicle/${n + 1}` } : { n, pic: "vehicle-photo", field: "vehicle", path: "/vehicle" }); // 12/31: room for the extra ones
  const lsGet = (k, d) => { try { return JSON.parse(root.localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const lsSet = (k, v) => root.localStorage.setItem(k, JSON.stringify(v));

  // which photos go online, and which stay on the phone (only their details go, so the count and fingerprints still show)
  const staysHome = p => p.kind === "video" || (!p.clean && !!p.geo);
  const plain = ({ blob, geo, jobId, here, ...p }) => p;
  function pack(job, photos) {
    const list = photos.slice().sort((a, b) => a.takenAt - b.takenAt || (a.id < b.id ? -1 : 1));
    const { away = [], place, spot, at, found, ...rest } = job; // 12/26: the address and GPS choice stay on this phone; the stamp is on the photos
    return { job: rest, photos: list.filter(p => !staysHome(p)).map(plain), away: [...list.filter(staysHome).map(plain), ...away] };
  }
  // the same job always gives the same words, so "did anything change?" is one comparison
  const same = v => Array.isArray(v) ? v.map(same) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, same(v[k])])) : v;
  const mark = packed => { const s = JSON.stringify(same(packed)); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return s.length + "-" + h; };
  // what to do with one job: compare the phone, the online copy, and what they agreed on last time
  function plan({ local, known, online, gone }) {
    if (gone) return local ? "forget" : "nothing";
    if (!local) return online ? "bring" : "nothing";
    if (!online) return "send";
    const mine = !known || known.mark !== local, theirs = !known || known.rev !== online.rev;
    if (mine && theirs) return "join";
    return mine ? "send" : theirs ? "bring" : "nothing";
  }

  function create({ api, DB, sha256, vehicle, onChange = () => {} }) {
    let running = null, again = false, timer = 0, quiet = 0;
    const S = { ready: false, busy: false, left: 0, problem: "", brought: 0 };
    const state = () => lsGet(KEY, null); // { email, token, jobs: { id: { rev, mark, at } }, vehicle, deleted: [] }
    const update = fn => { const s = state(); if (s) { fn(s); lsSet(KEY, s); } };
    async function call(path, { method = "GET", body, raw, type, token } = {}) {
      const s = state(), t = token || (s && s.token);
      let r;
      try {
        r = await fetch(api + path, { method, headers: { ...(t ? { Authorization: "Bearer " + t } : {}), ...(body || raw ? { "Content-Type": type || "application/json" } : {}) },
          body: raw || (body ? JSON.stringify(body) : undefined), signal: AbortSignal.timeout ? AbortSignal.timeout(90000) : undefined });
      } catch (e) { throw Object.assign(new Error("No signal right now."), { offline: true }); }
      if (r.ok && /^image\//.test(r.headers.get("content-type") || "")) return r.blob();
      const out = await r.json().catch(() => ({}));
      if (!r.ok || !out.success) throw Object.assign(new Error(out.error || "Couldn't reach OwnFix. It'll try again."), { status: r.status });
      return out;
    }
    const stop = why => Object.assign(new Error(why || "Signed out"), { stopped: true });

    async function sendPhoto(id, blob, hash) { await call(`/photos/${encodeURIComponent(id)}?sha256=${hash}`, { method: "POST", raw: blob, type: "image/jpeg" }); }
    async function bringPhoto(p) {
      const blob = await call(`/photos/${encodeURIComponent(p.id)}`);
      if (await sha256(blob) !== p.hash) throw new Error("A photo came back changed, so it was left out.");
      return new Blob([await blob.arrayBuffer()], { type: "image/jpeg" });
    }

    async function pass() {
      const s = state(); if (!s) return;
      const email = s.email, still = () => { const now = state(); if (!now || now.email !== email) throw stop(); };
      for (const id of s.deleted || []) { await call(`/jobs/${id}/delete`, { method: "POST", body: {} }); update(x => { x.deleted = x.deleted.filter(d => d !== id); delete x.jobs[id]; }); }
      const online = await call("/record"); still();
      if (online.shared) update(x => { x.shared = online.shared; }); // 12/27: the VINs with the lookup turned on
      if (online.shares) update(x => { x.codes = online.shares; }); // 12/28: the share codes that work right now
      if (online.seals) update(x => { x.seals = online.seals; }); // 1/1/27: what the shops said
      const gone = new Set(online.gone || []);
      const mine = (await DB.all("jobs")).sort((a, b) => b.startedAt - a.startedAt);
      const theirs = Object.entries(online.jobs).sort((a, b) => b[1].job.startedAt - a[1].job.startedAt).map(([id]) => id);
      const ids = [...new Set([...mine.map(j => j.id), ...theirs])];
      let failed = null;
      S.left = ids.length; onChange();
      // the vehicle first: a new phone shows the right car right away
      for (const car of CARS) try { await vehiclePass(car, online[car.field], still); } catch (e) { if (e.offline || e.stopped || e.status === 401) throw e; failed = e; }
      for (const id of ids) {
        try { await one(id, online.jobs[id], gone.has(id), still); }
        catch (e) { if (e.offline || e.stopped || e.status === 401 || e.status === 429) throw e; if (e.status === 409) again = true; else failed = e; }
        S.left--; onChange();
      }
      if (failed) throw failed;
    }
    async function one(id, online, gone, still) {
      const job = await DB.get("jobs", id), photos = job ? await DB.photosFor(id) : [];
      const known = (state().jobs || {})[id], packed = job && pack(job, photos);
      const todo = plan({ local: packed && mark(packed), known, online, gone });
      const agree = (rev, m, at) => { still(); update(x => { x.jobs[id] = { rev, mark: m, at }; }); };
      if (todo === "nothing") return;
      if (todo === "forget") { // deleted on another phone
        if (known) { quiet++; try { for (const p of photos) await DB.del("photos", p.id); await DB.del("jobs", id); S.brought++; } finally { quiet--; } update(x => { delete x.jobs[id]; }); }
        return;
      }
      if (todo === "bring") return bring(id, online, job, photos, agree, still);
      if (todo === "join" && online.job.closedAt && !job.closedAt) return bring(id, online, job, photos, agree, still); // finished on the other phone
      let sendIt = packed, base = online ? online.rev : 0;
      if (todo === "join") {
        // both changed: keep every photo and every tool from both
        const have = new Set(photos.map(p => p.id));
        const extra = online.photos.filter(p => !have.has(p.id));
        const tools = [...(job.tools || [])];
        for (const t of online.job.tools || []) if (!tools.some(x => x.toLowerCase() === t.toLowerCase())) tools.push(t);
        const got = [];
        if (!job.closedAt || !online.job.closedAt) for (const p of extra) got.push({ ...p, jobId: id, blob: await bringPhoto(p) });
        still();
        quiet++;
        try {
          for (const p of got) await DB.put("photos", p);
          if (tools.length !== (job.tools || []).length) { const fresh = await DB.get("jobs", id); if (fresh) await DB.put("jobs", { ...fresh, tools }); }
        } finally { quiet--; }
        const fresh = await DB.get("jobs", id); if (!fresh) return;
        sendIt = pack(fresh, await DB.photosFor(id));
      }
      const there = new Set(online ? online.photos.map(p => p.id) : []);
      const blobs = new Map((await DB.photosFor(id)).map(p => [p.id, p.blob]));
      for (const p of sendIt.photos) if (!there.has(p.id) && blobs.has(p.id)) { still(); await sendPhoto(p.id, blobs.get(p.id), p.hash); }
      still();
      const r = await call(`/jobs/${id}`, { method: "POST", body: { ...sendIt, rev: base } });
      agree(r.rev, mark(sendIt), r.savedAt);
    }
    async function bring(id, online, job, photos, agree, still) {
      const have = new Map(photos.map(p => [p.id, p])), got = [];
      for (const p of online.photos) if (!have.has(p.id)) got.push({ ...p, jobId: id, blob: await bringPhoto(p) });
      still();
      const here = new Set(photos.filter(staysHome).map(p => p.id)), keep = new Set(online.photos.map(p => p.id));
      const away = (online.away || []).filter(p => !here.has(p.id));
      quiet++;
      try {
        for (const p of got) await DB.put("photos", p);
        // a photo that was retaken on the other phone
        if (!online.job.closedAt) for (const p of photos) if (!staysHome(p) && !keep.has(p.id)) await DB.del("photos", p.id);
        const was = (await DB.get("jobs", id)) || {};
        await DB.put("jobs", { ...online.job, ...Object.fromEntries(["place", "spot", "at", "found"].filter(k => was[k]).map(k => [k, was[k]])), ...(away.length ? { away } : {}) });
        S.brought++;
      } finally { quiet--; }
      agree(online.rev, mark(pack(await DB.get("jobs", id), await DB.photosFor(id))), online.savedAt);
    }
    async function vehiclePass({ n, pic: PIC, field, path }, online, still) {
      const v = vehicle.get(n), pic = await DB.get("photos", PIC), known = state()[field] || "";
      const hash = pic ? await sha256(pic.blob) : "";
      const kind = x => ["gear", "any", "other", "noVin", "noMeter"].filter(k => x[k]); // 12/26: equipment
      const say = x => x ? `${x.name}|${x.vin || ""}|${x.hash || ""}${kind(x).map(k => "|" + k).join("")}${(x.was || []).length ? `|was:${x.was.join(",")}` : ""}` : "";
      const mine = v ? say({ ...v, hash }) : "", theirs = say(online);
      if (mine === theirs) { if (known !== mine) update(x => { x[field] = mine; }); return; }
      if (!v && online && known === theirs) { await call(path, { method: "POST", body: { name: "" } }); return update(x => { x[field] = ""; }); } // taken off on this phone
      if (v && !online && known === mine) { // taken off on the other phone
        quiet++; try { if (pic) await DB.del("photos", PIC); } finally { quiet--; }
        vehicle.set(null, n); S.brought++;
        return update(x => { x[field] = ""; });
      }
      // typed the car in on a new phone, then signed in: take the picture that's already online
      const newPhone = !known && online && v && !hash && online.name === v.name && (online.vin || "") === (v.vin || "");
      if (online && (!v || mine === known || newPhone)) {
        const blob = online.pic ? await bringPhoto({ id: online.pic, hash: online.hash }) : null;
        still(); quiet++;
        try { if (blob) await DB.put("photos", { id: PIC, jobId: PIC, kind: "vehicle", takenAt: Date.now(), blob }); else if (pic) await DB.del("photos", PIC); } finally { quiet--; }
        vehicle.set({ name: online.name, vin: online.vin, ...Object.fromEntries(kind(online).map(k => [k, true])), ...((online.was || []).length ? { was: online.was } : {}) }, n);
        S.brought++;
        return update(x => { x[field] = theirs; });
      }
      if (!v) return;
      const id = hash ? `vehicle-${hash.slice(0, 24)}` : "";
      if (id && !(online && online.pic === id)) await sendPhoto(id, pic.blob, hash);
      still();
      await call(path, { method: "POST", body: { ...v, pic: id } });
      update(x => { x[field] = mine; });
    }

    async function sendFiles(code, piece, files, numbers, onStep) {
      for (const [i, f] of files.entries()) {
        onStep(i, files.length, f.type !== "image/jpeg");
        for (let part = 0; part * piece < f.blob.size; part++) {
          const bit = f.blob.slice(part * piece, (part + 1) * piece), hash = await sha256(bit);
          for (let go = 1; ; go++) { // a dropped signal gets two more tries
            try { await call(`/shares/${code}/files/${numbers[i]}/${part}?sha256=${hash}`, { method: "POST", raw: bit, type: f.type }); break; }
            catch (e) { if (go > 2 || !(e.offline || e.status === 422 || e.status >= 500)) throw e; await new Promise(r => setTimeout(r, 1500 * go)); }
          }
        }
      }
    }
    const api_ = {
      S, state, call,
      on: () => !!state(),
      async check() { try { S.ready = (await call("/status")).ready; } catch (e) { /* no signal: ask again next time */ } onChange(); return S.ready; },
      askCode: email => call("/code", { method: "POST", body: { email } }),
      verify: (email, code, password) => call("/verify", { method: "POST", body: { email, code, password } }),
      logIn: (email, password) => call("/login", { method: "POST", body: { email, password } }), // 1/1/27 (Tom)
      again({ token }) { update(x => { x.token = token; }); S.problem = ""; return api_.now(); }, // same account, new sign-in: what's been saved still counts
      begin({ email, token }) { lsSet(KEY, { email, token, jobs: {}, vehicle: "", deleted: [] }); S.problem = ""; return api_.now(); },
      async signOut() { const s = state(); root.localStorage.removeItem(KEY); S.problem = ""; onChange(); if (s) await call("/signout", { method: "POST", body: {}, token: s.token }).catch(() => {}); },
      async deleteAccount() { await call("/delete-account", { method: "POST", body: {} }); root.localStorage.removeItem(KEY); onChange(); },
      // 12/27 (Tom): the VIN lookup, on or off for one VIN
      shares: vin => !!vin && ((state() || {}).shared || []).includes(vin),
      async share(vin, on) { const out = await call("/share", { method: "POST", body: { vin, on } }); update(x => { x.shared = out.shared; }); return out; },
      // 12/28 (Tom): share codes. files: [{ id, type, blob }], already the copies a buyer should get
      codes: () => (state() || {}).codes || [],
      async shareCode({ files, onStep = () => {}, ...what }) {
        const { code, piece } = await call("/shares", { method: "POST", body: { ...what, files: files.map(f => ({ ...(f.sale ? { sale: true, takenAt: f.takenAt } : { id: f.id }), type: f.type, size: f.blob.size })) } });
        try {
          await sendFiles(code, piece, files, files.map((_, n) => n), onStep);
          const out = await call(`/shares/${code}/done`, { method: "POST", body: {} });
          update(x => { x.codes = out.shares; });
          return code;
        } catch (e) { call(`/shares/${code}/off`, { method: "POST", body: {} }).catch(() => {}); throw e; }
      },
      // 12/31: pictures added to a for-sale page that's already up. Gives back the number each new one got.
      async salePics(code, files, keep, onStep = () => {}) {
        let numbers = [];
        if (files.length) { const room = await call(`/shares/${code}/pics`, { method: "POST", body: { files: files.map(f => ({ size: f.blob.size, takenAt: f.takenAt })) } }); numbers = room.numbers; await sendFiles(code, room.piece, files, numbers, onStep); }
        const out = await call(`/shares/${code}/pics/done`, { method: "POST", body: { keep: [...keep, ...numbers] } });
        update(x => { x.codes = out.shares; });
        return numbers;
      },
      async endCode(code) { const out = await call(`/shares/${code}/off`, { method: "POST", body: {} }); update(x => { x.codes = out.shares; }); },
      async editSale(code, sale) { const out = await call(`/shares/${code}/sale`, { method: "POST", body: sale }); update(x => { x.codes = out.shares; }); },
      // 1/1/27 (Tom): Shop Verified. What a shop said only ever comes from the server, so nobody can make up a seal on their phone.
      seal: id => ((state() || {}).seals || {})[id] || null,
      seals: () => (state() || {}).seals || {},
      async checks() { const out = await call("/checks"); update(x => { x.seals = out.seals; }); return out; },
      findShops: what => call("/shops", { method: "POST", body: what }).then(out => out.shops),
      async askShop(id) { const out = await call(`/jobs/${id}/check`, { method: "POST", body: {} }); update(x => { x.seals = out.seals; }); return out.seals[id]; },
      async cancelAsk(id) { const out = await call(`/jobs/${id}/uncheck`, { method: "POST", body: {} }); update(x => { x.seals = out.seals; }); },
      deleted(id) { update(x => { if (!x.deleted.includes(id)) x.deleted.push(id); }); },
      savedAt(id) { const s = state(); return s && s.jobs[id] ? s.jobs[id].at : 0; },
      // is this exact version of the job online?
      async isSaved(job) { const s = state(), k = s && s.jobs[job.id]; return !!k && k.mark === mark(pack(job, await DB.photosFor(job.id))); },
      touched() { if (!quiet) api_.soon(); },
      soon(ms = 4000) { if (!state()) return; clearTimeout(timer); timer = setTimeout(() => api_.now(), ms); },
      now() {
        if (!state()) return Promise.resolve();
        if (running) { again = true; return running; }
        running = (async () => {
          S.busy = true; S.problem = ""; let wait = 0, rounds = 0;
          try { do { again = false; await pass(); } while (again && ++rounds < 5); }
          catch (e) {
            if (e.status === 401) { S.problem = "signin"; }
            else if (!e.stopped) { S.problem = e.offline ? "offline" : e.message; wait = 60000; }
          }
          S.busy = false; S.left = 0; running = null; onChange();
          if (wait) api_.soon(wait);
        })();
        return running;
      },
    };
    return api_;
  }
  const out = { create, pack, mark, plan, staysHome };
  if (typeof module !== "undefined" && module.exports) module.exports = out;
  else root.TWSync = out;
})(typeof self !== "undefined" ? self : this);
