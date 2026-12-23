import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, findChrome } from "./chrome.mjs";

const svg = fs.readFileSync(path.join(ROOT, "icons/icon.svg"), "utf8");
const browser = await chromium.launch({ executablePath: findChrome() });
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`);
  await page.screenshot({ path: path.join(ROOT, `icons/${size}.png`), omitBackground: true });
}
await browser.close();
