import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");

export function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  const versions = fs
    .readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  const found = versions.map((name) => path.join(cache, name, "chrome-linux64", "chrome")).find((file) => fs.existsSync(file));
  if (!found) throw new Error("Chromium não encontrado: rode `npx playwright-core install chromium` ou defina CHROME_BIN");
  return found;
}
