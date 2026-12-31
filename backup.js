// OwnFix backup (12/24): every record lives on the phone, so a lost phone would lose the proof.
// One file holds the vehicle, the jobs, and every photo and video exactly as taken.
// Layout: "TWBACKUP1" + 10-digit length + the list (JSON) + the photos and videos end to end.
(function (root) {
  const MAGIC = "TWBACKUP1", HEAD = MAGIC.length + 10;

  function pack({ vehicle, vehicle2, more = [], jobs, photos, madeAt }) {
    const items = photos.map(({ blob, ...rest }) => ({ ...rest, size: blob.size, type: blob.type }));
    const list = new Blob([JSON.stringify({ version: 1, madeAt, vehicle, vehicle2, ...(more.some(Boolean) ? { more } : {}), jobs, items })]);
    return new Blob([MAGIC, String(list.size).padStart(10, "0"), list, ...photos.map(p => p.blob)], { type: "application/octet-stream" });
  }

  // Throws plain words the app can show. Photos come back one at a time so a big file fits in memory.
  async function open(file) {
    const bad = () => new Error("That isn't an OwnFix backup file.");
    const head = await file.slice(0, HEAD).text();
    if (!head.startsWith(MAGIC)) throw bad();
    const size = Number(head.slice(MAGIC.length));
    let data;
    try { data = JSON.parse(await file.slice(HEAD, HEAD + size).text()); } catch (e) { throw bad(); }
    if (data.version !== 1 || !Array.isArray(data.jobs) || !Array.isArray(data.items)) throw bad();
    let at = HEAD + size;
    for (const item of data.items) { item.at = at; at += item.size; }
    if (file.size < at) throw new Error("That backup file is cut short. Copy it to this phone again.");
    const photo = item => {
      const { at: start, size: length, type, ...rest } = item;
      return { ...rest, blob: file.slice(start, start + length, type) };
    };
    return { ...data, photo };
  }
  const api = { pack, open };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TWBackup = api;
})(typeof self !== "undefined" ? self : this);
