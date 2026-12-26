#!/usr/bin/env node
// Regenerates the product catalog region of profile/README.md from
// https://maecly.com/catalog.json. Node 22+, no dependencies.
//
// Only the text between <!-- catalog:start --> and <!-- catalog:end --> is
// rewritten. If the fetch fails or the catalog looks wrong, the script exits
// non-zero and leaves the README untouched. Same catalog in, same bytes out.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

export const CATALOG_URL = "https://maecly.com/catalog.json";
export const START = "<!-- catalog:start -->";
export const END = "<!-- catalog:end -->";

const ORG = "MAECLY";

// Heading of each catalog category, in page order. "works" always goes last.
// A category that is not here still renders, after these, under its own label.
const HEADINGS = {
  desktop: "At the desk",
  gaming: "For play",
  web: "In the browser",
  devtools: "For making things",
};
const WORKS = "works";
const WORKS_HEADING = "Not ready yet";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---------- small helpers ----------

// Everything generated is HTML with no blank line inside a block, so GitHub
// never reads catalog text as Markdown and this is the only escaping needed.
const esc = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const isNum = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

function shortDate(iso) {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function joinList(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function fmtCount(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// The public GitHub repo name of a product, or null. The catalog only sets
// "repo" for public repositories; everything else under github.com/MAECLY is
// treated as private and never linked. Landing repositories are never linked.
function publicRepoName(p) {
  const m = typeof p.repo === "string" && p.repo.match(/^https:\/\/github\.com\/MAECLY\/([A-Za-z0-9._-]+)\/?$/);
  return m && !/-landing$/i.test(m[1]) ? m[1] : null;
}

function linkAllowed(url, p) {
  if (typeof url !== "string" || !/^https:\/\//.test(url)) return false;
  const m = url.match(/^https:\/\/(?:www\.)?github\.com\/MAECLY\/([A-Za-z0-9._-]+)/i);
  if (!m) return true;
  return m[1] === publicRepoName(p);
}

const link = (url, text) => `<a href="${esc(url)}">${esc(text)}</a>`;

// ---------- rendering ----------

// The line that stays visible: the catalog's "short", or the first sentence
// of the description while the catalog does not have it.
export function shortLine(p) {
  const text = (p.short?.en || p.oneLiner?.en || "").replace(/\s+/g, " ").trim();
  const first = p.short?.en ? text : (text.match(/^.*?[.!?](?=\s+\p{Lu}|$)/u)?.[0] ?? text);
  return !first || /[.!?]$/.test(first) ? first : `${first}.`;
}

const canDownload = (p) => Boolean(p.download?.label?.en) && linkAllowed(p.download.href, p);

// Said on the visible line, so nobody opens a fold to learn there is nothing to
// get. Products in "works" already sit under a heading that says it.
function notAvailable(p) {
  const platforms = Array.isArray(p.platforms) ? p.platforms : [];
  if (p.category === WORKS || !platforms.length || platforms.includes("Web")) return false;
  return !canDownload(p) && !publicRepoName(p);
}

function platformLine(p) {
  const platforms = Array.isArray(p.platforms) ? p.platforms : [];
  const note = p.platformNote?.en?.trim() || "";
  const rest = note ? platforms.filter((x) => !note.includes(x)) : platforms;
  return [joinList(rest), note].filter(Boolean).join(" · ");
}

function downloadsLine(p) {
  const { github, store, total } = p.downloads ?? {};
  const through = store?.through && shortDate(store.through);
  const units = isNum(store?.units) && store.store && through ? store.units : null;
  const share = units && `on the ${store.store} as of ${through}`;
  if (units && !isNum(github)) return `${fmtCount(units)} ${share}`;
  if (!isNum(total)) return isNum(github) ? fmtCount(github) : null;
  return units ? `${fmtCount(total)} (${fmtCount(units)} ${share})` : fmtCount(total);
}

function versionLine(p) {
  if (!p.latest?.tag) return null;
  return linkAllowed(p.latest.url, p) ? link(p.latest.url, p.latest.tag) : esc(p.latest.tag);
}

function fold(p) {
  // Values are HTML already. A fact we don't have is left out.
  const facts = [
    ["Runs on", esc(platformLine(p))],
    ["Status", esc(p.statusLabel?.en)],
    ["Version", versionLine(p)],
    ["Downloads", esc(downloadsLine(p))],
    ["License", esc(p.license)],
  ].filter(([, value]) => value);

  const links = [];
  if (linkAllowed(p.site?.en, p)) links.push(link(p.site.en, "Website"));
  if (canDownload(p)) links.push(link(p.download.href, p.download.label.en));
  if (publicRepoName(p)) links.push(link(p.repo, "Source"));

  const visible = esc(shortLine(p));
  const full = esc(p.oneLiner?.en);
  const note = notAvailable(p) ? " <i>Not available yet.</i>" : "";

  // <picture> stops GitHub from wrapping the icon in a link to the image, which
  // would take the click away from the fold.
  const lines = [
    "<details>",
    `<summary><picture><img src="${esc(p.icon)}" width="20" height="20" align="absmiddle" alt=""></picture> &nbsp;<b>${esc(p.name)}</b> &nbsp;${visible}${note}</summary>`,
    "<br>",
  ];
  if (full && full !== visible) lines.push(`<p>${full}</p>`);
  if (facts.length) lines.push(`<p>${facts.map(([k, v]) => `<b>${k}:</b> ${v}`).join("<br>\n")}</p>`);
  if (links.length) lines.push(`<p>${links.join(" &nbsp;&nbsp; ")}</p>`);
  lines.push("</details>");
  return lines.join("\n");
}

export function renderCatalog(catalog) {
  const labels = new Map(catalog.categories.map((c) => [c.id, c.label?.en]));
  const known = Object.keys(HEADINGS);
  // Also covers a product whose category is missing from the catalog's list.
  const others = [...labels.keys(), ...catalog.products.map((p) => p.category)].filter(
    (id) => id !== WORKS && !known.includes(id),
  );

  const parts = [];
  for (const id of new Set([...known, ...others, WORKS])) {
    const products = catalog.products.filter((p) => p.category === id);
    if (!products.length) continue;
    const heading = id === WORKS ? WORKS_HEADING : known.includes(id) ? HEADINGS[id] : labels.get(id) || id;
    parts.push(`### ${esc(heading)}`, ...products.map(fold));
  }
  return parts.join("\n\n");
}

export function validateCatalog(catalog) {
  if (!catalog || typeof catalog !== "object") throw new Error("catalog is not an object");
  if (catalog.schema !== 1) throw new Error(`unsupported catalog schema: ${catalog.schema}`);
  if (!Array.isArray(catalog.categories) || !catalog.categories.length) throw new Error("catalog has no categories");
  if (!Array.isArray(catalog.products) || !catalog.products.length) throw new Error("catalog has no products");
  for (const p of catalog.products) {
    if (!p || typeof p.slug !== "string" || typeof p.name !== "string" || typeof p.category !== "string") {
      throw new Error(`malformed product: ${JSON.stringify(p)?.slice(0, 120)}`);
    }
    if (typeof p.icon !== "string" || !p.icon.startsWith("https://")) throw new Error(`product ${p.slug} has no https icon`);
  }
  return catalog;
}

export function applyToReadme(readme, catalog) {
  const s = readme.indexOf(START);
  const e = readme.indexOf(END);
  if (s === -1 || e === -1 || e < s) throw new Error("catalog markers not found in README");
  return `${readme.slice(0, s + START.length)}\n${renderCatalog(catalog)}\n${readme.slice(e)}`;
}

export async function fetchCatalog(url = CATALOG_URL, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    headers: { accept: "application/json", "user-agent": "maecly-profile-readme" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GET ${url} returned ${res.status}`);
  return validateCatalog(await res.json());
}

// Second line of defence for "never link a private repo": ask GitHub about
// every repo the catalog names and drop the ones that are not public. A 404
// means private (or gone). Any other failure aborts the run, so a rate limit
// can never turn into a wrong README.
export async function dropNonPublicRepos(catalog, fetchImpl = globalThis.fetch, token = process.env.GITHUB_TOKEN) {
  const names = [...new Set(catalog.products.map(publicRepoName).filter(Boolean))].sort();
  const visible = new Set();
  for (const name of names) {
    const headers = { accept: "application/vnd.github+json", "user-agent": "maecly-profile-readme" };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetchImpl(`https://api.github.com/repos/${ORG}/${name}`, {
      headers,
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`GitHub API returned ${res.status} for ${ORG}/${name}`);
    const info = await res.json();
    if (info.private === false && info.visibility === "public") visible.add(name);
  }
  for (const p of catalog.products) {
    const name = publicRepoName(p);
    if (name && !visible.has(name)) p.repo = null;
  }
  return catalog;
}

export async function build({ readmePath, url = CATALOG_URL, fetchImpl } = {}) {
  const before = await readFile(readmePath, "utf8");
  const catalog = await dropNonPublicRepos(await fetchCatalog(url, fetchImpl), fetchImpl);
  const after = applyToReadme(before, catalog);
  if (after !== before) await writeFile(readmePath, after);
  return { changed: after !== before, source: catalog.source, products: catalog.products.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const readmePath = process.env.README_PATH || path.join(root, "profile", "README.md");
  build({ readmePath, url: process.env.CATALOG_URL || CATALOG_URL })
    .then(({ changed, source, products }) => {
      console.log(`${changed ? "updated" : "unchanged"}: ${products} products from a ${source} catalog`);
    })
    .catch((err) => {
      console.error(`build-readme: ${err.message}`);
      process.exit(1);
    });
}
