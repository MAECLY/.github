// Renders cover.html to profile/cover.png and profile/cover-phone.png.
// Run by hand when the cover changes; the workflow never needs it:
//   npm install --no-save playwright && npx playwright install chromium
//   node scripts/cover/render.mjs
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const source = new URL("cover.html", import.meta.url).href;
const covers = [
  { file: "cover.png", hash: "", width: 1280, height: 420 },
  { file: "cover-phone.png", hash: "#phone", width: 640, height: 860 },
];

const browser = await chromium.launch();
try {
  for (const { file, hash, width, height } of covers) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    await page.goto(source + hash, { waitUntil: "networkidle" });
    const ready = await page.evaluate(async () => {
      await document.fonts.ready;
      const fonts = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replaceAll('"', ""));
      return fonts.includes("Inter") && fonts.includes("Inter Tight") && [...document.images].every((i) => i.naturalWidth);
    });
    if (!ready) throw new Error(`${file}: a font or an icon did not load`);
    await page.screenshot({ path: fileURLToPath(new URL(`../../profile/${file}`, import.meta.url)) });
    await page.close();
  }
} finally {
  await browser.close();
}
