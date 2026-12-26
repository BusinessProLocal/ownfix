// 12/25 (Tom): proves the Android app and ownfixapp.com belong together; without it a web address bar shows in the app
const { test } = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
test("the Android app link file is there and right", () => {
  const root = path.join(__dirname, ".."), links = JSON.parse(fs.readFileSync(path.join(root, ".well-known", "assetlinks.json"), "utf8"));
  assert.ok(fs.existsSync(path.join(root, ".nojekyll")), "GitHub skips .well-known without this");
  assert.equal(links[0].target.package_name, "com.ownfixapp.app");
  for (const f of links[0].target.sha256_cert_fingerprints) assert.match(f, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  // Google Play signs the app with its own keys, so phones that install from the store check these two, not ours
  const has = start => links[0].target.sha256_cert_fingerprints.some(f => f.startsWith(start));
  assert.ok(has("57:51:EB:CF:"), "Google Play's classical key"); assert.ok(has("F5:C0:7A:8C:"), "Google Play's post-quantum key");
  assert.ok(has("DD:F9:02:31:"), "Google Play's previous signing key (25 Dec 2026)");
});
