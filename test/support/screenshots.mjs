import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { metaBlock } from "../../src/lib/notes.js";
import { ROOT, findChrome } from "./chrome.mjs";

const PAGE_PATH = "/cafes";
const NOTES = [
  { iid: 38, testid: "assinar", text: "Assinar a partir de R$ 49", priority: "normal", x: 940, y: 200, state: "closed", comment: "Botão com o preço antigo." },
  { iid: 41, testid: "titulo", text: "Café torrado na semana em que sai daqui", priority: "low", x: 860, y: 300, comment: "Testar um título mais curto no celular." },
  { iid: 42, testid: "preco-1", text: "R$ 42", priority: "high", x: 200, y: 500, comment: "O preço está errado: na tabela nova o Catuaí custa R$ 44." },
];
const issues = NOTES.map(({ iid, testid, text, priority, x, y, state = "opened", comment }) => ({
  iid, state, web_url: `http://localhost/issues/${iid}`, author: { name: "Marina Lopes" },
  created_at: "2026-12-22T14:20:00Z", closed_at: state === "closed" ? "2026-12-23T09:10:00Z" : null,
  description: metaBlock({
    comment, priority,
    capture: {
      page_path: PAGE_PATH, selector: `[data-testid="${testid}"]`, element_tag: "p", element_text: text,
      element_rel_x: x, element_rel_y: y, page_x_percent: 0, page_y: 0,
    },
  }),
}));

const server = http.createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  if (pathname.startsWith("/api/")) {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(issues.filter((issue) => issue.state === searchParams.get("state"))));
    return;
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end(fs.readFileSync(path.join(import.meta.dirname, "demo.html")));
});
await new Promise((resolve) => server.listen(Number(process.env.PORT ?? 0), resolve));
const site = `http://localhost:${server.address().port}`;

const work = fs.mkdtempSync(path.join(os.tmpdir(), "visual-review-"));
const extension = path.join(work, "extension");
for (const item of ["src", "icons", "fonts"]) fs.cpSync(path.join(ROOT, item), path.join(extension, item), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
manifest.host_permissions.push("http://localhost/*", "https://localhost/*");
fs.writeFileSync(path.join(extension, "manifest.json"), JSON.stringify(manifest));

const context = await chromium.launchPersistentContext(path.join(work, "profile"), {
  executablePath: findChrome(),
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  locale: "pt-BR",
  args: ["--headless=new", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
context.setDefaultTimeout(5000);

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(
    (baseUrl) =>
      chrome.storage.local.set({
        accounts: [{ id: "a", provider: "gitlab", baseUrl, token: "demo", name: "GitLab" }],
        projects: [{ id: "p", enabled: true, name: "Loja", hosts: ["localhost"], repo: "torra-serrana/loja", accountId: "a", labels: ["revisao-site"], urgentLabel: "urgente", template: null }],
        overlay: { pins: true, resolved: true },
      }),
    site,
  );
  const page = await context.newPage();
  await page.goto(site + PAGE_PATH);
  await page.locator("visual-review-root").waitFor({ state: "attached" });
  await page.waitForTimeout(800);

  const point = async (testid, x = 0.5, y = 0.5) => {
    const box = await page.getByTestId(testid).boundingBox();
    assert.ok(box, testid);
    return [box.x + box.width * x, box.y + box.height * y];
  };
  const save = (name) => page.screenshot({ path: path.join(ROOT, `docs/${name}.png`) });

  await page.keyboard.press("Alt+KeyR");
  await page.mouse.click(...(await point("preco-1", 0.2)));
  await page.mouse.move(5, 795);
  await page.waitForTimeout(400);
  await save("pins");

  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+KeyR");
  const [tabId] = await worker.evaluate(async () => (await chrome.tabs.query({ url: "http://localhost/*" })).map((tab) => tab.id));
  await worker.evaluate((id) => chrome.tabs.sendMessage(id, { type: "start-marking" }), tabId);
  await page.mouse.click(...(await point("produto-2", 0.3, 0.75)));
  await page.waitForTimeout(200);
  await page.keyboard.type("Trocar o nome para “Arara Natural 250 g”, igual ao pacote.");
  await page.waitForTimeout(300);
  await save("anotacao");
} finally {
  await context.close();
  server.close();
  fs.rmSync(work, { recursive: true, force: true });
}
