// Run with: node --test scripts/build-readme.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { build, renderCatalog, shortLine, applyToReadme, validateCatalog, dropNonPublicRepos, START, END } from "./build-readme.mjs";

const fixture = () => ({
  schema: 1,
  generatedAt: "2026-11-10T00:00:00.000Z",
  source: "live",
  site: "https://maecly.com",
  categories: [
    { id: "desktop", label: { en: "Desktop", es: "Escritorio" } },
    { id: "web", label: { en: "Web", es: "Web" } },
    { id: "gaming", label: { en: "Gaming & retro", es: "Gaming y retro" } },
    { id: "devtools", label: { en: "Developer tools", es: "Herramientas" } },
    { id: "works", label: { en: "In the works", es: "En desarrollo" } },
  ],
  products: [
    product({
      slug: "alpha", name: "Alpha", category: "desktop", repo: "https://github.com/MAECLY/alpha",
      releasesRepo: "alpha", downloads: { github: 1200, store: null, total: 1200 },
      latest: { tag: "v1.0.0", publishedAt: "2026-11-08T10:00:00Z", url: "https://github.com/MAECLY/alpha/releases/tag/v1.0.0" },
      download: { href: "https://github.com/MAECLY/alpha/releases/latest", label: { en: "Download", es: "Descargar" } },
    }),
    product({
      slug: "beta", name: "Beta", category: "desktop", repo: "https://github.com/MAECLY/beta",
      releasesRepo: "beta", downloads: { github: null, store: null, total: null },
      latest: { tag: "v0.2.0", publishedAt: "2026-09-01T10:00:00Z", url: "https://github.com/MAECLY/beta/releases/tag/v0.2.0" },
    }),
    product({ slug: "gamma", name: "Gamma", category: "desktop" }),
    product({
      slug: "shelf", name: "Shelf", category: "gaming", repo: "https://github.com/MAECLY/shelf", releasesRepo: "shelf",
      status: "store", statusLabel: { en: "On the Chrome Web Store", es: "En la Chrome Web Store" },
      download: {
        href: "https://chromewebstore.google.com/detail/shelf/ahafjflkfcijeoaggjhjpgekbchjpfie",
        label: { en: "Chrome Web Store", es: "Chrome Web Store" },
      },
      latest: { tag: "v0.3.0", publishedAt: "2026-10-20T10:00:00Z", url: "https://github.com/MAECLY/shelf/releases/tag/v0.3.0" },
      downloads: { github: 4, store: null, total: 4 },
    }),
    product({
      slug: "toggles", name: "Toggles", category: "gaming", repo: "https://github.com/MAECLY/toggles", releasesRepo: "toggles",
      license: "MIT",
      download: { href: "https://marketplace.elgato.com/product/toggles", label: { en: "Elgato Marketplace", es: "Elgato Marketplace" } },
      downloads: { github: 10, store: { store: "Elgato Marketplace", units: 1324, through: "2026-10-24" }, total: 1334 },
    }),
    product({
      slug: "secret-tool", name: "Secret Tool", category: "works", status: "poc",
      statusLabel: { en: "Proof of concept", es: "Prueba de concepto" },
      // Private repo: the catalog should never send it, but the README must not link it either way.
      repo: "https://github.com/MAECLY/secret-tool-private-thing",
      releasesRepo: "secret-tool-private-thing",
      download: { href: "https://github.com/MAECLY/secret-tool-private-thing/releases/latest", label: { en: "Download", es: "Descargar" } },
      site: { en: "https://secret.maecly.com", es: "https://secret.maecly.com" },
    }),
    product({
      slug: "opendesign", name: "OpenDesign", category: "works", repo: null,
      site: { en: "https://opendesign.maecly.com", es: "https://opendesign.maecly.com" },
    }),
  ],
});

function product(over) {
  return {
    slug: "x", name: "X", category: "desktop", status: "stable", statusLabel: { en: "Stable", es: "Estable" },
    oneLiner: { en: "Does a thing.", es: "Hace algo." }, platforms: ["macOS"], platformNote: null,
    license: "AGPL-3.0", openSource: true, icon: `https://maecly.com/products/${over.slug}.png`,
    site: { en: `https://${over.slug}.maecly.com/en/`, es: `https://${over.slug}.maecly.com/` },
    repo: null, download: null, releasesRepo: null, latest: null,
    downloads: { github: null, store: null, total: null },
    ...over,
  };
}

// The private-repo product above overrides `repo` to a value that looks public; mark it private the way the
// catalog would (repo: null) in a second fixture, and also prove the guard holds when the catalog misbehaves.
const privateFixture = () => {
  const c = fixture();
  c.products.find((p) => p.slug === "secret-tool").repo = null;
  return c;
};

const README = `# Header\n\nHand-written intro.\n\n${START}\nold generated text v9.9.9\n${END}\n\n---\n\n## How I build\n\nHand-written.\n`;

const headings = (md) => [...md.matchAll(/^### (.+)$/gm)].map((m) => m[1]);
const foldOf = (md, name) => md.split("<details>").find((f) => f.includes(`<b>${name}</b>`));
const withProduct = (over) => ({ ...privateFixture(), products: [product(over)] });

test("every product is one closed fold, grouped by category, works last", () => {
  const out = renderCatalog(privateFixture());
  assert.deepEqual(headings(out), ["At the desk", "For play", "Not ready yet"]);
  assert.equal(out.match(/^<details>$/gm).length, 7);
  assert.equal(out.match(/^<\/details>$/gm).length, 7);
  assert.doesNotMatch(out, /<details open/);
  assert.equal(out.match(/<summary><picture><img [^>]+><\/picture> /g).length, 7);
  assert.match(out.split("### For play")[1].split("### ")[0], /Shelf[\s\S]*Toggles/);
  assert.match(out.split("### Not ready yet")[1], /Secret Tool[\s\S]*OpenDesign/);
});

test("no badges, no tables, no banner", () => {
  const out = renderCatalog(privateFixture());
  assert.doesNotMatch(out, /shields\.io|<table|<td|\[!NOTE\]/);
});

test("a new product or category needs no code change", () => {
  const c = privateFixture();
  c.categories.splice(1, 0, { id: "audio", label: { en: "Audio & music", es: "Audio" } });
  c.products.unshift(
    product({ slug: "tuner", name: "Tuner", category: "audio" }),
    product({ slug: "stray", name: "Stray", category: "unlisted" }),
    product({ slug: "tab", name: "Tab", category: "web" }),
    product({ slug: "cli", name: "Cli", category: "devtools" }),
  );
  const out = renderCatalog(c);
  assert.deepEqual(headings(out), [
    "At the desk", "For play", "In the browser", "For making things", "Audio &amp; music", "unlisted", "Not ready yet",
  ]);
  assert.ok(foldOf(out, "Tuner") && foldOf(out, "Stray"));
});

test("the visible line uses short, or the first sentence of the description", () => {
  assert.equal(shortLine({ short: { en: "Prints 5 files" }, oneLiner: { en: "Long. Text." } }), "Prints 5 files.");
  assert.equal(shortLine({ short: { en: "Ready?" } }), "Ready?");
  assert.equal(shortLine({ oneLiner: { en: "Prints v1.2 files. No Adobe." } }), "Prints v1.2 files.");
  assert.equal(shortLine({ oneLiner: { en: "No stop here" } }), "No stop here.");
  assert.equal(shortLine({}), "");
  assert.doesNotThrow(() => validateCatalog(fixture()), "short is optional");
  const c = withProduct({ slug: "a", name: "A", platforms: ["Web"], short: { en: "Tiny line", es: "x" }, oneLiner: { en: "Full text.", es: "x" } });
  assert.match(renderCatalog(c), /<b>A<\/b> &nbsp;Tiny line\.<\/summary>\n<br>\n<p>Full text\.<\/p>/);
});

test("the description is not repeated when it is already the visible line", () => {
  const one = foldOf(renderCatalog(withProduct({ slug: "a", name: "A", oneLiner: { en: "One sentence only." } })), "A");
  assert.equal(one.match(/One sentence only\./g).length, 1);
  const two = foldOf(renderCatalog(withProduct({ slug: "a", name: "A", oneLiner: { en: "First. Second." } })), "A");
  assert.match(two, /<p>First\. Second\.<\/p>/);
});

test("the visible line says when there is nothing to get yet", () => {
  const says = (over) => /<i>Not available yet\.<\/i><\/summary>/.test(renderCatalog(withProduct({ slug: "a", ...over })));
  const download = { href: "https://store.example/a", label: { en: "Store" } };
  assert.equal(says({}), true);
  assert.equal(says({ download }), false);
  assert.equal(says({ repo: "https://github.com/MAECLY/a" }), false);
  assert.equal(says({ platforms: ["Web"] }), false);
  assert.equal(says({ category: "works" }), false, "its heading already says it");
  assert.equal(says({ platforms: undefined }), false, "unknown platform: claim nothing");
  assert.equal(says({ download: { ...download, href: "https://github.com/MAECLY/private/releases" } }), true, "a dropped link is no download");
});

test("a fold holds the facts, with the version linked to its release", () => {
  const f = foldOf(renderCatalog(privateFixture()), "Alpha");
  assert.match(f, /<b>Runs on:<\/b> macOS<br>/);
  assert.match(f, /<b>Status:<\/b> Stable<br>/);
  assert.match(f, /<b>Version:<\/b> <a href="https:\/\/github\.com\/MAECLY\/alpha\/releases\/tag\/v1\.0\.0">v1\.0\.0<\/a><br>/);
  assert.match(f, /<b>Downloads:<\/b> 1,200<br>/);
  assert.match(f, /<b>License:<\/b> AGPL-3\.0<\/p>/);
  assert.match(f, />Website<\/a> &nbsp;&nbsp; <a [^>]+>Download<\/a> &nbsp;&nbsp; <a href="https:\/\/github\.com\/MAECLY\/alpha">Source<\/a>/);
});

test("platforms keep their note without repeating a name", () => {
  const runs = (platforms, en) =>
    renderCatalog(withProduct({ slug: "a", platforms, platformNote: en && { en } })).match(/Runs on:<\/b> (.*?)<br>/)[1];
  assert.equal(runs(["Windows", "macOS", "Linux"], "Desktop app and CLI"), "Windows, macOS and Linux · Desktop app and CLI");
  assert.equal(runs(["Chrome"], "Chrome and Edge"), "Chrome and Edge");
  assert.equal(runs(["Web"], null), "Web");
});

test("store downloads carry the store and the date", () => {
  assert.match(
    foldOf(renderCatalog(privateFixture()), "Toggles"),
    /<b>Downloads:<\/b> 1,334 \(1,324 on the Elgato Marketplace as of Oct 24, 2026\)<br>/,
  );
  const only = withProduct({
    slug: "a", downloads: { github: null, store: { store: "Chrome Web Store", units: 31, through: "2026-12-24" }, total: 31 },
  });
  assert.match(renderCatalog(only), /<b>Downloads:<\/b> 31 on the Chrome Web Store as of Dec 24, 2026<br>/);
});

test("unknown facts are left out, never shown as 0 or as an empty label", () => {
  const gamma = foldOf(renderCatalog(privateFixture()), "Gamma");
  assert.doesNotMatch(gamma, /Version|Downloads|Source/);
  const zero = renderCatalog(withProduct({ slug: "a", downloads: { github: 0, store: null, total: 0 } }));
  assert.doesNotMatch(zero, /Downloads/);
  const bare = renderCatalog({
    ...fixture(),
    products: [{ slug: "b", name: "Bare", category: "works", icon: "https://maecly.com/products/b.png" }],
  });
  assert.doesNotMatch(bare, /undefined|null|<p>|:<\/b>/);
});

test("catalog text cannot inject HTML or Markdown", () => {
  const out = renderCatalog(withProduct({
    slug: "a", name: '<img src=x> "q"', oneLiner: { en: "One\n\n# Two </details> [x](https://evil.example) & more" },
    site: { en: "javascript:alert(1)" }, latest: { tag: "<b>v1", url: "http://plain.example" },
  }));
  assert.match(out, /<b>&lt;img src=x&gt; &quot;q&quot;<\/b>/);
  assert.match(out, /<p>One # Two &lt;\/details&gt; \[x\]\(https:\/\/evil\.example\) &amp; more<\/p>/);
  assert.match(out, /Version:<\/b> &lt;b&gt;v1/);
  assert.doesNotMatch(out, /javascript:|plain\.example/);
  // A blank line inside the fold would hand the rest to the Markdown parser.
  assert.doesNotMatch(out.slice(out.indexOf("<details>")), /\n\s*\n/);
});

test("a private or landing repository is never linked", async () => {
  // Even if the catalog wrongly sends a private repo, the GitHub visibility check drops it.
  const checked = await dropNonPublicRepos(fixture(), respond(null));
  assert.equal(checked.products.find((p) => p.slug === "secret-tool").repo, null);
  assert.equal(checked.products.find((p) => p.slug === "alpha").repo, "https://github.com/MAECLY/alpha");
  for (const c of [checked, privateFixture()]) {
    const out = renderCatalog(c);
    assert.doesNotMatch(out, /secret-tool-private-thing/);
    assert.match(foldOf(out, "Secret Tool"), /<p><a href="https:\/\/secret\.maecly\.com">Website<\/a><\/p>/);
  }
  const landing = "https://github.com/MAECLY/a-landing";
  const out = renderCatalog(withProduct({
    slug: "a", repo: landing, latest: { tag: "v1", url: `${landing}/releases/tag/v1` }, download: { href: `${landing}/releases`, label: { en: "Download" } },
  }));
  assert.doesNotMatch(out, /-landing/);
});

test("a new timestamp alone changes nothing", () => {
  const later = { ...fixture(), generatedAt: "2027-01-31T00:00:00.000Z" };
  assert.equal(renderCatalog(later), renderCatalog(fixture()));
});

test("output is deterministic and only touches the marked region", () => {
  const a = applyToReadme(README, fixture());
  const b = applyToReadme(README, structuredClone(fixture()));
  assert.equal(a, b);
  assert.equal(applyToReadme(a, fixture()), a, "idempotent");
  assert.ok(a.startsWith(`# Header\n\nHand-written intro.\n\n${START}\n`));
  assert.ok(a.endsWith(`\n${END}\n\n---\n\n## How I build\n\nHand-written.\n`));
  assert.doesNotMatch(a, /v9\.9\.9/);
});

test("validation rejects a wrong schema or an empty product list", () => {
  assert.throws(() => validateCatalog({ ...fixture(), schema: 2 }), /schema/);
  assert.throws(() => validateCatalog({ ...fixture(), products: [] }), /no products/);
});

async function withReadme(fn) {
  const dir = await mkdtemp(path.join(tmpdir(), "build-readme-"));
  const file = path.join(dir, "README.md");
  await writeFile(file, README);
  try {
    await fn(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const PUBLIC = new Set(["alpha", "beta", "shelf", "toggles"]);
// Serves the catalog, and answers the GitHub API like it would for public and private repos.
const respond = (body, status = 200) => async (url) => {
  const m = String(url).match(/^https:\/\/api\.github\.com\/repos\/MAECLY\/(.+)$/);
  if (!m) return json(body, status);
  return PUBLIC.has(m[1]) ? json({ private: false, visibility: "public" }) : json({ message: "Not Found" }, 404);
};

test("a failed fetch leaves the README untouched", async () => {
  const failures = [
    async () => { throw new TypeError("fetch failed"); },
    respond({ error: "nope" }, 503),
    respond({ ...fixture(), schema: 2 }),
    respond({ ...fixture(), products: [] }),
    async (url) => (String(url).includes("api.github.com") ? json({ message: "rate limited" }, 403) : json(fixture())),
    async () => new Response("<html>not json</html>", { status: 200 }),
  ];
  for (const fetchImpl of failures) {
    await withReadme(async (file) => {
      await assert.rejects(build({ readmePath: file, fetchImpl }));
      assert.equal(await readFile(file, "utf8"), README);
    });
  }
});

test("a good fetch rewrites the region and a second run changes nothing", async () => {
  await withReadme(async (file) => {
    const first = await build({ readmePath: file, fetchImpl: respond(fixture()) });
    assert.equal(first.changed, true);
    const once = await readFile(file, "utf8");
    const second = await build({ readmePath: file, fetchImpl: respond(fixture()) });
    assert.equal(second.changed, false);
    assert.equal(await readFile(file, "utf8"), once);
  });
});
